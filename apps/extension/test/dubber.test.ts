import {
  linesToWords,
  planParts,
  type Cue,
  type DubbingDetail,
  type DubPartScript,
  type InitDubbingRequest,
  type PutScriptRequest,
  type PutSentencesRequest,
  type SourceLine,
} from '@yt/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResult } from '../src/lib/chat-types';
import { changeVoice, runDubbing, type DubJob, type DubProgress } from '../src/lib/dubber';

const VID = 'abcdefghijk';
type Part = PutSentencesRequest & { script: Cue[] | null; audio: boolean };

/** Backend giả cho lồng tiếng. */
class FakeDubApi {
  hash = 'h1';
  lines: SourceLine[] = makeLines();
  dub: (InitDubbingRequest & { error: string | null }) | null = null;
  parts = new Map<number, Part>();

  async getSource() {
    return { title: 'V', source_hash: this.hash, lines: this.lines };
  }
  async getDubbing(): Promise<DubbingDetail | null> {
    const d = this.dub;
    if (!d) return null;
    return {
      video_id: VID, source_hash: d.source_hash, total_parts: d.total_parts, voice: d.voice,
      status: d.error ? 'partial' : 'processing', last_error: d.error,
      parts: [...this.parts].sort(([a], [b]) => a - b).map(([part_index, p]) => ({
        part_index, word_from: p.word_from, word_to: p.word_to, start_ms: p.start_ms, end_ms: p.end_ms,
        has_script: !!p.script, has_audio: p.audio, script_rev: null, cues: [],
      })),
    };
  }
  async initDubbing(_: string, r: InitDubbingRequest) {
    if (this.dub && (this.dub.source_hash !== r.source_hash || this.dub.total_parts !== r.total_parts)) this.parts.clear();
    if (this.dub?.voice !== r.voice) for (const p of this.parts.values()) p.audio = false;
    this.dub = { ...r, error: null };
    return { status: 'processing' as const };
  }
  async stopDubbing(_: string, error: string) {
    this.dub!.error = error;
    return { status: 'partial' as const };
  }
  async putSentences(_: string, i: number, r: PutSentencesRequest) {
    this.parts.set(i, { ...r, script: null, audio: false });
    return { status: 'processing' as const };
  }
  async putScript(_: string, i: number, r: PutScriptRequest) {
    this.parts.get(i)!.script = r.script;
    return { status: 'processing' as const };
  }
  async getScript(_: string, i: number): Promise<DubPartScript> {
    const p = this.parts.get(i)!;
    return { start_ms: p.start_ms, end_ms: p.end_ms, voice: '', sentences: p.sentences, script: p.script, script_rev: null };
  }
}

/** 200 dòng, 5 từ mỗi dòng, câu kết thúc sau mỗi 2 dòng -> 3 phần. */
function makeLines(punctuation = true): SourceLine[] {
  return Array.from({ length: 200 }, (_, i) => ({
    n: i + 1,
    start_ms: i * 2000,
    end_ms: i * 2000 + 2000,
    text: `a${i} b${i} c${i} d${i} e${i}${punctuation && i % 2 ? '.' : ''}`,
  }));
}

const isMerge = (p: string) => p.includes('PHỤ ĐỀ:');
/** ChatGPT giả: ghép mỗi 2 dòng thành một câu, dịch 1:1. */
function answer(p: string): string {
  if (isMerge(p)) {
    const lines = p.split('PHỤ ĐỀ:\n')[1]!.split('\n');
    const out: string[] = [];
    for (let i = 0; i < lines.length; i += 2) out.push(lines.slice(i, i + 2).join(' '));
    return out.map((t, i) => `[${i + 1}] ${t}`).join('\n');
  }
  return [...p.split('CẦN DỊCH:')[1]!.matchAll(/^\[(\d+)\] \(.*?\) (\S+)/gm)].map((m) => `[${m[1]}] Câu ${m[2]}.`).join('\n');
}
const ok = (p: string): ChatResult => ({ ok: true, text: answer(p) });
const limited: ChatResult = { ok: false, code: 'needs_user', reason: 'rate_limited', message: 'hết giới hạn' };

let api: FakeDubApi;
let prompts: string[];
let progress: DubProgress[];
let tts: { health: ReturnType<typeof vi.fn>; voices: ReturnType<typeof vi.fn>; synthesize: ReturnType<typeof vi.fn> };
const job: DubJob = { videoId: VID, title: 'Tiêu đề', voice: 'Hải Đăng' };
/** `chat` nhận prompt và số thứ tự lượt chat (từ 1). */
const run = (chat: (p: string, n: number) => ChatResult = ok, over: Partial<DubJob> = {}) => {
  prompts = [];
  return runDubbing({ ...job, ...over }, {
    api,
    tts: tts as never,
    chat: async (p) => {
      prompts.push(p);
      return chat(p, prompts.length);
    },
    sleep: async () => {},
    onProgress: (p) => progress.push(p),
  });
};
const kinds = () => prompts.map((p) => (isMerge(p) ? 'ghép' : 'dịch'));

beforeEach(() => {
  api = new FakeDubApi();
  progress = [];
  tts = { health: vi.fn(async () => {}), voices: vi.fn(async () => ['Hải Đăng', 'Mai Anh']), synthesize: vi.fn(async () => {}) };
});

describe('runDubbing', () => {
  it('mỗi phần hai lượt, lưu sau mỗi lượt, đánh thức service sau mỗi phần', async () => {
    expect(await run()).toEqual({ videoId: VID, total: 3 });
    expect(kinds()).toEqual(['ghép', 'dịch', 'ghép', 'dịch', 'ghép', 'dịch']);
    expect([...api.parts.values()].every((p) => p.script!.length === p.sentences.length)).toBe(true);
    expect(tts.synthesize).toHaveBeenCalledTimes(3);
    expect(progress.map((p) => p.done)).toEqual([0, 1, 2, 3]);
    const ps = [...api.parts.values()];
    expect(ps[1]!.word_from).toBe(ps[0]!.word_to);
    expect(ps[2]!.word_to).toBe(1000);
    expect(prompts[1]).not.toContain('NGỮ CẢNH');
    expect(prompts[3]).toContain('NGỮ CẢNH');
  });

  it('service chưa chạy hoặc không có giọng: báo lỗi, không dùng ChatGPT, không đụng backend', async () => {
    tts.health.mockRejectedValueOnce(new Error('chưa chạy'));
    expect(await run()).toMatchObject({ error: 'chưa chạy' });
    expect(await run(ok, { voice: 'Lạ' })).toMatchObject({ error: expect.stringContaining('Lạ') });
    expect(prompts).toEqual([]);
    expect(api.dub).toBeNull();
  });

  it('gián đoạn giữa hai lượt: làm tiếp từ lượt dịch, không ghép lại', async () => {
    await run((p, n) => (n === 4 ? limited : ok(p)));
    expect(api.dub!.error).toBe('Dịch lời phần 2/3: hết giới hạn');
    expect(api.parts.get(1)!.script).toBeNull();
    const merged = api.parts.get(1)!.sentences;
    expect(await run()).not.toHaveProperty('error');
    expect(kinds()).toEqual(['dịch', 'ghép', 'dịch']);
    expect(prompts[0]).toContain('NGỮ CẢNH');
    expect(api.parts.get(1)!.sentences).toBe(merged);
    expect(api.dub!.error).toBeNull();
  });

  it('ghép sai 3 lần: phần đó dùng cách dự phòng, các phần sau vẫn chạy', async () => {
    let bad = 0;
    const r = await run((p) => (isMerge(p) && p.includes('\na100 ') && bad++ < 3 ? { ok: true, text: '[1] Nothing matches here at all.' } : ok(p)));
    expect(r.error).toBeUndefined();
    expect(bad).toBe(3);
    expect([...api.parts.values()].every((p) => p.script)).toBe(true);
  });

  it('lỗi thao tác khi ghép cũng dùng dự phòng sau 3 lần', async () => {
    const r = await run((p) => (isMerge(p) ? { ok: false, code: 'timeout', message: 'quá giờ' } : ok(p)));
    expect(r.error).toBeUndefined();
    expect(kinds().filter((k) => k === 'ghép')).toHaveLength(9);
  });

  it('hết giới hạn ở lượt ghép: dừng ngay, không dùng dự phòng', async () => {
    const r = await run((p, n) => (n === 5 ? limited : ok(p)));
    expect(r.error).toBe('Ghép câu phần 3/3: hết giới hạn');
    expect(prompts).toHaveLength(5);
    expect(api.parts.has(2)).toBe(false);
  });

  it('dịch sai 3 lần thì dừng và báo phần bị lỗi', async () => {
    const r = await run((p) => (isMerge(p) ? ok(p) : { ok: true, text: '[1] Thiếu.' }));
    expect(r.error).toMatch(/Dịch lời phần 1\/3: thất bại sau 3 lần thử/);
    expect(api.dub!.error).toBe(r.error);
  });

  it('nguồn đã đổi: làm lại từ đầu', async () => {
    await run();
    api.hash = 'h2';
    await run();
    expect(prompts).toHaveLength(6);
  });

  it('không có dấu câu: câu cuối chuyển sang phần sau, không mất hay lặp từ', async () => {
    api.lines = makeLines(false);
    const plans = planParts(linesToWords(api.lines));
    expect(plans[0]!.cut).toBe('gap');
    expect((await run()).error).toBeUndefined();
    const ps = [...api.parts.values()];
    expect(ps[0]!.word_to).toBeLessThan(plans[0]!.word_to);
    const text = ps.flatMap((p) => p.sentences.map((s) => s.text)).join(' ');
    expect(text).toBe(api.lines.map((l) => l.text).join(' '));
  });

  it('service bị tắt giữa chừng: lời vẫn đủ, báo lỗi ở cuối; làm tiếp không dùng ChatGPT', async () => {
    tts.synthesize.mockRejectedValue(new Error('service tắt'));
    expect((await run()).error).toBe('Tạo giọng: service tắt');
    expect([...api.parts.values()].filter((p) => p.script)).toHaveLength(3);
    tts.synthesize.mockReset().mockResolvedValue(undefined);
    expect((await run()).error).toBeUndefined();
    expect(prompts).toEqual([]);
    expect(tts.synthesize).toHaveBeenCalledTimes(1);
  });

  it('làm tiếp giữ giọng đã có của video', async () => {
    await run((p, n) => (n === 3 ? limited : ok(p)));
    await run(ok, { voice: 'Mai Anh' });
    expect(api.dub!.voice).toBe('Hải Đăng');
  });

  it('làm tiếp bằng giọng không còn trong service: chỉ cách tạo lại, không dùng ChatGPT', async () => {
    await run((p, n) => (n === 3 ? limited : ok(p)));
    const before = structuredClone(api.dub);
    tts.voices.mockResolvedValue(['Giọng của tôi']);
    const { error } = await run(ok, { voice: 'Giọng của tôi' });
    expect(error).toContain('Hải Đăng');
    expect(error).toContain('trang tùy chọn');
    expect(error).toContain('Tạo lại bằng giọng');
    expect(error).toContain('xóa lồng tiếng');
    expect(prompts).toEqual([]);
    expect(api.dub).toEqual(before);

    // Làm đúng hướng dẫn: tạo lại bằng giọng mới rồi làm tiếp được.
    await changeVoice(VID, 'Giọng của tôi', { api, tts: tts as never });
    expect((await run()).error).toBeUndefined();
    expect(api.dub!.voice).toBe('Giọng của tôi');
  });
});

describe('changeVoice', () => {
  it('chỉ khởi tạo lại với giọng mới và đánh thức service', async () => {
    await run();
    await changeVoice(VID, 'Mai Anh', { api, tts: tts as never });
    expect(api.dub!.voice).toBe('Mai Anh');
    expect([...api.parts.values()].every((p) => p.script)).toBe(true);
    expect(tts.synthesize).toHaveBeenLastCalledWith(VID);
    await expect(changeVoice(VID, 'Lạ', { api, tts: tts as never })).rejects.toThrow('Lạ');
    expect(api.dub!.voice).toBe('Mai Anh');
  });
});

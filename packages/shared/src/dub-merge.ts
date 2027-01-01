import { endsSentence, stripSpeakerMarks, wordRangeMs } from './dub-parts';
import type { DubPartPlan, SourceWord } from './dub-types';
import { parseResponse } from './response';
import type { Cue } from './types';

// Các ngưỡng khởi đầu, lấy từ thử nghiệm nhỏ (design mục 3).
/** Tỉ lệ tối thiểu số từ trả về khớp lời gốc. */
export const MERGE_MIN_MATCH = 0.85;
/** Tỉ lệ tối thiểu số từ gốc (không tính từ đệm) còn được giữ. */
export const MERGE_MIN_COVERAGE = 0.65;
/** Số từ gốc liên tiếp (không tính từ đệm) tối đa được bỏ. */
export const MERGE_MAX_DROPPED_RUN = 25;
/** Câu không dò được mốc mà không dài quá số từ này thì gộp vào câu trước thay vì loại cả phần. */
export const MERGE_MAX_UNPLACED_WORDS = 5;
/** Dự phòng: đoạn dài hơn mức này thì cắt trước liên từ kế tiếp. */
export const FALLBACK_SOFT_MS = 6_000;
/** Dự phòng: đoạn dài hơn mức này thì cắt ở đầu dòng kế tiếp dù không có liên từ. */
export const FALLBACK_HARD_MS = 12_000;

const MERGE_RULES = [
  'Dưới đây là phụ đề tiếng Anh của một đoạn video, bị cắt rời thành từng dòng. Hãy ghép lại thành các câu tiếng Anh hoàn chỉnh. CHƯA DỊCH.',
  '- Mỗi câu trọn một ý, dài khoảng 8 đến 25 từ. Câu nói quá dài thì tách thành nhiều câu hoàn chỉnh.',
  '- Bỏ từ đệm (uh, um, you know) và chỗ nói vấp, lặp lại.',
  '- Lược bỏ ý bị người nói bỏ lửng giữa chừng. Không dùng dấu "...".',
  '- Ngoài những việc đó, giữ nguyên từ ngữ và thứ tự của người nói. Không diễn đạt lại, không tóm tắt, không bỏ ý.',
  '- Trả về mỗi câu một dòng theo mẫu `[n] câu tiếng Anh`, đánh số từ 1. Chỉ trả về kết quả trong MỘT khối code (```), không viết gì bên ngoài khối code.',
];

/** Prompt lượt 1: ghép các dòng phụ đề của một phần thành câu tiếng Anh hoàn chỉnh. */
export function buildMergePrompt(title: string, words: readonly SourceWord[]): string {
  const lines: string[] = [];
  words.forEach((w, i) => {
    if (i > 0 && words[i - 1]!.line === w.line) lines[lines.length - 1] += ` ${w.text}`;
    else lines.push(w.text);
  });
  return [`Tiêu đề video: ${title}`, '', ...MERGE_RULES, '', 'PHỤ ĐỀ:', ...lines].join('\n');
}

/** Tách thành các từ đã chuẩn hóa: chữ thường, bỏ dấu câu, "sub-agents" thành hai từ. */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s\-–—]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
}

/**
 * So khớp hai dãy từ: tìm khối khớp dài nhất rồi lặp lại ở hai bên.
 * Trả về `match[j]` = vị trí trong `a` của từ `b[j]`, hoặc -1. Các vị trí khớp luôn tăng dần.
 */
export function alignTokens(a: readonly string[], b: readonly string[]): number[] {
  const match = new Array<number>(b.length).fill(-1);
  const at = new Map<string, number[]>();
  b.forEach((w, j) => {
    const list = at.get(w);
    if (list) list.push(j);
    else at.set(w, [j]);
  });
  const stack: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (stack.length > 0) {
    const [alo, ahi, blo, bhi] = stack.pop()!;
    let best = { i: alo, j: blo, size: 0 };
    let run = new Map<number, number>();
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();
      for (const j of at.get(a[i]!) ?? []) {
        if (j < blo || j >= bhi) continue;
        const size = (run.get(j - 1) ?? 0) + 1;
        next.set(j, size);
        if (size > best.size) best = { i: i - size + 1, j: j - size + 1, size };
      }
      run = next;
    }
    if (best.size === 0) continue;
    for (let k = 0; k < best.size; k++) match[best.j + k] = best.i + k;
    stack.push([alo, best.i, blo, best.j], [best.i + best.size, ahi, best.j + best.size, bhi]);
  }
  return match;
}

const FILLERS = new Set(['uh', 'um', 'uhm', 'er', 'erm', 'ah', 'hmm', 'mm']);

/** Đánh dấu từ đệm trong dãy từ đã chuẩn hóa (gồm cụm "you know"). */
function fillerMask(tokens: readonly string[]): boolean[] {
  const mask = tokens.map((t) => FILLERS.has(t));
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (tokens[i] === 'you' && tokens[i + 1] === 'know') mask[i] = mask[i + 1] = true;
  }
  return mask;
}

export interface MergeStats {
  /** Tỉ lệ từ trả về khớp lời gốc. */
  match: number;
  /** Tỉ lệ từ gốc (không tính từ đệm) được giữ. */
  coverage: number;
  /** Đoạn từ gốc dài nhất bị bỏ liên tiếp. */
  droppedRun: number;
}

/** Kết quả ghép câu của một phần. `word_to` có thể nhỏ hơn kế hoạch khi câu dở được chuyển sang phần sau. */
export interface MergedPart {
  word_from: number;
  word_to: number;
  start_ms: number;
  end_ms: number;
  sentences: Cue[];
}

export type MergeResult =
  | { ok: true; part: MergedPart; stats: MergeStats }
  | { ok: false; error: string; stats?: MergeStats };

/** Gán khoảng thời gian cho các câu, và chuyển câu cuối sang phần sau khi phần bị cắt ở khoảng lặng. */
function finishPart(
  words: readonly SourceWord[],
  from: number,
  plan: DubPartPlan,
  sentences: readonly { text: string; word: number }[],
): MergedPart {
  let kept = sentences;
  let to = plan.word_to;
  if (plan.cut === 'gap' && sentences.length > 1) {
    to = sentences[sentences.length - 1]!.word;
    kept = sentences.slice(0, -1);
  }
  const range = wordRangeMs(words, from, to);
  return {
    word_from: from,
    word_to: to,
    ...range,
    sentences: kept.map((s, i) => ({
      start_ms: words[s.word]!.start_ms,
      end_ms: i + 1 < kept.length ? words[kept[i + 1]!.word]!.start_ms : range.end_ms,
      text: s.text,
    })),
  };
}

/**
 * Kiểm tra câu trả lời của lượt ghép và dò mốc thời gian từng câu theo từ ngữ.
 * `from` là từ đầu tiên thực tế của phần (bằng `word_to` đã lưu của phần trước).
 */
export function parseMerge(
  words: readonly SourceWord[],
  from: number,
  plan: DubPartPlan,
  responseText: string,
): MergeResult {
  const texts = parseResponse(responseText)
    .map((e) => stripSpeakerMarks(e.text))
    .filter(Boolean);
  if (texts.length === 0) return { ok: false, error: 'Không có câu nào theo mẫu [n]' };

  const src: string[] = [];
  const srcWord: number[] = [];
  for (let i = from; i < plan.word_to; i++) {
    for (const t of tokenize(words[i]!.text)) {
      src.push(t);
      srcWord.push(i);
    }
  }
  const out: string[] = [];
  const owner: number[] = [];
  texts.forEach((text, s) => {
    for (const t of tokenize(text)) {
      out.push(t);
      owner.push(s);
    }
  });

  const match = alignTokens(src, out);
  const first = new Map<number, number>();
  const covered = new Set<number>();
  match.forEach((i, j) => {
    if (i < 0) return;
    covered.add(i);
    if (!first.has(owner[j]!)) first.set(owner[j]!, srcWord[i]!);
  });

  const filler = fillerMask(src);
  let content = 0;
  let kept = 0;
  let run = 0;
  let droppedRun = 0;
  src.forEach((_, i) => {
    if (covered.has(i)) run = 0;
    if (filler[i]) return;
    content++;
    if (covered.has(i)) kept++;
    else droppedRun = Math.max(droppedRun, ++run);
  });
  const stats: MergeStats = {
    match: out.length ? covered.size / out.length : 0,
    coverage: content ? kept / content : 1,
    droppedRun,
  };
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  if (stats.match < MERGE_MIN_MATCH) return { ok: false, error: `Chỉ ${pct(stats.match)} số từ khớp lời gốc`, stats };
  if (stats.coverage < MERGE_MIN_COVERAGE) return { ok: false, error: `Chỉ giữ ${pct(stats.coverage)} lời gốc`, stats };
  if (droppedRun > MERGE_MAX_DROPPED_RUN) return { ok: false, error: `Bỏ liên tiếp ${droppedRun} từ gốc`, stats };

  const sentences: { text: string; word: number }[] = [];
  for (let s = 0; s < texts.length; s++) {
    const word = first.get(s);
    const prev = sentences[sentences.length - 1];
    if (word === undefined) {
      // Thường là lời chen ngang: ChatGPT nối liền câu bị ngắt rồi mới đặt lời chen ngang ra sau.
      if (prev && tokenize(texts[s]!).length <= MERGE_MAX_UNPLACED_WORDS) {
        prev.text += ` ${texts[s]}`;
        continue;
      }
      return { ok: false, error: `Câu [${s + 1}] không tìm được mốc thời gian`, stats };
    }
    if (prev && words[word]!.start_ms <= words[prev.word]!.start_ms) {
      return { ok: false, error: `Mốc thời gian của câu [${s + 1}] không tăng dần`, stats };
    }
    sentences.push({ text: texts[s]!, word });
  }
  return { ok: true, part: finishPart(words, from, plan, sentences), stats };
}

const CONJUNCTIONS = new Set(['and', 'but', 'so', 'because', 'where', 'meaning']);

/** Dự phòng khi ChatGPT ghép sai: cắt ở dấu kết câu, rồi ở liên từ khi đoạn đã dài. */
export function fallbackMerge(words: readonly SourceWord[], from: number, plan: DubPartPlan): MergedPart {
  const sentences: { text: string; word: number }[] = [];
  let start = from;
  const push = (to: number) => {
    const text = stripSpeakerMarks(words.slice(start, to).map((w) => w.text).join(' '));
    if (text) sentences.push({ text, word: start });
    start = to;
  };
  for (let i = from + 1; i < plan.word_to; i++) {
    const w = words[i]!;
    const elapsed = w.start_ms - words[start]!.start_ms;
    if (elapsed <= 0) continue;
    const conjunction = elapsed > FALLBACK_SOFT_MS && CONJUNCTIONS.has(tokenize(w.text)[0] ?? '');
    const tooLong = elapsed > FALLBACK_HARD_MS && words[i - 1]!.line !== w.line;
    if (endsSentence(words[i - 1]!.text) || conjunction || tooLong) push(i);
  }
  push(plan.word_to);
  return finishPart(words, from, plan, sentences);
}

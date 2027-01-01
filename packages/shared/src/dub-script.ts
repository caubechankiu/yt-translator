import { stripSpeakerMarks } from './dub-parts';
import { parseResponse, validateManual } from './response';
import type { Cue } from './types';

/** Số ký tự tiếng Việt mỗi giây dùng để tính độ dài tối đa của một câu. */
export const DUB_CHARS_PER_SEC = 20;
export const DUB_MIN_CHARS = 15;
/** Số câu cuối của phần trước được gửi kèm làm ngữ cảnh. */
export const DUB_CONTEXT_SIZE = 3;

export interface DubContextEntry {
  en: string;
  vi: string;
}

const SCRIPT_RULES = [
  'Viết lời lồng tiếng tiếng Việt cho đoạn video YouTube dưới đây. Lời này để NGHE, không phải để đọc.',
  '- Mỗi mục có dạng `[n] (tối đa số ký tự) câu tiếng Anh`.',
  '- Trả về đúng một dòng `[n] lời tiếng Việt` cho mỗi mục, giữ nguyên số [n], không bỏ sót, không gộp các mục.',
  '- Viết như người Việt đang nói chuyện. Mục dài thì viết thành vài câu nói ngắn trên cùng dòng đó.',
  '- Câu nào cũng phải trọn ý. Không kết thúc bằng dấu chấm khi mới nói được vế "nếu", "khi" hoặc "vì". Không dùng dấu "...".',
  '- Người nói xưng "tôi" và gọi người nghe là "bạn".',
  '- Không thêm ý mà người nói không nói.',
  '- Không vượt quá số ký tự tối đa. Ngắn hơn thì được, không thêm chữ cho đủ.',
  '- Giữ nguyên tên riêng và thuật ngữ phổ biến.',
  '- Chỉ trả về kết quả trong MỘT khối code (```), không viết gì bên ngoài khối code.',
];

/** Số ký tự tối đa cho một câu theo thời lượng của nó. */
export const maxChars = (s: Cue) =>
  Math.max(DUB_MIN_CHARS, Math.round(((s.end_ms - s.start_ms) / 1000) * DUB_CHARS_PER_SEC));

/** Vài câu cuối của phần trước, làm ngữ cảnh cho phần kế tiếp. */
export function buildDubContext(
  sentences: readonly Cue[],
  script: readonly Cue[],
  size = DUB_CONTEXT_SIZE,
): DubContextEntry[] {
  return sentences
    .map((s, i) => ({ en: s.text, vi: script[i]?.text ?? '' }))
    .filter((c) => c.vi)
    .slice(-size);
}

/** Prompt lượt 2: dịch từng câu đã ghép thành lời lồng tiếng. */
export function buildScriptPrompt(
  title: string,
  sentences: readonly Cue[],
  context: readonly DubContextEntry[] = [],
): string {
  const out = [`Tiêu đề video: ${title}`, '', ...SCRIPT_RULES];
  if (context.length > 0) {
    out.push('', 'NGỮ CẢNH (KHÔNG DỊCH, chỉ để tham khảo, đã dịch ở phần trước):');
    for (const c of context) out.push(`${c.en} => ${c.vi}`);
  }
  out.push('', 'CẦN DỊCH:');
  sentences.forEach((s, i) => out.push(`[${i + 1}] (tối đa ${maxChars(s)} ký tự) ${s.text}`));
  return out.join('\n');
}

export type ScriptResult = { ok: true; script: Cue[] } | { ok: false; error: string };

/** Kiểm tra lượt dịch 1:1 và gán mốc của câu tiếng Anh. Vượt số ký tự tối đa vẫn được chấp nhận. */
export function parseScript(sentences: readonly Cue[], responseText: string): ScriptResult {
  const lines = sentences.map((s, i) => ({ n: i + 1, ...s }));
  const r = validateManual(lines, parseResponse(responseText));
  if (!r.ok) return r;
  return {
    ok: true,
    script: r.cues.map((c) => ({
      start_ms: c.start_ms,
      end_ms: c.end_ms,
      text: stripSpeakerMarks(c.text).replace(/\s*(?:\.{2,}|…)$/, '.'),
    })),
  };
}

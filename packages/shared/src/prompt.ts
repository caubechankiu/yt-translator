import type { ContextEntry, SourceKind, SourceLine } from './types';

export const CONTEXT_SIZE = 5;
export const ASR_MAX_LINES = 5;
export const ASR_MAX_MS = 8000;

export interface PromptInput {
  title: string;
  kind: SourceKind;
  lines: SourceLine[];
  /** Vài mục cuối của chunk trước (đã dịch); bỏ trống với chunk 0. */
  context?: ContextEntry[];
}

const fmtRange = (from: number, to: number) => (from === to ? `[${from}]` : `[${from}-${to}]`);
const fmtSec = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

const COMMON_RULES = [
  'Dịch phụ đề video YouTube dưới đây từ tiếng Anh sang tiếng Việt.',
  '- Dịch tự nhiên, dễ hiểu như người Việt nói, phù hợp với ngữ cảnh của video.',
  '- Giữ nguyên tên riêng, tên sản phẩm và thuật ngữ chuyên ngành phổ biến.',
  '- Không thêm giải thích, ghi chú hay lời bình.',
];

const MANUAL_RULES = [
  '- Mỗi dòng cần dịch có dạng `[n] văn bản`. Dịch từng dòng 1:1, giữ nguyên số [n].',
  '- Trả về đúng một dòng `[n] bản dịch` cho mỗi dòng cần dịch, không bỏ sót, không gộp, không thêm dòng.',
];

const ASR_RULES = [
  '- Đây là phụ đề tự động: các dòng là những mảnh câu bị cắt rời, không có dấu câu. Mỗi dòng có dạng `[n] (thời lượng) văn bản`.',
  '- Hãy gom các dòng liên tiếp thành câu hoàn chỉnh rồi dịch, trả về mỗi câu một dòng theo mẫu `[a-b] bản dịch` (a là số dòng đầu, b là số dòng cuối; nếu chỉ một dòng thì viết `[a] bản dịch`).',
  '- Các khoảng phải tăng dần, liền nhau (khoảng sau bắt đầu ngay sau khoảng trước), không chồng nhau và phủ hết mọi dòng cần dịch.',
  `- Mỗi câu gồm tối đa ${ASR_MAX_LINES} dòng nguồn và tổng thời lượng tối đa ${ASR_MAX_MS / 1000} giây. Câu dài hơn thì tách thành nhiều câu.`,
];

const FORMAT_RULES = [
  '- Chỉ trả về các dòng kết quả theo mẫu, đặt tất cả trong MỘT khối code (```), không viết gì bên ngoài khối code.',
];

/** Xây prompt cho một chunk (cấu trúc cố định, xem design mục 4). */
export function buildPrompt({ title, kind, lines, context }: PromptInput): string {
  const out: string[] = [];
  out.push(`Tiêu đề video: ${title}`, '');
  out.push(...COMMON_RULES, ...(kind === 'manual' ? MANUAL_RULES : ASR_RULES), ...FORMAT_RULES);
  if (context && context.length > 0) {
    out.push('', 'NGỮ CẢNH (KHÔNG DỊCH, chỉ để tham khảo, đã dịch ở phần trước):');
    for (const c of context) out.push(`${fmtRange(c.from, c.to)} ${c.en} => ${c.vi}`);
  }
  out.push('', 'CẦN DỊCH:');
  for (const l of lines) {
    out.push(
      kind === 'asr' ? `[${l.n}] (${fmtSec(l.end_ms - l.start_ms)}) ${l.text}` : `[${l.n}] ${l.text}`,
    );
  }
  return out.join('\n');
}

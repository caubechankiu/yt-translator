import type { SourceKind, SourceLine } from './types';

/** SHA-256 (hex) của `lang|kind|` + các dòng nguồn đã chuẩn hóa. */
export async function computeSourceHash(
  lang: string,
  kind: SourceKind,
  lines: SourceLine[],
): Promise<string> {
  const body = lines.map((l) => `${l.start_ms},${l.end_ms},${l.text}`).join('\n');
  const input = `${lang.toLowerCase()}|${kind}|${body}`;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

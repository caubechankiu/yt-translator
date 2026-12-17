const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Trích `videoId` từ link YouTube (watch, youtu.be, shorts, embed, live, m., music.) hoặc từ văn bản có chứa link. */
export function extractVideoId(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  if (ID_RE.test(s)) return s;
  const m = /https?:\/\/[^\s]+/.exec(s);
  let url: URL;
  try {
    url = new URL(m ? m[0] : s.includes('://') ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null;
  } else if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v', 'e'].includes(parts[0]!)) id = parts[1]!;
    }
  }
  return id && ID_RE.test(id) ? id : null;
}

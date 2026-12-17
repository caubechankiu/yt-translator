'use client';

import { extractVideoId } from '@yt/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { fetchVideo } from '@/lib/client/api';

export const NOT_TRANSLATED = 'Video này chưa được dịch. Hãy dịch trên Chrome extension trước.';

/** Mở trình xem nếu video đã dịch; nếu chưa thì trả về thông báo. */
export async function resolveSharedVideo(input: string | null | undefined): Promise<
  { ok: true; id: string } | { ok: false; message: string }
> {
  const id = extractVideoId(input);
  if (!id) return { ok: false, message: 'Không nhận ra link YouTube.' };
  const v = await fetchVideo(id);
  if (!v || v.chunk_indexes.length === 0) return { ok: false, message: NOT_TRANSLATED };
  return { ok: true, id };
}

/** Ô dán link YouTube (dùng trên iOS, nơi không có Web Share Target). */
export function OpenLink() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await resolveSharedVideo(value);
      if (r.ok) router.push(`/watch/${r.id}`);
      else setMsg(r.message);
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="open-link" onSubmit={submit}>
      <input
        type="url"
        inputMode="url"
        placeholder="Dán link YouTube…"
        aria-label="Dán link YouTube"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" disabled={busy || !value.trim()}>
        Mở
      </button>
      {msg && <p className="error">{msg}</p>}
    </form>
  );
}

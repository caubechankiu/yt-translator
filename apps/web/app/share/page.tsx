'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { KeyGate } from '@/components/KeyGate';
import { resolveSharedVideo } from '@/components/OpenLink';

/** Đích của Web Share Target: /share?url=...&text=...&title=... */
function Share() {
  const params = useSearchParams();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    // App YouTube trên Android thường đặt link trong `text` thay vì `url`.
    const input = [params.get('url'), params.get('text'), params.get('title')].filter(Boolean).join(' ');
    resolveSharedVideo(input)
      .then((r) => (r.ok ? router.replace(`/watch/${r.id}`) : setMsg(r.message)))
      .catch((e: Error) => setMsg(e.message));
  }, [params, router]);
  return (
    <main className="page narrow">
      {msg ? <p className="error">{msg}</p> : <p className="muted">Đang mở video…</p>}
      <p>
        <Link href="/">← Danh sách video</Link>
      </p>
    </main>
  );
}

export default function Page() {
  return (
    <KeyGate>
      <Suspense>
        <Share />
      </Suspense>
    </KeyGate>
  );
}

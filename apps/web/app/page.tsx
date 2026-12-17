'use client';

import type { VideoSummary } from '@yt/shared';
import { useEffect, useState } from 'react';
import { KeyGate } from '@/components/KeyGate';
import { OpenLink } from '@/components/OpenLink';
import { VideoList } from '@/components/VideoList';
import { UnauthorizedError, fetchVideos } from '@/lib/client/api';

function Home() {
  const [videos, setVideos] = useState<VideoSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchVideos()
      .then(setVideos)
      .catch((e: Error) => {
        if (!(e instanceof UnauthorizedError)) setError(e.message);
      });
  }, []);
  return (
    <main className="page">
      <header className="top">
        <h1>Phụ đề Việt</h1>
      </header>
      <OpenLink />
      {error && <p className="error">{error}</p>}
      {videos ? <VideoList videos={videos} /> : !error && <p className="muted">Đang tải…</p>}
    </main>
  );
}

export default function Page() {
  return (
    <KeyGate>
      <Home />
    </KeyGate>
  );
}

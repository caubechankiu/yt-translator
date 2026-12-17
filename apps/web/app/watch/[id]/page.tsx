'use client';

import type { VideoDetail } from '@yt/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { KeyGate } from '@/components/KeyGate';
import { NOT_TRANSLATED } from '@/components/OpenLink';
import { Viewer } from '@/components/Viewer';
import { UnauthorizedError, fetchVideo } from '@/lib/client/api';

function Watch() {
  const { id } = useParams<{ id: string }>();
  const [video, setVideo] = useState<VideoDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetchVideo(id)
      .then(setVideo)
      .catch((e: Error) => {
        if (!(e instanceof UnauthorizedError)) setError(e.message);
      });
  }, [id]);

  return (
    <main className="page watch">
      <p className="back">
        <Link href="/">← Danh sách</Link>
      </p>
      {error && <p className="error">{error}</p>}
      {video === null && <p className="error">{NOT_TRANSLATED}</p>}
      {video && (
        <>
          <Viewer videoId={video.video_id} cues={video.cues} />
          <h1 className="watch-title">{video.title}</h1>
          {video.channel && <p className="channel">{video.channel}</p>}
          {video.status !== 'done' && (
            <p className="badge">
              Dịch chưa hết ({video.chunk_indexes.length}/{video.total_chunks} phần)
            </p>
          )}
        </>
      )}
      {video === undefined && !error && <p className="muted">Đang tải…</p>}
    </main>
  );
}

export default function Page() {
  return (
    <KeyGate>
      <Watch />
    </KeyGate>
  );
}

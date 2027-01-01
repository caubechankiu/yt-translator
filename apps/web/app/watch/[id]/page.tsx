'use client';

import type { DubbingDetail, VideoDetail } from '@yt/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { KeyGate } from '@/components/KeyGate';
import { NOT_TRANSLATED } from '@/components/OpenLink';
import { Viewer } from '@/components/Viewer';
import { UnauthorizedError, fetchDubbing, fetchVideo } from '@/lib/client/api';

/** Lồng tiếng đang được tạo thì hỏi lại định kỳ để dùng được phần mới. */
const DUB_POLL_MS = 5_000;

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

  const [dubbing, setDubbing] = useState<DubbingDetail | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const load = async () => {
      // Không đọc được lồng tiếng thì vẫn xem phụ đề bình thường; lỗi key đã có màn hình riêng.
      const d = await fetchDubbing(id).catch(() => undefined);
      if (stopped || d === undefined) return;
      setDubbing(d);
      if (d?.status === 'processing') timer = setTimeout(() => void load(), DUB_POLL_MS);
    };
    setDubbing(null);
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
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
          <Viewer videoId={video.video_id} cues={video.cues} dubbing={dubbing} />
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

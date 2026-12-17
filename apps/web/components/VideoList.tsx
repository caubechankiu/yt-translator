'use client';

import type { VideoSummary } from '@yt/shared';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { filterVideos } from '@/lib/client/filter';

export function VideoList({ videos }: { videos: VideoSummary[] }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => filterVideos(videos, q), [videos, q]);
  return (
    <section>
      <input
        className="search"
        type="search"
        placeholder="Lọc theo tiêu đề…"
        aria-label="Lọc theo tiêu đề"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {shown.length === 0 ? (
        <p className="muted">{videos.length === 0 ? 'Chưa có video nào được dịch.' : 'Không có video nào khớp.'}</p>
      ) : (
        <ul className="videos" aria-label="Danh sách video">
          {shown.map((v) => (
            <li key={v.video_id}>
              <Link href={`/watch/${v.video_id}`} className="video">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://i.ytimg.com/vi/${v.video_id}/mqdefault.jpg`} alt="" loading="lazy" width={320} height={180} />
                <div className="meta">
                  <h2 className="title">{v.title}</h2>
                  {v.channel && <p className="channel">{v.channel}</p>}
                  {v.status === 'partial' && <span className="badge">Dịch chưa hết</span>}
                  {v.status === 'translating' && <span className="badge">Đang dịch</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

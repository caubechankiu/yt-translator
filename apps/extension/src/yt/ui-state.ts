import { SKIP_REASON_TEXT, type TrackSelection, type VideoDetail } from '@yt/shared';
import type { RunningState } from '../lib/manager';

export type UiState =
  | { kind: 'loading' }
  | { kind: 'skip'; message: string }
  | { kind: 'action'; action: 'translate' | 'retranslate'; note?: string; error?: string }
  | { kind: 'running'; done: number; total: number; note?: string }
  | { kind: 'error'; message: string; canRetry: boolean };

export interface UiInput {
  videoId: string;
  /** null khi chưa đọc được thông tin track. */
  selection: TrackSelection | null;
  /** undefined = chưa tải xong; null = chưa có trên backend. */
  video: VideoDetail | null | undefined;
  running: RunningState | null;
  /** Lỗi gần nhất trên trang (lấy phụ đề, backend, lượt dịch bị từ chối...). */
  localError?: string;
}

/** Trạng thái nút điều khiển theo spec `extension-overlay`. */
export function deriveUi({ videoId, selection, video, running, localError }: UiInput): UiState {
  const dubbing = running?.kind === 'dubbing';
  if (running && !dubbing && running.videoId === videoId) {
    return { kind: 'running', done: running.done, total: running.total };
  }
  if (selection && !selection.ok) return { kind: 'skip', message: SKIP_REASON_TEXT[selection.reason] };
  if (video === undefined || selection === null) {
    return localError ? { kind: 'error', message: localError, canRetry: false } : { kind: 'loading' };
  }
  // Tiến độ lồng tiếng của chính video này đã hiện ở thanh lồng tiếng.
  const busyNote =
    running && running.videoId !== videoId
      ? `Đang ${dubbing ? 'tạo lồng tiếng cho' : 'dịch'} video khác (${running.done}/${running.total})`
      : undefined;
  if (video?.status === 'done') return { kind: 'action', action: 'retranslate', note: busyNote, error: localError };
  if (video?.status === 'partial') {
    const saved = `Đã dịch ${video.chunk_indexes.length}/${video.total_chunks} chunk`;
    return {
      kind: 'action',
      action: 'translate',
      note: busyNote ?? saved,
      error: localError ?? video.last_error ?? undefined,
    };
  }
  if (video?.status === 'translating') {
    // Có trên backend ở trạng thái translating nhưng không có lượt dịch nào đang chạy: lượt trước bị gián đoạn.
    return {
      kind: 'action',
      action: 'translate',
      note: busyNote ?? `Lượt dịch trước bị gián đoạn (${video.chunk_indexes.length}/${video.total_chunks})`,
      error: localError,
    };
  }
  return { kind: 'action', action: 'translate', note: busyNote, error: localError };
}

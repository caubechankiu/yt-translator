import type { DubbingDetail, VideoDetail } from '@yt/shared';
import type { RunningState } from '../lib/manager';

export interface DubUiInput {
  videoId: string;
  video: VideoDetail | null | undefined;
  /** undefined = chưa tải xong; null = chưa có lồng tiếng. */
  dubbing: DubbingDetail | null | undefined;
  running: RunningState | null;
  /** Service trên máy đang xử lý video này. */
  synthesizing: boolean;
  /** Giọng đang chọn ở trang tùy chọn. */
  voice: string;
  /** Lỗi vừa xảy ra trên trang này. */
  localError?: string;
}

export interface DubUiState {
  /** Nút chính; `null` khi đang chạy hoặc đã xong. */
  start: 'create' | 'resume' | null;
  progress?: string;
  error?: string;
  canToggle: boolean;
  /** Giọng mới sẽ dùng nếu tạo lại giọng. */
  revoice: string | null;
  canDelete: boolean;
}

/** Trạng thái các nút lồng tiếng; `null` khi không hiện gì. */
export function deriveDubUi({ videoId, video, dubbing, running, synthesizing, voice, localError }: DubUiInput): DubUiState | null {
  if (video?.status !== 'done' || dubbing === undefined) return null;
  const scripting = running?.kind === 'dubbing' && running.videoId === videoId;
  const busy = scripting || synthesizing;
  if (!dubbing) {
    return {
      start: scripting ? null : 'create',
      progress: scripting ? 'Đang chuẩn bị lồng tiếng…' : undefined,
      error: localError,
      canToggle: false,
      revoice: null,
      canDelete: false,
    };
  }
  const scripts = dubbing.parts.filter((p) => p.has_script).length;
  const audios = dubbing.parts.filter((p) => p.has_audio).length;
  const done = dubbing.status === 'done';
  return {
    start: done || busy ? null : 'resume',
    progress: done ? undefined : `lời ${scripts}/${dubbing.total_parts}, giọng ${audios}/${dubbing.total_parts}`,
    error: localError ?? dubbing.last_error ?? undefined,
    canToggle: audios > 0,
    revoice: !scripting && scripts > 0 && voice !== dubbing.voice ? voice : null,
    canDelete: !scripting,
  };
}

/** Còn cần hỏi lại backend định kỳ không. */
export const shouldPoll = (i: Pick<DubUiInput, 'videoId' | 'running' | 'synthesizing'>) =>
  i.synthesizing || (i.running?.kind === 'dubbing' && i.running.videoId === i.videoId);

export const retranslateConfirm = (hasDubbing: boolean) =>
  hasDubbing
    ? 'Cả phụ đề và lồng tiếng cũ của video này sẽ bị XÓA, rồi phụ đề được dịch lại từ đầu. Tiếp tục?'
    : 'Bản dịch cũ của video này sẽ bị XÓA và dịch lại từ đầu. Tiếp tục?';

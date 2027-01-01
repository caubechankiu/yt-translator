import { findCue } from './cues';
import type { Cue } from './types';

/** Lệch quá mức này thì audio được chỉnh lại vị trí. */
export const DUB_MAX_DRIFT_MS = 300;
/** Mức tiếng gốc khi giọng Việt đang đọc, so với mức người dùng đặt. */
export const DUB_DUCK_GAIN = 0.15;
/** Thời gian chuyển giữa hai mức tiếng gốc. */
export const DUB_RAMP_MS = 300;
/** Khoảng lặng dài hơn mức này thì tiếng gốc to trở lại. */
export const DUB_MIN_GAP_MS = 1_500;

export interface DubSyncPart {
  part_index: number;
  start_ms: number;
  end_ms: number;
  has_audio: boolean;
  cues: readonly Cue[];
}

export interface DubSyncInput {
  /** Thời điểm hiện tại của video. */
  video_ms: number;
  /** Video có thật sự đang chạy không: `false` khi tạm dừng hoặc đang chờ dữ liệu. */
  playing: boolean;
  rate: number;
  /** Các phần theo thứ tự thời gian. */
  parts: readonly DubSyncPart[];
  /** Audio đang được nạp, hoặc `null`. */
  audio: { part_index: number; position_ms: number } | null;
}

export interface DubSyncDecision {
  /** Phần cần phát, hoặc `null` khi đoạn hiện tại chưa có audio. */
  part_index: number | null;
  /** Vị trí audio cần đạt, tính từ đầu phần. */
  position_ms: number;
  seek: boolean;
  play: boolean;
  rate: number;
  /** Hệ số nhân với âm lượng người dùng đặt (0..1). */
  gain: number;
  /** Câu đang được đọc. Khi `part_index` khác `null` thì dùng thay phụ đề thường, kể cả khi là `null`. */
  cue: Cue | null;
  /** Phần kế tiếp có audio, cần tải trước. */
  preload: number | null;
}

/** Mức tiếng gốc tại `t` theo các câu của những phần có audio (đã sắp xếp). */
function originalGain(parts: readonly DubSyncPart[], t: number): number {
  let prevEnd = -Infinity;
  let nextStart = Infinity;
  for (const p of parts) {
    if (!p.has_audio) continue;
    for (const c of p.cues) {
      if (c.start_ms <= t) prevEnd = Math.max(prevEnd, c.end_ms);
      else {
        nextStart = Math.min(nextStart, c.start_ms);
        break;
      }
    }
  }
  if (t < prevEnd || nextStart - prevEnd <= DUB_MIN_GAP_MS) return DUB_DUCK_GAIN;
  const open = Math.min(1, (t - prevEnd) / DUB_RAMP_MS, (nextStart - t) / DUB_RAMP_MS);
  return DUB_DUCK_GAIN + (1 - DUB_DUCK_GAIN) * open;
}

/** Quyết định audio, tiếng gốc và chữ tại một thời điểm. Hàm thuần, dùng chung cho extension và PWA. */
export function decideDubSync({ video_ms, playing, rate, parts, audio }: DubSyncInput): DubSyncDecision {
  const part = parts.find((p) => p.has_audio && video_ms >= p.start_ms && video_ms < p.end_ms);
  const next = parts.find((p) => p.has_audio && p.start_ms > video_ms);
  const preload = next?.part_index ?? null;
  if (!part) {
    return { part_index: null, position_ms: 0, seek: false, play: false, rate, gain: 1, cue: null, preload };
  }
  const position_ms = video_ms - part.start_ms;
  const loaded = audio?.part_index === part.part_index;
  return {
    part_index: part.part_index,
    position_ms,
    seek: !loaded || Math.abs(audio!.position_ms - position_ms) > DUB_MAX_DRIFT_MS,
    play: playing,
    rate,
    gain: originalGain(parts, video_ms),
    cue: findCue(part.cues, video_ms),
    preload,
  };
}

/** Số mức gần nhất do trình phát đặt còn được nhận ra (player có thể báo âm lượng chậm vài nhịp). */
const RECENT_LEVELS = 4;

/**
 * Theo dõi mức tiếng gốc do người dùng đặt. Trình phát đọc âm lượng hiện tại trước mỗi lần đặt:
 * khác với những mức chính nó vừa đặt thì đó là thay đổi của người dùng.
 */
export class OriginalVolume {
  private recent: number[];

  /** `tolerance`: sai số làm tròn của player (IFrame Player dùng số nguyên 0..100). */
  constructor(
    private user: number,
    private readonly tolerance = 0.001,
  ) {
    this.recent = [user];
  }

  /** Mức người dùng đã đặt, dùng để khôi phục khi tắt lồng tiếng. */
  get level(): number {
    return this.user;
  }

  /** Nhận âm lượng đang có của player, trả về mức cần đặt theo `gain`. */
  next(current: number, gain: number): number {
    if (!this.recent.some((v) => Math.abs(current - v) <= this.tolerance)) {
      this.user = current;
      this.recent = [];
    }
    const level = this.user * gain;
    this.recent = [...this.recent, level].slice(-RECENT_LEVELS);
    return level;
  }
}

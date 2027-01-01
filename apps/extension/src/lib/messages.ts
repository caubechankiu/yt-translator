import type { DubbingDetail, VideoDetail } from '@yt/shared';
import type { ChatResult } from './chat-types';
import type { RunningState, StartResult, TranslationEvent } from './manager';
import type { TranslateJob, TranslateMode } from './translator';

/** Message từ content script YouTube gửi background. */
export type BgRequest =
  | { type: 'video:get'; videoId: string }
  | { type: 'translate:state' }
  | { type: 'translate:start'; mode: TranslateMode; job: TranslateJob }
  | { type: 'dubbing:get'; videoId: string }
  /** `continue`: tạo mới hoặc làm tiếp; `revoice`: tạo lại audio bằng giọng đang chọn, không dùng ChatGPT. */
  | { type: 'dubbing:start'; mode: 'continue' | 'revoice'; videoId: string; title: string }
  | { type: 'dubbing:delete'; videoId: string }
  | { type: 'dubbing:audio'; videoId: string; part: number }
  | { type: 'options:open' };

type Failure = { ok: false; error: string };

export type DubbingInfo = {
  ok: true;
  dubbing: DubbingDetail | null;
  /** Service trên máy đang xử lý video này. */
  synthesizing: boolean;
  /** Giọng đang chọn ở trang tùy chọn. */
  voice: string;
};

export type BgResponse<T extends BgRequest['type']> = T extends 'video:get'
  ? { ok: true; video: VideoDetail | null } | { ok: false; error: string }
  : T extends 'translate:state'
    ? { running: RunningState | null }
    : T extends 'translate:start'
      ? StartResult
      : T extends 'dubbing:get'
        ? DubbingInfo | Failure
        : T extends 'dubbing:audio'
          ? { ok: true; base64: string } | Failure
          : T extends 'dubbing:start' | 'dubbing:delete'
            ? StartResult
            : { ok: true };

/** Message background gửi content script ChatGPT. */
export type ChatRequest = { type: 'chatgpt:ping' } | { type: 'chatgpt:run'; prompt: string };
export type ChatPing = { ready: true };
export type ChatRunResponse = ChatResult;

/** Sự kiện background phát về các tab YouTube. */
export type BgEvent = TranslationEvent;

export function sendBg<T extends BgRequest>(msg: T): Promise<BgResponse<T['type']>> {
  return chrome.runtime.sendMessage(msg) as Promise<BgResponse<T['type']>>;
}

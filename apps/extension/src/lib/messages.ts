import type { VideoDetail } from '@yt/shared';
import type { ChatResult } from './chat-types';
import type { RunningState, StartResult, TranslationEvent } from './manager';
import type { TranslateJob, TranslateMode } from './translator';

/** Message từ content script YouTube gửi background. */
export type BgRequest =
  | { type: 'video:get'; videoId: string }
  | { type: 'translate:state' }
  | { type: 'translate:start'; mode: TranslateMode; job: TranslateJob }
  | { type: 'options:open' };

export type BgResponse<T extends BgRequest['type']> = T extends 'video:get'
  ? { ok: true; video: VideoDetail | null } | { ok: false; error: string }
  : T extends 'translate:state'
    ? { running: RunningState | null }
    : T extends 'translate:start'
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

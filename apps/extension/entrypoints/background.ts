import { defineBackground } from 'wxt/utils/define-background';
import { ApiClient } from '../src/lib/api';
import { toBase64 } from '../src/lib/base64';
import { runChatGPT } from '../src/lib/chatgpt-runner';
import { getConfig } from '../src/lib/config';
import { changeVoice, runDubbing } from '../src/lib/dubber';
import { TranslationManager, type RunningState, type TranslationEvent } from '../src/lib/manager';
import type { BgRequest, DubbingInfo } from '../src/lib/messages';
import { runTranslation } from '../src/lib/translator';
import { TtsClient } from '../src/lib/tts';

const KEEPALIVE = 'yt-vi-keepalive';
const STATE_KEY = 'runningTranslation';

async function api() {
  const c = await getConfig();
  return new ApiClient({ backendUrl: c.backendUrl, apiKey: c.apiKey });
}

async function tts() {
  const c = await getConfig();
  return new TtsClient({ url: c.ttsUrl, apiKey: c.apiKey });
}

/** Phần dùng chung của mọi lượt gọi ChatGPT. */
async function chatDeps() {
  const { chatTabMode } = await getConfig();
  return {
    chat: (prompt: string) => runChatGPT(prompt, chatTabMode),
    sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    log: (...a: unknown[]) => console.log('[yt-vi]', ...a),
  };
}

async function dubbingInfo(videoId: string): Promise<DubbingInfo> {
  const { voice } = await getConfig();
  const dubbing = await (await api()).getDubbing(videoId);
  // Chỉ hỏi service khi còn việc; service không chạy thì coi như không có gì đang xử lý.
  const status = dubbing && dubbing.status !== 'done' ? await (await tts()).status().catch(() => null) : null;
  const synthesizing = status?.running === videoId || !!status?.queue.includes(videoId);
  return { ok: true, dubbing, synthesizing, voice };
}

/** Phát sự kiện tới mọi tab YouTube. */
async function broadcast(ev: TranslationEvent) {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
  for (const t of tabs) if (t.id !== undefined) chrome.tabs.sendMessage(t.id, ev).catch(() => {});
}

export default defineBackground(() => {
  const manager = new TranslationManager({
    store: {
      get: async () => ((await chrome.storage.session.get(STATE_KEY))[STATE_KEY] as RunningState | undefined) ?? null,
      set: async (s) => {
        if (s) await chrome.storage.session.set({ [STATE_KEY]: s });
        else await chrome.storage.session.remove(STATE_KEY);
      },
    },
    keepAlive: {
      // Báo thức định kỳ đánh thức service worker trong lúc dịch.
      start: () => void chrome.alarms.create(KEEPALIVE, { periodInMinutes: 0.5 }),
      stop: () => void chrome.alarms.clear(KEEPALIVE),
    },
    emit: (ev) => void broadcast(ev),
    abandon: async (videoId, error, kind) => {
      const client = await api();
      return kind === 'dubbing' ? client.stopDubbing(videoId, error) : client.finish(videoId, { ok: false, error });
    },
    run: async (job, mode, onProgress) => {
      return runTranslation(job, mode, { api: await api(), onProgress, ...(await chatDeps()) });
    },
    runDubbing: async (job, onProgress) =>
      runDubbing(job, { api: await api(), tts: await tts(), onProgress, ...(await chatDeps()) }),
  });
  void manager.recover();

  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === KEEPALIVE) void chrome.storage.session.get(STATE_KEY);
  });

  /** Trả lời bất đồng bộ; lỗi thành `{ ok: false, error }`. */
  const reply = (send: (r: unknown) => void, run: () => Promise<unknown>) => {
    run().then(send, (e: Error) => send({ ok: false, error: e.message }));
    return true;
  };
  /** Đang tạo lời cho video này thì không được đổi giọng hay xóa. */
  const requireIdle = (videoId: string) => {
    if (manager.state?.kind === 'dubbing' && manager.state.videoId === videoId) {
      throw new Error('Đang tạo lời lồng tiếng cho video này. Hãy chờ xong rồi thử lại.');
    }
  };

  chrome.runtime.onMessage.addListener((msg: BgRequest, _sender, sendResponse) => {
    switch (msg?.type) {
      case 'video:get':
        api()
          .then((c) => c.getVideo(msg.videoId))
          .then((video) => sendResponse({ ok: true, video }))
          .catch((e: Error) => sendResponse({ ok: false, error: e.message }));
        return true;
      case 'translate:state':
        sendResponse({ running: manager.state });
        return false;
      case 'translate:start':
        sendResponse(manager.start(msg.job, msg.mode));
        return false;
      case 'dubbing:get':
        return reply(sendResponse, () => dubbingInfo(msg.videoId));
      case 'dubbing:start':
        return reply(sendResponse, async () => {
          const { voice } = await getConfig();
          if (msg.mode === 'continue') return manager.startDubbing({ videoId: msg.videoId, title: msg.title, voice });
          requireIdle(msg.videoId);
          await changeVoice(msg.videoId, voice, { api: await api(), tts: await tts() });
          return { ok: true };
        });
      case 'dubbing:delete':
        return reply(sendResponse, async () => {
          requireIdle(msg.videoId);
          await (await api()).deleteDubbing(msg.videoId);
          return { ok: true };
        });
      case 'dubbing:audio':
        return reply(sendResponse, async () => ({
          ok: true,
          base64: toBase64(await (await api()).getAudio(msg.videoId, msg.part)),
        }));
      case 'options:open':
        void chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        return false;
      default:
        return false;
    }
  });
});

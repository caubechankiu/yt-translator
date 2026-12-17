import { defineBackground } from 'wxt/utils/define-background';
import { ApiClient } from '../src/lib/api';
import { runChatGPT } from '../src/lib/chatgpt-runner';
import { getConfig } from '../src/lib/config';
import { TranslationManager, type RunningState, type TranslationEvent } from '../src/lib/manager';
import type { BgRequest } from '../src/lib/messages';
import { runTranslation } from '../src/lib/translator';

const KEEPALIVE = 'yt-vi-keepalive';
const STATE_KEY = 'runningTranslation';

async function api() {
  const c = await getConfig();
  return new ApiClient({ backendUrl: c.backendUrl, apiKey: c.apiKey });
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
    abandon: async (videoId, error) => (await api()).finish(videoId, { ok: false, error }),
    run: async (job, mode, onProgress) => {
      const client = await api();
      const { chatTabMode } = await getConfig();
      return runTranslation(job, mode, {
        api: client,
        chat: (prompt) => runChatGPT(prompt, chatTabMode),
        sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
        onProgress,
        log: (...a) => console.log('[yt-vi]', ...a),
      });
    },
  });
  void manager.recover();

  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === KEEPALIVE) void chrome.storage.session.get(STATE_KEY);
  });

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
      case 'options:open':
        void chrome.runtime.openOptionsPage();
        sendResponse({ ok: true });
        return false;
      default:
        return false;
    }
  });
});

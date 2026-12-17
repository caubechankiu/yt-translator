import type { ChatResult } from './chat-types';
import { CHATGPT_URL, TIMEOUTS } from './chatgpt-selectors';
import type { ChatTabMode } from './config';
import type { ChatRequest, ChatRunResponse } from './messages';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Chờ content script trên tab ChatGPT trả lời ping. */
async function waitReady(tabId: number, timeoutMs = 45_000): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await chrome.tabs.sendMessage(tabId, { type: 'chatgpt:ping' } satisfies ChatRequest);
      if (r?.ready) return true;
    } catch {
      /* content script chưa sẵn sàng */
    }
    await sleep(500);
  }
  return false;
}

/**
 * Mở một cuộc trò chuyện tạm thời mới trong tab riêng, gửi đúng một prompt,
 * nhận câu trả lời rồi đóng tab (kể cả khi lỗi).
 */
export async function runChatGPT(prompt: string, mode: ChatTabMode = 'background'): Promise<ChatResult> {
  let tabId: number | undefined;
  let windowId: number | undefined;
  let keepOpen = false;
  console.debug('[yt-vi] mở ChatGPT, chế độ', mode, ', prompt', prompt.length, 'ký tự');
  try {
    if (mode === 'debug') {
      const w = await chrome.windows.create({ url: CHATGPT_URL, focused: true, state: 'normal' });
      tabId = w?.tabs?.[0]?.id;
    } else if (mode === 'window') {
      const w = await chrome.windows.create({ url: CHATGPT_URL, focused: false, state: 'minimized' });
      windowId = w?.id;
      tabId = w?.tabs?.[0]?.id;
    } else {
      tabId = (await chrome.tabs.create({ url: CHATGPT_URL, active: false })).id;
    }
    if (tabId === undefined) return { ok: false, code: 'tab', message: 'Không mở được tab ChatGPT' };
    if (!(await waitReady(tabId))) {
      return { ok: false, code: 'tab', message: 'Tab ChatGPT không phản hồi (content script không sẵn sàng)' };
    }
    const timeout = sleep(TIMEOUTS.answer + TIMEOUTS.input + 30_000).then(
      (): ChatResult => ({ ok: false, code: 'timeout', message: 'Quá thời gian chờ tab ChatGPT' }),
    );
    const run = chrome.tabs
      .sendMessage(tabId, { type: 'chatgpt:run', prompt } satisfies ChatRequest)
      .then((r: ChatRunResponse | undefined): ChatResult => r ?? { ok: false, code: 'tab', message: 'Tab ChatGPT không trả kết quả' })
      .catch((e: unknown): ChatResult => ({ ok: false, code: 'tab', message: `Mất kết nối với tab ChatGPT: ${(e as Error).message}` }));
    const result = await Promise.race([run, timeout]);
    console.debug('[yt-vi] kết quả ChatGPT', result.ok ? `ok, ${result.text.length} ký tự` : result);
    // Chế độ debug: giữ tab khi lỗi để người dùng xem trang/DevTools.
    if (mode === 'debug' && !result.ok) keepOpen = true;
    return result;
  } catch (e) {
    return { ok: false, code: 'tab', message: `Lỗi khi mở ChatGPT: ${(e as Error).message}` };
  } finally {
    if (keepOpen) {
      console.warn('[yt-vi] Giữ tab ChatGPT để debug, tabId =', tabId);
    } else if (windowId !== undefined) await chrome.windows.remove(windowId).catch(() => {});
    else if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {});
  }
}

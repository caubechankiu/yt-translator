import { defineContentScript } from 'wxt/utils/define-content-script';
import { detectNeedsUser } from '../src/lib/chatgpt-detect';
import { SEL, TIMEOUTS } from '../src/lib/chatgpt-selectors';
import { NEEDS_USER_MESSAGE, type ChatResult, type NeedsUserReason } from '../src/lib/chat-types';
import type { ChatRequest } from '../src/lib/messages';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.debug('[yt-vi]', ...a);
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

/** Văn bản trên trang, đã loại nội dung các tin nhắn (để không nhận nhầm nội dung phụ đề). */
function pageTextOutsideMessages(): string {
  let text = document.body?.innerText ?? '';
  for (const m of document.querySelectorAll<HTMLElement>(SEL.anyMessage)) {
    const t = m.innerText;
    if (t) text = text.split(t).join(' ');
  }
  return text;
}

function needsUser(): NeedsUserReason | null {
  return detectNeedsUser({
    text: pageTextOutsideMessages(),
    title: document.title,
    hasLoginButton: !!$(SEL.loginButton),
    hasChallenge: !!$(SEL.challenge),
    hasInput: !!$(SEL.input),
  });
}

const needsUserResult = (reason: NeedsUserReason): ChatResult => ({
  ok: false,
  code: 'needs_user',
  reason,
  message: NEEDS_USER_MESSAGE[reason],
});

/** Chèn văn bản vào editor ProseMirror (không gán innerHTML). */
function insertPrompt(input: HTMLElement, text: string): boolean {
  input.focus();
  const sel = window.getSelection();
  sel?.selectAllChildren(input);
  if (document.execCommand('insertText', false, text) && input.innerText.trim().length > 0) return true;
  // Dự phòng: giả lập sự kiện paste.
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  return input.innerText.trim().length > 0;
}

/** In các phần tử có thể là ô nhập/nút gửi để sửa selector khi ChatGPT đổi giao diện. */
function dumpCandidates() {
  const desc = (e: Element) => ({
    tag: e.tagName.toLowerCase(),
    id: e.id,
    class: e.getAttribute('class'),
    testid: e.getAttribute('data-testid'),
    role: e.getAttribute('role'),
    aria: e.getAttribute('aria-label'),
    placeholder: e.getAttribute('placeholder') ?? e.getAttribute('data-placeholder'),
  });
  console.warn('[yt-vi] URL', location.href, 'title', document.title);
  console.warn('[yt-vi] ô nhập ứng viên', [...document.querySelectorAll('textarea, [contenteditable]')].map(desc));
  console.warn('[yt-vi] nút ứng viên', [...document.querySelectorAll('button[data-testid], button[aria-label]')].slice(0, 40).map(desc));
}

function pressEnter(input: HTMLElement) {
  input.focus();
  for (const type of ['keydown', 'keypress', 'keyup'] as const) {
    input.dispatchEvent(
      new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }),
    );
  }
}

/** Đã gửi khi xuất hiện thêm tin nhắn người dùng, có nút dừng, hoặc ô nhập được xóa trống. */
async function waitSent(input: HTMLElement, usersBefore: number, timeoutMs = 5_000): Promise<boolean> {
  for (const end = Date.now() + timeoutMs; Date.now() < end; await sleep(TIMEOUTS.poll)) {
    if (document.querySelectorAll(SEL.userMessage).length > usersBefore) return true;
    if ($(SEL.stopButton)) return true;
    const cur = $(SEL.input) ?? input;
    const text = cur instanceof HTMLTextAreaElement ? cur.value : cur.innerText;
    if (!text.trim()) return true;
  }
  return false;
}

/** In cấu trúc các tin nhắn trên trang để sửa selector câu trả lời. */
function dumpMessages() {
  const els = [...document.querySelectorAll('[data-message-author-role], [data-turn], [data-testid^="conversation-turn"], article')];
  console.warn(
    '[yt-vi] phần tử tin nhắn ứng viên',
    els.slice(-8).map((e) => ({
      tag: e.tagName.toLowerCase(),
      role: e.getAttribute('data-message-author-role'),
      turn: e.getAttribute('data-turn'),
      testid: e.getAttribute('data-testid'),
      class: e.getAttribute('class')?.slice(0, 80),
      text: (e as HTMLElement).innerText.slice(0, 80),
      el: e,
    })),
  );
  console.warn('[yt-vi] nút dừng ứng viên', [...document.querySelectorAll('form button[aria-label], button[data-testid]')].map((b) => [b.getAttribute('data-testid'), b.getAttribute('aria-label')]));
}

function lastAssistant(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(SEL.assistantMessage);
  return all.length ? all[all.length - 1]! : null;
}

/** Đọc khối code cuối của câu trả lời; không có khối code thì đọc toàn bộ câu trả lời. */
function readAnswer(msg: HTMLElement): string {
  if (msg.matches(SEL.codeBlock)) return msg.innerText;
  const codes = msg.querySelectorAll<HTMLElement>(SEL.codeBlock);
  if (codes.length) return codes[codes.length - 1]!.innerText;
  const pres = msg.querySelectorAll<HTMLElement>(SEL.preBlock);
  if (pres.length) return pres[pres.length - 1]!.innerText;
  return msg.innerText;
}

async function run(prompt: string): Promise<ChatResult> {
  // 1. Chờ ô nhập (hoặc trạng thái cần người dùng xử lý).
  let input: HTMLElement | null = null;
  for (const end = Date.now() + TIMEOUTS.input; Date.now() < end; await sleep(TIMEOUTS.poll)) {
    const nu = needsUser();
    if (nu) return needsUserResult(nu);
    input = $(SEL.input);
    if (input) break;
  }
  log('1. ô nhập:', input);
  if (!input) dumpCandidates();
  if (!input) return { ok: false, code: 'selector', message: `Không tìm thấy ô nhập ChatGPT (${SEL.input})` };

  // 2. Chèn prompt.
  if (!insertPrompt(input, prompt)) {
    return { ok: false, code: 'selector', message: 'Không chèn được prompt vào ô nhập ChatGPT' };
  }
  const before = document.querySelectorAll(SEL.assistantMessage).length;
  const codesBefore = document.querySelectorAll(SEL.codeBlock).length;
  log('2. đã chèn prompt,', prompt.length, 'ký tự; số câu trả lời trước đó:', before, '; số khối code trước đó:', codesBefore);

  /**
   * Phần tử câu trả lời mới: ưu tiên tin nhắn assistant; nếu selector tin nhắn không khớp
   * (ChatGPT đổi giao diện) thì dùng khối code mới xuất hiện sau khi gửi.
   */
  const findAnswer = (): HTMLElement | null => {
    const all = document.querySelectorAll<HTMLElement>(SEL.assistantMessage);
    if (all.length > before) return all[all.length - 1]!;
    const codes = document.querySelectorAll<HTMLElement>(SEL.codeBlock);
    return codes.length > codesBefore ? codes[codes.length - 1]! : null;
  };

  // 3. Bấm gửi; không thấy nút thì nhấn Enter trong ô nhập.
  const usersBefore = document.querySelectorAll(SEL.userMessage).length;
  let send: HTMLButtonElement | null = null;
  for (const end = Date.now() + TIMEOUTS.sendButton; Date.now() < end; await sleep(TIMEOUTS.poll)) {
    send = $<HTMLButtonElement>(SEL.sendButton);
    if (send && !send.disabled) break;
  }
  log('3. nút gửi:', send, 'disabled =', send?.disabled);
  if (send && !send.disabled) send.click();
  else pressEnter(input);
  if (!(await waitSent(input, usersBefore))) {
    log('3b. chưa gửi được, thử nhấn Enter');
    pressEnter(input);
    if (!(await waitSent(input, usersBefore))) {
      dumpCandidates();
      return { ok: false, code: 'selector', message: `Không gửi được prompt (không tìm thấy nút gửi: ${SEL.sendButton})` };
    }
  }
  log('3c. đã gửi');
  const sentAt = Date.now();

  // 4. Chờ trả lời xong: không còn nút dừng VÀ nội dung không đổi trong 2 giây.
  let lastText = '';
  let stableSince = 0;
  let lastLog = 0;
  while (Date.now() - sentAt < TIMEOUTS.answer) {
    await sleep(TIMEOUTS.poll);
    if (Date.now() - lastLog > 5_000) {
      lastLog = Date.now();
      const n = document.querySelectorAll(SEL.assistantMessage).length;
      const c = document.querySelectorAll(SEL.codeBlock).length;
      log('4. đang chờ:', Math.round((Date.now() - sentAt) / 1000), 's; câu trả lời', n, '(trước', before + '); khối code', c,
        '(trước', codesBefore + '); đang stream =', !!$(SEL.stopButton), '; độ dài', lastText.length);
      if (!findAnswer() && Date.now() - sentAt > 15_000) dumpMessages();
    }
    const nu = needsUser();
    if (nu) return needsUserResult(nu);
    const msg = findAnswer();
    if (!msg) {
      if (Date.now() - sentAt > TIMEOUTS.firstToken) {
        dumpMessages();
        return { ok: false, code: 'timeout', message: 'ChatGPT không bắt đầu trả lời' };
      }
      continue;
    }
    const text = msg.innerText;
    const streaming = !!$(SEL.stopButton);
    if (text !== lastText || streaming) {
      lastText = text;
      stableSince = Date.now();
      continue;
    }
    if (text.trim() && Date.now() - stableSince >= TIMEOUTS.stable) {
      const answer = readAnswer(msg).trim();
      log('4. trả lời xong sau', Date.now() - sentAt, 'ms:', msg);
      return answer ? { ok: true, text: answer } : { ok: false, code: 'empty', message: 'Câu trả lời rỗng' };
    }
  }
  return { ok: false, code: 'timeout', message: `ChatGPT trả lời quá ${TIMEOUTS.answer / 1000} giây` };
}

export default defineContentScript({
  matches: ['https://chatgpt.com/*'],
  runAt: 'document_idle',
  main() {
    let busy = false;
    chrome.runtime.onMessage.addListener((msg: ChatRequest, _sender, sendResponse) => {
      if (msg?.type === 'chatgpt:ping') {
        sendResponse({ ready: true });
        return false;
      }
      if (msg?.type === 'chatgpt:run') {
        if (busy) {
          sendResponse({ ok: false, code: 'tab', message: 'Tab ChatGPT đang bận' } satisfies ChatResult);
          return false;
        }
        busy = true;
        run(msg.prompt)
          .catch((e: Error): ChatResult => ({ ok: false, code: 'selector', message: `Lỗi khi thao tác ChatGPT: ${e.message}` }))
          .then((r) => {
            busy = false;
            // Ghi lại để tiện debug lastAssistant() khi ChatGPT đổi giao diện.
            if (!r.ok) console.warn('[yt-vi]', r, lastAssistant());
            sendResponse(r);
          });
        return true;
      }
      return false;
    });
  },
});

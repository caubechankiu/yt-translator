import type { DubUiState } from './dub-ui';
import type { UiState } from './ui-state';

const CSS = `
:host { all: initial; }
.bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  margin: 8px 0; font-family: Roboto, Arial, sans-serif; font-size: 14px;
  color: var(--yt-spec-text-primary, #0f0f0f);
}
button {
  font: inherit; font-weight: 500; border: 0; border-radius: 18px; padding: 7px 14px; cursor: pointer;
  background: var(--yt-spec-badge-chip-background, rgba(0,0,0,.05)); color: inherit;
}
button.primary { background: #c00; color: #fff; }
button:disabled { opacity: .6; cursor: default; }
.note { opacity: .75; }
.err { color: #d93025; }
.hidden { display: none; }
`;

export interface ControlsHandlers {
  onAction(action: 'translate' | 'retranslate'): void;
  onToggleOverlay(): void;
  onOpenOptions(): void;
  onDubStart(mode: 'continue' | 'revoice'): void;
  onDubToggle(): void;
  onDubDelete(): void;
}

/** Thanh điều khiển (Shadow DOM) đặt dưới tiêu đề video. */
export class Controls {
  private host: HTMLDivElement;
  private actionBtn: HTMLButtonElement;
  private toggleBtn: HTMLButtonElement;
  private optsBtn: HTMLButtonElement;
  private note: HTMLSpanElement;
  private err: HTMLSpanElement;
  private dub: Record<'bar' | 'start' | 'toggle' | 'revoice' | 'delete' | 'note' | 'err', HTMLElement>;
  private action: 'translate' | 'retranslate' | null = null;

  constructor(h: ControlsHandlers) {
    this.host = document.createElement('div');
    this.host.id = 'yt-vi-controls';
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>
      <div class="bar">
        <button class="primary action"></button>
        <button class="toggle hidden"></button>
        <span class="note"></span>
        <span class="err"></span>
        <button class="opts hidden">Cấu hình</button>
      </div>
      <div class="bar dub hidden">
        <button class="primary dub-start"></button>
        <button class="dub-toggle"></button>
        <span class="note dub-note"></span>
        <button class="dub-revoice"></button>
        <button class="dub-delete">Xóa lồng tiếng</button>
        <span class="err dub-err"></span>
      </div>`;
    this.actionBtn = root.querySelector('.action')!;
    this.toggleBtn = root.querySelector('.toggle')!;
    this.optsBtn = root.querySelector('.opts')!;
    this.note = root.querySelector('.note')!;
    this.err = root.querySelector('.err')!;
    const el = (c: string) => root.querySelector<HTMLElement>(c)!;
    this.dub = {
      bar: el('.dub'), start: el('.dub-start'), toggle: el('.dub-toggle'), revoice: el('.dub-revoice'),
      delete: el('.dub-delete'), note: el('.dub-note'), err: el('.dub-err'),
    };
    this.dub.start.addEventListener('click', () => h.onDubStart('continue'));
    this.dub.revoice.addEventListener('click', () => h.onDubStart('revoice'));
    this.dub.toggle.addEventListener('click', () => h.onDubToggle());
    this.dub.delete.addEventListener('click', () => h.onDubDelete());
    this.actionBtn.addEventListener('click', () => this.action && h.onAction(this.action));
    this.toggleBtn.addEventListener('click', () => h.onToggleOverlay());
    this.optsBtn.addEventListener('click', () => h.onOpenOptions());
  }

  /** Gắn vào trang (dưới tiêu đề video). Trả false nếu chưa tìm thấy chỗ gắn. */
  mount(): boolean {
    if (this.host.isConnected) return true;
    const anchor =
      document.querySelector('ytd-watch-metadata #title') ?? document.querySelector('#above-the-fold #title');
    if (!anchor?.parentElement) return false;
    anchor.insertAdjacentElement('afterend', this.host);
    return true;
  }

  unmount() {
    this.host.remove();
  }

  render(s: UiState, overlay: { hasCues: boolean; enabled: boolean }) {
    const show = (el: HTMLElement, on: boolean) => el.classList.toggle('hidden', !on);
    this.action = null;
    this.note.textContent = '';
    this.err.textContent = '';
    this.actionBtn.disabled = false;
    show(this.actionBtn, true);
    show(this.optsBtn, false);
    switch (s.kind) {
      case 'loading':
        this.actionBtn.textContent = 'Phụ đề VI…';
        this.actionBtn.disabled = true;
        break;
      case 'skip':
        show(this.actionBtn, false);
        this.note.textContent = s.message;
        break;
      case 'action':
        this.action = s.action;
        this.actionBtn.textContent = s.action === 'translate' ? 'Dịch' : 'Dịch lại';
        this.note.textContent = s.note ?? '';
        this.err.textContent = s.error ? `Lỗi: ${s.error}` : '';
        break;
      case 'running':
        this.actionBtn.textContent = s.total > 0 ? `Đang dịch ${s.done}/${s.total}` : 'Đang chuẩn bị…';
        this.actionBtn.disabled = true;
        this.note.textContent = s.note ?? '';
        break;
      case 'error':
        show(this.actionBtn, false);
        this.err.textContent = `Lỗi: ${s.message}`;
        break;
    }
    const errText = this.err.textContent ?? '';
    show(this.optsBtn, /API key|cấu hình|backend/i.test(errText));
    show(this.toggleBtn, overlay.hasCues);
    this.toggleBtn.textContent = overlay.enabled ? 'Tắt phụ đề VI' : 'Bật phụ đề VI';
  }

  /** Thanh lồng tiếng. `busy`: đang chờ trả lời cho thao tác vừa bấm. */
  renderDub(s: DubUiState | null, play: { enabled: boolean; blocked: boolean }, busy: boolean) {
    const { bar, start, toggle, revoice, note, err } = this.dub;
    const show = (el: HTMLElement, on: boolean) => el.classList.toggle('hidden', !on);
    show(bar, s !== null);
    if (!s) return;
    show(start, s.start !== null);
    start.textContent = s.start === 'resume' ? 'Làm tiếp lồng tiếng' : 'Lồng tiếng';
    show(toggle, s.canToggle);
    toggle.textContent = play.blocked ? 'Bấm để bật lồng tiếng' : play.enabled ? 'Tắt lồng tiếng' : 'Bật lồng tiếng';
    show(revoice, s.revoice !== null);
    revoice.textContent = `Tạo lại bằng giọng ${s.revoice ?? ''}`;
    show(this.dub.delete, s.canDelete);
    note.textContent = s.progress ?? '';
    err.textContent = s.error ? `Lỗi: ${s.error}` : '';
    for (const b of [start, revoice, this.dub.delete] as HTMLButtonElement[]) b.disabled = busy;
  }
}

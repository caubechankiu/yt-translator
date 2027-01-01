import { findCue, sortCues, type Cue } from '@yt/shared';

const CSS = `
:host { all: initial; }
.wrap {
  position: absolute; left: 0; right: 0; bottom: 11%;
  display: flex; justify-content: center; pointer-events: none;
  z-index: 60; padding: 0 5%;
  transition: bottom .2s ease;
}
/* Thanh điều khiển của YouTube đã ẩn: hạ phụ đề sát lề dưới như phụ đề gốc. */
.wrap.low { bottom: 2.5%; }
.text {
  display: none; max-width: 90%;
  font-family: "YouTube Noto", Roboto, Arial, sans-serif; font-weight: 500;
  line-height: 1.35; text-align: center; white-space: pre-wrap; color: #fff;
  background: rgba(8, 8, 8, 0.75); border-radius: 4px; padding: 0.15em 0.45em;
  text-shadow: 0 0 2px rgba(0,0,0,.6);
}
.text.on { display: inline-block; }
`;

/** Overlay phụ đề tiếng Việt gắn vào #movie_player (nằm trong player nên vẫn hiện khi toàn màn hình). */
export class Overlay {
  private host: HTMLDivElement | null = null;
  private textEl: HTMLDivElement | null = null;
  private wrapEl: HTMLDivElement | null = null;
  private player: HTMLElement | null = null;
  private cues: Cue[] = [];
  private enabled = true;
  /** Chữ đang hiện; `null` buộc vẽ lại. */
  private lastText: string | null = null;
  /** Trả về câu lồng tiếng cần hiện thay phụ đề thường, hoặc `null` khi lồng tiếng không hoạt động. */
  dubDisplay: () => { cue: Cue | null } | null = () => null;
  private raf = 0;
  private ro: ResizeObserver | null = null;

  attach(player: HTMLElement) {
    if (this.player === player && this.host?.isConnected) return;
    this.detach();
    this.player = player;
    this.host = document.createElement('div');
    this.host.id = 'yt-vi-overlay';
    Object.assign(this.host.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '60' });
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="wrap"><div class="text"></div></div>`;
    this.textEl = root.querySelector('.text');
    this.wrapEl = root.querySelector('.wrap');
    player.appendChild(this.host);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(player);
    this.resize();
    this.lastText = null;
    this.loop();
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.host?.remove();
    this.host = this.textEl = this.wrapEl = this.player = null;
    this.ro = null;
  }

  setCues(cues: Cue[]) {
    this.cues = sortCues(cues);
    this.lastText = null;
  }

  /** Gộp thêm cues của chunk vừa lưu. */
  addCues(cues: Cue[]) {
    this.setCues([...this.cues, ...cues]);
  }

  get cueCount() {
    return this.cues.length;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.lastText = null;
  }

  private resize() {
    if (!this.player || !this.host) return;
    const h = this.player.clientHeight || 360;
    this.host.style.fontSize = `${Math.max(12, Math.min(36, h * 0.034))}px`;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.player || !this.textEl) return;
    // Player có thể bị YouTube dựng lại: gắn lại host nếu bị gỡ.
    if (!this.host!.isConnected) this.player.appendChild(this.host!);
    const video = this.player.querySelector<HTMLVideoElement>('video');
    // Khi đang chiếu quảng cáo, currentTime là của video quảng cáo: không hiện phụ đề.
    const ad = this.player.classList.contains('ad-showing');
    // YouTube gắn class ytp-autohide lên player khi thanh điều khiển ẩn.
    this.wrapEl?.classList.toggle('low', this.player.classList.contains('ytp-autohide'));
    let cue: Cue | null = null;
    if (this.enabled && video && !ad) {
      const dub = this.dubDisplay();
      cue = dub ? dub.cue : findCue(this.cues, video.currentTime * 1000);
    }
    const text = cue?.text ?? '';
    if (text === this.lastText) return;
    this.lastText = text;
    this.textEl.textContent = text;
    this.textEl.classList.toggle('on', text !== '');
  };
}

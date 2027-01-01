import { OriginalVolume, decideDubSync } from './dub-sync';
import type { DubPartInfo } from './dub-types';
import type { Cue } from './types';

/** Phần nối với player của video (thẻ `<video>` trên YouTube hoặc IFrame Player trong PWA). */
export interface DubVideoPort {
  timeMs(): number;
  /** Player cho là đang phát. Việc đứng hình do chờ dữ liệu được phát hiện thêm theo thời gian. */
  playing(): boolean;
  rate(): number;
  /** Âm lượng 0..1. */
  getVolume(): number;
  setVolume(v: number): void;
  /** Đang chiếu quảng cáo: không phát lồng tiếng, không đổi âm lượng. */
  suspended?(): boolean;
}

/** Phần dùng đến của `HTMLAudioElement`. */
export type DubAudio = Pick<HTMLAudioElement, 'currentTime' | 'playbackRate' | 'preservesPitch' | 'paused' | 'play' | 'pause'>;

export interface DubPlayerDeps {
  video: DubVideoPort;
  loadAudio(part: DubPartInfo): Promise<Blob>;
  createAudio(blob: Blob): DubAudio;
  /** Giải phóng audio không còn dùng (thu hồi Blob URL). */
  releaseAudio(audio: DubAudio): void;
  /** Gọi khi trình duyệt chặn hoặc cho phát trở lại. */
  onBlockedChange?(blocked: boolean): void;
  now?(): number;
  /** Sai số khi đọc lại âm lượng, xem `OriginalVolume`. */
  volumeTolerance?: number;
  log?(...args: unknown[]): void;
}

/** Thời gian video đứng yên quá mức này thì coi là đang chờ dữ liệu. */
const STALL_MS = 400;
const RETRY_LOAD_MS = 10_000;

interface Slot {
  key: string;
  audio: DubAudio | null;
  /** Lúc tải lỗi, để thử lại sau. */
  failedAt: number | null;
}

/** Phát lồng tiếng bám theo video. Nơi dùng gọi `tick()` đều đặn (khoảng 50–150 ms). */
export class DubPlayer {
  private parts: DubPartInfo[] = [];
  private on = false;
  private isBlocked = false;
  private slots = new Map<number, Slot>();
  private volume: OriginalVolume | null = null;
  private shown: { cue: Cue | null } | null = null;
  private lastTime = { ms: -1, at: 0 };

  constructor(private readonly deps: DubPlayerDeps) {}

  get enabled(): boolean {
    return this.on;
  }

  get blocked(): boolean {
    return this.isBlocked;
  }

  /** Câu lồng tiếng cần hiện thay phụ đề thường; `null` nghĩa là hiện phụ đề thường. */
  get display(): { cue: Cue | null } | null {
    return this.shown;
  }

  /** Cập nhật danh sách phần. Phần đổi phiên bản hoặc mất audio thì bỏ audio đã tải. */
  setParts(parts: readonly DubPartInfo[]): void {
    this.parts = parts.filter((p) => p.has_audio);
    for (const [index, slot] of this.slots) {
      if (!this.parts.some((p) => p.part_index === index && this.key(p) === slot.key)) this.release(index);
    }
  }

  /** Bật hoặc tắt. Gọi lại với `true` trong thao tác của người dùng để thử phát khi đã bị chặn. */
  setEnabled(on: boolean): void {
    this.on = on;
    this.setBlocked(false);
    if (on) this.tick();
    else this.stop();
  }

  /** Dừng, trả lại tiếng gốc và quên mọi phần: dùng khi chuyển video hoặc rời trang. */
  reset(): void {
    this.stop();
    this.parts = [];
    for (const index of [...this.slots.keys()]) this.release(index);
    this.setBlocked(false);
    this.lastTime = { ms: -1, at: 0 };
  }

  tick(): void {
    if (!this.on || this.isBlocked || this.parts.length === 0 || this.deps.video.suspended?.()) {
      this.stop();
      return;
    }
    const { video } = this.deps;
    const video_ms = video.timeMs();
    const playing = this.isMoving(video_ms) && video.playing();
    const at = { video_ms, playing, rate: video.rate(), parts: this.parts };
    const wanted = decideDubSync({ ...at, audio: null });
    for (const index of [...this.slots.keys()]) {
      if (index !== wanted.part_index && index !== wanted.preload) this.release(index);
    }
    if (wanted.preload !== null) this.load(wanted.preload);
    const index = wanted.part_index;
    const audio = index === null ? null : this.load(index);
    if (index === null || !audio) {
      // Chưa có hoặc chưa tải xong audio của đoạn này: giữ tiếng gốc và phụ đề thường.
      this.stop();
      return;
    }
    const d = decideDubSync({ ...at, audio: { part_index: index, position_ms: audio.currentTime * 1000 } });
    this.pauseAll(audio);
    if (audio.playbackRate !== d.rate) audio.playbackRate = d.rate;
    if (d.seek) audio.currentTime = d.position_ms / 1000;
    if (d.play && audio.paused) this.play(audio);
    else if (!d.play && !audio.paused) audio.pause();
    this.volume ??= new OriginalVolume(video.getVolume(), this.deps.volumeTolerance);
    this.applyVolume(d.gain);
    this.shown = { cue: d.cue };
  }

  private key = (p: DubPartInfo) => `${p.part_index}:${p.script_rev}`;
  private now = () => (this.deps.now ?? Date.now)();

  /** Sau khi tua, player có thể báo đang phát trong khi hình còn đứng yên chờ dữ liệu. */
  private isMoving(ms: number): boolean {
    const now = this.now();
    if (ms !== this.lastTime.ms) this.lastTime = { ms, at: now };
    return now - this.lastTime.at < STALL_MS;
  }

  private load(index: number): DubAudio | null {
    const part = this.parts.find((p) => p.part_index === index)!;
    const old = this.slots.get(index);
    if (old && (old.failedAt === null || this.now() - old.failedAt < RETRY_LOAD_MS)) return old.audio;
    const slot: Slot = { key: this.key(part), audio: null, failedAt: null };
    this.slots.set(index, slot);
    this.deps
      .loadAudio(part)
      .then((blob) => {
        if (this.slots.get(index) !== slot) return;
        slot.audio = this.deps.createAudio(blob);
        slot.audio.preservesPitch = true;
      })
      .catch((e: unknown) => {
        slot.failedAt = this.now();
        this.deps.log?.(`không tải được audio phần ${index + 1}`, e);
      });
    return null;
  }

  private play(audio: DubAudio): void {
    audio.play().catch((e: unknown) => {
      // pause() ngay sau play() cũng làm play() thất bại (AbortError), không phải bị chặn.
      if ((e as Error)?.name !== 'NotAllowedError' || !this.on) return;
      this.setBlocked(true);
      this.stop();
    });
  }

  private setBlocked(b: boolean): void {
    if (this.isBlocked === b) return;
    this.isBlocked = b;
    this.deps.onBlockedChange?.(b);
  }

  private applyVolume(gain: number): void {
    const current = this.deps.video.getVolume();
    const next = this.volume!.next(current, gain);
    if (Math.abs(next - current) > 0.001) this.deps.video.setVolume(next);
  }

  /** Dừng giọng Việt và trả tiếng gốc về mức người dùng đặt. */
  private stop(): void {
    this.pauseAll();
    this.shown = null;
    if (!this.volume) return;
    this.applyVolume(1);
    this.volume = null;
  }

  private pauseAll(except?: DubAudio): void {
    for (const { audio } of this.slots.values()) if (audio && audio !== except && !audio.paused) audio.pause();
  }

  private release(index: number): void {
    const audio = this.slots.get(index)?.audio;
    this.slots.delete(index);
    if (!audio) return;
    if (!audio.paused) audio.pause();
    this.deps.releaseAudio(audio);
  }
}

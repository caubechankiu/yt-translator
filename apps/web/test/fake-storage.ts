import type { AudioStorage } from '@/lib/storage';

/** Kho file trong bộ nhớ. */
export class FakeStorage implements AudioStorage {
  files = new Map<string, Uint8Array<ArrayBuffer>>();
  /** Chạy ngay sau khi lưu file, để giả lập thay đổi xen giữa. */
  afterPut: (() => Promise<unknown>) | null = null;
  failing = false;

  async put(path: string, data: Uint8Array) {
    this.files.set(path, new Uint8Array(data));
    await this.afterPut?.();
  }
  async get(path: string) {
    return this.files.get(path) ?? null;
  }
  async remove(paths: string[]) {
    if (this.failing) throw new Error('storage hỏng');
    for (const p of paths) this.files.delete(p);
  }
  async removePrefix(prefix: string) {
    await this.remove([...this.files.keys()].filter((k) => k.startsWith(`${prefix}/`)));
  }
}

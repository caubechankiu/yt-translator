/** Loại phụ đề nguồn: do người làm hoặc tự động (ASR). */
export type SourceKind = 'manual' | 'asr';

/** Trạng thái dịch của một video trên backend. */
export type VideoStatus = 'translating' | 'partial' | 'done';

/** Một dòng phụ đề tiếng Anh, đánh số toàn cục 1..N. */
export interface SourceLine {
  n: number;
  start_ms: number;
  end_ms: number;
  text: string;
}

/** Một dòng phụ đề tiếng Việt. */
export interface Cue {
  start_ms: number;
  end_ms: number;
  text: string;
}

/** Dòng phụ đề tiếng Việt kèm khoảng dòng nguồn [from..to] sinh ra nó. */
export interface TranslatedCue extends Cue {
  from: number;
  to: number;
}

/** Track phụ đề lấy từ `captionTracks` trong player response của YouTube. */
export interface CaptionTrack {
  languageCode: string;
  /** `"asr"` với phụ đề tự động, không có với phụ đề do người làm. */
  kind?: string;
  baseUrl: string;
  vssId?: string;
  name?: string;
}

/** Một mục ngữ cảnh (đã dịch) dùng cho prompt của chunk kế tiếp. */
export interface ContextEntry {
  from: number;
  to: number;
  en: string;
  vi: string;
}

// ---------- Payload API ----------

/** PUT /api/videos/:id */
export interface InitVideoRequest {
  title: string;
  channel: string | null;
  source_kind: SourceKind;
  source_hash: string;
  total_chunks: number;
}

/** PUT /api/videos/:id/chunks/:index */
export interface PutChunkRequest {
  src_from: number;
  src_to: number;
  source_lines: SourceLine[];
  cues: TranslatedCue[];
}

export interface PutChunkResponse {
  status: VideoStatus;
  chunk_count: number;
}

/** POST /api/videos/:id/finish */
export interface FinishRequest {
  ok: boolean;
  error?: string;
}

export interface FinishResponse {
  status: VideoStatus;
}

export interface VideoSummary {
  video_id: string;
  title: string;
  channel: string | null;
  status: VideoStatus;
  updated_at: string;
}

/** GET /api/videos */
export interface ListVideosResponse {
  videos: VideoSummary[];
}

/** GET /api/videos/:id */
export interface VideoDetail extends VideoSummary {
  source_kind: SourceKind;
  source_hash: string;
  total_chunks: number;
  last_error: string | null;
  chunk_indexes: number[];
  /** Cues gộp từ các chunk đã lưu, theo chunk rồi theo thời gian. */
  cues: Cue[];
  /** Ngữ cảnh cuối của mỗi chunk đã lưu, khóa là chunk_index. */
  contexts: Record<string, ContextEntry[]>;
}

export interface ApiErrorBody {
  error: string;
}

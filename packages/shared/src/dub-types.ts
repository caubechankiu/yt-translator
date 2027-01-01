import type { Cue, SourceLine } from './types';

/** Trạng thái lồng tiếng của một video. */
export type DubbingStatus = 'processing' | 'partial' | 'done';

/** Một từ của lời gốc. Mốc thời gian được nội suy theo vị trí ký tự trong dòng. */
export interface SourceWord {
  text: string;
  start_ms: number;
  end_ms: number;
  /** Vị trí (từ 0) của dòng chứa từ này trong danh sách dòng nguồn. */
  line: number;
}

/** Một phần theo kế hoạch: các từ `[word_from, word_to)`. Chỉ phụ thuộc lời gốc. */
export interface DubPartPlan {
  index: number;
  word_from: number;
  word_to: number;
  /** `gap`: cắt tại khoảng lặng nên câu cuối có thể còn dở và phải chuyển sang phần sau. */
  cut: 'sentence' | 'gap' | 'end';
}

// ---------- Payload API ----------

/** GET /api/videos/:id/source */
export interface VideoSourceResponse {
  title: string;
  source_hash: string;
  lines: SourceLine[];
}

/** PUT /api/videos/:id/dubbing */
export interface InitDubbingRequest {
  source_hash: string;
  total_parts: number;
  voice: string;
}

/** PUT /api/videos/:id/dubbing/parts/:i/sentences */
export interface PutSentencesRequest {
  word_from: number;
  word_to: number;
  start_ms: number;
  end_ms: number;
  sentences: Cue[];
}

/** PUT /api/videos/:id/dubbing/parts/:i/script */
export interface PutScriptRequest {
  script: Cue[];
}

/** GET /api/videos/:id/dubbing/parts/:i/script */
export interface DubPartScript {
  start_ms: number;
  end_ms: number;
  voice: string;
  sentences: Cue[];
  script: Cue[] | null;
  script_rev: string | null;
}

export interface DubPartInfo {
  part_index: number;
  word_from: number;
  word_to: number;
  start_ms: number;
  end_ms: number;
  has_script: boolean;
  has_audio: boolean;
  script_rev: string | null;
  /** Câu tiếng Việt theo mốc thực tế của audio; rỗng khi chưa có audio. */
  cues: Cue[];
}

/** GET /api/videos/:id/dubbing */
export interface DubbingDetail {
  video_id: string;
  source_hash: string;
  total_parts: number;
  voice: string;
  status: DubbingStatus;
  last_error: string | null;
  /** Các phần đã lưu ít nhất kết quả ghép câu, theo thứ tự tăng dần. */
  parts: DubPartInfo[];
}

export interface DubbingStatusResponse {
  status: DubbingStatus;
}

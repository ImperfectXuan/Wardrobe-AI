/** B 线图片上传与 AI 识别的模块内契约类型（与 docs/sdd/api/wardrobe-entry.md 对齐） */

export type UploadStatus = "uploading" | "ready" | "attached" | "deleting";

export type SupportedImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface UploadRecord {
  id: string;
  userId: string;
  objectKey: string;
  mediaType: SupportedImageMediaType;
  byteSize: number;
  status: UploadStatus;
  expiresAt: string | null;
  clothingId: string | null;
  createdAt: string;
}

export interface UploadResult {
  uploadId: string;
  previewUrl: string;
}

export interface ImageUploadProps {
  /** 上传成功后回调；表单应记录 uploadId 并启用保存 */
  onUploaded: (result: UploadResult) => void;
  /** 开始上传新图或清空时回调；表单应清空 uploadId 并暂时禁用保存 */
  onReset?: () => void;
  /** 上传失败时回调 */
  onError?: (message: string) => void;
  disabled?: boolean;
  /** 受控预览地址（已上传后的私有读取路径） */
  previewUrl?: string | null;
  className?: string;
}

export interface AiSuggestions {
  categoryId: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
  material: string | null;
}

export interface AiSuggestPayload {
  uploadId: string;
  suggestions: AiSuggestions;
}

export type AiRecognitionStatus =
  | "idle"
  | "loading"
  | "success"
  | "error"
  | "skipped"
  | "stale";

export interface AiRecognitionProps {
  /** 当前表单绑定的上传 ID；null 时禁用识别 */
  uploadId: string | null;
  /** 建议回传；表单只接收与当前 uploadId 匹配的结果 */
  onSuggest: (payload: AiSuggestPayload) => void;
  /** 状态变化（加载/成功/失败/跳过），便于表单提示 */
  onStatusChange?: (status: AiRecognitionStatus, message?: string) => void;
  disabled?: boolean;
  className?: string;
}

export interface RecognizeRequest {
  uploadId: string;
}

export interface RecognizeResponse {
  categoryId: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
  material: string | null;
}

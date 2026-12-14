import type { CreateClothingInput } from "./entries";

// 与 API 的 UUID 标识一致；只用于判断成功响应里的记录 ID 是否可用。
const RECORD_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * C1：新建保存请求的身份在提交时冻结。
 * 表单编辑、换图或改标签都不会改变已冻结的请求体，重试必须复用同一份内容与 requestId。
 */

export interface ClothingFormSnapshot {
  name: string;
  categoryId: string;
  brand: string;
  color: string;
  style: string;
  season: string;
  notes: string;
  tagIds: string[];
  uploadId: string;
}

export function buildCreateRequest(
  snapshot: ClothingFormSnapshot,
  requestId: string
): CreateClothingInput {
  return {
    name: snapshot.name.trim(),
    categoryId: snapshot.categoryId,
    uploadId: snapshot.uploadId,
    requestId,
    brand: snapshot.brand.trim() || null,
    color: snapshot.color.trim() || null,
    style: snapshot.style.trim() || null,
    season: snapshot.season.trim() || null,
    notes: snapshot.notes.trim() || null,
    tagIds: [...snapshot.tagIds],
  };
}

export type CreateOutcome = "saved" | "rejected" | "unknown";

/**
 * 来自创建接口业务写入路径、且确定未写入记录的拒绝。
 * 401（会话失效）、代理/网关错误、无法解析的响应都不在此列——它们可能发生在
 * 回查 requestId 之前，必须保留“结果未知”状态，认证恢复后用原键原内容重试。
 */
const CONFIRMABLE_REJECTION_CODES = new Set([
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "REQUEST_ID_CONFLICT",
  "UPLOAD_ALREADY_USED",
]);

export interface CreateResponseSignals {
  ok: boolean;
  status: number;
  /** 成功响应里的记录 ID；缺失或不是 UUID 时说明响应不完整。 */
  recordId?: string | null;
  /** 失败响应里的业务错误码。 */
  errorCode?: string | null;
}

export function classifyCreateResponse(signals: CreateResponseSignals): CreateOutcome {
  if (signals.ok) {
    // 成功状态但响应体丢失/缺 ID 时，不能假定已写入，进入回查确认流程。
    return signals.recordId && RECORD_ID_PATTERN.test(signals.recordId)
      ? "saved"
      : "unknown";
  }
  if (signals.status >= 500) return "unknown";
  if (!signals.errorCode || !CONFIRMABLE_REJECTION_CODES.has(signals.errorCode)) {
    return "unknown";
  }
  return "rejected";
}

import type { CreateClothingInput } from "./entries";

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

/**
 * 只有 5xx 才视为“结果未知”。4xx 是服务端明确拒绝，未写入记录，可修正后用新标识重提；
 * 网络异常由调用方按同一规则处理。
 */
export function isUnknownSaveStatus(status: number): boolean {
  return status >= 500;
}

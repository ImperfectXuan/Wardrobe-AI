import { apiError } from "./http";

export function categoryAccessError(
  row: { owner_id: string | null } | null,
  userId: string
) {
  if (!row || (row.owner_id !== null && row.owner_id !== userId)) {
    return apiError(404, "NOT_FOUND", "分类不存在");
  }
  if (row.owner_id === null) {
    return apiError(403, "DEFAULT_CATEGORY_READ_ONLY", "默认分类不能修改");
  }
  return apiError(404, "NOT_FOUND", "分类不存在");
}

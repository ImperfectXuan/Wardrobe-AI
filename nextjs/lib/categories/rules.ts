export const CATEGORY_NAME_MAX_LENGTH = 50;

export const DEFAULT_CATEGORY_NAMES = ["上衣", "裤子", "外套", "鞋子", "配饰"] as const;

export interface ValidCategoryName {
  name: string;
  normalized: string;
}

export function validateCategoryName(
  raw: unknown
): { ok: true; value: ValidCategoryName } | { ok: false; message: string } {
  if (typeof raw !== "string") {
    return { ok: false, message: "分类名不能为空" };
  }

  const name = raw.trim();
  if (name.length === 0) {
    return { ok: false, message: "分类名不能为空" };
  }
  if (Array.from(name).length > CATEGORY_NAME_MAX_LENGTH) {
    return { ok: false, message: "分类名不能超过 50 字" };
  }

  return { ok: true, value: { name, normalized: name.toLowerCase() } };
}

export function namesConflict(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function conflictsWithDefaultName(name: string): boolean {
  return DEFAULT_CATEGORY_NAMES.some((item) => namesConflict(item, name));
}

export function mapCategoryDatabaseError(code: string | undefined): {
  status: number;
  code: string;
  message: string;
  field?: string;
} | null {
  switch (code) {
    case "23505":
      return { status: 409, code: "CATEGORY_NAME_EXISTS", message: "分类名已存在", field: "name" };
    case "23503":
      return { status: 409, code: "CATEGORY_IN_USE", message: "请先处理该分类下的衣物" };
    case "23514":
      return { status: 400, code: "VALIDATION_ERROR", message: "分类名需为 1–50 字", field: "name" };
    case "42501":
      return { status: 403, code: "DEFAULT_CATEGORY_READ_ONLY", message: "默认分类不能修改" };
    default:
      return null;
  }
}

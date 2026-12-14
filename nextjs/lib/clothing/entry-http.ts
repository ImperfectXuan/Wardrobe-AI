import { readDatabaseErrorCode } from "./entry-service";

/** 衣物与标签接口的统一错误正文（见 docs/sdd/api/wardrobe-entry.md）。 */

export type EntryErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_REQUIRED"
  | "NOT_FOUND"
  | "REQUEST_ID_CONFLICT"
  | "UPLOAD_ALREADY_USED"
  | "TAG_NAME_CONFLICT"
  | "TAG_SYSTEM_LOCKED"
  | "INTERNAL_ERROR";

const STATUS_BY_CODE: Record<EntryErrorCode, number> = {
  VALIDATION_ERROR: 400,
  AUTH_REQUIRED: 401,
  NOT_FOUND: 404,
  REQUEST_ID_CONFLICT: 409,
  UPLOAD_ALREADY_USED: 409,
  TAG_NAME_CONFLICT: 409,
  TAG_SYSTEM_LOCKED: 403,
  INTERNAL_ERROR: 500,
};

export interface EntryErrorBody {
  error: {
    code: EntryErrorCode;
    message: string;
    field?: string;
  };
}

export function entryJson(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function entryError(
  code: EntryErrorCode,
  message: string,
  field?: string
): Response {
  const error: EntryErrorBody["error"] = { code, message };
  if (field) error.field = field;
  return entryJson({ error }, STATUS_BY_CODE[code]);
}

interface MappedDatabaseError {
  status: number;
  code: EntryErrorCode;
  message: string;
  field?: string;
}

const DATABASE_ERROR_MAP: Record<string, MappedDatabaseError> = {
  CLOTHING_AUTH_REQUIRED: {
    status: 401,
    code: "AUTH_REQUIRED",
    message: "请先登录",
  },
  CLOTHING_REQUEST_ID_REQUIRED: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "缺少请求标识",
    field: "requestId",
  },
  CLOTHING_REQUEST_ID_CONFLICT: {
    status: 409,
    code: "REQUEST_ID_CONFLICT",
    message: "相同请求标识已保存不同内容，请刷新后重试",
    field: "requestId",
  },
  CLOTHING_NAME_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "名称去除首尾空白后须为 1–200 字",
    field: "name",
  },
  CLOTHING_BRAND_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "品牌不能超过 100 字",
    field: "brand",
  },
  CLOTHING_COLOR_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "颜色不能超过 50 字",
    field: "color",
  },
  CLOTHING_STYLE_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "风格不能超过 50 字",
    field: "style",
  },
  CLOTHING_SEASON_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "季节不能超过 20 字",
    field: "season",
  },
  CLOTHING_CATEGORY_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "请选择当前账号可用的分类",
    field: "categoryId",
  },
  CLOTHING_TAGS_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "标签不可用，请重新选择",
    field: "tagIds",
  },
  CLOTHING_UPLOAD_NOT_FOUND: {
    status: 404,
    code: "NOT_FOUND",
    message: "图片不存在或不属于当前账号",
  },
  CLOTHING_UPLOAD_ALREADY_USED: {
    status: 409,
    code: "UPLOAD_ALREADY_USED",
    message: "该图片已用于另一件衣物，请重新上传",
    field: "uploadId",
  },
  CLOTHING_UPLOAD_UNAVAILABLE: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "图片已过期或尚未上传成功，请重新上传",
    field: "uploadId",
  },
  CLOTHING_NOT_FOUND: {
    status: 404,
    code: "NOT_FOUND",
    message: "衣物不存在",
  },
  CLOTHING_PATCH_INVALID: {
    status: 400,
    code: "VALIDATION_ERROR",
    message: "不支持的更新内容",
  },
};

export function mapClothingDatabaseError(message: string): MappedDatabaseError | null {
  const code = readDatabaseErrorCode(message);
  if (!code) return null;
  return DATABASE_ERROR_MAP[code] ?? null;
}

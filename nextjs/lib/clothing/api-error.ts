export type UploadErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_REQUIRED"
  | "INVALID_IMAGE"
  | "UNSUPPORTED_IMAGE_TYPE"
  | "IMAGE_TOO_LARGE"
  | "STORAGE_UNAVAILABLE"
  | "NOT_FOUND"
  | "UPLOAD_EXPIRED"
  | "RECOGNITION_FAILED"
  | "RECOGNITION_TIMEOUT";

export interface ApiErrorBody {
  error: {
    code: UploadErrorCode;
    message: string;
    field?: string;
  };
}

const STATUS_BY_CODE: Record<UploadErrorCode, number> = {
  VALIDATION_ERROR: 400,
  AUTH_REQUIRED: 401,
  INVALID_IMAGE: 400,
  UNSUPPORTED_IMAGE_TYPE: 415,
  IMAGE_TOO_LARGE: 413,
  STORAGE_UNAVAILABLE: 503,
  NOT_FOUND: 404,
  UPLOAD_EXPIRED: 410,
  RECOGNITION_FAILED: 502,
  RECOGNITION_TIMEOUT: 504,
};

export function apiErrorResponse(
  code: UploadErrorCode,
  message: string,
  field?: string
): Response {
  const body: ApiErrorBody = {
    error: field ? { code, message, field } : { code, message },
  };
  return Response.json(body, {
    status: STATUS_BY_CODE[code],
    headers: { "Cache-Control": "no-store" },
  });
}

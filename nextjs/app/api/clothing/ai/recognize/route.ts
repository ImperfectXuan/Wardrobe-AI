import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { apiErrorResponse } from "@/lib/clothing/api-error";
import { getRecognitionImageUrl } from "@/lib/clothing/uploads";
import { matchCategoryByName } from "@/lib/clothing/categories";
import type { AiSuggestions, RecognizeResponse } from "@/lib/clothing/types";

export const runtime = "nodejs";

const FASTAPI_TIMEOUT_MS = 120_000;
const DEFAULT_FASTAPI_URL = "http://fastapi:8001";

interface FastApiAttributes {
  name?: string;
  category?: string;
  color?: string;
  season?: string;
  style?: string;
  material?: string;
}

interface FastApiResponse {
  success?: boolean;
  data?: FastApiAttributes | null;
  error?: string | null;
  error_code?: string | null;
  model?: string | null;
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return apiErrorResponse("AUTH_REQUIRED", "请先登录后再识别图片");
  }

  let body: { uploadId?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiErrorResponse("VALIDATION_ERROR", "请求体必须是 JSON", "uploadId");
  }

  const uploadId = typeof body.uploadId === "string" ? body.uploadId.trim() : "";
  if (!uploadId) {
    return apiErrorResponse("VALIDATION_ERROR", "缺少 uploadId", "uploadId");
  }

  let imageResult;
  try {
    imageResult = await getRecognitionImageUrl(uploadId, user.id);
  } catch (error) {
    console.error("Failed to resolve recognition image", {
      uploadId,
      userId: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return apiErrorResponse(
      "STORAGE_UNAVAILABLE",
      "图片存储暂不可用，请稍后重试"
    );
  }

  if (!imageResult.ok) {
    if (imageResult.reason === "UPLOAD_EXPIRED") {
      return apiErrorResponse("UPLOAD_EXPIRED", "临时图片已过期，请重新上传");
    }
    return apiErrorResponse("NOT_FOUND", "图片不存在或不可用于识别");
  }

  const mediaType = imageResult.mediaType;
  const requestId = crypto.randomUUID();
  const started = Date.now();

  try {
    const fastapiUrl = process.env.FASTAPI_URL || DEFAULT_FASTAPI_URL;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FASTAPI_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(`${fastapiUrl.replace(/\/$/, "")}/recognize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Request-Id": requestId,
        },
        body: JSON.stringify({
          image_url: imageResult.url,
          media_type: mediaType,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const durationMs = Date.now() - started;

    if (!response.ok) {
      console.error("Recognition upstream HTTP error", {
        requestId,
        uploadId,
        status: response.status,
        durationMs,
      });
      return apiErrorResponse("RECOGNITION_FAILED", "识别失败，请稍后重试");
    }

    const payload = (await response.json().catch(() => null)) as FastApiResponse | null;
    if (!payload?.success || !payload.data) {
      const upstreamCode = payload?.error_code ?? payload?.error ?? "";
      const isTimeout = /timeout/i.test(String(upstreamCode));
      console.error("Recognition upstream returned failure", {
        requestId,
        uploadId,
        durationMs,
        model: payload?.model ?? null,
        errorCode: isTimeout ? "TIMEOUT" : "UPSTREAM_FAILED",
      });
      if (isTimeout) {
        return apiErrorResponse(
          "RECOGNITION_TIMEOUT",
          "识别超时，请重试或改为手填"
        );
      }
      return apiErrorResponse("RECOGNITION_FAILED", "识别失败，请稍后重试");
    }

    const matched = await matchCategoryByName(user.id, payload.data.category);
    const suggestions: RecognizeResponse = {
      categoryId: matched?.id ?? null,
      color: normalizeNullable(payload.data.color),
      style: normalizeNullable(payload.data.style),
      season: normalizeNullable(payload.data.season),
      material: normalizeNullable(payload.data.material),
    };

    console.info("Recognition succeeded", {
      requestId,
      uploadId,
      durationMs,
      model: payload.model ?? null,
      categoryId: suggestions.categoryId,
    });

    return Response.json(suggestions, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const durationMs = Date.now() - started;
    const isTimeout =
      (error instanceof Error && error.name === "AbortError") ||
      (error instanceof Error && /timeout|aborted/i.test(error.message));

    // 只记录状态与耗时，不输出可能含签名地址的异常串
    console.error("Recognition call failed", {
      requestId,
      uploadId,
      durationMs,
      errorCode: isTimeout ? "TIMEOUT" : "UPSTREAM_FAILED",
    });

    if (isTimeout) {
      return apiErrorResponse(
        "RECOGNITION_TIMEOUT",
        "识别超时，请重试或改为手填"
      );
    }
    return apiErrorResponse("RECOGNITION_FAILED", "识别失败，请稍后重试");
  }
}

function normalizeNullable(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

// 保持类型被引用，便于 C 线复用导出
export type { AiSuggestions };

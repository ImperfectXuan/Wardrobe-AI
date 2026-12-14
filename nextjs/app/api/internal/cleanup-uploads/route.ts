import { NextRequest } from "next/server";
import { apiErrorResponse } from "@/lib/clothing/api-error";
import { cleanupExpiredUploads } from "@/lib/clothing/uploads";

export const runtime = "nodejs";

/**
 * 仅由服务端定时任务调用的临时图片清理入口。
 * 鉴权：`Authorization: Bearer ${CLEANUP_SECRET}` 或 `x-cleanup-secret`。
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CLEANUP_SECRET;
  if (!secret) {
    console.error("CLEANUP_SECRET is not configured");
    return apiErrorResponse("NOT_FOUND", "Not found");
  }

  const headerSecret =
    request.headers.get("x-cleanup-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (headerSecret !== secret) {
    return apiErrorResponse("NOT_FOUND", "Not found");
  }

  try {
    const result = await cleanupExpiredUploads();
    return Response.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Cleanup task failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return apiErrorResponse("STORAGE_UNAVAILABLE", "清理任务暂不可用，请稍后重试");
  }
}

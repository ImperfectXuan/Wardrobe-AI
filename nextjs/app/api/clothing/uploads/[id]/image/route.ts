import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { apiErrorResponse } from "@/lib/clothing/api-error";
import { getReadableUpload, readUploadObject } from "@/lib/clothing/uploads";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return apiErrorResponse("AUTH_REQUIRED", "请先登录后再查看图片");
  }

  let result;
  try {
    result = await getReadableUpload(id, user.id);
  } catch (error) {
    console.error("Failed to load upload", {
      uploadId: id,
      userId: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return apiErrorResponse("STORAGE_UNAVAILABLE", "图片存储暂不可用，请稍后重试");
  }

  if (!result.ok) {
    if (result.reason === "UPLOAD_EXPIRED") {
      return apiErrorResponse("UPLOAD_EXPIRED", "临时图片已过期，请重新上传");
    }
    // 跨账号与不可见状态统一 404
    return apiErrorResponse("NOT_FOUND", "图片不存在");
  }

  try {
    const body = await readUploadObject(result.record.objectKey);
    return new Response(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": result.record.mediaType,
        "Content-Length": String(body.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Failed to read upload object", {
      uploadId: id,
      objectKey: result.record.objectKey,
      error: error instanceof Error ? error.message : String(error),
    });
    return apiErrorResponse("STORAGE_UNAVAILABLE", "图片存储暂不可用，请稍后重试");
  }
}

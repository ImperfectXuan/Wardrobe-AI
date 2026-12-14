import { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { apiErrorResponse } from "@/lib/clothing/api-error";
import {
  MAX_IMAGE_BYTES,
  UploadTakenError,
  createImageUpload,
} from "@/lib/clothing/uploads";
import { validateDecodableImage } from "@/lib/clothing/image-validate";

export const runtime = "nodejs";

async function requireUserId(): Promise<
  { userId: string } | { response: Response }
> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      response: apiErrorResponse("AUTH_REQUIRED", "请先登录后再上传图片"),
    };
  }
  return { userId: user.id };
}

export async function POST(request: NextRequest) {
  const auth = await requireUserId();
  if ("response" in auth) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiErrorResponse("INVALID_IMAGE", "无法解析上传表单");
  }

  const files = formData
    .getAll("file")
    .filter((entry): entry is File => entry instanceof File);

  if (files.length === 0) {
    return apiErrorResponse("INVALID_IMAGE", "请选择要上传的图片", "file");
  }
  if (files.length > 1) {
    return apiErrorResponse("INVALID_IMAGE", "一次只能上传一张图片", "file");
  }

  const file = files[0];
  const buffer = Buffer.from(await file.arrayBuffer());

  if (buffer.byteLength === 0) {
    return apiErrorResponse("INVALID_IMAGE", "图片内容为空", "file");
  }
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    return apiErrorResponse("IMAGE_TOO_LARGE", "图片不能超过 10 MB", "file");
  }

  // 写存储前做资源限制内的可解码校验（结构/尺寸），拒绝损坏与伪装文件
  const validated = validateDecodableImage(buffer);
  if (!validated.ok) {
    return apiErrorResponse(
      validated.failure.code,
      validated.failure.message,
      "file"
    );
  }

  try {
    const created = await createImageUpload(
      auth.userId,
      buffer,
      validated.image.mediaType
    );
    return Response.json(
      { uploadId: created.uploadId, previewUrl: created.previewUrl },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    if (error instanceof UploadTakenError) {
      return apiErrorResponse("UPLOAD_EXPIRED", "上传已过期，请重新上传图片");
    }
    console.error("Upload failed", {
      userId: auth.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return apiErrorResponse(
      "STORAGE_UNAVAILABLE",
      "图片存储暂不可用，请稍后重试"
    );
  }
}

import { NextRequest } from "next/server";
import { entryError, entryJson } from "@/lib/clothing/entry-http";
import { parseNickname, updateOwnProfile } from "@/lib/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(result: {
  status: number;
  code: string;
  message: string;
  field?: string;
}): Response {
  if (
    result.code === "VALIDATION_ERROR" ||
    result.code === "AUTH_REQUIRED" ||
    result.code === "NOT_FOUND" ||
    result.code === "INTERNAL_ERROR"
  ) {
    return entryError(result.code, result.message, result.field);
  }
  return Response.json(
    { error: { code: result.code, message: result.message, field: result.field } },
    { status: result.status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  let nickname: string | null | undefined;
  let avatar: Buffer | undefined;

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      if (formData.has("nickname")) {
        const parsed = parseNickname(formData.get("nickname"));
        if (!parsed.ok) {
          return entryError("VALIDATION_ERROR", parsed.message, parsed.field);
        }
        nickname = parsed.value;
      }
      const file = formData.get("avatar");
      if (file instanceof File && file.size > 0) {
        avatar = Buffer.from(await file.arrayBuffer());
      }
    } else {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return entryError("VALIDATION_ERROR", "请求体必须是 JSON 或 multipart");
      }
      if (!body || typeof body !== "object" || Array.isArray(body) || !("nickname" in body)) {
        return entryError("VALIDATION_ERROR", "没有需要保存的内容", "nickname");
      }
      const parsed = parseNickname((body as { nickname?: unknown }).nickname);
      if (!parsed.ok) {
        return entryError("VALIDATION_ERROR", parsed.message, parsed.field);
      }
      nickname = parsed.value;
    }
  } catch {
    return entryError("VALIDATION_ERROR", "无法解析请求");
  }

  try {
    const result = await updateOwnProfile({ nickname, avatar });
    if (!result.ok) return failure(result);
    return entryJson(result.profile, 200);
  } catch (error) {
    console.error("PATCH /api/auth/profile failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "资料保存失败，请稍后重试");
  }
}

import { NextRequest } from "next/server";
import { entryError, entryJson } from "@/lib/clothing/entry-http";
import { getSessionUserId, listTags } from "@/lib/clothing/entry-service";
import { createUserTag, TagMutationError } from "@/lib/clothing/tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function mutationError(error: unknown): Response | null {
  if (!(error instanceof TagMutationError)) return null;
  return entryError(error.code, error.message, error.field);
}

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  try {
    const items = await listTags(userId);
    return entryJson({ items }, 200);
  } catch (error) {
    console.error("List tags failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "标签暂时无法加载");
  }
}

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return entryError("VALIDATION_ERROR", "请求体必须是 JSON");
  }

  const name =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { name?: unknown }).name
      : undefined;

  try {
    const tag = await createUserTag(userId, name);
    return entryJson(tag, 201);
  } catch (error) {
    const mapped = mutationError(error);
    if (mapped) return mapped;
    console.error("Create tag failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "标签创建失败，请稍后重试");
  }
}

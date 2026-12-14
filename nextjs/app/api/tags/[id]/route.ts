import { NextRequest } from "next/server";
import { entryError, entryJson } from "@/lib/clothing/entry-http";
import { getSessionUserId } from "@/lib/clothing/entry-service";
import { isUuid } from "@/lib/clothing/entries";
import { deleteUserTag, renameUserTag, TagMutationError } from "@/lib/clothing/tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function mutationError(error: unknown): Response | null {
  if (!(error instanceof TagMutationError)) return null;
  return entryError(error.code, error.message, error.field);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return entryError("NOT_FOUND", "标签不存在");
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
    const tag = await renameUserTag(userId, id, name);
    return entryJson(tag, 200);
  } catch (error) {
    const mapped = mutationError(error);
    if (mapped) return mapped;
    console.error("Rename tag failed", {
      userId,
      tagId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "标签修改失败，请稍后重试");
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return entryError("NOT_FOUND", "标签不存在");
  }

  try {
    await deleteUserTag(userId, id);
    return entryJson({ deleted: true }, 200);
  } catch (error) {
    const mapped = mutationError(error);
    if (mapped) return mapped;
    console.error("Delete tag failed", {
      userId,
      tagId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "标签删除失败，请稍后重试");
  }
}

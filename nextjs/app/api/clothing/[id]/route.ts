import { NextRequest } from "next/server";
import {
  entryError,
  entryJson,
  mapClothingDatabaseError,
} from "@/lib/clothing/entry-http";
import {
  deleteClothing,
  getClothing,
  getSessionUserId,
  updateClothing,
} from "@/lib/clothing/entry-service";
import { isUuid, parseUpdateClothingBody } from "@/lib/clothing/entries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return entryError("NOT_FOUND", "衣物不存在");
  }

  try {
    const item = await getClothing(userId, id);
    if (!item) {
      return entryError("NOT_FOUND", "衣物不存在");
    }
    return entryJson(item, 200);
  } catch (error) {
    console.error("Get clothing failed", {
      userId,
      clothingId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "衣物详情暂时无法加载");
  }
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
    return entryError("NOT_FOUND", "衣物不存在");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return entryError("VALIDATION_ERROR", "请求体必须是 JSON");
  }

  const parsed = parseUpdateClothingBody(body);
  if (!parsed.ok) {
    return entryError("VALIDATION_ERROR", parsed.message, parsed.field);
  }

  try {
    const item = await updateClothing(userId, id, parsed.value);
    return entryJson(item, 200);
  } catch (error) {
    const mapped =
      error instanceof Error ? mapClothingDatabaseError(error.message) : null;
    if (mapped) {
      return entryError(mapped.code, mapped.message, mapped.field);
    }
    console.error("Update clothing failed", {
      userId,
      clothingId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "保存修改失败，请稍后重试");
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
    return entryError("NOT_FOUND", "衣物不存在");
  }

  try {
    await deleteClothing(userId, id);
    return entryJson({ deleted: true }, 200);
  } catch (error) {
    const mapped =
      error instanceof Error ? mapClothingDatabaseError(error.message) : null;
    if (mapped) {
      return entryError(mapped.code, mapped.message, mapped.field);
    }
    console.error("Delete clothing failed", {
      userId,
      clothingId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "删除失败，请稍后重试");
  }
}

import { NextRequest } from "next/server";
import {
  entryError,
  entryJson,
  mapClothingDatabaseError,
} from "@/lib/clothing/entry-http";
import {
  createClothing,
  getAccessibleCategory,
  getSessionUserId,
  listClothing,
} from "@/lib/clothing/entry-service";
import {
  isUuid,
  parseCreateClothingBody,
  parsePage,
} from "@/lib/clothing/entries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  const searchParams = request.nextUrl.searchParams;
  const rawCategoryId = searchParams.get("categoryId") ?? undefined;
  if (rawCategoryId && !isUuid(rawCategoryId)) {
    return entryError("VALIDATION_ERROR", "分类标识格式不正确", "categoryId");
  }

  try {
    if (rawCategoryId) {
      const category = await getAccessibleCategory(userId, rawCategoryId);
      if (!category) {
        return entryError("NOT_FOUND", "分类不存在");
      }
    }

    const result = await listClothing(userId, {
      categoryId: rawCategoryId,
      page: parsePage(searchParams.get("page") ?? undefined),
    });
    return entryJson(result, 200);
  } catch (error) {
    console.error("List clothing failed", {
      userId,
      categoryId: rawCategoryId ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "衣物列表暂时无法加载");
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

  const parsed = parseCreateClothingBody(body);
  if (!parsed.ok) {
    return entryError("VALIDATION_ERROR", parsed.message, parsed.field);
  }

  try {
    const result = await createClothing(userId, parsed.value);
    return entryJson(result.item, result.replayed ? 200 : 201);
  } catch (error) {
    const mapped =
      error instanceof Error ? mapClothingDatabaseError(error.message) : null;
    if (mapped) {
      return entryError(mapped.code, mapped.message, mapped.field);
    }
    console.error("Create clothing failed", {
      userId,
      requestId: parsed.value.requestId,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "保存失败，请稍后重试");
  }
}

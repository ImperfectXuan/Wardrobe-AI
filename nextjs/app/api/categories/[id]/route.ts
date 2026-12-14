import { createServerSupabase } from "@/lib/supabase/server";
import { categoryAccessError } from "@/lib/categories/access";
import { apiError, categoryJson, isUuid } from "@/lib/categories/http";
import { deleteCategory, findCategory, updateCategory } from "@/lib/categories/repository";
import { conflictsWithDefaultName, mapCategoryDatabaseError, validateCategoryName } from "@/lib/categories/rules";

async function requireUserId() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }
  return data.user.id;
}

async function missingOrReadonly(id: string, userId: string) {
  const found = await findCategory(id);
  if (found.error) {
    console.error("load category failed", found.error);
    return apiError(500, "INTERNAL_ERROR", "分类暂时无法加载");
  }
  return categoryAccessError(found.data, userId);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId();
  if (!userId) {
    return apiError(401, "AUTH_REQUIRED", "请先登录");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError(404, "NOT_FOUND", "分类不存在");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "分类名不能为空", "name");
  }
  if (!body || typeof body !== "object" || !("name" in body)) {
    return apiError(400, "VALIDATION_ERROR", "分类名不能为空", "name");
  }

  const validated = validateCategoryName((body as { name: unknown }).name);
  if (!validated.ok) {
    return apiError(400, "VALIDATION_ERROR", validated.message, "name");
  }
  if (conflictsWithDefaultName(validated.value.name)) {
    return apiError(409, "CATEGORY_NAME_EXISTS", "分类名已存在", "name");
  }

  const updated = await updateCategory(userId, id, validated.value.name, validated.value.normalized);
  if (updated.error) {
    const mapped = mapCategoryDatabaseError(updated.error.code);
    if (mapped) {
      return apiError(mapped.status, mapped.code, mapped.message, mapped.field);
    }
    console.error("rename category failed", updated.error);
    return apiError(500, "INTERNAL_ERROR", "分类保存失败");
  }
  if (!updated.data) {
    return missingOrReadonly(id, userId);
  }

  return categoryJson(200, { id: updated.data.id, name: updated.data.name, isDefault: false });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId();
  if (!userId) {
    return apiError(401, "AUTH_REQUIRED", "请先登录");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return apiError(404, "NOT_FOUND", "分类不存在");
  }

  const deleted = await deleteCategory(userId, id);
  if (deleted.error) {
    const mapped = mapCategoryDatabaseError(deleted.error.code);
    if (mapped) {
      return apiError(mapped.status, mapped.code, mapped.message);
    }
    console.error("delete category failed", deleted.error);
    return apiError(500, "INTERNAL_ERROR", "分类删除失败");
  }
  if (!deleted.data || deleted.data.length === 0) {
    return missingOrReadonly(id, userId);
  }

  return new Response(null, { status: 204 });
}

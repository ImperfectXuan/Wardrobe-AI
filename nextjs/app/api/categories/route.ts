import { createServerSupabase } from "@/lib/supabase/server";
import { apiError, categoryJson } from "@/lib/categories/http";
import { insertCategory, listCategories } from "@/lib/categories/repository";
import { conflictsWithDefaultName, mapCategoryDatabaseError, validateCategoryName } from "@/lib/categories/rules";

async function requireUserId() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }
  return data.user.id;
}

function readName(body: unknown) {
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
  return validated.value;
}

export async function GET() {
  const userId = await requireUserId();
  if (!userId) {
    return apiError(401, "AUTH_REQUIRED", "请先登录");
  }

  try {
    const items = await listCategories(userId);
    return Response.json({ items });
  } catch (error) {
    console.error("list categories failed", error);
    return apiError(500, "INTERNAL_ERROR", "分类暂时无法加载");
  }
}

export async function POST(request: Request) {
  const userId = await requireUserId();
  if (!userId) {
    return apiError(401, "AUTH_REQUIRED", "请先登录");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "分类名不能为空", "name");
  }

  const name = readName(body);
  if (name instanceof Response) {
    return name;
  }

  const { data, error } = await insertCategory(userId, name.name, name.normalized);
  if (error) {
    const mapped = mapCategoryDatabaseError(error.code);
    if (mapped) {
      return apiError(mapped.status, mapped.code, mapped.message, mapped.field);
    }
    console.error("create category failed", error);
    return apiError(500, "INTERNAL_ERROR", "分类保存失败");
  }

  return categoryJson(201, { id: data.id, name: data.name, isDefault: false });
}

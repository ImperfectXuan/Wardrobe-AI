import { createServiceSupabase } from "@/lib/supabase/server";

export interface MatchedCategory {
  id: string;
  name: string;
}

/** 与 A 线 prepare_clothing_category 一致：btrim + lower */
export function normalizeCategoryName(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * 仅采用数据库确认可选（默认或本人）的同名分类。
 * 查询失败或无匹配时返回 null，不回退硬编码 ID。
 */
export async function matchCategoryByName(
  userId: string,
  rawName: string | null | undefined
): Promise<MatchedCategory | null> {
  const name = rawName?.trim();
  if (!name) return null;

  const normalized = normalizeCategoryName(name);
  const supabase = await createServiceSupabase();

  const { data, error } = await supabase
    .from("clothing_categories")
    .select("id, name, owner_id")
    .or(`owner_id.is.null,owner_id.eq.${userId}`)
    .eq("normalized_name", normalized);

  if (error) {
    console.error("matchCategoryByName query failed", {
      userId,
      code: error.code,
      // 不记录原始分类名以外的隐私；名称是用户识别输出
      name,
    });
    return null;
  }

  const rows = data ?? [];
  if (rows.length === 0) {
    return null;
  }

  const preferred =
    rows.find((row) => row.owner_id == null && row.id) ??
    rows.find((row) => row.id);
  if (!preferred?.id) {
    return null;
  }

  return {
    id: preferred.id,
    name: preferred.name.trim(),
  };
}

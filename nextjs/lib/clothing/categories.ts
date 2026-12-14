import { createServiceSupabase } from "@/lib/supabase/server";

export interface MatchedCategory {
  id: string | null;
  name: string;
}

const FALLBACK_DEFAULT_NAMES = ["上衣", "裤子", "外套", "鞋子", "配饰"] as const;

/**
 * 按名称在默认分类与本人自定义分类中匹配。
 * 002 尚未应用或无匹配时返回 id=null，由用户手动选择分类。
 */
export async function matchCategoryByName(
  userId: string,
  rawName: string | null | undefined
): Promise<MatchedCategory | null> {
  const name = rawName?.trim();
  if (!name) return null;

  const supabase = await createServiceSupabase();

  try {
    const { data, error } = await supabase
      .from("clothing_categories")
      .select("id, name, owner_id")
      .or(`owner_id.is.null,owner_id.eq.${userId}`)
      .ilike("name", name)
      .limit(8);

    if (error) {
      if (isMissingTable(error)) {
        return fallbackMatch(name);
      }
      throw error;
    }

    const rows = data ?? [];
    if (rows.length === 0) {
      return fallbackMatch(name);
    }

    // 默认分类优先，其次名称完全一致的本人分类
    const exact = rows.filter(
      (row) => row.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    // 002 用 owner_id IS NULL 表示默认分类（没有 is_default 列）。
    const preferred =
      exact.find((row) => row.owner_id == null) ??
      exact[0] ??
      rows[0];

    return {
      id: preferred.id ?? null,
      name: preferred.name.trim(),
    };
  } catch (error) {
    if (isMissingTable(error)) {
      return fallbackMatch(name);
    }
    console.error("matchCategoryByName failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return fallbackMatch(name);
  }
}

function fallbackMatch(name: string): MatchedCategory | null {
  const hit = FALLBACK_DEFAULT_NAMES.find(
    (item) => item === name.trim()
  );
  if (!hit) return null;
  return { id: null, name: hit };
}

function isMissingTable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const maybe = error as { code?: string; message?: string };
  const code = maybe.code ?? "";
  const message = maybe.message ?? "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    message.includes("Could not find the table") ||
    message.includes("does not exist")
  );
}

import { createServiceSupabase } from "@/lib/supabase/server";

export interface MatchedCategory {
  id: string | null;
  name: string;
}

// A 线 002 固定默认分类 ID（owner_id IS NULL），002 已应用时以库内为准
const FALLBACK_DEFAULTS: readonly { id: string; name: string }[] = [
  { id: "a1000000-0000-4000-8000-000000000001", name: "上衣" },
  { id: "a1000000-0000-4000-8000-000000000002", name: "裤子" },
  { id: "a1000000-0000-4000-8000-000000000003", name: "外套" },
  { id: "a1000000-0000-4000-8000-000000000004", name: "鞋子" },
  { id: "a1000000-0000-4000-8000-000000000005", name: "配饰" },
];

/**
 * 按名称在默认分类与本人自定义分类中匹配。
 * 002 无 is_default 列：默认分类以 owner_id IS NULL 表示（与 A 线 002 一致）。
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
    const preferred =
      exact.find((row) => row.owner_id == null) ?? exact[0] ?? rows[0];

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
  const trimmed = name.trim();
  const hit = FALLBACK_DEFAULTS.find((item) => item.name === trimmed);
  if (!hit) return null;
  return { id: hit.id, name: hit.name };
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

import { createServiceSupabase } from "@/lib/supabase/server";
import type { CategoryResponse } from "./http";

interface CategoryRow {
  id: string;
  name: string;
  owner_id: string | null;
  sort_order: number;
}

function toResponse(row: Pick<CategoryRow, "id" | "name" | "owner_id">): CategoryResponse {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.owner_id === null,
  };
}

export async function listCategories(userId: string): Promise<CategoryResponse[]> {
  const supabase = createServiceSupabase();
  const [defaultsResult, customResult] = await Promise.all([
    supabase
      .from("clothing_categories")
      .select("id, name, owner_id, sort_order")
      .is("owner_id", null),
    supabase
      .from("clothing_categories")
      .select("id, name, owner_id, sort_order")
      .eq("owner_id", userId),
  ]);

  if (defaultsResult.error) {
    throw defaultsResult.error;
  }
  if (customResult.error) {
    throw customResult.error;
  }

  const defaults = ((defaultsResult.data ?? []) as CategoryRow[]).sort(
    (left, right) => left.sort_order - right.sort_order || left.id.localeCompare(right.id)
  );
  const custom = ((customResult.data ?? []) as CategoryRow[]).sort(
    (left, right) => left.name.localeCompare(right.name, "zh-CN") || left.id.localeCompare(right.id)
  );

  return [...defaults, ...custom].map(toResponse);
}

export async function insertCategory(userId: string, name: string, normalized: string) {
  return createServiceSupabase()
    .from("clothing_categories")
    .insert({ name, normalized_name: normalized, owner_id: userId, sort_order: 100 })
    .select("id, name, owner_id")
    .single();
}

export async function updateCategory(userId: string, id: string, name: string, normalized: string) {
  return createServiceSupabase()
    .from("clothing_categories")
    .update({ name, normalized_name: normalized })
    .eq("id", id)
    .eq("owner_id", userId)
    .select("id, name, owner_id")
    .maybeSingle();
}

export async function deleteCategory(userId: string, id: string) {
  return createServiceSupabase()
    .from("clothing_categories")
    .delete()
    .eq("id", id)
    .eq("owner_id", userId)
    .select("id");
}

export async function findCategory(id: string) {
  return createServiceSupabase()
    .from("clothing_categories")
    .select("id, owner_id")
    .eq("id", id)
    .maybeSingle();
}

/**
 * C 线衣物与标签查询、保存事务调用。
 * 读取使用 service role 并显式限定当前用户；写入经 authenticated 会话调用数据库事务函数，
 * 由 auth.uid() 校验归属。
 */

import { createServerSupabase, createServiceSupabase } from "@/lib/supabase/server";
import {
  PAGE_SIZE,
  categoryFromRow,
  tagFromRow,
  toClothingItem,
  type CategoryRow,
  type CategorySummary,
  type ClothingItemDto,
  type ClothingItemRow,
  type ClothingListDto,
  type CreateClothingInput,
  type TagRow,
  type TagSummary,
  type UpdateClothingInput,
} from "./entries";

export class ClothingEntryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClothingEntryError";
  }
}

// PostgREST 会出现在 message 里的数据库异常标识。
const DATABASE_ERROR_CODES = [
  "CLOTHING_AUTH_REQUIRED",
  "CLOTHING_REQUEST_ID_REQUIRED",
  "CLOTHING_REQUEST_ID_CONFLICT",
  "CLOTHING_NAME_INVALID",
  "CLOTHING_BRAND_INVALID",
  "CLOTHING_COLOR_INVALID",
  "CLOTHING_STYLE_INVALID",
  "CLOTHING_SEASON_INVALID",
  "CLOTHING_CATEGORY_INVALID",
  "CLOTHING_TAGS_INVALID",
  "CLOTHING_UPLOAD_NOT_FOUND",
  "CLOTHING_UPLOAD_ALREADY_USED",
  "CLOTHING_UPLOAD_UNAVAILABLE",
  "CLOTHING_NOT_FOUND",
  "CLOTHING_PATCH_INVALID",
] as const;

export function readDatabaseErrorCode(message: string): string | null {
  const normalized = message.split("\n")[0]?.trim() ?? "";
  return (
    DATABASE_ERROR_CODES.find(
      (code) => normalized === code || normalized.startsWith(`${code}:`)
    ) ?? null
  );
}

function ensureData<T>(data: T | null, error: { message: string } | null, action: string): T {
  if (error) {
    throw new ClothingEntryError(`${action}: ${error.message}`);
  }
  if (data === null || data === undefined) {
    throw new ClothingEntryError(`${action}: empty result`);
  }
  return data;
}

export async function getSessionUserId(): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user.id;
}

export async function listAvailableCategories(userId: string): Promise<CategorySummary[]> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_categories")
    .select("id, name, owner_id, sort_order")
    .or(`owner_id.is.null,owner_id.eq.${userId}`);

  const rows = ensureData(
    (data ?? []) as unknown as Array<CategoryRow & { sort_order: number }>,
    error,
    "list categories"
  );

  const defaults = rows
    .filter((row) => row.owner_id === null)
    .sort((left, right) => left.sort_order - right.sort_order || left.id.localeCompare(right.id));
  const custom = rows
    .filter((row) => row.owner_id !== null)
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name, "zh-CN") || left.id.localeCompare(right.id)
    );

  return [...defaults, ...custom].map((row) =>
    categoryFromRow({ id: row.id, name: row.name, owner_id: row.owner_id })
  );
}

export async function getAccessibleCategory(
  userId: string,
  categoryId: string
): Promise<CategorySummary | null> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_categories")
    .select("id, name, owner_id")
    .eq("id", categoryId)
    .or(`owner_id.is.null,owner_id.eq.${userId}`)
    .maybeSingle();

  if (error) {
    throw new ClothingEntryError(`get category: ${error.message}`);
  }
  if (!data) return null;
  return categoryFromRow(data as CategoryRow);
}

async function loadCategoryMap(categoryIds: string[]): Promise<Map<string, CategorySummary>> {
  const map = new Map<string, CategorySummary>();
  if (categoryIds.length === 0) return map;

  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_categories")
    .select("id, name, owner_id")
    .in("id", categoryIds);

  if (error) {
    throw new ClothingEntryError(`load categories: ${error.message}`);
  }
  for (const row of (data ?? []) as CategoryRow[]) {
    map.set(row.id, categoryFromRow(row));
  }
  return map;
}

async function loadUploadMap(itemIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (itemIds.length === 0) return map;

  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_uploads")
    .select("id, clothing_id, created_at")
    .in("clothing_id", itemIds)
    .eq("status", "attached")
    .order("created_at", { ascending: false });

  if (error) {
    throw new ClothingEntryError(`load uploads: ${error.message}`);
  }
  for (const row of (data ?? []) as Array<{ id: string; clothing_id: string | null }>) {
    if (row.clothing_id && !map.has(row.clothing_id)) {
      map.set(row.clothing_id, row.id);
    }
  }
  return map;
}

async function loadTagMap(itemIds: string[]): Promise<Map<string, TagSummary[]>> {
  const map = new Map<string, TagSummary[]>();
  if (itemIds.length === 0) return map;

  const supabase = await createServiceSupabase();
  const { data: links, error: linkError } = await supabase
    .from("clothing_tags")
    .select("clothing_id, tag_id")
    .in("clothing_id", itemIds);

  if (linkError) {
    throw new ClothingEntryError(`load clothing tags: ${linkError.message}`);
  }

  const tagIds = Array.from(
    new Set(((links ?? []) as Array<{ tag_id: string }>).map((link) => link.tag_id))
  );
  if (tagIds.length === 0) return map;

  const { data: tags, error: tagError } = await supabase
    .from("tags")
    .select("*")
    .in("id", tagIds);

  if (tagError) {
    throw new ClothingEntryError(`load tags: ${tagError.message}`);
  }

  const tagById = new Map<string, TagSummary>();
  for (const row of (tags ?? []) as TagRow[]) {
    tagById.set(row.id, tagFromRow(row));
  }

  for (const link of (links ?? []) as Array<{ clothing_id: string; tag_id: string }>) {
    const tag = tagById.get(link.tag_id);
    if (!tag) continue;
    const current = map.get(link.clothing_id) ?? [];
    current.push(tag);
    map.set(link.clothing_id, current);
  }
  return map;
}

async function hydrateItems(rows: ClothingItemRow[]): Promise<ClothingItemDto[]> {
  if (rows.length === 0) return [];

  const categoryIds = Array.from(
    new Set(rows.map((row) => row.category_id).filter((id): id is string => Boolean(id)))
  );
  const itemIds = rows.map((row) => row.id);

  const [categoryMap, uploadMap, tagMap] = await Promise.all([
    loadCategoryMap(categoryIds),
    loadUploadMap(itemIds),
    loadTagMap(itemIds),
  ]);

  return rows.map((row) => {
    const category = (row.category_id && categoryMap.get(row.category_id)) || {
      id: row.category_id ?? "",
      name: "未分类",
      isDefault: false,
    };
    const tags = (tagMap.get(row.id) ?? []).sort((left, right) =>
      left.name.localeCompare(right.name, "zh-CN")
    );
    return toClothingItem(row, category, uploadMap.get(row.id) ?? null, tags);
  });
}

export interface ListClothingOptions {
  categoryId?: string;
  q?: string;
  brand?: string;
  season?: string;
  style?: string;
  tagId?: string;
  page: number;
}

function escapeIlike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function applyTextFilters<
  Q extends {
    eq: (column: string, value: string | boolean) => Q;
    ilike: (column: string, value: string) => Q;
  },
>(query: Q, userId: string, options: ListClothingOptions): Q {
  let next = query.eq("user_id", userId).eq("is_deleted", false);
  if (options.categoryId) next = next.eq("category_id", options.categoryId);
  if (options.q) next = next.ilike("name", `%${escapeIlike(options.q)}%`);
  // 自由输入按整段、大小写不敏感匹配，通配符按字面量处理。
  if (options.brand) next = next.ilike("brand", escapeIlike(options.brand));
  if (options.season) next = next.ilike("season", escapeIlike(options.season));
  if (options.style) next = next.ilike("style", escapeIlike(options.style));
  return next;
}

export async function listClothing(
  userId: string,
  options: ListClothingOptions
): Promise<ClothingListDto> {
  const supabase = await createServiceSupabase();
  const from = (options.page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  // 标签条件必须和 user_id 在同一条查询里过滤。系统标签被所有人共用，
  // 不能先取出该标签的全部 clothing_id。
  const selected = options.tagId
    ? applyTextFilters(
        supabase
          .from("clothing_items")
          .select("*, clothing_tags!inner(tag_id)", { count: "exact" })
          .eq("clothing_tags.tag_id", options.tagId),
        userId,
        options
      )
    : applyTextFilters(
        supabase.from("clothing_items").select("*", { count: "exact" }),
        userId,
        options
      );

  const { data, error, count } = await selected
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    throw new ClothingEntryError(`list clothing: ${error.message}`);
  }

  const items = await hydrateItems((data ?? []) as ClothingItemRow[]);
  return {
    items,
    page: options.page,
    pageSize: PAGE_SIZE,
    total: count ?? items.length,
  };
}

export async function getClothing(
  userId: string,
  id: string
): Promise<ClothingItemDto | null> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_items")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .eq("is_deleted", false)
    .maybeSingle();

  if (error) {
    throw new ClothingEntryError(`get clothing: ${error.message}`);
  }
  if (!data) return null;

  const [item] = await hydrateItems([data as ClothingItemRow]);
  return item ?? null;
}

export interface CreateClothingResult {
  item: ClothingItemDto;
  replayed: boolean;
}

export async function createClothing(
  userId: string,
  input: CreateClothingInput
): Promise<CreateClothingResult> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("create_clothing", {
    p_name: input.name,
    p_category_id: input.categoryId,
    p_upload_id: input.uploadId,
    p_request_id: input.requestId,
    p_brand: input.brand,
    p_color: input.color,
    p_style: input.style,
    p_season: input.season,
    p_notes: input.notes,
    p_tag_ids: input.tagIds,
  });

  if (error) {
    throw new ClothingEntryError(error.message);
  }

  const first = (data as Array<{ item: ClothingItemRow; replayed: boolean }> | null)?.[0];
  if (!first?.item) {
    throw new ClothingEntryError("create_clothing: empty result");
  }

  const [item] = await hydrateItems([first.item]);
  if (!item) {
    throw new ClothingEntryError("create_clothing: hydrate failed");
  }

  // hydrateItems 会按 service role 读取；再确认归属当前用户。
  if (first.item.user_id !== userId) {
    throw new ClothingEntryError("create_clothing: owner mismatch");
  }

  return { item, replayed: first.replayed === true };
}

export async function updateClothing(
  userId: string,
  id: string,
  input: UpdateClothingInput
): Promise<ClothingItemDto> {
  const supabase = await createServerSupabase();
  const args: Record<string, unknown> = {
    p_id: id,
    p_patch: input.patch,
  };
  if (input.tagIds !== undefined) {
    args.p_tag_ids = input.tagIds;
  }

  const { data, error } = await supabase.rpc("update_clothing", args);
  if (error) {
    throw new ClothingEntryError(error.message);
  }

  const first = (data as Array<{ item: ClothingItemRow }> | null)?.[0];
  if (!first?.item) {
    throw new ClothingEntryError("update_clothing: empty result");
  }
  if (first.item.user_id !== userId) {
    throw new ClothingEntryError("update_clothing: owner mismatch");
  }

  const [item] = await hydrateItems([first.item]);
  if (!item) {
    throw new ClothingEntryError("update_clothing: hydrate failed");
  }
  return item;
}

export async function deleteClothing(userId: string, id: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user || userData.user.id !== userId) {
    throw new ClothingEntryError("CLOTHING_AUTH_REQUIRED");
  }

  const { error } = await supabase.rpc("delete_clothing", { p_clothing_id: id });
  if (error) {
    throw new ClothingEntryError(error.message);
  }
}

const GROUP_ORDER = ["风格", "场景", "季节", "自定义"];

export async function listTags(userId: string): Promise<TagSummary[]> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("tags")
    .select("*")
    .or(`user_id.is.null,user_id.eq.${userId}`);

  if (error) {
    throw new ClothingEntryError(`list tags: ${error.message}`);
  }

  return ((data ?? []) as TagRow[])
    .map(tagFromRow)
    .sort((left, right) => {
      const leftGroup = GROUP_ORDER.indexOf(left.group);
      const rightGroup = GROUP_ORDER.indexOf(right.group);
      const groupDelta =
        (leftGroup === -1 ? GROUP_ORDER.length : leftGroup) -
        (rightGroup === -1 ? GROUP_ORDER.length : rightGroup);
      if (groupDelta !== 0) return groupDelta;
      if (left.isSystem !== right.isSystem) return left.isSystem ? -1 : 1;
      return left.name.localeCompare(right.name, "zh-CN");
    });
}

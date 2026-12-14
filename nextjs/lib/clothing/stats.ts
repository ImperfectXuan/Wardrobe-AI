/**
 * 衣柜统计。只统计当前用户未删除的衣物，图片地址走私有预览路由。
 */

import { createServiceSupabase } from "@/lib/supabase/server";
import { buildImageUrl } from "./entries";
import { ClothingEntryError } from "./entry-service";

const BRAND_TOP_N = 8;
const TREND_MONTHS = 6;
const RECENT_LIMIT = 10;
const TIME_ZONE = "Asia/Shanghai";
const POSTGREST_PAGE = 1000;

export interface BrandSlice {
  brand: string;
  count: number;
}

export interface CategorySlice {
  categoryId: string;
  name: string;
  count: number;
}

export interface MonthSlice {
  month: string;
  count: number;
}

export interface RecentItem {
  id: string;
  name: string;
  categoryName: string;
  imageUrl: string | null;
  createdAt: string;
}

export interface StatsSummary {
  totalItems: number;
  newThisMonth: number;
  brandCount: number;
  brandDistribution: BrandSlice[];
  categoryDistribution: CategorySlice[];
  monthlyTrend: MonthSlice[];
  recentItems: RecentItem[];
}

interface ItemRow {
  id: string;
  name: string;
  category_id: string | null;
  brand: string | null;
  created_at: string;
}

function monthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function recentMonthKeys(now: Date): string[] {
  const [yearText, monthText] = monthKey(now).split("-");
  let year = Number(yearText);
  let month = Number(monthText);
  const keys: string[] = [];
  for (let index = 0; index < TREND_MONTHS; index += 1) {
    keys.push(`${year}-${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return keys.reverse();
}

export async function getStatsSummary(userId: string, now = new Date()): Promise<StatsSummary> {
  const supabase = await createServiceSupabase();
  const items: ItemRow[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("clothing_items")
      .select("id, name, category_id, brand, created_at")
      .eq("user_id", userId)
      .eq("is_deleted", false)
      .order("id", { ascending: true })
      .range(offset, offset + POSTGREST_PAGE - 1);

    if (error) {
      throw new ClothingEntryError(`stats summary: ${error.message}`);
    }
    const page = (data ?? []) as ItemRow[];
    items.push(...page);
    if (page.length < POSTGREST_PAGE) break;
    offset += POSTGREST_PAGE;
  }
  const currentMonth = monthKey(now);
  const brandCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();

  for (const item of items) {
    const brand = item.brand?.trim();
    if (brand) brandCounts.set(brand, (brandCounts.get(brand) ?? 0) + 1);
    if (item.category_id) {
      categoryCounts.set(item.category_id, (categoryCounts.get(item.category_id) ?? 0) + 1);
    }
    const key = monthKey(new Date(item.created_at));
    monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
  }

  const newThisMonth = items.filter((item) => monthKey(new Date(item.created_at)) === currentMonth).length;

  const categoryIds = Array.from(categoryCounts.keys());
  const categoryNames = new Map<string, string>();
  if (categoryIds.length > 0) {
    const { data: categories, error: categoryError } = await supabase
      .from("clothing_categories")
      .select("id, name")
      .in("id", categoryIds);
    if (categoryError) {
      throw new ClothingEntryError(`stats categories: ${categoryError.message}`);
    }
    for (const category of (categories ?? []) as Array<{ id: string; name: string }>) {
      categoryNames.set(category.id, category.name);
    }
  }

  const recentRows = [...items]
    .sort((left, right) => {
      const time = new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
      if (time !== 0) return time;
      return right.id.localeCompare(left.id);
    })
    .slice(0, RECENT_LIMIT);

  const uploadByItem = new Map<string, string>();
  if (recentRows.length > 0) {
    const { data: uploads, error: uploadError } = await supabase
      .from("clothing_uploads")
      .select("id, clothing_id, created_at")
      .in(
        "clothing_id",
        recentRows.map((item) => item.id)
      )
      .eq("status", "attached")
      .order("created_at", { ascending: false });
    if (uploadError) {
      throw new ClothingEntryError(`stats uploads: ${uploadError.message}`);
    }
    for (const upload of (uploads ?? []) as Array<{ id: string; clothing_id: string | null }>) {
      if (upload.clothing_id && !uploadByItem.has(upload.clothing_id)) {
        uploadByItem.set(upload.clothing_id, upload.id);
      }
    }
  }

  const trendKeys = recentMonthKeys(now);

  return {
    totalItems: items.length,
    newThisMonth,
    brandCount: brandCounts.size,
    brandDistribution: Array.from(brandCounts.entries())
      .map(([brand, count]) => ({ brand, count }))
      .sort((left, right) => right.count - left.count || left.brand.localeCompare(right.brand, "zh-CN"))
      .slice(0, BRAND_TOP_N),
    categoryDistribution: Array.from(categoryCounts.entries())
      .map(([categoryId, count]) => ({
        categoryId,
        name: categoryNames.get(categoryId) ?? "未分类",
        count,
      }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, "zh-CN")),
    monthlyTrend: trendKeys.map((month) => ({ month, count: monthCounts.get(month) ?? 0 })),
    recentItems: recentRows.map((item) => {
      const uploadId = uploadByItem.get(item.id);
      return {
        id: item.id,
        name: item.name,
        categoryName: (item.category_id && categoryNames.get(item.category_id)) || "未分类",
        imageUrl: uploadId ? buildImageUrl(uploadId) : null,
        createdAt: new Date(item.created_at).toISOString(),
      };
    }),
  };
}

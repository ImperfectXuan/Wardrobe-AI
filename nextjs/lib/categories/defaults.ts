import { DEFAULT_CATEGORY_NAMES } from "./rules";

/** 与 supabase/migrations/002_clothing_categories.sql 中的默认分类保持一致。 */
export const DEFAULT_CATEGORIES = [
  { id: "a1000000-0000-4000-8000-000000000001", name: DEFAULT_CATEGORY_NAMES[0], sortOrder: 1 },
  { id: "a1000000-0000-4000-8000-000000000002", name: DEFAULT_CATEGORY_NAMES[1], sortOrder: 2 },
  { id: "a1000000-0000-4000-8000-000000000003", name: DEFAULT_CATEGORY_NAMES[2], sortOrder: 3 },
  { id: "a1000000-0000-4000-8000-000000000004", name: DEFAULT_CATEGORY_NAMES[3], sortOrder: 4 },
  { id: "a1000000-0000-4000-8000-000000000005", name: DEFAULT_CATEGORY_NAMES[4], sortOrder: 5 },
] as const;

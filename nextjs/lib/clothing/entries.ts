/**
 * C 线衣物录入与查询的模块内类型、校验与行映射。
 * 对外字段与 docs/sdd/api/wardrobe-entry.md 的 ClothingItem 契约一致。
 */

export const PAGE_SIZE = 20;
export const TAG_NAME_MAX_LENGTH = 100;
export const SEARCH_QUERY_MAX_LENGTH = 200;

export const NAME_MAX_LENGTH = 200;
export const BRAND_MAX_LENGTH = 100;
export const COLOR_MAX_LENGTH = 50;
export const STYLE_MAX_LENGTH = 50;
export const SEASON_MAX_LENGTH = 20;
// notes 列为 TEXT；此处只拦截异常超长请求，不改变既有列语义。
export const NOTES_MAX_LENGTH = 5000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CategorySummary {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface TagSummary {
  id: string;
  name: string;
  group: string;
  isSystem: boolean;
}

export interface ClothingItemDto {
  id: string;
  name: string;
  category: CategorySummary;
  imageUrl: string | null;
  brand: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
  notes: string | null;
  tags: TagSummary[];
  createdAt: string;
}

export interface ClothingListDto {
  items: ClothingItemDto[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ClothingItemRow {
  id: string;
  user_id: string;
  name: string;
  category_id: string | null;
  brand: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
  image_url: string | null;
  notes: string | null;
  is_deleted: boolean;
  created_at: string;
}

export interface CategoryRow {
  id: string;
  name: string;
  owner_id: string | null;
}

export interface TagRow {
  id: string;
  user_id: string | null;
  name: string;
  group: string | null;
  is_system: boolean | null;
}

export type FieldErrors = Record<string, string>;

export interface ValidationFailure {
  ok: false;
  field?: string;
  message: string;
}

export type ValidationResult<T> = { ok: true; value: T } | ValidationFailure;

export interface CreateClothingInput {
  name: string;
  categoryId: string;
  uploadId: string;
  requestId: string;
  brand: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
  notes: string | null;
  tagIds: string[];
}

export interface UpdateClothingInput {
  patch: {
    name?: string;
    categoryId?: string;
    brand?: string | null;
    color?: string | null;
    style?: string | null;
    season?: string | null;
    notes?: string | null;
  };
  tagIds?: string[];
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function normalizeUtc(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

export function buildImageUrl(uploadId: string): string {
  return `/api/clothing/uploads/${uploadId}/image`;
}

export function categoryFromRow(row: CategoryRow): CategorySummary {
  return { id: row.id, name: row.name, isDefault: row.owner_id === null };
}

export function tagFromRow(row: TagRow): TagSummary {
  return {
    id: row.id,
    name: row.name,
    group: row.group ?? "自定义",
    isSystem: row.is_system === true,
  };
}

export function toClothingItem(
  row: ClothingItemRow,
  category: CategorySummary,
  uploadId: string | null,
  tags: TagSummary[]
): ClothingItemDto {
  return {
    id: row.id,
    name: row.name,
    category,
    imageUrl: uploadId ? buildImageUrl(uploadId) : row.image_url,
    brand: row.brand,
    color: row.color,
    style: row.style,
    season: row.season,
    notes: row.notes,
    tags,
    createdAt: normalizeUtc(row.created_at),
  };
}

function readObject(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  return body as Record<string, unknown>;
}

function readText(
  raw: unknown,
  options: { required: boolean; max: number; label: string }
): ValidationResult<string | null> {
  if (raw === undefined) {
    if (options.required) {
      return { ok: false, message: `请填写${options.label}` };
    }
    return { ok: true, value: null };
  }
  if (raw !== null && typeof raw !== "string") {
    return { ok: false, message: `${options.label}格式不正确` };
  }
  const trimmed = (raw ?? "").trim();
  if (trimmed.length === 0) {
    if (options.required) {
      return { ok: false, message: `请填写${options.label}` };
    }
    return { ok: true, value: null };
  }
  if (Array.from(trimmed).length > options.max) {
    return { ok: false, message: `${options.label}不能超过 ${options.max} 字` };
  }
  return { ok: true, value: trimmed };
}

function readUuid(raw: unknown, field: string, label: string): ValidationResult<string> {
  if (!isUuid(raw)) {
    return { ok: false, field, message: `请选择${label}` };
  }
  return { ok: true, value: raw };
}

export function readTagIds(raw: unknown): ValidationResult<string[]> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, field: "tagIds", message: "标签格式不正确" };
  }
  const ids: string[] = [];
  for (const item of raw) {
    if (!isUuid(item)) {
      return { ok: false, field: "tagIds", message: "标签格式不正确" };
    }
    if (!ids.includes(item)) {
      ids.push(item);
    }
  }
  return { ok: true, value: ids };
}

export function parseCreateClothingBody(body: unknown): ValidationResult<CreateClothingInput> {
  const object = readObject(body);
  if (!object) {
    return { ok: false, message: "请求体格式不正确" };
  }

  const name = readText(object.name, {
    required: true,
    max: NAME_MAX_LENGTH,
    label: "名称",
  });
  if (!name.ok) {
    return { ...name, field: name.field ?? "name" };
  }

  const categoryId = readUuid(object.categoryId, "categoryId", "分类");
  if (!categoryId.ok) return categoryId;

  const uploadId = readUuid(object.uploadId, "uploadId", "图片");
  if (!uploadId.ok) return uploadId;

  const requestId = readUuid(object.requestId, "requestId", "请求标识");
  if (!requestId.ok) return requestId;

  const optionalFields = readOptionalTexts(object);
  if (!optionalFields.ok) return optionalFields;

  const tagIds = readTagIds(object.tagIds);
  if (!tagIds.ok) return tagIds;

  return {
    ok: true,
    value: {
      name: name.value as string,
      categoryId: categoryId.value,
      uploadId: uploadId.value,
      requestId: requestId.value,
      ...optionalFields.value,
      tagIds: tagIds.value,
    },
  };
}

function readOptionalTexts(
  object: Record<string, unknown>
): ValidationResult<Omit<CreateClothingInput, "name" | "categoryId" | "uploadId" | "requestId" | "tagIds">> {
  const brand = readText(object.brand, { required: false, max: BRAND_MAX_LENGTH, label: "品牌" });
  if (!brand.ok) return { ...brand, field: "brand" };
  const color = readText(object.color, { required: false, max: COLOR_MAX_LENGTH, label: "颜色" });
  if (!color.ok) return { ...color, field: "color" };
  const style = readText(object.style, { required: false, max: STYLE_MAX_LENGTH, label: "风格" });
  if (!style.ok) return { ...style, field: "style" };
  const season = readText(object.season, { required: false, max: SEASON_MAX_LENGTH, label: "季节" });
  if (!season.ok) return { ...season, field: "season" };
  const notes = readText(object.notes, { required: false, max: NOTES_MAX_LENGTH, label: "备注" });
  if (!notes.ok) return { ...notes, field: "notes" };

  return {
    ok: true,
    value: {
      brand: brand.value,
      color: color.value,
      style: style.value,
      season: season.value,
      notes: notes.value,
    },
  };
}

type PatchTextField = "brand" | "color" | "style" | "season" | "notes";

const PATCH_TEXT_FIELDS: Array<{
  key: PatchTextField;
  max: number;
  label: string;
}> = [
  { key: "brand", max: BRAND_MAX_LENGTH, label: "品牌" },
  { key: "color", max: COLOR_MAX_LENGTH, label: "颜色" },
  { key: "style", max: STYLE_MAX_LENGTH, label: "风格" },
  { key: "season", max: SEASON_MAX_LENGTH, label: "季节" },
  { key: "notes", max: NOTES_MAX_LENGTH, label: "备注" },
];

export function parseUpdateClothingBody(body: unknown): ValidationResult<UpdateClothingInput> {
  const object = readObject(body);
  if (!object) {
    return { ok: false, message: "请求体格式不正确" };
  }

  const allowed = new Set(["name", "categoryId", "brand", "color", "style", "season", "notes", "tagIds"]);
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) {
      return { ok: false, field: key, message: "不支持的更新字段" };
    }
  }

  const patch: UpdateClothingInput["patch"] = {};

  if ("name" in object) {
    const name = readText(object.name, { required: true, max: NAME_MAX_LENGTH, label: "名称" });
    if (!name.ok) return { ...name, field: "name" };
    patch.name = name.value as string;
  }

  if ("categoryId" in object) {
    const categoryId = readUuid(object.categoryId, "categoryId", "分类");
    if (!categoryId.ok) return categoryId;
    patch.categoryId = categoryId.value;
  }

  for (const field of PATCH_TEXT_FIELDS) {
    if (!(field.key in object)) continue;
    const text = readText(object[field.key], {
      required: false,
      max: field.max,
      label: field.label,
    });
    if (!text.ok) return { ...text, field: field.key };
    patch[field.key] = text.value;
  }

  let tagIds: string[] | undefined;
  if ("tagIds" in object) {
    const parsed = readTagIds(object.tagIds);
    if (!parsed.ok) return parsed;
    tagIds = parsed.value;
  }

  if (Object.keys(patch).length === 0 && tagIds === undefined) {
    return { ok: false, message: "没有需要更新的字段" };
  }

  return { ok: true, value: { patch, tagIds } };
}

export interface SuggestionValues {
  categoryId: string | null;
  color: string | null;
  style: string | null;
  season: string | null;
}

export interface SuggestionTargets {
  categoryId: string;
  color: string;
  style: string;
  season: string;
}

/**
 * AI 建议回填规则：只填空且未被用户编辑过的字段；
 * 分类必须在当前可选分类中，其余建议为 null 时保持原值。
 * 材质不进入表单，标签不由此函数处理。
 */
export function applySuggestions(
  current: SuggestionTargets,
  touched: ReadonlySet<string>,
  suggestions: SuggestionValues,
  availableCategoryIds: ReadonlySet<string>
): SuggestionTargets {
  const canFill = (field: keyof SuggestionTargets) =>
    !touched.has(field) && current[field].trim() === "";

  const nextCategory =
    canFill("categoryId") &&
    suggestions.categoryId !== null &&
    availableCategoryIds.has(suggestions.categoryId)
      ? suggestions.categoryId
      : current.categoryId;

  return {
    categoryId: nextCategory,
    color: canFill("color") ? suggestions.color ?? current.color : current.color,
    style: canFill("style") ? suggestions.style ?? current.style : current.style,
    season: canFill("season") ? suggestions.season ?? current.season : current.season,
  };
}

/**
 * C3：显式采用的判断与自动回填解耦。
 * 自动回填只填空且未被用户编辑的字段；显式采用只要建议值存在且（分类）在当前可选项中即可，
 * 允许用户主动覆盖已手填的非空值。
 */
export function canAdoptSuggestion(
  suggestionValue: string | null,
  allowedValues?: ReadonlySet<string>
): boolean {
  if (!suggestionValue) return false;
  if (allowedValues && !allowedValues.has(suggestionValue)) return false;
  return true;
}

export function parsePage(raw: string | undefined): number {
  const value = Number(raw ?? "1");
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.floor(value);
}

export interface ClothingListFilters {
  categoryId?: string;
  q?: string;
  brand?: string;
  season?: string;
  style?: string;
  tagId?: string;
  page: number;
}

function parseOptionalBoundedText(
  raw: string | undefined,
  max: number,
  field: string,
  label: string
): ValidationResult<string | undefined> {
  if (raw === undefined) return { ok: true, value: undefined };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: undefined };
  if (Array.from(trimmed).length > max) {
    return { ok: false, field, message: `${label}不能超过 ${max} 字` };
  }
  return { ok: true, value: trimmed };
}

function parseOptionalUuid(
  raw: string | undefined,
  field: string,
  label: string
): ValidationResult<string | undefined> {
  if (raw === undefined || raw.trim() === "") return { ok: true, value: undefined };
  if (!isUuid(raw.trim())) {
    return { ok: false, field, message: `${label}格式不正确` };
  }
  return { ok: true, value: raw.trim() };
}

/** 列表查询：分类、关键字、品牌、季节、风格、标签与分页同时生效。 */
export function parseClothingListFilters(input: {
  categoryId?: string;
  q?: string;
  brand?: string;
  season?: string;
  style?: string;
  tagId?: string;
  page?: string;
}): ValidationResult<ClothingListFilters> {
  const categoryId = parseOptionalUuid(input.categoryId, "categoryId", "分类标识");
  if (!categoryId.ok) return categoryId;
  const tagId = parseOptionalUuid(input.tagId, "tagId", "标签标识");
  if (!tagId.ok) return tagId;
  const q = parseOptionalBoundedText(input.q, SEARCH_QUERY_MAX_LENGTH, "q", "搜索关键字");
  if (!q.ok) return q;
  const brand = parseOptionalBoundedText(input.brand, BRAND_MAX_LENGTH, "brand", "品牌");
  if (!brand.ok) return brand;
  const season = parseOptionalBoundedText(input.season, SEASON_MAX_LENGTH, "season", "季节");
  if (!season.ok) return season;
  const style = parseOptionalBoundedText(input.style, STYLE_MAX_LENGTH, "style", "风格");
  if (!style.ok) return style;

  return {
    ok: true,
    value: {
      categoryId: categoryId.value,
      q: q.value,
      brand: brand.value,
      season: season.value,
      style: style.value,
      tagId: tagId.value,
      page: parsePage(input.page),
    },
  };
}

export function parseTagName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { ok: false, field: "name", message: "标签名称格式不正确" };
  }
  const name = raw.trim();
  if (!name) {
    return { ok: false, field: "name", message: "请填写标签名称" };
  }
  if (Array.from(name).length > TAG_NAME_MAX_LENGTH) {
    return { ok: false, field: "name", message: `标签名称不能超过 ${TAG_NAME_MAX_LENGTH} 字` };
  }
  return { ok: true, value: name };
}

export function wardrobeHref(
  path: string,
  location: ClothingListFilters,
  itemId?: string
): string {
  const params = new URLSearchParams();
  if (location.categoryId) params.set("categoryId", location.categoryId);
  if (location.q) params.set("q", location.q);
  if (location.brand) params.set("brand", location.brand);
  if (location.season) params.set("season", location.season);
  if (location.style) params.set("style", location.style);
  if (location.tagId) params.set("tagId", location.tagId);
  if (location.page > 1) params.set("page", String(location.page));

  const query = params.size ? `?${params}` : "";
  const anchor = itemId ? `#clothing-${itemId}` : "";
  return `${path}${query}${anchor}`;
}

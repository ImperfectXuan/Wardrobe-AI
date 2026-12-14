import {
  parseClothingListFilters,
  parsePage,
  wardrobeHref,
  type ClothingListFilters,
  type ValidationResult,
} from "./entries";

type SearchValue = string | string[] | undefined;

export type WardrobeSearch = {
  categoryId?: SearchValue;
  page?: SearchValue;
  q?: SearchValue;
  brand?: SearchValue;
  season?: SearchValue;
  style?: SearchValue;
  tagId?: SearchValue;
};

export type WardrobeLocation = ClothingListFilters;

function first(value: SearchValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export function readWardrobeLocation(
  search: WardrobeSearch
): ValidationResult<WardrobeLocation> {
  return parseClothingListFilters({
    categoryId: first(search.categoryId),
    page: first(search.page),
    q: first(search.q),
    brand: first(search.brand),
    season: first(search.season),
    style: first(search.style),
    tagId: first(search.tagId),
  });
}

export { wardrobeHref };

export function fallbackWardrobeLocation(search: WardrobeSearch): WardrobeLocation {
  const parsed = readWardrobeLocation(search);
  if (parsed.ok) return parsed.value;
  return { page: parsePage(first(search.page)) };
}

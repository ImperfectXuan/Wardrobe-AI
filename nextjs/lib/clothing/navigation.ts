import { isUuid, parsePage } from "./entries";

export type WardrobeSearch = { categoryId?: string | string[]; page?: string | string[] };

export interface WardrobeLocation {
  categoryId?: string;
  page: number;
}

export function readWardrobeLocation(search: WardrobeSearch): WardrobeLocation {
  return {
    categoryId:
      typeof search.categoryId === "string" && isUuid(search.categoryId)
        ? search.categoryId
        : undefined,
    page: parsePage(typeof search.page === "string" ? search.page : undefined),
  };
}

export function wardrobeHref(
  path: string,
  { categoryId, page }: WardrobeLocation,
  itemId?: string
): string {
  const params = new URLSearchParams();
  if (categoryId) params.set("categoryId", categoryId);
  if (page > 1) params.set("page", String(page));

  const query = params.size ? `?${params}` : "";
  const anchor = itemId ? `#clothing-${itemId}` : "";
  return `${path}${query}${anchor}`;
}

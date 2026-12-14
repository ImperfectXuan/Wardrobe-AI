import { NextResponse } from "next/server";

export interface CategoryResponse {
  id: string;
  name: string;
  isDefault: boolean;
}

export function categoryJson(status: number, category: CategoryResponse) {
  return NextResponse.json(category, { status });
}

export function apiError(status: number, code: string, message: string, field?: string) {
  return NextResponse.json(
    { error: { code, message, ...(field ? { field } : {}) } },
    { status }
  );
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

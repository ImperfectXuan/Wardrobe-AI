/**
 * 自定义标签写入。读取仍走 listTags；系统标签与他人标签不可改。
 */

import { createServiceSupabase } from "@/lib/supabase/server";
import { parseTagName, tagFromRow, type TagRow, type TagSummary } from "./entries";
import { ClothingEntryError } from "./entry-service";

export type TagMutationCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "TAG_NAME_CONFLICT"
  | "TAG_SYSTEM_LOCKED";

export class TagMutationError extends Error {
  readonly code: TagMutationCode;
  readonly field?: string;

  constructor(code: TagMutationCode, message: string, field?: string) {
    super(message);
    this.name = "TagMutationError";
    this.code = code;
    this.field = field;
  }
}

interface TagOwnerRow extends TagRow {
  is_system: boolean | null;
}

function sameName(left: string, right: string): boolean {
  return left.localeCompare(right, "zh-CN", { sensitivity: "accent" }) === 0;
}

async function listVisibleTags(userId: string): Promise<TagOwnerRow[]> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("tags")
    .select("*")
    .or(`is_system.eq.true,user_id.eq.${userId}`);

  if (error) {
    throw new ClothingEntryError(`list tags for mutation: ${error.message}`);
  }
  return (data ?? []) as TagOwnerRow[];
}

function assertNameAvailable(tags: TagOwnerRow[], name: string, exceptId?: string) {
  const conflict = tags.find((tag) => tag.id !== exceptId && sameName(tag.name, name));
  if (conflict) {
    throw new TagMutationError("TAG_NAME_CONFLICT", "标签已存在", "name");
  }
}

async function loadMutableTag(userId: string, id: string): Promise<TagOwnerRow> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase.from("tags").select("*").eq("id", id).maybeSingle();
  if (error) {
    throw new ClothingEntryError(`load tag: ${error.message}`);
  }

  const row = data as TagOwnerRow | null;
  if (!row || (row.user_id && row.user_id !== userId)) {
    throw new TagMutationError("NOT_FOUND", "标签不存在");
  }
  if (row.is_system || !row.user_id) {
    throw new TagMutationError("TAG_SYSTEM_LOCKED", "系统标签不能修改或删除");
  }
  return row;
}

function isUniqueViolation(error: { code?: string; message?: string }): boolean {
  return error.code === "23505" || (error.message ?? "").includes("duplicate key");
}

export async function createUserTag(userId: string, rawName: unknown): Promise<TagSummary> {
  const parsed = parseTagName(rawName);
  if (!parsed.ok) {
    throw new TagMutationError("VALIDATION_ERROR", parsed.message, parsed.field);
  }

  const visible = await listVisibleTags(userId);
  assertNameAvailable(visible, parsed.value);

  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("tags")
    .insert({
      user_id: userId,
      name: parsed.value,
      group: "自定义",
      is_system: false,
    })
    .select("*")
    .single();

  if (error) {
    if (isUniqueViolation(error)) {
      throw new TagMutationError("TAG_NAME_CONFLICT", "标签已存在", "name");
    }
    throw new ClothingEntryError(`create tag: ${error.message}`);
  }
  return tagFromRow(data as TagRow);
}

export async function renameUserTag(
  userId: string,
  id: string,
  rawName: unknown
): Promise<TagSummary> {
  const parsed = parseTagName(rawName);
  if (!parsed.ok) {
    throw new TagMutationError("VALIDATION_ERROR", parsed.message, parsed.field);
  }

  await loadMutableTag(userId, id);
  const visible = await listVisibleTags(userId);
  assertNameAvailable(visible, parsed.value, id);

  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("tags")
    .update({ name: parsed.value })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("is_system", false)
    .select("*")
    .maybeSingle();

  if (error) {
    if (isUniqueViolation(error)) {
      throw new TagMutationError("TAG_NAME_CONFLICT", "标签已存在", "name");
    }
    throw new ClothingEntryError(`rename tag: ${error.message}`);
  }
  if (!data) {
    throw new TagMutationError("NOT_FOUND", "标签不存在");
  }
  return tagFromRow(data as TagRow);
}

export async function deleteUserTag(userId: string, id: string): Promise<void> {
  await loadMutableTag(userId, id);
  const supabase = await createServiceSupabase();
  const { error } = await supabase
    .from("tags")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .eq("is_system", false);

  if (error) {
    throw new ClothingEntryError(`delete tag: ${error.message}`);
  }
}

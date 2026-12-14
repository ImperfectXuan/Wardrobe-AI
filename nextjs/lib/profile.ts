/**
 * 当前用户资料与私有头像。头像对象只放在本人前缀下，页面通过鉴权路由读取。
 */

import { randomUUID } from "crypto";
import { createServerSupabase } from "@/lib/supabase/server";
import { getObjectBuffer, putObject, removeObject } from "@/lib/minio";
import { validateDecodableImage } from "@/lib/clothing/image-validate";
import { MAX_IMAGE_BYTES } from "@/lib/clothing/uploads";
import type { ImageValidationFailure } from "@/lib/clothing/image-validate";

export const NICKNAME_MAX_LENGTH = 100;
export const AVATAR_PREVIEW_PATH = "/api/auth/avatar";

export interface ProfileView {
  id: string;
  email: string;
  nickname: string | null;
  avatarUrl: string | null;
}

export type ProfileFieldError = {
  field?: string;
  message: string;
};

export type NicknameResult =
  | { ok: true; value: string | null }
  | { ok: false; field?: string; message: string };

export function parseNickname(raw: unknown): NicknameResult {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") {
    return { ok: false, field: "nickname", message: "昵称格式不正确" };
  }
  const nickname = raw.trim();
  if (!nickname) return { ok: true, value: null };
  if (Array.from(nickname).length > NICKNAME_MAX_LENGTH) {
    return {
      ok: false,
      field: "nickname",
      message: `昵称不能超过 ${NICKNAME_MAX_LENGTH} 字`,
    };
  }
  return { ok: true, value: nickname };
}

export function isOwnAvatarObjectKey(userId: string, key: string): boolean {
  const prefix = `users/${userId}/avatars/`;
  if (!key.startsWith(prefix) || key.includes("..")) return false;
  return /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key.slice(prefix.length));
}

export function mediaTypeForAvatarKey(key: string): string {
  if (key.toLowerCase().endsWith(".png")) return "image/png";
  if (key.toLowerCase().endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function nicknameFromMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const nickname = (metadata as { nickname?: unknown }).nickname;
  return typeof nickname === "string" && nickname.trim() ? nickname.trim() : null;
}

export function avatarPreviewFor(userId: string, objectKey: string | null): string | null {
  if (!objectKey || !isOwnAvatarObjectKey(userId, objectKey)) return null;
  return AVATAR_PREVIEW_PATH;
}

export async function getOwnProfile(): Promise<ProfileView | null> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("nickname, avatar_url")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    throw new Error(`load profile: ${error.message}`);
  }

  const row = data as { nickname: string | null; avatar_url: string | null } | null;
  return {
    id: user.id,
    email: user.email ?? "",
    nickname: row?.nickname ?? nicknameFromMetadata(user.user_metadata),
    avatarUrl: avatarPreviewFor(user.id, row?.avatar_url ?? null),
  };
}

export interface ProfileUpdate {
  nickname?: string | null;
  avatar?: Buffer;
}

export type ProfileUpdateResult =
  | { ok: true; profile: ProfileView }
  | { ok: false; status: number; code: string; message: string; field?: string };

export async function updateOwnProfile(update: ProfileUpdate): Promise<ProfileUpdateResult> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, status: 401, code: "AUTH_REQUIRED", message: "请先登录" };
  }

  if (update.nickname === undefined && !update.avatar) {
    return { ok: false, status: 400, code: "VALIDATION_ERROR", message: "没有需要保存的内容" };
  }

  let nickname = update.nickname;
  if (nickname !== undefined) {
    const parsed = parseNickname(nickname);
    if (!parsed.ok) {
      return {
        ok: false,
        status: 400,
        code: "VALIDATION_ERROR",
        message: parsed.message,
        field: parsed.field,
      };
    }
    nickname = parsed.value;
  }

  const { data: existing, error: existingError } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();
  if (existingError) {
    throw new Error(`read profile: ${existingError.message}`);
  }
  const previousKey = (existing as { avatar_url: string | null } | null)?.avatar_url ?? null;

  let nextKey: string | undefined;
  if (update.avatar) {
    if (update.avatar.byteLength === 0) {
      return { ok: false, status: 400, code: "INVALID_IMAGE", message: "图片内容为空", field: "avatar" };
    }
    if (update.avatar.byteLength > MAX_IMAGE_BYTES) {
      return { ok: false, status: 413, code: "IMAGE_TOO_LARGE", message: "图片不能超过 10 MB", field: "avatar" };
    }
    const validated = await validateDecodableImage(update.avatar);
    if (!validated.ok) {
      const failure: ImageValidationFailure = validated.failure;
      return {
        ok: false,
        status: failure.code === "UNSUPPORTED_IMAGE_TYPE" ? 415 : 400,
        code: failure.code,
        message: failure.message,
        field: "avatar",
      };
    }
    nextKey = `users/${user.id}/avatars/${randomUUID()}.${validated.image.extension}`;
    try {
      await putObject(nextKey, update.avatar, validated.image.mediaType);
    } catch (error) {
      console.error("Avatar upload failed", {
        userId: user.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return { ok: false, status: 503, code: "STORAGE_UNAVAILABLE", message: "图片存储暂不可用，请稍后重试" };
    }
  }

  const payload: { id: string; nickname?: string | null; avatar_url?: string } = { id: user.id };
  if (nickname !== undefined) payload.nickname = nickname;
  if (nextKey) payload.avatar_url = nextKey;

  const { error: saveError } = await supabase.from("profiles").upsert(payload, { onConflict: "id" });
  if (saveError) {
    if (nextKey) {
      await removeObject(nextKey).catch((error: unknown) => {
        console.error("Failed to roll back avatar object", {
          userId: user.id,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }
    throw new Error(`save profile: ${saveError.message}`);
  }

  if (nextKey && previousKey && previousKey !== nextKey && isOwnAvatarObjectKey(user.id, previousKey)) {
    await removeObject(previousKey).catch((error: unknown) => {
      console.error("Failed to remove previous avatar", {
        userId: user.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  const profile = await getOwnProfile();
  if (!profile) {
    return { ok: false, status: 401, code: "AUTH_REQUIRED", message: "请先登录" };
  }
  return { ok: true, profile };
}

export async function readOwnAvatar(): Promise<
  | { ok: true; body: Buffer; mediaType: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, status: 401, code: "AUTH_REQUIRED", message: "请先登录后再查看头像" };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Failed to load avatar profile", {
      userId: user.id,
      error: error.message,
    });
    return { ok: false, status: 503, code: "STORAGE_UNAVAILABLE", message: "图片存储暂不可用，请稍后重试" };
  }

  const key = (data as { avatar_url: string | null } | null)?.avatar_url ?? null;
  if (!key || !isOwnAvatarObjectKey(user.id, key)) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "头像不存在" };
  }

  try {
    const body = await getObjectBuffer(key);
    return { ok: true, body, mediaType: mediaTypeForAvatarKey(key) };
  } catch (error) {
    console.error("Failed to read avatar object", {
      userId: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, status: 503, code: "STORAGE_UNAVAILABLE", message: "图片存储暂不可用，请稍后重试" };
  }
}

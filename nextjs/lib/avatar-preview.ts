export const AVATAR_PREVIEW_PATH = "/api/auth/avatar";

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

/** 用对象文件名做版本，避免顶栏复用旧的 img 地址，同时不暴露存储路径。 */
export function avatarPreviewFor(userId: string, objectKey: string | null): string | null {
  if (!objectKey || !isOwnAvatarObjectKey(userId, objectKey)) return null;
  const fileName = objectKey.slice(objectKey.lastIndexOf("/") + 1);
  const version = fileName.replace(/\.(jpg|png|webp)$/i, "");
  return `${AVATAR_PREVIEW_PATH}?v=${encodeURIComponent(version)}`;
}

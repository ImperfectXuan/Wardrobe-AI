import { randomUUID } from "crypto";
import { createServiceSupabase } from "@/lib/supabase/server";
import {
  getObjectBuffer,
  presignedGetObject,
  putObject,
  removeObject,
} from "@/lib/minio";
import type {
  SupportedImageMediaType,
  UploadRecord,
  UploadResult,
  UploadStatus,
} from "@/lib/clothing/types";

export const MAX_IMAGE_BYTES = 10_485_760;
export const TEMP_UPLOAD_TTL_HOURS = 24;
const RECOGNITION_SIGNED_URL_TTL_SECONDS = 300;

export function previewUrlFor(uploadId: string): string {
  return `/api/clothing/uploads/${uploadId}/image`;
}

interface DetectedImage {
  mediaType: SupportedImageMediaType;
  extension: string;
}

/** 按文件头判定真实格式，拒绝伪装扩展名 */
export function detectImageType(buffer: Buffer): DetectedImage | null {
  if (buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mediaType: "image/jpeg", extension: "jpg" };
  }

  const pngSignature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (buffer.subarray(0, 8).equals(pngSignature)) {
    return { mediaType: "image/png", extension: "png" };
  }

  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { mediaType: "image/webp", extension: "webp" };
  }

  return null;
}

export function isSupportedImageType(mediaType: string): mediaType is SupportedImageMediaType {
  return (
    mediaType === "image/jpeg" ||
    mediaType === "image/png" ||
    mediaType === "image/webp"
  );
}

function rowToRecord(row: {
  id: string;
  user_id: string;
  object_key: string;
  media_type: string;
  byte_size: number | string;
  status: string;
  expires_at: string | null;
  clothing_id: string | null;
  created_at: string;
}): UploadRecord {
  return {
    id: row.id,
    userId: row.user_id,
    objectKey: row.object_key,
    mediaType: row.media_type as SupportedImageMediaType,
    byteSize: Number(row.byte_size),
    status: row.status as UploadStatus,
    expiresAt: row.expires_at,
    clothingId: row.clothing_id,
    createdAt: row.created_at,
  };
}

function isExpired(record: UploadRecord, now = new Date()): boolean {
  if (record.status === "attached") return false;
  if (!record.expiresAt) return true;
  return new Date(record.expiresAt).getTime() <= now.getTime();
}

export async function createUploadRecord(
  userId: string,
  mediaType: SupportedImageMediaType,
  byteSize: number
): Promise<UploadRecord> {
  const supabase = await createServiceSupabase();
  const objectKey = `users/${userId}/uploads/${randomUUID()}.${mediaType === "image/jpeg" ? "jpg" : mediaType === "image/png" ? "png" : "webp"}`;
  const expiresAt = new Date(
    Date.now() + TEMP_UPLOAD_TTL_HOURS * 60 * 60 * 1000
  ).toISOString();

  const { data, error } = await supabase
    .from("clothing_uploads")
    .insert({
      user_id: userId,
      object_key: objectKey,
      media_type: mediaType,
      byte_size: byteSize,
      status: "uploading",
      expires_at: expiresAt,
    })
    .select(
      "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at"
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Failed to create upload record");
  }
  return rowToRecord(data);
}

/** 仅允许 uploading → ready；清理接管后不返回有效标识 */
export async function markUploadReady(uploadId: string): Promise<UploadRecord | null> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_uploads")
    .update({ status: "ready", updated_at: new Date().toISOString() })
    .eq("id", uploadId)
    .eq("status", "uploading")
    .gt("expires_at", new Date().toISOString())
    .select(
      "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at"
    )
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return data ? rowToRecord(data) : null;
}

export async function getUploadRecord(
  uploadId: string,
  userId: string
): Promise<UploadRecord | null> {
  const supabase = await createServiceSupabase();
  const { data, error } = await supabase
    .from("clothing_uploads")
    .select(
      "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at"
    )
    .eq("id", uploadId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return data ? rowToRecord(data) : null;
}

export type UploadReadResult =
  | { ok: true; record: UploadRecord }
  | { ok: false; reason: "NOT_FOUND" | "UPLOAD_EXPIRED" | "NOT_READY" };

export async function getReadableUpload(
  uploadId: string,
  userId: string
): Promise<UploadReadResult> {
  const record = await getUploadRecord(uploadId, userId);
  if (!record) return { ok: false, reason: "NOT_FOUND" };

  if (record.status === "attached") return { ok: true, record };
  if (record.status === "deleting") return { ok: false, reason: "NOT_FOUND" };
  if (isExpired(record)) return { ok: false, reason: "UPLOAD_EXPIRED" };
  if (record.status !== "ready") {
    return { ok: false, reason: "NOT_READY" };
  }
  return { ok: true, record };
}

/**
 * 识别用短时签名地址。仅接受本人、未过期的 ready 记录。
 * 调用方须先完成会话校验并传入已验证 userId。
 */
export async function getRecognitionImageUrl(
  uploadId: string,
  userId: string
): Promise<string | null> {
  const record = await getUploadRecord(uploadId, userId);
  if (!record) return null;
  if (record.status !== "ready") return null;
  if (isExpired(record)) return null;

  return presignedGetObject(record.objectKey, RECOGNITION_SIGNED_URL_TTL_SECONDS);
}

export async function readUploadObject(objectKey: string): Promise<Buffer> {
  return getObjectBuffer(objectKey);
}

export async function storeUploadObject(
  objectKey: string,
  body: Buffer,
  mediaType: SupportedImageMediaType
): Promise<void> {
  await putObject(objectKey, body, mediaType);
}

export async function deleteUploadObject(objectKey: string): Promise<void> {
  await removeObject(objectKey);
}

export interface UploadCreated extends UploadResult {
  record: UploadRecord;
}

/**
 * 上传主流程：校验后的字节写入临时记录与私有桶。
 * 对象写入成功但清理已接管时，回滚对象并抛出 UPLOAD_EXPIRED。
 */
export async function createImageUpload(
  userId: string,
  body: Buffer,
  mediaType: SupportedImageMediaType
): Promise<UploadCreated> {
  const record = await createUploadRecord(userId, mediaType, body.byteLength);

  try {
    await storeUploadObject(record.objectKey, body, mediaType);
  } catch (error) {
    await deleteUploadQuietly(record.objectKey);
    await hardDeleteUploadRecord(record.id);
    throw error;
  }

  const ready = await markUploadReady(record.id);
  if (!ready) {
    await deleteUploadQuietly(record.objectKey);
    throw new UploadTakenError();
  }

  return {
    uploadId: ready.id,
    previewUrl: previewUrlFor(ready.id),
    record: ready,
  };
}

export class UploadTakenError extends Error {
  constructor() {
    super("Upload was claimed by cleanup before completion");
    this.name = "UploadTakenError";
  }
}

async function deleteUploadQuietly(objectKey: string): Promise<void> {
  try {
    await removeObject(objectKey);
  } catch (error) {
    console.error("Failed to remove orphan upload object", {
      objectKey,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function hardDeleteUploadRecord(uploadId: string): Promise<void> {
  const supabase = await createServiceSupabase();
  const { error } = await supabase
    .from("clothing_uploads")
    .delete()
    .eq("id", uploadId)
    .eq("status", "uploading");
  if (error) {
    console.error("Failed to delete upload record", {
      uploadId,
      error: error.message,
    });
  }
}

export interface CleanupResult {
  scanned: number;
  deleted: number;
  failed: number;
}

/**
 * 清理过期的 uploading/ready 与未完成的 deleting。
 * 先置 deleting 再删对象；删除失败保留 deleting 供重试。
 * 与保存事务争用同一行：只清理 expires_at 已过期且非 attached 的记录。
 */
export async function cleanupExpiredUploads(
  now: Date = new Date()
): Promise<CleanupResult> {
  const supabase = await createServiceSupabase();
  const nowIso = now.toISOString();

  const { data: candidates, error: selectError } = await supabase
    .from("clothing_uploads")
    .select(
      "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at,updated_at"
    )
    .neq("status", "attached")
    .lt("expires_at", nowIso);

  if (selectError) {
    throw new Error(selectError.message);
  }

  const targets = (candidates ?? []).map(rowToRecord);
  const seen = new Set<string>();
  let deleted = 0;
  let failed = 0;

  for (const record of targets) {
    if (seen.has(record.id)) continue;
    seen.add(record.id);

    // 置为 deleting，抢在录入绑定之前认领
    const { error: claimError } = await supabase
      .from("clothing_uploads")
      .update({ status: "deleting", updated_at: nowIso })
      .eq("id", record.id)
      .in("status", ["uploading", "ready", "deleting"])
      .neq("status", "attached");

    if (claimError) {
      failed += 1;
      console.error("Cleanup failed to claim upload", {
        uploadId: record.id,
        error: claimError.message,
      });
      continue;
    }

    try {
      await removeObject(record.objectKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const notFound =
        message.toLowerCase().includes("not found") ||
        message.toLowerCase().includes("nosuchkey");
      if (!notFound) {
        failed += 1;
        console.error("Cleanup failed to remove object", {
          uploadId: record.id,
          objectKey: record.objectKey,
          error: message,
        });
        continue;
      }
    }

    const { error: deleteError } = await supabase
      .from("clothing_uploads")
      .delete()
      .eq("id", record.id)
      .eq("status", "deleting");

    if (deleteError) {
      failed += 1;
      console.error("Cleanup failed to delete upload row", {
        uploadId: record.id,
        error: deleteError.message,
      });
      continue;
    }
    deleted += 1;
  }

  return { scanned: seen.size, deleted, failed };
}

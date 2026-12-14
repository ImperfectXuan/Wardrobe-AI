import { randomUUID } from "crypto";
import { createServiceSupabase } from "@/lib/supabase/server";
import {
  getObjectBuffer,
  presignedGetObject,
  putObject,
  removeObject,
} from "@/lib/minio";
import {
  type CleanupDeps,
  type CleanupResult,
  isObjectMissingError,
  runUploadCleanup,
} from "@/lib/clothing/cleanup";
import type {
  SupportedImageMediaType,
  UploadRecord,
  UploadResult,
  UploadStatus,
} from "@/lib/clothing/types";

export type { CleanupDeps, CleanupResult };
export { isObjectMissingError, runUploadCleanup };

export const MAX_IMAGE_BYTES = 10_485_760;
export const TEMP_UPLOAD_TTL_HOURS = 24;
const RECOGNITION_SIGNED_URL_TTL_SECONDS = 300;

export function previewUrlFor(uploadId: string): string {
  return `/api/clothing/uploads/${uploadId}/image`;
}

export function isSupportedImageType(
  mediaType: string
): mediaType is SupportedImageMediaType {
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
  const extension =
    mediaType === "image/jpeg" ? "jpg" : mediaType === "image/png" ? "png" : "webp";
  const objectKey = `users/${userId}/uploads/${randomUUID()}.${extension}`;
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
export async function markUploadReady(
  uploadId: string
): Promise<UploadRecord | null> {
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

export type RecognitionImageResult =
  | { ok: true; url: string; mediaType: SupportedImageMediaType }
  | { ok: false; reason: "NOT_FOUND" | "UPLOAD_EXPIRED" | "NOT_READY" };

/**
 * 识别用短时签名地址。仅接受本人、未过期的 ready 记录。
 * 调用方须先完成会话校验并传入已验证 userId。
 * 不在此处记录签名地址。
 */
export async function getRecognitionImageUrl(
  uploadId: string,
  userId: string
): Promise<RecognitionImageResult> {
  const record = await getUploadRecord(uploadId, userId);
  if (!record) return { ok: false, reason: "NOT_FOUND" };
  if (record.status === "deleting") return { ok: false, reason: "NOT_FOUND" };
  if (isExpired(record)) return { ok: false, reason: "UPLOAD_EXPIRED" };
  if (record.status !== "ready") {
    return { ok: false, reason: "NOT_READY" };
  }

  const url = await presignedGetObject(
    record.objectKey,
    RECOGNITION_SIGNED_URL_TTL_SECONDS
  );
  return { ok: true, url, mediaType: record.mediaType };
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

export class UploadTakenError extends Error {
  constructor() {
    super("Upload was claimed by cleanup before completion");
    this.name = "UploadTakenError";
  }
}

/**
 * 对象删除失败时保留 deleting 供清理重试，不直接丢行。
 */
async function compensateFailedUpload(
  record: UploadRecord,
  options: { objectMayExist: boolean }
): Promise<void> {
  if (options.objectMayExist) {
    try {
      await removeObject(record.objectKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const notFound = isObjectMissing(message);
      if (!notFound) {
        await markUploadDeletingForRetry(record.id);
        console.error("Upload compensation deferred to cleanup", {
          uploadId: record.id,
          error: message,
        });
        return;
      }
    }
  }

  await hardDeleteUploadRecord(record.id);
}

function isObjectMissing(message: string): boolean {
  return isObjectMissingError(message);
}

async function markUploadDeletingForRetry(uploadId: string): Promise<void> {
  const supabase = await createServiceSupabase();
  const { error } = await supabase
    .from("clothing_uploads")
    .update({ status: "deleting", updated_at: new Date().toISOString() })
    .eq("id", uploadId)
    .neq("status", "attached")
    .neq("status", "deleting");
  if (error) {
    console.error("Failed to mark upload deleting for retry", {
      uploadId,
      error: error.message,
    });
  }
}

async function hardDeleteUploadRecord(uploadId: string): Promise<void> {
  const supabase = await createServiceSupabase();
  const { error } = await supabase
    .from("clothing_uploads")
    .delete()
    .eq("id", uploadId)
    .in("status", ["uploading", "deleting"]);
  if (error) {
    console.error("Failed to delete upload record", {
      uploadId,
      error: error.message,
    });
  }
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
    await compensateFailedUpload(record, { objectMayExist: true });
    throw error;
  }

  const ready = await markUploadReady(record.id);
  if (!ready) {
    await compensateFailedUpload(record, { objectMayExist: true });
    throw new UploadTakenError();
  }

  return {
    uploadId: ready.id,
    previewUrl: previewUrlFor(ready.id),
    record: ready,
  };
}

/** 仅由服务端任务调用；可注入替身做受控测试 */
export async function cleanupExpiredUploads(
  now: Date = new Date(),
  deps: CleanupDeps = defaultCleanupDeps()
): Promise<CleanupResult> {
  return runUploadCleanup(now, deps);
}

function defaultCleanupDeps(): CleanupDeps {
  return {
    async listExpiredCandidates(nowIso: string): Promise<UploadRecord[]> {
      const supabase = await createServiceSupabase();
      const { data, error } = await supabase
        .from("clothing_uploads")
        .select(
          "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at"
        )
        .neq("status", "attached")
        .lt("expires_at", nowIso);
      if (error) {
        throw new Error(error.message);
      }
      return (data ?? []).map(rowToRecord);
    },

    async claimForDeletion(record, nowIso): Promise<UploadRecord | null> {
      const supabase = await createServiceSupabase();
      const { data, error } = await supabase
        .from("clothing_uploads")
        .update({ status: "deleting", updated_at: nowIso })
        .eq("id", record.id)
        .in("status", ["uploading", "ready", "deleting"])
        .neq("status", "attached")
        .lt("expires_at", nowIso)
        .select(
          "id,user_id,object_key,media_type,byte_size,status,expires_at,clothing_id,created_at"
        );
      if (error) {
        throw new Error(error.message);
      }
      if (!data || data.length === 0) {
        return null;
      }
      return rowToRecord(data[0]);
    },

    async removeObject(objectKey: string): Promise<void> {
      await removeObject(objectKey);
    },

    async deleteRecord(uploadId: string): Promise<void> {
      const supabase = await createServiceSupabase();
      const { error } = await supabase
        .from("clothing_uploads")
        .delete()
        .eq("id", uploadId)
        .eq("status", "deleting");
      if (error) {
        throw new Error(error.message);
      }
    },
  };
}

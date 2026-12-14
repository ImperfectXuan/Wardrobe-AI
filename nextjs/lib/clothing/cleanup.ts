import type { UploadRecord } from "@/lib/clothing/types";

export interface CleanupResult {
  scanned: number;
  deleted: number;
  failed: number;
  skipped: number;
}

export interface CleanupDeps {
  listExpiredCandidates(nowIso: string): Promise<UploadRecord[]>;
  /** 原子认领；未命中返回 null，此时不得删除对象 */
  claimForDeletion(
    record: UploadRecord,
    nowIso: string
  ): Promise<UploadRecord | null>;
  removeObject(objectKey: string): Promise<void>;
  deleteRecord(uploadId: string): Promise<void>;
}

export function isObjectMissingError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes("not found") || lower.includes("nosuchkey");
}

/**
 * 清理过期的 uploading/ready 与未完成的 deleting。
 * 必须在认领成功后才删除对象；删除失败保留 deleting 供重试。
 */
export async function runUploadCleanup(
  now: Date,
  deps: CleanupDeps
): Promise<CleanupResult> {
  const nowIso = now.toISOString();
  const targets = await deps.listExpiredCandidates(nowIso);
  const seen = new Set<string>();
  let deleted = 0;
  let failed = 0;
  let skipped = 0;

  for (const record of targets) {
    if (seen.has(record.id)) continue;
    seen.add(record.id);

    const claimed = await deps.claimForDeletion(record, nowIso);
    if (!claimed) {
      skipped += 1;
      continue;
    }

    try {
      await deps.removeObject(claimed.objectKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isObjectMissingError(message)) {
        failed += 1;
        console.error("Cleanup failed to remove object", {
          uploadId: claimed.id,
          error: message,
        });
        continue;
      }
    }

    try {
      await deps.deleteRecord(claimed.id);
      deleted += 1;
    } catch (error) {
      failed += 1;
      console.error("Cleanup failed to delete upload row", {
        uploadId: claimed.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { scanned: seen.size, deleted, failed, skipped };
}

/**
 * 审核整改回归：直接调用生产校验与清理模块。
 * 运行：node --experimental-strip-types scripts/verify-review-fixes.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { validateDecodableImage } from "../lib/clothing/image-validate.ts";
import {
  runUploadCleanup,
  type CleanupDeps,
  type CleanupResult,
} from "../lib/clothing/cleanup.ts";
import type { UploadRecord } from "../lib/clothing/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function makeRecord(overrides: Partial<UploadRecord> = {}): UploadRecord {
  return {
    id: "u1",
    userId: "user-1",
    objectKey: "users/user-1/uploads/u1.png",
    mediaType: "image/png",
    byteSize: 100,
    status: "ready",
    expiresAt: new Date(Date.now() - 1000).toISOString(),
    clothingId: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

// ---- 有效三格式（真实可显示样例）----
const jpegBuf = await sharp({
  create: {
    width: 32,
    height: 32,
    channels: 3,
    background: { r: 200, g: 40, b: 40 },
  },
})
  .jpeg()
  .toBuffer();

const pngBuf = await sharp({
  create: {
    width: 32,
    height: 32,
    channels: 3,
    background: { r: 40, g: 120, b: 200 },
  },
})
  .png()
  .toBuffer();

const webpBuf = await sharp({
  create: {
    width: 32,
    height: 32,
    channels: 3,
    background: { r: 40, g: 200, b: 120 },
  },
})
  .webp()
  .toBuffer();

for (const [label, buf, mediaType] of [
  ["jpeg", jpegBuf, "image/jpeg"],
  ["png", pngBuf, "image/png"],
  ["webp", webpBuf, "image/webp"],
] as const) {
  const result = await validateDecodableImage(buf);
  assert.equal(result.ok, true, `${label} should decode`);
  if (result.ok) {
    assert.equal(result.image.mediaType, mediaType);
    assert.equal(result.image.width, 32);
    assert.equal(result.image.height, 32);
  }
}

// ---- 容器头合法但像素数据无法解码的普通损坏样例 ----
/** 保留文件头与尺寸段，破坏像素载荷，尾部标记仍在 */
function corruptPixelsKeepingHeader(valid: Buffer, headerLen: number): Buffer {
  const copy = Buffer.from(valid);
  const endKeep = 12;
  const from = headerLen;
  const to = Math.max(from + 1, copy.length - endKeep);
  copy.fill(0xee, from, to);
  return copy;
}

const corruptSamples: Array<[string, Buffer]> = [
  ["corrupt-png", corruptPixelsKeepingHeader(pngBuf, 33)],
  ["corrupt-jpeg", corruptPixelsKeepingHeader(jpegBuf, 20)],
  ["corrupt-webp", corruptPixelsKeepingHeader(webpBuf, 20)],
  // PNG 像素完整，但最后的 IEND 数据块缺失。
  ["png-without-iend", Buffer.from(pngBuf.subarray(0, -12))],
  // 半截文件：头在、体不完整
  ["truncated-png", pngBuf.subarray(0, Math.floor(pngBuf.length * 0.6))],
  ["truncated-jpeg", jpegBuf.subarray(0, Math.floor(jpegBuf.length * 0.6))],
  ["truncated-webp", webpBuf.subarray(0, Math.floor(webpBuf.length * 0.6))],
];

for (const [label, buf] of corruptSamples) {
  const result = await validateDecodableImage(buf);
  assert.equal(result.ok, false, `${label} must be rejected`);
  if (!result.ok) {
    assert.equal(
      result.failure.code,
      "INVALID_IMAGE",
      `${label} should be INVALID_IMAGE, got ${result.failure.code}`
    );
  }
}

// 不支持格式
const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(64)]);
const gifResult = await validateDecodableImage(gif);
assert.equal(gifResult.ok, false);
if (!gifResult.ok) {
  assert.equal(gifResult.failure.code, "UNSUPPORTED_IMAGE_TYPE");
}

// 空文件
const emptyResult = await validateDecodableImage(Buffer.alloc(0));
assert.equal(emptyResult.ok, false);
if (!emptyResult.ok) {
  assert.equal(emptyResult.failure.code, "INVALID_IMAGE");
}

// 契约体积边界仍由路由在解码前拒绝
const uploadRoute = readFileSync(
  join(root, "app/api/clothing/uploads/route.ts"),
  "utf8"
);
assert.ok(uploadRoute.includes("validateDecodableImage"));
assert.ok(uploadRoute.includes("IMAGE_TOO_LARGE"));
assert.ok(
  uploadRoute.indexOf("await validateDecodableImage") <
    uploadRoute.indexOf("await createImageUpload"),
  "decode validation must run before storage write"
);

// ---- 清理：调用生产 runUploadCleanup + 替身 ----
async function runCleanup(deps: Partial<CleanupDeps> & { record: UploadRecord }) {
  const removeCalls: string[] = [];
  const deleteCalls: string[] = [];
  const full: CleanupDeps = {
    listExpiredCandidates: async () => [deps.record],
    claimForDeletion: deps.claimForDeletion ?? (async () => null),
    removeObject: async (key) => {
      removeCalls.push(key);
      await deps.removeObject?.(key);
    },
    deleteRecord: async (id) => {
      deleteCalls.push(id);
      await deps.deleteRecord?.(id);
    },
  };
  const result: CleanupResult = await runUploadCleanup(new Date(), full);
  return { result, removeCalls, deleteCalls };
}

// 认领零行：不得删对象
{
  const { result, removeCalls, deleteCalls } = await runCleanup({
    record: makeRecord(),
    claimForDeletion: async () => null,
  });
  assert.equal(result.skipped, 1);
  assert.equal(result.deleted, 0);
  assert.deepEqual(removeCalls, []);
  assert.deepEqual(deleteCalls, []);
}

// 对象删除失败：不删行，可重试
{
  const { result, removeCalls, deleteCalls } = await runCleanup({
    record: makeRecord({ id: "u2", objectKey: "k2" }),
    claimForDeletion: async (r) => ({ ...r, status: "deleting" }),
    removeObject: async () => {
      throw new Error("storage down");
    },
  });
  assert.equal(result.failed, 1);
  assert.equal(result.deleted, 0);
  assert.deepEqual(removeCalls, ["k2"]);
  assert.deepEqual(deleteCalls, []);
}

// 认领成功后删对象与行
{
  const { result, removeCalls, deleteCalls } = await runCleanup({
    record: makeRecord({ id: "u3", objectKey: "k3" }),
    claimForDeletion: async (r) => ({ ...r, status: "deleting" }),
  });
  assert.equal(result.deleted, 1);
  assert.deepEqual(removeCalls, ["k3"]);
  assert.deepEqual(deleteCalls, ["u3"]);
}

// 保存与清理竞争：attached 不被认领，照片仍可读（不删对象）
{
  const { result, removeCalls } = await runCleanup({
    record: makeRecord({
      id: "u4",
      status: "attached",
      expiresAt: null,
      clothingId: "c1",
    }),
    claimForDeletion: async (r) =>
      r.status === "attached" ? null : { ...r, status: "deleting" },
  });
  assert.equal(result.skipped, 1);
  assert.deepEqual(removeCalls, []);
}

console.log("verify-review-fixes: all assertions passed");
console.log(
  JSON.stringify(
    {
      decode: ["jpeg", "png", "webp", "corrupt-png", "corrupt-jpeg", "corrupt-webp", "gif"],
      cleanup: ["claim-miss", "object-fail-retry", "delete-ok", "attached-skip"],
      productionModules: [
        "lib/clothing/image-validate.ts",
        "lib/clothing/cleanup.ts",
      ],
    },
    null,
    2
  )
);

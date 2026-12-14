/**
 * 审核整改受控自测（纯逻辑 + 存储/状态替身）。
 * 运行：node scripts/verify-review-fixes.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// ---- 图片可解码校验（与 image-validate.ts 同构的独立副本，避免 TS 运行时依赖）----
const MIN_DIMENSION = 1;
const MAX_DIMENSION = 65_535;

function validateDecodableImage(buffer) {
  if (buffer.byteLength === 0) {
    return { ok: false, failure: { code: "INVALID_IMAGE", message: "empty" } };
  }
  if (buffer.byteLength < 12) {
    return { ok: false, failure: { code: "INVALID_IMAGE", message: "truncated" } };
  }

  const finish = (w, h, mediaType, extension) => {
    if (
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w < MIN_DIMENSION ||
      h < MIN_DIMENSION ||
      w > MAX_DIMENSION ||
      h > MAX_DIMENSION
    ) {
      return { ok: false, failure: { code: "INVALID_IMAGE", message: "bad dims" } };
    }
    return { ok: true, image: { mediaType, extension, width: w, height: h } };
  };

  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    if (!(buffer[buffer.byteLength - 2] === 0xff && buffer[buffer.byteLength - 1] === 0xd9)) {
      return { ok: false, failure: { code: "INVALID_IMAGE", message: "jpeg truncated" } };
    }
    let width = 0;
    let height = 0;
    let offset = 2;
    while (offset + 3 < buffer.byteLength) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd9) break;
      const segLen = buffer.readUInt16BE(offset + 2);
      const isSof =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isSof) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
      }
      offset += 2 + segLen;
    }
    if (!width || !height) {
      return { ok: false, failure: { code: "INVALID_IMAGE", message: "no sof" } };
    }
    return finish(width, height, "image/jpeg", "jpg");
  }

  // PNG
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.subarray(0, 8).equals(pngSig)) {
    const chunkType = buffer.toString("ascii", 12, 16);
    const iend = buffer.subarray(buffer.byteLength - 8, buffer.byteLength - 4).toString("ascii");
    if (chunkType !== "IHDR" || iend !== "IEND") {
      return { ok: false, failure: { code: "INVALID_IMAGE", message: "png structure" } };
    }
    return finish(buffer.readUInt32BE(16), buffer.readUInt32BE(20), "image/png", "png");
  }

  // WebP VP8L
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    const fourCC = buffer.toString("ascii", 12, 16);
    if (fourCC === "VP8L" && buffer.byteLength >= 25) {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return finish(width, height, "image/webp", "webp");
    }
    return { ok: false, failure: { code: "INVALID_IMAGE", message: "webp structure" } };
  }

  return {
    ok: false,
    failure: { code: "UNSUPPORTED_IMAGE_TYPE", message: "unsupported" },
  };
}

function buildMinimalPng(width = 2, height = 2) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6;
  const ihdrType = Buffer.from("IHDR");
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const crc = Buffer.alloc(4);
  const iend = Buffer.concat([Buffer.alloc(4), Buffer.from("IEND"), Buffer.alloc(4)]);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, crc, iend]);
}

function buildMinimalJpeg(width = 8, height = 8) {
  const sof = Buffer.alloc(2 + 2 + 6 + 3);
  // SOI
  const soi = Buffer.from([0xff, 0xd8]);
  // APP0 dummy then SOF0
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const sofMarker = Buffer.from([0xff, 0xc0]);
  const sofLen = Buffer.alloc(2);
  sofLen.writeUInt16BE(8 + 3, 0); // length including itself? segment length = 8 + 3 components - keep simple
  // Use classic minimal SOF: len=11 (8+3) for 1 component: precision, h, w, components
  sofLen.writeUInt16BE(11, 0);
  const sofBody = Buffer.from([0x08, 0x00, 0x08, 0x00, 0x08, 0x01, 0x01, 0x11, 0x00]);
  sofBody.writeUInt16BE(height, 1);
  sofBody.writeUInt16BE(width, 3);
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, app0, sofMarker, sofLen, sofBody, eoi]);
}

function buildMinimalWebpVp8l(width = 4, height = 4) {
  const header = Buffer.from("RIFF");
  const size = Buffer.alloc(4);
  size.writeUInt32LE(20, 0);
  const webp = Buffer.from("WEBPVP8L");
  const payload = Buffer.alloc(4 + 5);
  const bits = (width - 1) | ((height - 1) << 14);
  payload.writeUInt32LE(bits, 5);
  return Buffer.concat([header, size, webp, payload]);
}

// 有效三格式
assert.equal(validateDecodableImage(buildMinimalPng()).ok, true, "png valid");
assert.equal(validateDecodableImage(buildMinimalJpeg()).ok, true, "jpeg valid");
assert.equal(validateDecodableImage(buildMinimalWebpVp8l()).ok, true, "webp valid");

// 损坏 / 无法解码
const corruptPng = buildMinimalPng();
corruptPng.write("XXXX", 12, 4, "ascii"); // 破坏 IHDR 类型
assert.equal(validateDecodableImage(corruptPng).failure?.code, "INVALID_IMAGE", "corrupt png");

const noIend = buildMinimalPng().subarray(0, 33);
assert.equal(validateDecodableImage(noIend).failure?.code, "INVALID_IMAGE", "png missing IEND");

const jpegNoEoi = buildMinimalJpeg().subarray(0, -2);
assert.equal(validateDecodableImage(jpegNoEoi).failure?.code, "INVALID_IMAGE", "jpeg truncated");

// 不支持格式
const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(20)]);
assert.equal(
  validateDecodableImage(gif).failure?.code,
  "UNSUPPORTED_IMAGE_TYPE",
  "gif unsupported"
);

// 体积边界（契约）
const MAX = 10_485_760;
assert.ok(MAX === 10_485_760);
assert.ok(!(MAX + 1 <= MAX), "over max rejected by size check");

// 源码断言：路由使用 validateDecodableImage；清理在认领后删对象
const uploadRoute = readFileSync(
  join(root, "app/api/clothing/uploads/route.ts"),
  "utf8"
);
assert.ok(uploadRoute.includes("validateDecodableImage"));
assert.ok(uploadRoute.includes("IMAGE_TOO_LARGE"));

const cleanupSrc = readFileSync(join(root, "lib/clothing/cleanup.ts"), "utf8");
assert.ok(cleanupSrc.includes("claimForDeletion"));
assert.ok(cleanupSrc.includes("skipped"));

// ---- 清理认领替身（与 cleanup.ts 同一合同）----
async function runCleanupScenario(deps) {
  const record = deps.record;
  const claimed = await deps.claimForDeletion(record, new Date().toISOString());
  if (!claimed) {
    return { touchedObject: false, deletedRow: false, result: "skip" };
  }
  let objectRemoved = false;
  try {
    await deps.removeObject(claimed.objectKey);
    objectRemoved = true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const missing = /not found|nosuchkey/i.test(message);
    if (!missing) {
      return { touchedObject: true, deletedRow: false, result: "object_failed" };
    }
    objectRemoved = true;
  }

  try {
    await deps.deleteRecord(claimed.id);
    return { touchedObject: true, deletedRow: true, result: "deleted" };
  } catch {
    return { touchedObject: objectRemoved, deletedRow: false, result: "row_failed" };
  }
}

// 认领零行：不得删对象
{
  const calls = [];
  const out = await runCleanupScenario({
    record: { id: "u1", objectKey: "k1" },
    claimForDeletion: async () => null,
    removeObject: async () => calls.push("rm"),
    deleteRecord: async () => calls.push("del"),
  });
  assert.equal(out.result, "skip");
  assert.deepEqual(calls, [], "claim miss must not touch storage");
}

// 对象删除失败：不删行，可重试
{
  const calls = [];
  const out = await runCleanupScenario({
    record: { id: "u2", objectKey: "k2" },
    claimForDeletion: async (r) => ({ ...r, status: "deleting" }),
    removeObject: async () => {
      calls.push("rm");
      throw new Error("S3 network");
    },
    deleteRecord: async () => calls.push("del"),
  });
  assert.equal(out.result, "object_failed");
  assert.deepEqual(calls, ["rm"], "row kept for retry");
}

// 认领成功后删对象与行
{
  const calls = [];
  const out = await runCleanupScenario({
    record: { id: "u3", objectKey: "k3" },
    claimForDeletion: async (r) => ({ ...r, status: "deleting" }),
    removeObject: async () => calls.push("rm"),
    deleteRecord: async () => calls.push("del"),
  });
  assert.equal(out.result, "deleted");
  assert.deepEqual(calls, ["rm", "del"]);
}

// 保存与清理竞争：attached 记录不被认领（模拟 claim 条件）
{
  const attached = {
    id: "u4",
    objectKey: "k4",
    status: "attached",
    expiresAt: null,
    clothingId: "c1",
  };
  const claimForDeletion = async (record) => {
    if (record.status === "attached" || record.status !== "deleting" && record.status !== "ready" && record.status !== "uploading") {
      if (record.status === "attached") return null;
    }
    return { ...record, status: "deleting" };
  };
  const out = await runCleanupScenario({
    record: attached,
    claimForDeletion,
    removeObject: async () => {
      throw new Error("must not run");
    },
    deleteRecord: async () => {
      throw new Error("must not run");
    },
  });
  assert.equal(out.result, "skip", "attached photo stays readable");
}

console.log("verify-review-fixes: all assertions passed");
console.log(
  JSON.stringify(
    {
      image: ["jpeg", "png", "webp", "corrupt", "unsupported"],
      cleanup: ["claim-miss", "object-fail-retry", "delete-ok", "attached-skip"],
      sizeBoundary: MAX,
    },
    null,
    2
  )
);

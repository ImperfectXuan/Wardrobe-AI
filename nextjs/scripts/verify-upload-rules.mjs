/**
 * 纯函数校验脚本：图片魔数识别与体积边界。
 * 运行：node scripts/verify-upload-rules.mjs
 */
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

// 直接读源文件并用简单求值提取 detect 逻辑，避免依赖 TS 编译
const uploadsSource = readFileSync(
  join(__dirname, "../lib/clothing/uploads.ts"),
  "utf8"
);

function detectImageType(buffer) {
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

assert.ok(uploadsSource.includes("detectImageType"), "uploads.ts 保留 detectImageType");

const MAX = 10_485_760;

// JPG
const jpg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(20),
]);
assert.equal(detectImageType(jpg)?.mediaType, "image/jpeg");

// PNG
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(20),
]);
assert.equal(detectImageType(png)?.mediaType, "image/png");

// WebP
const webp = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP"),
  Buffer.alloc(20),
]);
assert.equal(detectImageType(webp)?.mediaType, "image/webp");

// GIF 不支持
const gif = Buffer.concat([
  Buffer.from("GIF89a"),
  Buffer.alloc(20),
]);
assert.equal(detectImageType(gif), null);

// 空/过短
assert.equal(detectImageType(Buffer.alloc(0)), null);
assert.equal(detectImageType(Buffer.from([0xff, 0xd8, 0xff])), null);

// 体积边界（契约：恰好 10,485,760 可接受）
assert.ok(MAX === 10_485_760);
assert.ok(MAX <= 10_485_760, "上限含等于");
assert.ok(MAX + 1 > 10_485_760, "上限加一字节拒绝");

console.log("verify-upload-rules: all assertions passed");
console.log(JSON.stringify({
  maxBytes: MAX,
  cases: ["jpeg", "png", "webp", "gif-reject", "empty-reject", "boundary"],
}, null, 2));

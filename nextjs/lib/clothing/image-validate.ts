/**
 * 图片格式识别与可解码校验（纯函数，无 I/O）。
 * 资源限制内只解析头部/结构，不做像素解码，拒绝损坏或伪装文件。
 */

export type SupportedImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface DetectedImage {
  mediaType: SupportedImageMediaType;
  extension: string;
  width: number;
  height: number;
}

export type ImageValidationFailure =
  | { code: "INVALID_IMAGE"; message: string }
  | { code: "UNSUPPORTED_IMAGE_TYPE"; message: string };

export type ImageValidationResult =
  | { ok: true; image: DetectedImage }
  | { ok: false; failure: ImageValidationFailure };

const MIN_DIMENSION = 1;
const MAX_DIMENSION = 65_535;
const MAX_PARSE_BYTES = 512_000;

export function detectImageType(buffer: Buffer): DetectedImage | null {
  const result = validateDecodableImage(buffer);
  return result.ok ? result.image : null;
}

export function validateDecodableImage(
  buffer: Buffer
): ImageValidationResult {
  if (buffer.byteLength === 0) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片内容为空" },
    };
  }
  if (buffer.byteLength < 12) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片无法解码或已损坏" },
    };
  }

  const jpeg = parseJpeg(buffer);
  if (jpeg) return finish(jpeg);

  const png = parsePng(buffer);
  if (png) return finish(png);

  const webp = parseWebp(buffer);
  if (webp) return finish(webp);

  const isKnownFamily =
    buffer[0] === 0xff ||
    buffer[0] === 0x89 ||
    buffer.toString("ascii", 0, 4) === "RIFF";

  if (isKnownFamily) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片无法解码或已损坏" },
    };
  }

  return {
    ok: false,
    failure: {
      code: "UNSUPPORTED_IMAGE_TYPE",
      message: "仅支持 JPG、PNG 或 WebP 图片",
    },
  };
}

function finish(image: DetectedImage): ImageValidationResult {
  if (
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    image.width < MIN_DIMENSION ||
    image.height < MIN_DIMENSION ||
    image.width > MAX_DIMENSION ||
    image.height > MAX_DIMENSION
  ) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片无法解码或已损坏" },
    };
  }
  return { ok: true, image };
}

function parseJpeg(buffer: Buffer): DetectedImage | null {
  if (!(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
    return null;
  }

  const scanTo = Math.min(buffer.byteLength, MAX_PARSE_BYTES);
  let offset = 2;
  let width = 0;
  let height = 0;
  let sawSof = false;

  while (offset + 3 < scanTo) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9) {
      break;
    }
    if (offset + 3 >= buffer.byteLength) break;
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) return null;

    const isSof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (offset + 9 >= buffer.byteLength) return null;
      height = buffer.readUInt16BE(offset + 5);
      width = buffer.readUInt16BE(offset + 7);
      sawSof = true;
    }
    offset += 2 + segmentLength;
  }

  if (!sawSof || width === 0 || height === 0) {
    return null;
  }
  if (!(buffer[buffer.byteLength - 2] === 0xff && buffer[buffer.byteLength - 1] === 0xd9)) {
    return null;
  }

  return { mediaType: "image/jpeg", extension: "jpg", width, height };
}

function parsePng(buffer: Buffer): DetectedImage | null {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (!buffer.subarray(0, 8).equals(signature)) {
    return null;
  }
  if (buffer.byteLength < 8 + 8 + 13 + 12) {
    return null;
  }
  const chunkType = buffer.toString("ascii", 12, 16);
  if (chunkType !== "IHDR") {
    return null;
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0) {
    return null;
  }
  // IEND: length(4) + "IEND" + crc(4)，位于文件末尾 12 字节
  const iendType = buffer
    .subarray(buffer.byteLength - 8, buffer.byteLength - 4)
    .toString("ascii");
  if (iendType !== "IEND") {
    return null;
  }

  return { mediaType: "image/png", extension: "png", width, height };
}

function parseWebp(buffer: Buffer): DetectedImage | null {
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return null;
  }

  const fourCC = buffer.toString("ascii", 12, 16);
  if (fourCC === "VP8X" && buffer.byteLength >= 30) {
    const width = 1 + buffer.readUIntLE(24, 3);
    const height = 1 + buffer.readUIntLE(27, 3);
    return { mediaType: "image/webp", extension: "webp", width, height };
  }

  if (fourCC === "VP8L" && buffer.byteLength >= 25) {
    const bits = buffer.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { mediaType: "image/webp", extension: "webp", width, height };
  }

  if (fourCC === "VP8 " && buffer.byteLength >= 30) {
    // key frame start code 0x9d 0x01 0x2a
    if (
      buffer[23] === 0x9d &&
      buffer[24] === 0x01 &&
      buffer[25] === 0x2a
    ) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      return { mediaType: "image/webp", extension: "webp", width, height };
    }
  }

  return null;
}

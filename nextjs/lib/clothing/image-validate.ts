import sharp from "sharp";
import type { SupportedImageMediaType } from "./types";

export interface DetectedImage {
  mediaType: SupportedImageMediaType;
  extension: string;
  width: number;
  height: number;
}

export type ImageValidationFailure = {
  code: "INVALID_IMAGE" | "UNSUPPORTED_IMAGE_TYPE";
  message: string;
};

export type ImageValidationResult =
  | { ok: true; image: DetectedImage }
  | { ok: false; failure: ImageValidationFailure };

const MIN_DIMENSION = 1;
const MAX_DIMENSION = 8192;
const PNG_END_CHUNK = Buffer.from("0000000049454e44ae426082", "hex");
/** 资源限制：最大像素数，防止解码炸弹 */
const MAX_TOTAL_PIXELS = 40_000_000;

const FORMAT_MAP: Record<
  string,
  { mediaType: SupportedImageMediaType; extension: string }
> = {
  jpeg: { mediaType: "image/jpeg", extension: "jpg" },
  jpg: { mediaType: "image/jpeg", extension: "jpg" },
  png: { mediaType: "image/png", extension: "png" },
  webp: { mediaType: "image/webp", extension: "webp" },
};

/**
 * 成熟解码器（sharp/libvips）在资源限制内实际解码像素，
 * 拒绝无法显示的损坏图；格式按解码结果认定，不信任扩展名。
 */
export async function validateDecodableImage(
  buffer: Buffer
): Promise<ImageValidationResult> {
  if (!buffer || buffer.byteLength === 0) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片内容为空" },
    };
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, {
      limitInputPixels: MAX_TOTAL_PIXELS,
      failOn: "error",
    }).metadata();
  } catch {
    return classifyDecodeFailure(buffer);
  }

  const mapped = metadata.format ? FORMAT_MAP[metadata.format] : undefined;
  if (!mapped) {
    return {
      ok: false,
      failure: {
        code: "UNSUPPORTED_IMAGE_TYPE",
        message: "仅支持 JPG、PNG 或 WebP 图片",
      },
    };
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (
    width < MIN_DIMENSION ||
    height < MIN_DIMENSION ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_TOTAL_PIXELS
  ) {
    return {
      ok: false,
      failure: {
        code: "INVALID_IMAGE",
        message: "图片尺寸超出限制或无法解码",
      },
    };
  }

  // libvips 可能在像素数据完整时接受缺失 IEND 的截断 PNG。
  if (
    metadata.format === "png" &&
    !buffer.subarray(-PNG_END_CHUNK.length).equals(PNG_END_CHUNK)
  ) {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片无法解码或已损坏" },
    };
  }

  try {
    // 强制像素解码，确保数据完整可显示
    await sharp(buffer, {
      limitInputPixels: MAX_TOTAL_PIXELS,
      failOn: "error",
    })
      .raw()
      .toBuffer();
  } catch {
    return {
      ok: false,
      failure: { code: "INVALID_IMAGE", message: "图片无法解码或已损坏" },
    };
  }

  return {
    ok: true,
    image: {
      mediaType: mapped.mediaType,
      extension: mapped.extension,
      width,
      height,
    },
  };
}

/** 兼容旧签名：无法解码返回 null */
export async function detectImageType(
  buffer: Buffer
): Promise<DetectedImage | null> {
  const result = await validateDecodableImage(buffer);
  return result.ok ? result.image : null;
}

function classifyDecodeFailure(buffer: Buffer): ImageValidationResult {
  const looksLikeSupportedFamily =
    (buffer[0] === 0xff && buffer[1] === 0xd8) ||
    (buffer[0] === 0x89 && buffer[1] === 0x50) ||
    buffer.toString("ascii", 0, 4) === "RIFF";

  if (looksLikeSupportedFamily) {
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

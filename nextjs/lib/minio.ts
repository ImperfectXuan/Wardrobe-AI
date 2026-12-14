import { Client as MinioClient } from "minio";

const DEFAULT_INTERNAL_PORT = 9000;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseEndpoint(raw: string, fallbackPort: number): {
  endPoint: string;
  port: number;
  useSSL: boolean;
} {
  const withScheme = raw.includes("://") ? raw : `http://${raw}`;
  const url = new URL(withScheme);
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : fallbackPort;
  return {
    endPoint: url.hostname,
    port,
    useSSL: url.protocol === "https:",
  };
}

let cached: MinioClient | null = null;

/** 服务端 MinIO 客户端（容器内走 minio:9000，本地开发走 localhost:9000） */
export function getMinioClient(): MinioClient {
  if (cached) return cached;

  const raw =
    process.env.MINIO_INTERNAL_ENDPOINT ||
    process.env.MINIO_ENDPOINT ||
    process.env.NEXT_PUBLIC_MINIO_ENDPOINT ||
    "localhost";
  const { endPoint, port, useSSL } = parseEndpoint(
    raw,
    process.env.MINIO_PORT
      ? Number(process.env.MINIO_PORT)
      : process.env.NEXT_PUBLIC_MINIO_PORT
        ? Number(process.env.NEXT_PUBLIC_MINIO_PORT)
        : DEFAULT_INTERNAL_PORT
  );

  cached = new MinioClient({
    endPoint,
    port,
    useSSL,
    accessKey: requireEnv("MINIO_ACCESS_KEY"),
    secretKey: requireEnv("MINIO_SECRET_KEY"),
  });
  return cached;
}

export function getMinioBucket(): string {
  return requireEnv("MINIO_BUCKET");
}

/** FastAPI 可访问的对象签名地址（默认容器内网，可用 MINIO_SIGN_ENDPOINT 覆盖） */
export function getSignEndpoint(): { endPoint: string; port: number; useSSL: boolean } {
  const raw = process.env.MINIO_SIGN_ENDPOINT || process.env.MINIO_INTERNAL_ENDPOINT || "minio";
  const { endPoint, port, useSSL } = parseEndpoint(raw, DEFAULT_INTERNAL_PORT);
  return { endPoint, port, useSSL };
}

export async function putObject(
  objectKey: string,
  body: Buffer,
  mediaType: string
): Promise<void> {
  const client = getMinioClient();
  await client.putObject(getMinioBucket(), objectKey, body, body.byteLength, {
    "Content-Type": mediaType,
  });
}

export async function getObjectBuffer(objectKey: string): Promise<Buffer> {
  const client = getMinioClient();
  const stream = await client.getObject(getMinioBucket(), objectKey);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function removeObject(objectKey: string): Promise<void> {
  const client = getMinioClient();
  await client.removeObject(getMinioBucket(), objectKey);
}

export async function presignedGetObject(
  objectKey: string,
  expiresSeconds: number
): Promise<string> {
  const bucket = getMinioBucket();
  const { endPoint, port, useSSL } = getSignEndpoint();
  const client = new MinioClient({
    endPoint,
    port,
    useSSL,
    accessKey: requireEnv("MINIO_ACCESS_KEY"),
    secretKey: requireEnv("MINIO_SECRET_KEY"),
  });
  return client.presignedGetObject(bucket, objectKey, expiresSeconds);
}

"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Camera, ImagePlus, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ImageUploadProps } from "@/lib/clothing/types";

const MAX_IMAGE_BYTES = 10_485_760;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ACCEPT_ATTR = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

function validateFile(file: File): string | null {
  if (file.size === 0) return "图片内容为空";
  if (file.size > MAX_IMAGE_BYTES) return "图片不能超过 10 MB";
  if (!ACCEPTED_TYPES.includes(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    return "仅支持 JPG、PNG 或 WebP 图片";
  }
  return null;
}

export function ImageUpload({
  onUploaded,
  onReset,
  onError,
  disabled = false,
  previewUrl,
  className,
}: ImageUploadProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [temporaryPreview, setTemporaryPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => () => {
    if (temporaryPreview) URL.revokeObjectURL(temporaryPreview);
  }, [temporaryPreview]);

  const imageUrl = temporaryPreview ?? previewUrl;
  const busy = uploading || disabled;

  function reset() {
    onReset?.();
    setError(null);
    setTemporaryPreview(null);
  }

  async function uploadFile(file: File) {
    if (disabled || inFlight.current) return;
    reset();

    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      onError?.(validationError);
      return;
    }

    inFlight.current = true;
    setUploading(true);
    setTemporaryPreview(URL.createObjectURL(file));

    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/clothing/uploads", { method: "POST", body });
      const result = (await response.json().catch(() => null)) as {
        uploadId?: string;
        previewUrl?: string;
        error?: { message?: string };
      } | null;

      if (response.ok && result?.uploadId && result.previewUrl) {
        onUploaded({ uploadId: result.uploadId, previewUrl: result.previewUrl });
      } else {
        const message = result?.error?.message ?? "上传失败，请重新选择照片";
        setError(message);
        onError?.(message);
      }
    } catch {
      const message = "上传失败，请检查网络后重试";
      setError(message);
      onError?.(message);
    } finally {
      setTemporaryPreview(null);
      setUploading(false);
      inFlight.current = false;
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void uploadFile(file);
  }

  return (
    <div className={cn("min-w-0", className)}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT_ATTR}
        aria-label="选择图片文件"
        tabIndex={-1}
        className="sr-only"
        disabled={busy}
        onChange={handleFileChange}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="拍摄衣物照片"
        tabIndex={-1}
        className="sr-only"
        disabled={busy}
        onChange={handleFileChange}
      />

      <div
        className={cn(
          "overflow-hidden rounded-lg border bg-muted/60",
          !imageUrl && "border-dashed",
          error && "border-destructive"
        )}
        aria-busy={uploading}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? "none" : "copy";
        }}
        onDrop={(event) => {
          event.preventDefault();
          const file = event.dataTransfer.files[0];
          if (file) void uploadFile(file);
        }}
      >
        {imageUrl ? (
          <div className="relative grid min-h-24 grid-cols-[4.5rem_1fr] items-center gap-3 p-2 md:block md:p-0">
            <div className="relative aspect-square overflow-hidden rounded-md bg-muted md:aspect-[4/5] md:max-h-72 md:rounded-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="衣物照片预览" className="absolute inset-0 h-full w-full object-contain" />
            </div>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 md:border-t md:bg-card md:p-2">
              <span role="status" className="mr-auto text-xs font-medium text-muted-foreground">
                {uploading ? "上传中…" : "已上传"}
              </span>
              {!uploading && (
                <>
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
                    换图
                  </Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={reset} aria-label="移除图片">
                    <X aria-hidden="true" />
                  </Button>
                </>
              )}
            </div>
            {uploading && (
              <div className="absolute inset-0 grid place-items-center bg-background/50">
                <Loader2 aria-hidden="true" className="size-5 animate-spin text-primary" />
              </div>
            )}
          </div>
        ) : (
          <div className="grid justify-items-center gap-2 p-3 text-center md:py-7">
            <ImagePlus aria-hidden="true" className="hidden size-7 text-primary md:block" strokeWidth={1.5} />
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
                <Upload aria-hidden="true" />
                选择图片
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="md:hidden"
                disabled={busy}
                onClick={() => cameraRef.current?.click()}
              >
                <Camera aria-hidden="true" />
                拍照
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="hidden md:inline">可拖入照片 · </span>JPG、PNG、WebP · 最大 10 MB
            </p>
          </div>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}

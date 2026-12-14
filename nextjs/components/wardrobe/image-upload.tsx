"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ImageIcon, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ImageUploadProps } from "@/lib/clothing/types";

const MAX_IMAGE_BYTES = 10_485_760;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ACCEPT_ATTR = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

type Phase = "idle" | "uploading" | "ready" | "error";

function formatBytes(size: number): string {
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function validateFile(file: File): string | null {
  if (file.size === 0) {
    return "图片内容为空";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "图片不能超过 10 MB";
  }
  const typeOk =
    ACCEPTED_TYPES.includes(file.type) ||
    /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!typeOk) {
    return "仅支持 JPG、PNG 或 WebP 图片";
  }
  return null;
}

/**
 * 单图上传组件。选择新图时会先 onReset，表单应清空 uploadId 并暂时禁用保存
 * （表单其它输入应由表单自行保留）。
 * 成功后通过 onUploaded 交付 `{ uploadId, previewUrl }`。
 * 移除或替换失败时清理旧图可见状态。
 */
export function ImageUpload({
  onUploaded,
  onReset,
  onError,
  disabled = false,
  previewUrl: controlledPreview,
  className,
}: ImageUploadProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [serverPreview, setServerPreview] = useState<string | null>(null);
  // 用户操作后以本地状态为准，避免受控 previewUrl 仍指向旧图
  const [displayPreview, setDisplayPreview] = useState<string | null>(
    controlledPreview ?? null
  );

  useEffect(() => {
    if (phase === "idle" && controlledPreview) {
      setDisplayPreview(controlledPreview);
    }
  }, [controlledPreview, phase]);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const clearVisualState = useCallback(() => {
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(null);
    setServerPreview(null);
    setDisplayPreview(null);
    setFileName(null);
    setFileSize(null);
  }, [localPreview]);

  const resetLocal = useCallback(() => {
    onReset?.();
    setUploadId(null);
    clearVisualState();
    setError(null);
    setPhase("idle");
    if (inputRef.current) inputRef.current.value = "";
  }, [clearVisualState, onReset]);

  const handleFileChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;

      onReset?.();
      setUploadId(null);
      setServerPreview(null);
      setError(null);

      const validationError = validateFile(file);
      if (validationError) {
        // 旧图可见状态一并清理
        clearVisualState();
        setPhase("error");
        setError(validationError);
        onError?.(validationError);
        if (inputRef.current) inputRef.current.value = "";
        return;
      }

      if (localPreview) URL.revokeObjectURL(localPreview);
      const objectUrl = URL.createObjectURL(file);
      setLocalPreview(objectUrl);
      setDisplayPreview(objectUrl);
      setFileName(file.name);
      setFileSize(file.size);
      setPhase("uploading");

      try {
        const body = new FormData();
        body.append("file", file);
        const response = await fetch("/api/clothing/uploads", {
          method: "POST",
          body,
        });
        const payload = (await response.json().catch(() => null)) as {
          uploadId?: string;
          previewUrl?: string;
          error?: { code?: string; message?: string };
        } | null;

        if (!response.ok || !payload?.uploadId || !payload.previewUrl) {
          const message = payload?.error?.message ?? "上传失败，请稍后重试";
          clearVisualState();
          setPhase("error");
          setError(message);
          onError?.(message);
          return;
        }

        setUploadId(payload.uploadId);
        setServerPreview(payload.previewUrl);
        setDisplayPreview(payload.previewUrl);
        setPhase("ready");
        onUploaded({
          uploadId: payload.uploadId,
          previewUrl: payload.previewUrl,
        });
      } catch (uploadError) {
        const message =
          uploadError instanceof Error
            ? uploadError.message
            : "上传失败，请检查网络后重试";
        clearVisualState();
        setPhase("error");
        setError(message);
        onError?.(message);
      }
    },
    [clearVisualState, localPreview, onError, onReset, onUploaded]
  );

  const busy = phase === "uploading" || disabled;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {phase === "uploading" ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Upload />
          )}
          {displayPreview ? "更换图片" : "选择图片"}
        </Button>
        {displayPreview && phase !== "uploading" ? (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={resetLocal}
          >
            <X />
            移除
          </Button>
        ) : null}
        <span className="text-xs text-muted-foreground">
          JPG / PNG / WebP，单张最大 10 MB
        </span>
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT_ATTR}
        className="sr-only"
        disabled={busy}
        onChange={handleFileChange}
      />

      <div
        className={cn(
          "relative flex min-h-40 items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/30",
          error ? "border-destructive" : "border-border"
        )}
      >
        {displayPreview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayPreview}
            alt={fileName ?? "已上传的衣物图片"}
            className="max-h-72 w-full object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 p-6 text-muted-foreground">
            <ImageIcon className="size-8" />
            <p className="text-sm">尚未选择图片</p>
          </div>
        )}
        {phase === "uploading" ? (
          <div className="absolute inset-0 flex items-center justify-center bg-background/70">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : null}
      </div>

      <div className="min-h-5 text-sm">
        {error ? (
          <p className="text-destructive">{error}</p>
        ) : phase === "ready" && uploadId ? (
          <p className="text-muted-foreground">
            上传成功 · 临时标识 {uploadId}
            {fileName ? ` · ${fileName}` : ""}
          </p>
        ) : fileName ? (
          <p className="text-muted-foreground">
            {fileName}
            {fileSize !== null ? ` · ${formatBytes(fileSize)}` : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default ImageUpload;

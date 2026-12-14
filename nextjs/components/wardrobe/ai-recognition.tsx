"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Sparkles, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type {
  AiRecognitionProps,
  AiRecognitionStatus,
  AiSuggestions,
  RecognizeResponse,
} from "@/lib/clothing/types";

interface UiState {
  status: AiRecognitionStatus;
  message: string | null;
  material: string | null;
}

const INITIAL_STATE: UiState = {
  status: "idle",
  message: null,
  material: null,
};

function toSuggestions(payload: RecognizeResponse): AiSuggestions {
  return {
    categoryId: payload.categoryId ?? null,
    color: payload.color ?? null,
    style: payload.style ?? null,
    season: payload.season ?? null,
    material: payload.material ?? null,
  };
}

/**
 * AI 识别组件。通过 onSuggest({ uploadId, suggestions }) 回传建议；
 * 换图或跳过后的迟到结果会丢弃，表单只应接收与当前 uploadId 匹配的建议。
 * 材质只展示，风格为可编辑建议，正式标签由用户选择。
 */
export function AiRecognition({
  uploadId,
  onSuggest,
  onStatusChange,
  disabled = false,
  className,
}: AiRecognitionProps) {
  const [state, setState] = useState<UiState>(INITIAL_STATE);
  const requestSeq = useRef(0);
  const activeUploadId = useRef<string | null>(null);

  const emitStatus = useCallback(
    (status: AiRecognitionStatus, message?: string) => {
      onStatusChange?.(status, message);
    },
    [onStatusChange]
  );

  // 换图或清空时丢弃在途结果
  useEffect(() => {
    activeUploadId.current = uploadId;
    requestSeq.current += 1;
    setState(INITIAL_STATE);
    if (uploadId) {
      emitStatus("idle");
    }
    return () => {
      requestSeq.current += 1;
      activeUploadId.current = null;
    };
  }, [uploadId, emitStatus]);

  const runRecognize = useCallback(async () => {
    if (!uploadId || disabled) return;

    const seq = ++requestSeq.current;
    activeUploadId.current = uploadId;
    setState({
      status: "loading",
      message: "正在识别图片…",
      material: null,
    });
    emitStatus("loading");

    try {
      const response = await fetch("/api/clothing/ai/recognize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId }),
      });
      const payload = (await response.json().catch(() => null)) as
        | RecognizeResponse
        | { error?: { code?: string; message?: string } }
        | null;

      // 迟到结果：换图、重新识别或跳过后不得覆盖任何状态（含 loading）
      if (seq !== requestSeq.current || activeUploadId.current !== uploadId) {
        return;
      }

      if (!response.ok) {
        const err = (payload as { error?: { code?: string; message?: string } })
          ?.error;
        const code = err?.code ?? "";
        const message =
          err?.message ??
          (code === "RECOGNITION_TIMEOUT"
            ? "识别超时，可重试或改为手填"
            : "识别失败，可重试或改为手填");
        setState({
          status: "error",
          message,
          material: null,
        });
        emitStatus("error", message);
        return;
      }

      const data = payload as RecognizeResponse;
      const suggestions = toSuggestions(data);
      setState({
        status: "success",
        message: "识别完成，可在对应字段查看建议",
        material: suggestions.material,
      });
      emitStatus("success");
      onSuggest({ uploadId, suggestions });
    } catch (error) {
      if (seq !== requestSeq.current || activeUploadId.current !== uploadId) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "识别失败，可重试或改为手填";
      setState({
        status: "error",
        message,
        material: null,
      });
      emitStatus("error", message);
    }
  }, [disabled, emitStatus, onSuggest, uploadId]);

  const skip = useCallback(() => {
    requestSeq.current += 1;
    setState({
      status: "skipped",
      message: "已跳过识别，可继续手填并保存",
      material: null,
    });
    emitStatus("skipped");
  }, [emitStatus]);

  const canRecognize = Boolean(uploadId) && !disabled;
  const loading = state.status === "loading";

  return (
    <div className={cn("rounded-lg bg-secondary p-2 text-secondary-foreground sm:p-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 className="text-sm font-semibold">AI 辅助识别</h3>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="outline"
            disabled={!canRecognize || loading}
            onClick={runRecognize}
          >
            {loading ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            {loading ? "识别中…" : "开始识别"}
          </Button>
          {state.status !== "skipped" && state.status !== "success" && (
            <Button type="button" variant="ghost" disabled={disabled} onClick={skip}>
              <SkipForward aria-hidden="true" />
              跳过
            </Button>
          )}
        </div>
      </div>

      <div role="status" className="space-y-1">
        {state.message && (
          <p className={cn("pt-1 text-xs", state.status === "error" && "text-destructive")}>
            {state.message}
          </p>
        )}
        {state.material && <p className="text-xs">材质参考：{state.material}</p>}
      </div>
    </div>
  );
}

export default AiRecognition;

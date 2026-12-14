"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Sparkles, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  suggestions: AiSuggestions | null;
  material: string | null;
}

const INITIAL_STATE: UiState = {
  status: "idle",
  message: null,
  suggestions: null,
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
  }, [uploadId, emitStatus]);

  const runRecognize = useCallback(async () => {
    if (!uploadId || disabled) return;

    const seq = ++requestSeq.current;
    activeUploadId.current = uploadId;
    setState({
      status: "loading",
      message: "正在识别图片…",
      suggestions: null,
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

      // 迟到结果：换图、重新识别或跳过后不再应用
      if (seq !== requestSeq.current || activeUploadId.current !== uploadId) {
        setState((prev) =>
          prev.status === "loading"
            ? { ...prev, status: "stale", message: "已忽略过期识别结果" }
            : prev
        );
        emitStatus("stale", "已忽略过期识别结果");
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
          suggestions: null,
          material: null,
        });
        emitStatus("error", message);
        return;
      }

      const data = payload as RecognizeResponse;
      const suggestions = toSuggestions(data);
      setState({
        status: "success",
        message: "识别完成，可采用或改写建议后保存",
        suggestions,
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
        suggestions: null,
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
      suggestions: null,
      material: null,
    });
    emitStatus("skipped");
  }, [emitStatus]);

  const canRecognize = Boolean(uploadId) && !disabled;
  const loading = state.status === "loading";

  return (
    <div className={cn("flex flex-col gap-3 rounded-lg border bg-muted/20 p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">AI 辅助识别</h3>
          <p className="text-xs text-muted-foreground">
            识别结果为建议值；材质仅展示，正式标签请在保存前自行选择
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canRecognize || loading}
            onClick={runRecognize}
          >
            {loading ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Sparkles />
            )}
            开始识别
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || (!uploadId && state.status === "idle")}
            onClick={skip}
          >
            <SkipForward />
            跳过
          </Button>
        </div>
      </div>

      {!uploadId ? (
        <p className="text-xs text-muted-foreground">请先上传图片后再识别</p>
      ) : null}

      {state.message ? (
        <p
          className={cn(
            "text-xs",
            state.status === "error"
              ? "text-destructive"
              : "text-muted-foreground"
          )}
        >
          {state.message}
        </p>
      ) : null}

      {state.status === "success" && state.suggestions ? (
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">颜色：{state.suggestions.color ?? "未识别"}</Badge>
          <Badge variant="secondary">风格：{state.suggestions.style ?? "未识别"}</Badge>
          <Badge variant="secondary">季节：{state.suggestions.season ?? "未识别"}</Badge>
          <Badge variant="outline">材质（只读）：{state.material ?? "未识别"}</Badge>
        </div>
      ) : null}
    </div>
  );
}

export default AiRecognition;

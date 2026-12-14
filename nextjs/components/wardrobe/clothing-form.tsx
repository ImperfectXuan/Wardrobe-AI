"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AiRecognition } from "@/components/wardrobe/ai-recognition";
import { ImageUpload } from "@/components/wardrobe/image-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  AiRecognitionStatus,
  AiSuggestions,
  AiSuggestPayload,
} from "@/lib/clothing/types";
import {
  applySuggestions,
  canAdoptSuggestion,
  type CategorySummary,
  type ClothingItemDto,
  type CreateClothingInput,
  type FieldErrors,
  type TagSummary,
} from "@/lib/clothing/entries";
import {
  buildCreateRequest,
  classifyCreateResponse,
  type CreateOutcome,
} from "@/lib/clothing/submission";
import { cn } from "@/lib/utils";

const SEASON_OPTIONS = ["春", "夏", "秋", "冬", "春夏", "秋冬", "四季"];

const SUGGESTION_ROWS = [
  { field: "categoryId", label: "分类" },
  { field: "color", label: "颜色" },
  { field: "style", label: "风格" },
  { field: "season", label: "季节" },
] as const;

type SuggestionField = (typeof SUGGESTION_ROWS)[number]["field"];

interface ClothingFormProps {
  mode: "create" | "edit";
  item?: ClothingItemDto;
}

interface ApiErrorBody {
  error?: { code?: string; message?: string; field?: string };
}

interface ClothingResponse {
  id: string;
}

interface ResolvedError {
  code?: string;
  message: string;
  field?: string;
}

function readError(body: unknown, status: number): ResolvedError {
  const error = (body as ApiErrorBody | null)?.error;
  if (error?.message) {
    return { code: error.code, message: error.message, field: error.field };
  }
  return { message: status >= 500 ? "服务暂时不可用，请稍后重试" : "操作失败" };
}

export function ClothingForm({ mode, item }: ClothingFormProps) {
  const router = useRouter();
  const isCreate = mode === "create";

  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [name, setName] = useState(item?.name ?? "");
  const [categoryId, setCategoryId] = useState(item?.category.id ?? "");
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [color, setColor] = useState(item?.color ?? "");
  const [style, setStyle] = useState(item?.style ?? "");
  const [season, setSeason] = useState(item?.season ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    item?.tags.map((tag) => tag.id) ?? []
  );

  const [uploadId, setUploadId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadReady, setUploadReady] = useState(!isCreate);

  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  // C1：结果未知时冻结的原始创建请求，重试只发送这一份内容与 requestId。
  const [unknownSave, setUnknownSave] = useState<CreateClothingInput | null>(null);
  const [authExpired, setAuthExpired] = useState(false);

  // C3：当前图片对应的识别建议与“由 AI 填入”的字段来源。
  const [suggestions, setSuggestions] = useState<{
    uploadId: string;
    values: AiSuggestions;
  } | null>(null);

  const touched = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      try {
        const [categoryResponse, tagResponse] = await Promise.all([
          fetch("/api/categories"),
          fetch("/api/tags"),
        ]);
        if (categoryResponse.status === 401 || tagResponse.status === 401) {
          router.push("/auth/login");
          return;
        }
        if (!categoryResponse.ok || !tagResponse.ok) {
          throw new Error("选项加载失败");
        }
        const categoryBody = (await categoryResponse.json()) as { items: CategorySummary[] };
        const tagBody = (await tagResponse.json()) as { items: TagSummary[] };
        if (cancelled) return;
        setCategories(categoryBody.items ?? []);
        setTags(tagBody.items ?? []);
      } catch (error) {
        if (cancelled) return;
        setOptionsError(error instanceof Error ? error.message : "分类和标签加载失败");
      } finally {
        if (!cancelled) setOptionsLoading(false);
      }
    }

    void loadOptions();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // 换图后旧建议与 AI 来源失效，避免应用到新图片。
  useEffect(() => {
    setSuggestions(null);
  }, [uploadId]);

  const markTouched = useCallback((field: string) => {
    touched.current.add(field);
  }, []);

  const clearFieldError = useCallback((field: string) => {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }, []);

  const handleSuggest = useCallback(
    (payload: AiSuggestPayload) => {
      // 只接收与当前图片匹配的建议；换图后的迟到结果直接丢弃。
      if (!isCreate || payload.uploadId !== uploadId) return;

      setSuggestions({ uploadId: payload.uploadId, values: payload.suggestions });

      const merged = applySuggestions(
        { categoryId, color, style, season },
        touched.current,
        payload.suggestions,
        new Set(categories.map((category) => category.id))
      );

      const filled =
        merged.categoryId !== categoryId ||
        merged.color !== color ||
        merged.style !== style ||
        merged.season !== season;

      if (merged.categoryId !== categoryId) setCategoryId(merged.categoryId);
      if (merged.color !== color) setColor(merged.color);
      if (merged.style !== style) setStyle(merged.style);
      if (merged.season !== season) setSeason(merged.season);

      toast.info(
        filled ? "已回填空字段，其余建议可逐项采用" : "识别完成，可对建议逐项采用"
      );
    },
    [categories, categoryId, color, isCreate, season, style, uploadId]
  );

  const handleRecognitionStatus = useCallback((status: AiRecognitionStatus) => {
    // 新的识别过程或主动跳过后，旧建议不再可用。
    if (status === "loading" || status === "skipped" || status === "stale") {
      setSuggestions(null);
    }
  }, []);

  const suggestionValue = useCallback(
    (field: SuggestionField): string | null => {
      if (!suggestions || suggestions.uploadId !== uploadId) return null;
      return suggestions.values[field] ?? null;
    },
    [suggestions, uploadId]
  );

  const currentSuggestionValue = useCallback(
    (field: SuggestionField): string => {
      switch (field) {
        case "categoryId":
          return categoryId;
        case "color":
          return color;
        case "style":
          return style;
        case "season":
          return season;
      }
    },
    [categoryId, color, season, style]
  );

  const canAdoptField = useCallback(
    (field: SuggestionField): boolean => {
      // 显式采用只看建议本身是否有效；手填非空值不阻止用户主动采用。
      const allowed =
        field === "categoryId"
          ? new Set(categories.map((category) => category.id))
          : undefined;
      return canAdoptSuggestion(suggestionValue(field), allowed);
    },
    [categories, suggestionValue]
  );

  const adoptSuggestion = useCallback(
    (field: SuggestionField) => {
      const value = suggestionValue(field);
      if (!value || !canAdoptField(field)) return;

      switch (field) {
        case "categoryId":
          setCategoryId(value);
          clearFieldError("categoryId");
          break;
        case "color":
          setColor(value);
          clearFieldError("color");
          break;
        case "style":
          setStyle(value);
          clearFieldError("style");
          break;
        case "season":
          setSeason(value);
          clearFieldError("season");
          break;
      }
    },
    [canAdoptField, clearFieldError, suggestionValue]
  );

  const groupedTags = useMemo(() => {
    const groups = new Map<string, TagSummary[]>();
    for (const tag of tags) {
      const list = groups.get(tag.group) ?? [];
      list.push(tag);
      groups.set(tag.group, list);
    }
    return Array.from(groups.entries());
  }, [tags]);

  const toggleTag = useCallback(
    (tagId: string) => {
      markTouched("tags");
      setSelectedTagIds((current) =>
        current.includes(tagId)
          ? current.filter((id) => id !== tagId)
          : [...current, tagId]
      );
    },
    [markTouched]
  );

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = "请填写名称";
    } else if (Array.from(trimmedName).length > 200) {
      errors.name = "名称不能超过 200 字";
    }
    if (!categoryId) {
      errors.categoryId = "请选择分类";
    }
    if (isCreate && !uploadId) {
      errors.uploadId = "请先上传一张图片";
    }
    return errors;
  }

  function buildPatch() {
    return {
      name: name.trim(),
      categoryId,
      brand: brand.trim() || null,
      color: color.trim() || null,
      style: style.trim() || null,
      season: season.trim() || null,
      notes: notes.trim() || null,
      tagIds: selectedTagIds,
    };
  }

  async function sendCreate(request: CreateClothingInput): Promise<CreateOutcome> {
    let response: Response;
    try {
      response = await fetch("/api/clothing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
    } catch {
      setAuthExpired(false);
      setFormError("网络异常，无法确认是否已保存。请先重试上次保存确认结果。");
      return "unknown";
    }

    const body = (await response.json().catch(() => null)) as
      | ClothingResponse
      | ApiErrorBody
      | null;

    const error = response.ok ? null : readError(body, response.status);
    const recordId =
      response.ok && typeof (body as ClothingResponse | null)?.id === "string"
        ? (body as ClothingResponse).id
        : null;

    const outcome = classifyCreateResponse({
      ok: response.ok,
      status: response.status,
      recordId,
      errorCode: error?.code ?? null,
    });

    if (outcome === "saved" && recordId) {
      setAuthExpired(false);
      toast.success("衣物已保存");
      router.push(`/wardrobe/${recordId}`);
      router.refresh();
      return "saved";
    }

    if (outcome === "rejected" && error) {
      setAuthExpired(false);
      // 确定性拒绝：未写入记录，允许修正后用新标识重提。
      if (error.field && error.field !== "requestId") {
        setFieldErrors({ [error.field]: error.message });
      }
      setFormError(error.message);
      return "rejected";
    }

    // 结果未知：保留冻结请求，认证恢复后仍用原键、原内容重试。
    setAuthExpired(response.status === 401);
    if (response.status === 401) {
      setFormError(
        "登录状态已失效，无法确认上次保存是否写入。请重新登录后回到本页点击「重试上次保存」。"
      );
    } else if (response.ok) {
      setFormError(
        "保存响应不完整，无法确认是否已写入。请点击「重试上次保存」确认结果。"
      );
    } else {
      setFormError(
        `保存结果未知：${error?.message ?? "服务暂时不可用"}。请先重试上次保存以确认结果。`
      );
    }
    return "unknown";
  }

  async function retryUnknownSave() {
    if (!unknownSave || saving) return;
    setSaving(true);
    setFormError(null);

    const outcome = await sendCreate(unknownSave);
    if (outcome === "saved" || outcome === "rejected") {
      // saved 已跳转；rejected 表示服务端确认未写入，可回到编辑后重新提交。
      setUnknownSave(null);
    }
    setSaving(false);
  }

  async function submitPatch() {
    setSaving(true);
    setFieldErrors({});
    setFormError(null);

    try {
      const response = await fetch(`/api/clothing/${item?.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPatch()),
      });
      const body = (await response.json().catch(() => null)) as
        | ClothingResponse
        | ApiErrorBody
        | null;

      if (!response.ok) {
        const error = readError(body, response.status);
        if (error.field && error.field !== "requestId") {
          setFieldErrors({ [error.field]: error.message });
        }
        setFormError(error.message);
        return;
      }

      const saved = body as ClothingResponse;
      toast.success("修改已保存");
      router.push(`/wardrobe/${saved.id}`);
      router.refresh();
    } catch {
      setFormError("网络异常，未确认修改是否保存；请再次点击保存重试。");
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (unknownSave) {
      await retryUnknownSave();
      return;
    }

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("请先处理标出的字段");
      return;
    }

    if (!isCreate) {
      await submitPatch();
      return;
    }

    // 冻结本次创建的完整内容（含图片与标签）与 requestId。
    const request = buildCreateRequest(
      {
        name,
        categoryId,
        brand,
        color,
        style,
        season,
        notes,
        tagIds: selectedTagIds,
        uploadId: uploadId ?? "",
      },
      crypto.randomUUID()
    );

    setSaving(true);
    setFieldErrors({});
    setFormError(null);

    const outcome = await sendCreate(request);
    if (outcome === "unknown") {
      setUnknownSave(request);
    }
    setSaving(false);
  }

  const saveDisabled = saving || !uploadReady || optionsLoading;
  const interactionLocked = saving || Boolean(unknownSave);

  const shouldShowSuggestions =
    isCreate && suggestions !== null && suggestions.uploadId === uploadId;

  return (
    <form className="flex flex-col gap-6" onSubmit={handleSubmit} noValidate>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card>
          <CardHeader>
            <CardTitle>衣物图片</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {isCreate ? (
              <ImageUpload
                disabled={interactionLocked}
                previewUrl={previewUrl}
                onUploaded={({ uploadId: nextUploadId, previewUrl: nextPreviewUrl }) => {
                  setUploadId(nextUploadId);
                  setPreviewUrl(nextPreviewUrl);
                  setUploadReady(true);
                  clearFieldError("uploadId");
                }}
                onReset={() => {
                  setUploadId(null);
                  setPreviewUrl(null);
                  setUploadReady(false);
                }}
                onError={(message) => {
                  setUploadReady(false);
                  setFieldErrors((current) => ({ ...current, uploadId: message }));
                }}
              />
            ) : (
              <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
                {item?.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="max-h-72 w-full object-contain"
                  />
                ) : (
                  <p className="p-6 text-sm text-muted-foreground">该衣物尚未保存图片</p>
                )}
              </div>
            )}
            {fieldErrors.uploadId ? (
              <p className="text-sm text-destructive">{fieldErrors.uploadId}</p>
            ) : null}
            {!isCreate ? (
              <p className="text-xs text-muted-foreground">
                首版编辑不改图；需要换图请在新增时重新上传。
              </p>
            ) : null}

            {isCreate ? (
              <AiRecognition
                uploadId={uploadId}
                disabled={interactionLocked}
                onSuggest={handleSuggest}
                onStatusChange={handleRecognitionStatus}
              />
            ) : null}

            {shouldShowSuggestions ? (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-sm font-medium">可采用的识别建议</p>
                  <p className="text-xs text-muted-foreground">
                    自动回填只补空字段；点击「采用」只覆盖对应字段（可覆盖已手填内容）。
                  </p>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {SUGGESTION_ROWS.map(({ field, label }) => {
                    const value = suggestionValue(field);
                    const display =
                      field === "categoryId"
                        ? value
                          ? categories.find((category) => category.id === value)?.name ??
                            "不可用分类"
                          : null
                        : value;
                    const current = currentSuggestionValue(field).trim();
                    const adopted = Boolean(value) && current === value;
                    const adoptable = canAdoptField(field);
                    return (
                      <li key={field} className="flex items-center justify-between gap-2 text-sm">
                        <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
                        <span className="flex-1 truncate">{display ?? "未识别"}</span>
                        {value ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={!adoptable || interactionLocked || adopted}
                            title={
                              adoptable
                                ? "采用该建议并覆盖该字段"
                                : "该分类不在当前可选项中"
                            }
                            onClick={() => adoptSuggestion(field)}
                          >
                            {adopted ? "已采用" : "采用"}
                          </Button>
                        ) : null}
                      </li>
                    );
                  })}
                  <li className="flex items-center justify-between gap-2 text-sm">
                    <span className="w-12 shrink-0 text-muted-foreground">材质</span>
                    <span className="flex-1 truncate">
                      {suggestions?.values.material ?? "未识别"}
                    </span>
                    <span className="text-xs text-muted-foreground">只读</span>
                  </li>
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>衣物信息</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field label="名称" required error={fieldErrors.name} htmlFor="clothing-name">
              <Input
                id="clothing-name"
                value={name}
                maxLength={200}
                placeholder="例如：黑色外套"
                aria-invalid={Boolean(fieldErrors.name)}
                onChange={(event) => {
                  markTouched("name");
                  clearFieldError("name");
                  setName(event.target.value);
                }}
              />
            </Field>

            <Field label="分类" required error={fieldErrors.categoryId} htmlFor="clothing-category">
              <select
                id="clothing-category"
                value={categoryId}
                disabled={optionsLoading || optionsError !== null}
                aria-invalid={Boolean(fieldErrors.categoryId)}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                onChange={(event) => {
                  markTouched("categoryId");
                  clearFieldError("categoryId");
                  setCategoryId(event.target.value);
                }}
              >
                <option value="">请选择分类</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.isDefault ? "" : "（我的）"}
                  </option>
                ))}
              </select>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="品牌" error={fieldErrors.brand} htmlFor="clothing-brand">
                <Input
                  id="clothing-brand"
                  value={brand}
                  maxLength={100}
                  onChange={(event) => {
                    markTouched("brand");
                    clearFieldError("brand");
                    setBrand(event.target.value);
                  }}
                />
              </Field>
              <Field label="颜色" error={fieldErrors.color} htmlFor="clothing-color">
                <Input
                  id="clothing-color"
                  value={color}
                  maxLength={50}
                  onChange={(event) => {
                    markTouched("color");
                    clearFieldError("color");
                    setColor(event.target.value);
                  }}
                />
              </Field>
              <Field label="风格" error={fieldErrors.style} htmlFor="clothing-style">
                <Input
                  id="clothing-style"
                  value={style}
                  maxLength={50}
                  list="clothing-style-options"
                  onChange={(event) => {
                    markTouched("style");
                    clearFieldError("style");
                    setStyle(event.target.value);
                  }}
                />
                <datalist id="clothing-style-options">
                  <option value="商务" />
                  <option value="休闲" />
                  <option value="运动" />
                  <option value="极简" />
                  <option value="工装" />
                  <option value="优雅" />
                </datalist>
              </Field>
              <Field label="季节" error={fieldErrors.season} htmlFor="clothing-season">
                <Input
                  id="clothing-season"
                  value={season}
                  maxLength={20}
                  list="clothing-season-options"
                  onChange={(event) => {
                    markTouched("season");
                    clearFieldError("season");
                    setSeason(event.target.value);
                  }}
                />
                <datalist id="clothing-season-options">
                  {SEASON_OPTIONS.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </Field>
            </div>

            <Field label="备注" error={fieldErrors.notes} htmlFor="clothing-notes">
              <Textarea
                id="clothing-notes"
                value={notes}
                rows={3}
                placeholder="穿着场景、搭配想法等"
                onChange={(event) => {
                  markTouched("notes");
                  clearFieldError("notes");
                  setNotes(event.target.value);
                }}
              />
            </Field>

            <div className="flex flex-col gap-3">
              <div>
                <p className="text-sm font-medium">标签</p>
                <p className="text-xs text-muted-foreground">
                  只保存你主动选择的标签；AI 建议的风格不会自动成为标签。
                </p>
              </div>
              {optionsLoading ? (
                <p className="text-sm text-muted-foreground">标签加载中…</p>
              ) : groupedTags.length === 0 ? (
                <p className="text-sm text-muted-foreground">暂无可用标签，可直接保存。</p>
              ) : (
                groupedTags.map(([group, list]) => (
                  <div key={group} className="flex flex-col gap-2">
                    <p className="text-xs font-medium text-muted-foreground">{group}</p>
                    <div className="flex flex-wrap gap-2">
                      {list.map((tag) => {
                        const selected = selectedTagIds.includes(tag.id);
                        return (
                          <label
                            key={tag.id}
                            className={cn(
                              "flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                              selected
                                ? "border-primary bg-primary/10 text-foreground"
                                : "border-border text-muted-foreground hover:bg-muted"
                            )}
                          >
                            <input
                              type="checkbox"
                              className="sr-only"
                              checked={selected}
                              onChange={() => toggleTag(tag.id)}
                            />
                            {tag.name}
                            {tag.isSystem ? "" : " · 我的"}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
              {fieldErrors.tagIds ? (
                <p className="text-sm text-destructive">{fieldErrors.tagIds}</p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>

      {optionsError ? (
        <p className="text-sm text-destructive">
          {optionsError}，请刷新页面后重试。
        </p>
      ) : null}

      {unknownSave ? (
        <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
          上次保存的结果未知。请先点击「重试上次保存」，客户端会用原始请求标识和原始内容确认结果；
          确认前不会创建新记录。
          {authExpired ? (
            <>
              {" "}
              登录状态已失效，可先
              <a
                href="/auth/login"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                在新标签页登录
              </a>
              ，再回到本页重试。
            </>
          ) : null}
        </div>
      ) : null}

      {formError ? <p className="text-sm text-destructive">{formError}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        {unknownSave ? (
          <Button
            type="button"
            size="lg"
            disabled={saving}
            onClick={() => void retryUnknownSave()}
          >
            {saving ? "确认中…" : "重试上次保存"}
          </Button>
        ) : (
          <Button type="submit" disabled={saveDisabled} size="lg">
            {saving ? "保存中…" : isCreate ? "保存衣物" : "保存修改"}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => router.back()}
          disabled={saving}
        >
          取消
        </Button>
        {isCreate && !uploadReady && !unknownSave ? (
          <span className="text-sm text-muted-foreground">
            上传成功后即可保存
          </span>
        ) : null}
      </div>
    </form>
  );
}

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
}

function Field({ label, htmlFor, error, required, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>
        {label}
        {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export default ClothingForm;

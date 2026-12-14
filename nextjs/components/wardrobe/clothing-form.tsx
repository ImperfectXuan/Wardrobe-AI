"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AiRecognition } from "@/components/wardrobe/ai-recognition";
import { ImageUpload } from "@/components/wardrobe/image-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AiSuggestPayload } from "@/lib/clothing/types";
import {
  applySuggestions,
  type CategorySummary,
  type ClothingItemDto,
  type FieldErrors,
  type TagSummary,
} from "@/lib/clothing/entries";
import { cn } from "@/lib/utils";

const SEASON_OPTIONS = ["春", "夏", "秋", "冬", "春夏", "秋冬", "四季"];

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

  const touched = useRef<Set<string>>(new Set());
  const lastSubmit = useRef<{ requestId: string; payload: string } | null>(null);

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

  const applyAiSuggestions = useCallback(
    (payload: AiSuggestPayload) => {
      // 只接收与当前图片匹配的建议；换图后的迟到结果直接丢弃。
      if (!isCreate || payload.uploadId !== uploadId) return;

      const merged = applySuggestions(
        { categoryId, color, style, season },
        touched.current,
        payload.suggestions,
        new Set(categories.map((category) => category.id))
      );

      if (merged.categoryId !== categoryId) setCategoryId(merged.categoryId);
      if (merged.color !== color) setColor(merged.color);
      if (merged.style !== style) setStyle(merged.style);
      if (merged.season !== season) setSeason(merged.season);
      toast.info("已回填识别建议，可自行修改");
    },
    [categories, categoryId, color, isCreate, season, style, uploadId]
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

  const toggleTag = useCallback((tagId: string) => {
    markTouched("tags");
    setSelectedTagIds((current) =>
      current.includes(tagId)
        ? current.filter((id) => id !== tagId)
        : [...current, tagId]
    );
  }, [markTouched]);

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

  function buildPayload() {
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

  function resolveRequestId(payload: string): string {
    if (lastSubmit.current?.payload === payload) {
      return lastSubmit.current.requestId;
    }
    const requestId = crypto.randomUUID();
    lastSubmit.current = { requestId, payload };
    return requestId;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("请先处理标出的字段");
      return;
    }

    setSaving(true);
    setFieldErrors({});
    setFormError(null);

    try {
      const base = buildPayload();
      const response = isCreate
        ? await fetch("/api/clothing", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...base,
              uploadId,
              requestId: resolveRequestId(JSON.stringify(base)),
            }),
          })
        : await fetch(`/api/clothing/${item?.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(base),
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
      toast.success(isCreate ? "衣物已保存" : "修改已保存");
      router.push(`/wardrobe/${saved.id}`);
      router.refresh();
    } catch {
      setFormError("网络异常，未确认是否保存。请保留当前内容并用同一请求重试。");
    } finally {
      setSaving(false);
    }
  }

  const saveDisabled = saving || !uploadReady || optionsLoading;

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
                disabled={saving}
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
                disabled={saving}
                onSuggest={applyAiSuggestions}
              />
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
      {formError ? <p className="text-sm text-destructive">{formError}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saveDisabled} size="lg">
          {saving ? "保存中…" : isCreate ? "保存衣物" : "保存修改"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => router.back()}
          disabled={saving}
        >
          取消
        </Button>
        {isCreate && !uploadReady ? (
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

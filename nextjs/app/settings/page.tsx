"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ProfileResponse {
  email: string;
  nickname: string | null;
  avatarUrl: string | null;
  error?: { message?: string };
}

export default function SettingsPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [nickname, setNickname] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/auth/me");
        if (cancelled) return;
        if (response.status === 401) {
          router.push("/auth/login");
          return;
        }
        const body = (await response.json().catch(() => null)) as ProfileResponse | null;
        if (cancelled) return;
        if (!response.ok || !body) {
          toast.error(body?.error?.message || "资料暂时无法加载");
          return;
        }
        setEmail(body.email);
        setNickname(body.nickname ?? "");
        setAvatarUrl(body.avatarUrl);
      } catch {
        if (!cancelled) toast.error("资料暂时无法加载");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    if (!file) {
      setLocalPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setLocalPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const formData = new FormData();
      formData.set("nickname", nickname);
      if (file) formData.set("avatar", file);
      const response = await fetch("/api/auth/profile", { method: "PATCH", body: formData });
      const body = (await response.json().catch(() => null)) as ProfileResponse | null;
      if (!response.ok || !body) {
        toast.error(body?.error?.message || "保存失败");
        return;
      }
      setNickname(body.nickname ?? "");
      setAvatarUrl(body.avatarUrl);
      setFile(null);
      toast.success("已保存");
      router.refresh();
    } catch {
      toast.error("保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  const preview = localPreview || avatarUrl;

  return (
    <main className="wardrobe-container max-w-xl space-y-6 py-6 sm:py-10">
      <h1 className="wardrobe-title">设置</h1>
      {loading ? (
        <p className="text-sm text-muted-foreground">资料加载中…</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
          <label className="grid gap-1 text-sm">
            邮箱
            <Input value={email} readOnly />
          </label>
          <label className="grid gap-1 text-sm">
            昵称
            <Input
              value={nickname}
              maxLength={100}
              onChange={(event) => setNickname(event.target.value)}
            />
          </label>
          <div className="grid gap-2 text-sm">
            <span>头像</span>
            <span className="grid size-20 place-items-center overflow-hidden rounded-full bg-muted">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-lg font-semibold text-muted-foreground">
                  {(nickname || email || "用").slice(0, 1)}
                </span>
              )}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="头像"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </div>
          <Button type="submit" disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </Button>
        </form>
      )}
    </main>
  );
}

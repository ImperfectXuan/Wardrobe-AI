"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MoreHorizontal, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CategoryResponse } from "@/lib/categories/http";

interface ApiErrorBody {
  error?: { message?: string };
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return body.error?.message || "操作失败";
  } catch {
    return "操作失败";
  }
}

export default function CategoriesPage() {
  const router = useRouter();
  const [items, setItems] = useState<CategoryResponse[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function load() {
    try {
      const response = await fetch("/api/categories");
      if (response.status === 401) {
        router.push("/auth/login");
        return;
      }
      if (!response.ok) {
        const message = await readError(response);
        setLoadError(message);
        toast.error(message);
        return;
      }
      const body = (await response.json()) as { items: CategoryResponse[] };
      setItems(body.items);
      setDrafts(Object.fromEntries(body.items.map((item) => [item.id, item.name])));
      setLoadError(null);
    } catch {
      const message = "网络异常，请重试";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createCategory(event: FormEvent) {
    event.preventDefault();
    setPendingId("create");
    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        toast.error(await readError(response));
        return;
      }
      setName("");
      await load();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setPendingId(null);
    }
  }

  async function renameCategory(id: string) {
    setPendingId(id);
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: drafts[id] ?? "" }),
      });
      if (!response.ok) {
        toast.error(await readError(response));
        return;
      }
      await load();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setPendingId(null);
    }
  }

  async function removeCategory(id: string) {
    if (!window.confirm("删除该分类？")) {
      return;
    }
    setPendingId(id);
    try {
      const response = await fetch(`/api/categories/${id}`, { method: "DELETE" });
      if (!response.ok) {
        toast.error(await readError(response));
        return;
      }
      await load();
    } catch {
      toast.error("网络异常，请重试");
    } finally {
      setPendingId(null);
    }
  }

  const defaults = items.filter((item) => item.isDefault);
  const custom = items.filter((item) => !item.isDefault);

  return (
    <main className="wardrobe-container max-w-2xl space-y-5 pb-10 pt-3 sm:space-y-6 sm:pt-6">
      <header>
        <Link href="/wardrobe" className={buttonVariants({ variant: "ghost", className: "-ml-2.5" })}>
          <ArrowLeft aria-hidden="true" />
          返回衣柜
        </Link>
        <h1 className="wardrobe-title mt-1">分类管理</h1>
      </header>

      <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="text-sm font-semibold">自定义分类</h2>
        <form className="flex min-w-0 gap-2" onSubmit={createCategory}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="新分类名称"
            maxLength={50}
            aria-label="新分类名称"
          />
          <Button type="submit" disabled={pendingId !== null || !name.trim()}>
            <Plus aria-hidden="true" />
            添加
          </Button>
        </form>

        {loading && <p role="status" className="text-sm text-muted-foreground">正在加载分类…</p>}
        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-2 text-sm text-destructive">
            <span>{loadError}</span>
            <Button type="button" variant="outline" onClick={() => void load()}>重试</Button>
          </div>
        )}
        {!loading && !loadError && custom.length === 0 && (
          <p className="text-sm text-muted-foreground">还没有自定义分类</p>
        )}
        {custom.length > 0 && (
          <ul className="divide-y border-t">
            {custom.map((item) => (
              <li key={item.id} className="flex items-center gap-1.5 py-2">
                <form
                  className="flex min-w-0 flex-1 gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void renameCategory(item.id);
                  }}
                >
                  <Input
                    value={drafts[item.id] ?? ""}
                    maxLength={50}
                    aria-label={`${item.name}的名称`}
                    onChange={(event) =>
                      setDrafts((current) => ({ ...current, [item.id]: event.target.value }))
                    }
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={pendingId !== null || !drafts[item.id]?.trim() || drafts[item.id] === item.name}
                  >
                    保存
                  </Button>
                </form>
                <details className="relative">
                  <summary
                    aria-label={`${item.name}的更多操作`}
                    className="grid size-11 cursor-pointer list-none place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden"
                  >
                    <MoreHorizontal aria-hidden="true" className="size-5" />
                  </summary>
                  <div className="absolute right-0 top-full z-10 rounded-md border bg-card p-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-destructive"
                      disabled={pendingId !== null}
                      onClick={() => void removeCategory(item.id)}
                    >
                      删除
                    </Button>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      {defaults.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold">默认分类</h2>
          <ul className="flex flex-wrap gap-2">
            {defaults.map((item) => (
              <li key={item.id} className="rounded-full border bg-card px-3 py-1.5 text-sm text-muted-foreground">
                {item.name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

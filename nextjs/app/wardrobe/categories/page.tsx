"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col gap-6 p-6">
      <h1 className="text-2xl font-bold">分类</h1>
      <Card>
        <CardHeader>
          <CardTitle>添加</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex gap-2" onSubmit={createCategory}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="分类名"
              maxLength={50}
              aria-label="分类名"
            />
            <Button type="submit" disabled={pendingId === "create"}>
              添加
            </Button>
          </form>
        </CardContent>
      </Card>
      {loadError ? (
        <Button type="button" variant="outline" onClick={() => void load()}>
          重试
        </Button>
      ) : null}
      <ul className="flex flex-col gap-2">
        {loading ? null : items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 rounded-lg border p-3">
            {item.isDefault ? (
              <>
                <span className="flex-1">{item.name}</span>
                <span className="text-sm text-muted-foreground">默认</span>
              </>
            ) : (
              <>
                <Input
                  value={drafts[item.id] ?? ""}
                  aria-label={`${item.name}的名称`}
                  onChange={(event) =>
                    setDrafts((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingId === item.id || (drafts[item.id] ?? "") === item.name}
                  onClick={() => void renameCategory(item.id)}
                >
                  保存
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pendingId === item.id}
                  onClick={() => void removeCategory(item.id)}
                >
                  删除
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}

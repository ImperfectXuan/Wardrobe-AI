import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { isUuid } from "@/lib/clothing/entries";
import { getClothing, getSessionUserId } from "@/lib/clothing/entry-service";

export const dynamic = "force-dynamic";

interface DetailPageProps {
  params: Promise<{ id: string }>;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const editLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80";
const backLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted";

export default async function ClothingDetailPage({ params }: DetailPageProps) {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/auth/login");
  }

  const { id } = await params;
  const item = isUuid(id) ? await getClothing(userId, id) : null;
  if (!item) {
    notFound();
  }

  const details: Array<{ label: string; value: string | null }> = [
    { label: "品牌", value: item.brand },
    { label: "颜色", value: item.color },
    { label: "风格", value: item.style },
    { label: "季节", value: item.season },
    { label: "备注", value: item.notes },
  ];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/wardrobe" className="text-sm text-muted-foreground hover:underline">
          ← 返回衣柜
        </Link>
        <div className="flex items-center gap-2">
          <Link href={`/wardrobe/${item.id}/edit`} className={editLinkClass}>
            编辑
          </Link>
          <Link href="/wardrobe" className={backLinkClass}>
            完成
          </Link>
        </div>
      </header>

      <article className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-h-56 items-center justify-center overflow-hidden rounded-xl border bg-muted/30">
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.imageUrl}
              alt={item.name}
              className="max-h-[26rem] w-full object-contain"
            />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">该衣物尚未保存图片</p>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-bold">{item.name}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{item.category.name}</Badge>
              {item.category.isDefault ? (
                <span className="text-xs text-muted-foreground">默认分类</span>
              ) : (
                <span className="text-xs text-muted-foreground">我的分类</span>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-xl border p-4 sm:grid-cols-2">
            {details.map((detail) => (
              <div key={detail.label} className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">{detail.label}</dt>
                <dd className="text-sm">{detail.value?.trim() ? detail.value : "未填写"}</dd>
              </div>
            ))}
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">保存时间</dt>
              <dd className="text-sm">{formatDateTime(item.createdAt)}</dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2">
            <p className="text-xs text-muted-foreground">标签</p>
            {item.tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">未选择标签</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {item.tags.map((tag) => (
                  <Badge key={tag.id} variant="outline">
                    {tag.name}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </article>
    </main>
  );
}

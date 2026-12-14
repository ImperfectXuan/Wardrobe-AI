import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { PAGE_SIZE } from "@/lib/clothing/entries";
import {
  getSessionUserId,
  listAvailableCategories,
  listClothing,
} from "@/lib/clothing/entry-service";

export const dynamic = "force-dynamic";

interface WardrobePageProps {
  searchParams: Promise<{ categoryId?: string; page?: string }>;
}

function parsePage(raw: string | undefined): number {
  const value = Number(raw ?? "1");
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.floor(value);
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

const primaryLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80";
const outlineLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-muted";

export default async function WardrobePage({ searchParams }: WardrobePageProps) {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/auth/login");
  }

  const params = await searchParams;
  const categories = await listAvailableCategories(userId);
  const activeCategoryId = categories.some((category) => category.id === params.categoryId)
    ? params.categoryId
    : undefined;
  const page = parsePage(params.page);

  let listing;
  try {
    listing = await listClothing(userId, { categoryId: activeCategoryId, page });
  } catch (error) {
    console.error("Wardrobe page failed to load", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 p-6">
        <h1 className="text-2xl font-bold">我的衣柜</h1>
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          衣柜暂时无法加载，请稍后刷新重试。
        </p>
      </main>
    );
  }

  const totalPages = Math.max(1, Math.ceil(listing.total / PAGE_SIZE));
  const filterHref = (categoryId?: string) =>
    categoryId ? `/wardrobe?categoryId=${categoryId}` : "/wardrobe";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">我的衣柜</h1>
          <p className="text-sm text-muted-foreground">
            共 {listing.total} 件衣物
            {activeCategoryId
              ? ` · ${categories.find((category) => category.id === activeCategoryId)?.name ?? ""}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/wardrobe/categories" className={outlineLinkClass}>
            分类管理
          </Link>
          <Link href="/wardrobe/new" className={primaryLinkClass}>
            新增衣物
          </Link>
        </div>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="按分类筛选">
        <Link
          href={filterHref()}
          className={
            activeCategoryId
              ? "rounded-full border border-border px-3 py-1 text-sm text-muted-foreground hover:bg-muted"
              : "rounded-full border border-primary bg-primary/10 px-3 py-1 text-sm"
          }
        >
          全部
        </Link>
        {categories.map((category) => {
          const active = category.id === activeCategoryId;
          return (
            <Link
              key={category.id}
              href={filterHref(category.id)}
              className={
                active
                  ? "rounded-full border border-primary bg-primary/10 px-3 py-1 text-sm"
                  : "rounded-full border border-border px-3 py-1 text-sm text-muted-foreground hover:bg-muted"
              }
            >
              {category.name}
            </Link>
          );
        })}
      </nav>

      {listing.items.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <p className="text-lg font-medium">这里还没有衣物</p>
          <p className="text-sm text-muted-foreground">
            上传一张照片，填写名称和分类，就能在衣柜里按分类找到它。
          </p>
          <Link href="/wardrobe/new" className={primaryLinkClass}>
            录入第一件衣物
          </Link>
        </section>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {listing.items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/wardrobe/${item.id}`}
                className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md"
              >
                <div className="flex aspect-square items-center justify-center overflow-hidden bg-muted/40">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <span className="text-sm text-muted-foreground">暂无图片</span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <span className="line-clamp-1 text-sm font-medium">{item.name}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="secondary">{item.category.name}</Badge>
                    {item.tags.slice(0, 2).map((tag) => (
                      <Badge key={tag.id} variant="outline">
                        {tag.name}
                      </Badge>
                    ))}
                  </div>
                  <span className="mt-auto text-xs text-muted-foreground">
                    {formatDate(item.createdAt)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 ? (
        <nav className="flex items-center justify-between" aria-label="分页">
          {page > 1 ? (
            <Link
              href={`${filterHref(activeCategoryId)}${activeCategoryId ? "&" : "?"}page=${page - 1}`}
              className={outlineLinkClass}
            >
              上一页
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            第 {page} / {totalPages} 页
          </span>
          {page < totalPages ? (
            <Link
              href={`${filterHref(activeCategoryId)}${activeCategoryId ? "&" : "?"}page=${page + 1}`}
              className={outlineLinkClass}
            >
              下一页
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </main>
  );
}

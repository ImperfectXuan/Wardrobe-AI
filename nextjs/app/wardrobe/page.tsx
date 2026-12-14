import Link from "next/link";
import { ArrowLeft, ArrowRight, ImageIcon, Plus, Shirt } from "lucide-react";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_SIZE } from "@/lib/clothing/entries";
import {
  getSessionUserId,
  listAvailableCategories,
  listClothing,
} from "@/lib/clothing/entry-service";
import {
  readWardrobeLocation,
  wardrobeHref,
  type WardrobeSearch,
} from "@/lib/clothing/navigation";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WardrobePage({
  searchParams,
}: {
  searchParams: Promise<WardrobeSearch>;
}) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/auth/login");

  const { categoryId, page } = readWardrobeLocation(await searchParams);

  let categoryList;
  let listing;
  try {
    categoryList = await listAvailableCategories(userId);
    listing = await listClothing(userId, {
      categoryId: categoryList.find((category) => category.id === categoryId)?.id,
      page,
    });
  } catch (error) {
    console.error("Wardrobe page failed to load", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return (
      <main className="wardrobe-container py-8">
        <h1 className="wardrobe-title">我的衣柜</h1>
        <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          衣柜暂时无法加载，请刷新页面重试。
        </p>
      </main>
    );
  }

  const activeCategory = categoryList.find((category) => category.id === categoryId);
  const location = { categoryId: activeCategory?.id, page };
  const totalPages = Math.max(1, Math.ceil(listing.total / PAGE_SIZE));
  const newHref = wardrobeHref("/wardrobe/new", location);
  const filters = [{ id: undefined, name: "全部" }, ...categoryList];

  if (page > totalPages) {
    redirect(wardrobeHref("/wardrobe", { ...location, page: totalPages }));
  }

  return (
    <main className="wardrobe-container with-mobile-action space-y-5 pt-6 sm:space-y-6 sm:pt-10">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="wardrobe-title">我的衣柜</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">共 {listing.total} 件衣物</p>
        </div>
        <Link href={newHref} className={buttonVariants({ className: "hidden md:inline-flex" })}>
          <Plus aria-hidden="true" />
          新增衣物
        </Link>
      </header>

      <nav
        className="category-strip -mx-4 flex gap-1 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
        aria-label="按分类筛选"
      >
        {filters.map(({ id, name }) => {
          const active = id === location.categoryId;
          return (
            <Link
              key={id ?? "all"}
              href={wardrobeHref("/wardrobe", { categoryId: id, page: 1 })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 max-w-[15rem] shrink-0 items-center rounded-full px-4 text-sm",
                active
                  ? "bg-secondary font-semibold text-secondary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <span className="truncate" title={name}>{name}</span>
            </Link>
          );
        })}
      </nav>

      {listing.items.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {listing.items.map((item, index) => (
            <li id={`clothing-${item.id}`} key={item.id} className="min-w-0 scroll-mt-5">
              <Link
                href={wardrobeHref(`/wardrobe/${item.id}`, location)}
                className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/50"
              >
                <div className="relative grid aspect-[3/4] place-items-center overflow-hidden bg-muted">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt=""
                      loading={index < 4 ? "eager" : "lazy"}
                      decoding="async"
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                  ) : (
                    <ImageIcon aria-label="暂无图片" role="img" className="size-7 text-muted-foreground" strokeWidth={1.5} />
                  )}
                  <span
                    className="absolute bottom-2 left-0 max-w-[calc(100%-0.5rem)] truncate rounded-r-sm border-l-2 border-l-primary bg-card px-2 py-0.5 text-xs font-semibold text-primary"
                    title={item.category.name}
                  >
                    {item.category.name}
                  </span>
                </div>
                <div className="flex flex-1 items-start px-3 py-3 sm:px-4">
                  <span className="line-clamp-2 break-all text-sm font-semibold leading-5 sm:text-base">
                    {item.name}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <section className="grid justify-items-center gap-2 rounded-xl border bg-card px-4 py-14 text-center">
          <Shirt aria-hidden="true" className="mb-2 size-8 text-muted-foreground" strokeWidth={1.5} />
          <h2 className="text-lg font-semibold">
            {activeCategory ? "这个分类还没有衣物" : "衣柜里还没有衣物"}
          </h2>
          <p className="text-sm text-muted-foreground">上传一张照片，开始整理你的衣柜。</p>
        </section>
      )}

      {totalPages > 1 && (
        <nav className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" aria-label="分页">
          {page > 1 ? (
            <Link
              href={wardrobeHref("/wardrobe", { ...location, page: page - 1 })}
              className={buttonVariants({ variant: "outline", className: "justify-self-start" })}
            >
              <ArrowLeft aria-hidden="true" />
              上一页
            </Link>
          ) : <span />}
          <span className="text-sm tabular-nums text-muted-foreground">第 {page} / {totalPages} 页</span>
          {page < totalPages && (
            <Link
              href={wardrobeHref("/wardrobe", { ...location, page: page + 1 })}
              className={buttonVariants({ variant: "outline", className: "justify-self-end" })}
            >
              下一页
              <ArrowRight aria-hidden="true" />
            </Link>
          )}
        </nav>
      )}

      <div className="mobile-action-bar md:hidden">
        <Link href={newHref} className={buttonVariants({ className: "w-full" })}>
          <Plus aria-hidden="true" />
          新增衣物
        </Link>
      </div>
    </main>
  );
}

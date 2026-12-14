import Link from "next/link";
import { ArrowLeft, ArrowRight, ImageIcon, Plus, Shirt } from "lucide-react";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_SIZE } from "@/lib/clothing/entries";
import {
  getSessionUserId,
  listAvailableCategories,
  listClothing,
  listTags,
} from "@/lib/clothing/entry-service";
import {
  readWardrobeLocation,
  wardrobeHref,
  type WardrobeLocation,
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

  const parsed = readWardrobeLocation(await searchParams);
  if (!parsed.ok) {
    return (
      <main className="wardrobe-container py-8">
        <h1 className="wardrobe-title">我的衣柜</h1>
        <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {parsed.message}
        </p>
      </main>
    );
  }

  const requested = parsed.value;
  let categoryList;
  let tagList;
  let listing;
  let missingCategory = false;
  try {
    categoryList = await listAvailableCategories(userId);
    tagList = await listTags(userId);
    if (requested.categoryId && !categoryList.some((category) => category.id === requested.categoryId)) {
      missingCategory = true;
    } else {
      listing = await listClothing(userId, {
        ...requested,
        categoryId: categoryList.find((category) => category.id === requested.categoryId)?.id,
      });
    }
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

  if (missingCategory || !listing) {
    return (
      <main className="wardrobe-container py-8">
        <h1 className="wardrobe-title">我的衣柜</h1>
        <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          分类不存在
        </p>
      </main>
    );
  }

  const location: WardrobeLocation = {
    ...requested,
    categoryId: categoryList.find((category) => category.id === requested.categoryId)?.id,
  };
  const activeCategory = categoryList.find((category) => category.id === location.categoryId);
  const textFiltered = Boolean(location.q || location.brand || location.season || location.style || location.tagId);
  const totalPages = Math.max(1, Math.ceil(listing.total / PAGE_SIZE));
  const newHref = wardrobeHref("/wardrobe/new", location);
  const filters = [{ id: undefined, name: "全部" }, ...categoryList];
  const clearHref = wardrobeHref("/wardrobe", { categoryId: location.categoryId, page: 1 });

  if (location.page > totalPages) {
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
              href={wardrobeHref("/wardrobe", { ...location, categoryId: id, page: 1 })}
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

      <form action="/wardrobe" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        {location.categoryId ? <input type="hidden" name="categoryId" value={location.categoryId} /> : null}
        <label className="grid gap-1 text-sm">
          名称
          <input
            name="q"
            defaultValue={location.q ?? ""}
            maxLength={200}
            className="h-11 rounded-lg border border-input bg-card px-3"
          />
        </label>
        <label className="grid gap-1 text-sm">
          品牌
          <input
            name="brand"
            defaultValue={location.brand ?? ""}
            maxLength={100}
            className="h-11 rounded-lg border border-input bg-card px-3"
          />
        </label>
        <label className="grid gap-1 text-sm">
          季节
          <input
            name="season"
            defaultValue={location.season ?? ""}
            maxLength={20}
            className="h-11 rounded-lg border border-input bg-card px-3"
          />
        </label>
        <label className="grid gap-1 text-sm">
          风格
          <input
            name="style"
            defaultValue={location.style ?? ""}
            maxLength={50}
            className="h-11 rounded-lg border border-input bg-card px-3"
          />
        </label>
        <label className="grid gap-1 text-sm">
          标签
          <select
            name="tagId"
            defaultValue={location.tagId ?? ""}
            className="h-11 rounded-lg border border-input bg-card px-3"
          >
            <option value="">全部标签</option>
            {tagList.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="submit" className={buttonVariants({ className: "flex-1" })}>
            筛选
          </button>
          {textFiltered ? (
            <Link href={clearHref} className={buttonVariants({ variant: "outline" })}>
              清除
            </Link>
          ) : null}
        </div>
      </form>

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
            {textFiltered ? "没有符合条件的衣物" : activeCategory ? "这个分类还没有衣物" : "衣柜里还没有衣物"}
          </h2>
          <p className="text-sm text-muted-foreground">上传一张照片，开始整理你的衣柜。</p>
        </section>
      )}

      {totalPages > 1 && (
        <nav className="grid grid-cols-[1fr_auto_1fr] items-center gap-2" aria-label="分页">
          {location.page > 1 ? (
            <Link
              href={wardrobeHref("/wardrobe", { ...location, page: location.page - 1 })}
              className={buttonVariants({ variant: "outline", className: "justify-self-start" })}
            >
              <ArrowLeft aria-hidden="true" />
              上一页
            </Link>
          ) : <span />}
          <span className="text-sm tabular-nums text-muted-foreground">第 {location.page} / {totalPages} 页</span>
          {location.page < totalPages && (
            <Link
              href={wardrobeHref("/wardrobe", { ...location, page: location.page + 1 })}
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

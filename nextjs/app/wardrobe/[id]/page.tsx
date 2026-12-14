import Link from "next/link";
import { ArrowLeft, ImageIcon, Pencil } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { DeleteClothingButton } from "@/components/wardrobe/delete-clothing-button";
import { isUuid } from "@/lib/clothing/entries";
import { getClothing, getSessionUserId } from "@/lib/clothing/entry-service";
import { fallbackWardrobeLocation, wardrobeHref, type WardrobeSearch } from "@/lib/clothing/navigation";

export const dynamic = "force-dynamic";

export default async function ClothingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<WardrobeSearch>;
}) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/auth/login");

  const { id } = await params;
  const item = isUuid(id) ? await getClothing(userId, id) : null;
  if (!item) notFound();

  const location = fallbackWardrobeLocation(await searchParams);
  const details = [
    { label: "品牌", value: item.brand },
    { label: "颜色", value: item.color },
    { label: "风格", value: item.style },
    { label: "季节", value: item.season },
  ].filter(({ value }) => value?.trim());

  const savedAt = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(
    new Date(item.createdAt)
  );

  return (
    <main className="wardrobe-container max-w-5xl space-y-4 py-5 sm:space-y-6 sm:py-8">
      <Link
        href={wardrobeHref("/wardrobe", location, item.id)}
        className={buttonVariants({ variant: "ghost", className: "-ml-2.5" })}
      >
        <ArrowLeft aria-hidden="true" />
        返回衣柜
      </Link>

      <article className="grid gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-10">
        <div className="relative grid aspect-[4/5] max-h-[34rem] place-items-center overflow-hidden rounded-xl border bg-muted">
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt={item.name} className="absolute inset-0 h-full w-full object-contain" />
          ) : (
            <div className="grid justify-items-center gap-2 text-sm text-muted-foreground">
              <ImageIcon aria-hidden="true" className="size-7" />
              暂无照片
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-5 md:py-5">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-block max-w-full break-all rounded-md bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                {item.category.name}
              </span>
              <h1 className="wardrobe-title mt-3 break-all">{item.name}</h1>
            </div>
            <div className="flex shrink-0 gap-2">
              <DeleteClothingButton
                clothingId={item.id}
                returnHref={wardrobeHref("/wardrobe", location)}
              />
              <Link
                href={wardrobeHref(`/wardrobe/${item.id}/edit`, location)}
                className={buttonVariants()}
              >
                <Pencil aria-hidden="true" />
                编辑
              </Link>
            </div>
          </header>

          {details.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-5 gap-y-4 border-t pt-4">
              {details.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 break-all text-sm font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {item.tags.length > 0 && (
            <ul aria-label="标签" className="flex flex-wrap gap-2">
              {item.tags.map((tag) => (
                <li key={tag.id} className="max-w-full break-all rounded-full border bg-card px-2.5 py-1 text-xs">
                  {tag.name}
                </li>
              ))}
            </ul>
          )}

          {item.notes?.trim() && (
            <div className="rounded-lg border bg-card p-4">
              <h2 className="mb-1.5 text-xs text-muted-foreground">备注</h2>
              <p className="whitespace-pre-wrap break-all text-sm">{item.notes}</p>
            </div>
          )}
          <p className="text-xs text-muted-foreground">保存于 {savedAt}</p>
        </div>
      </article>
    </main>
  );
}

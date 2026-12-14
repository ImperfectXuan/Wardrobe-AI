import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { ClothingForm } from "@/components/wardrobe/clothing-form";
import { isUuid } from "@/lib/clothing/entries";
import { getClothing, getSessionUserId } from "@/lib/clothing/entry-service";
import { fallbackWardrobeLocation, wardrobeHref, type WardrobeSearch } from "@/lib/clothing/navigation";

export const dynamic = "force-dynamic";

export default async function EditClothingPage({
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
  const backHref = wardrobeHref(`/wardrobe/${item.id}`, location);

  return (
    <main className="wardrobe-container max-w-5xl space-y-4 pt-3 sm:space-y-5 sm:pt-6">
      <header>
        <Link href={backHref} className={buttonVariants({ variant: "ghost", className: "-ml-2.5" })}>
          <ArrowLeft aria-hidden="true" />
          返回详情
        </Link>
        <h1 className="wardrobe-title mt-1">编辑衣物</h1>
      </header>
      <ClothingForm mode="edit" item={item} location={location} cancelHref={backHref} />
    </main>
  );
}

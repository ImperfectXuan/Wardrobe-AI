import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { ClothingForm } from "@/components/wardrobe/clothing-form";
import { getSessionUserId } from "@/lib/clothing/entry-service";
import { fallbackWardrobeLocation, wardrobeHref, type WardrobeSearch } from "@/lib/clothing/navigation";

export const dynamic = "force-dynamic";

export default async function NewClothingPage({ searchParams }: { searchParams: Promise<WardrobeSearch> }) {
  if (!(await getSessionUserId())) redirect("/auth/login");
  const location = fallbackWardrobeLocation(await searchParams);
  const backHref = wardrobeHref("/wardrobe", location);

  return (
    <main className="wardrobe-container max-w-5xl space-y-4 pt-3 sm:space-y-5 sm:pt-6">
      <header>
        <Link href={backHref} className={buttonVariants({ variant: "ghost", className: "-ml-2.5" })}>
          <ArrowLeft aria-hidden="true" />
          返回衣柜
        </Link>
        <h1 className="wardrobe-title mt-1">新增衣物</h1>
      </header>
      <ClothingForm mode="create" location={location} cancelHref={backHref} />
    </main>
  );
}

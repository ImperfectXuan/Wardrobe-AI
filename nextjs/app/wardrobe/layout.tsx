import Link from "next/link";
import { Tags } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BrandLink } from "@/components/wardrobe/brand-link";

export default function WardrobeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b bg-card">
        <div className="wardrobe-container flex min-h-16 items-center justify-between gap-3">
          <BrandLink href="/wardrobe" />
          <Link href="/wardrobe/categories" className={buttonVariants({ variant: "ghost" })}>
            <Tags aria-hidden="true" />
            分类管理
          </Link>
        </div>
      </header>
      {children}
    </>
  );
}

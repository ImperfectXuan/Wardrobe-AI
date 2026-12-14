import Link from "next/link";
import { Shirt } from "lucide-react";

export function BrandLink({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 rounded-md font-semibold tracking-tight">
      <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
        <Shirt aria-hidden="true" className="size-4" strokeWidth={1.7} />
      </span>
      Wardrobe AI
    </Link>
  );
}

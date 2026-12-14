import Link from "next/link";
import { ImageIcon } from "lucide-react";
import type { RecentItem } from "@/lib/clothing/stats";

export function RecentItems({ items }: { items: RecentItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">还没有新增衣物</p>;
  }

  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/wardrobe/${item.id}`} className="flex items-center gap-3 py-3">
            <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.imageUrl} alt="" className="h-full w-full object-contain" />
              ) : (
                <ImageIcon aria-label="暂无图片" role="img" className="size-5 text-muted-foreground" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{item.name}</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.categoryName}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

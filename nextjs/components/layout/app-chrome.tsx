"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, LogOut, Settings, Shirt, Tags, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { BrandLink } from "@/components/wardrobe/brand-link";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface ChromeProfile {
  email: string;
  nickname: string | null;
  avatarUrl: string | null;
}

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: LucideIcon;
  active: (pathname: string) => boolean;
}> = [
  {
    href: "/dashboard",
    label: "仪表盘",
    icon: LayoutDashboard,
    active: (pathname) => pathname === "/dashboard" || pathname.startsWith("/dashboard/"),
  },
  {
    href: "/wardrobe",
    label: "衣柜",
    icon: Shirt,
    active: (pathname) =>
      pathname === "/wardrobe" ||
      (pathname.startsWith("/wardrobe/") && !pathname.startsWith("/wardrobe/categories")),
  },
  {
    href: "/wardrobe/categories",
    label: "分类",
    icon: Tags,
    active: (pathname) => pathname.startsWith("/wardrobe/categories"),
  },
  {
    href: "/settings",
    label: "设置",
    icon: Settings,
    active: (pathname) => pathname === "/settings" || pathname.startsWith("/settings/"),
  },
];

function displayName(profile: ChromeProfile): string {
  return profile.nickname || profile.email || "用户";
}

export function AppChrome({
  profile,
  children,
}: {
  profile: ChromeProfile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const name = displayName(profile);

  async function signOut() {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("退出登录失败，请稍后重试");
      return;
    }
    router.push("/auth/login");
    router.refresh();
  }

  return (
    <>
      <header className="border-b bg-card">
        <div className="wardrobe-container flex min-h-16 items-center justify-between gap-3">
          <BrandLink href="/wardrobe" />
          <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const active = item.active(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm",
                    active
                      ? "bg-secondary font-semibold text-secondary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <item.icon aria-hidden="true" className="size-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center overflow-hidden rounded-full bg-muted">
              {profile.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="text-xs font-semibold text-muted-foreground">{name.slice(0, 1)}</span>
              )}
            </span>
            <span className="hidden max-w-[8rem] truncate text-sm font-medium sm:inline">{name}</span>
            <button type="button" onClick={() => void signOut()} className={buttonVariants({ variant: "ghost" })}>
              <LogOut aria-hidden="true" />
              退出登录
            </button>
          </div>
        </div>
      </header>
      <div className="app-shell-pad">{children}</div>
      <nav className="app-tab-bar" aria-label="移动导航">
        {NAV_ITEMS.map((item) => {
          const active = item.active(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs",
                active ? "font-semibold text-foreground" : "text-muted-foreground"
              )}
            >
              <item.icon aria-hidden="true" className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

import Link from "next/link";
import { ArrowRight, Camera, Shirt, Tags } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BrandLink } from "@/components/wardrobe/brand-link";

export default function Home() {
  return (
    <>
      <header className="border-b bg-card">
        <div className="wardrobe-container flex min-h-16 items-center justify-between gap-2">
          <BrandLink />
          <div className="flex items-center gap-1">
            <Link href="/auth/login" className={buttonVariants({ variant: "ghost" })}>登录</Link>
            <Link href="/auth/register" className={buttonVariants({ variant: "outline" })}>注册</Link>
          </div>
        </div>
      </header>
      <main className="wardrobe-container grid items-center gap-6 py-10 sm:gap-10 sm:py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)]">
        <div className="space-y-4 sm:space-y-5">
          <h1 className="wardrobe-title sm:text-5xl">我的数字衣柜</h1>
          <p className="max-w-sm text-base text-muted-foreground sm:text-lg">
            拍下衣物，按分类整理。需要时，一眼找到想穿的那件。
          </p>
          <Link href="/wardrobe" className={buttonVariants({ size: "lg" })}>
            进入衣柜
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {[
            { icon: Camera, title: "拍照录入", description: "上传照片，保留衣物原貌" },
            { icon: Shirt, title: "AI 辅助填写", description: "根据建议确认分类、颜色和风格" },
            { icon: Tags, title: "按分类查找", description: "整理上衣、外套和自定义分类" },
          ].map(({ icon: Icon, title, description }) => (
            <li key={title} className="flex items-center gap-4 p-4 sm:p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-primary">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.6} />
              </span>
              <div>
                <p className="font-semibold">{title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

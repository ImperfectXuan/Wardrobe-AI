import Link from "next/link";

const primaryLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/80";
const outlineLinkClass =
  "inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-bold">Wardrobe AI</h1>
      <p className="text-muted-foreground">AI 数字衣橱</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link href="/wardrobe" className={primaryLinkClass}>
          开始使用
        </Link>
        <Link href="/auth/login" className={outlineLinkClass}>
          登录
        </Link>
        <Link href="/auth/register" className={outlineLinkClass}>
          注册
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">
        登录后即可进入「我的衣柜」录入和查找衣物。
      </p>
    </main>
  );
}

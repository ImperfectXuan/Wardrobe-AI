import { redirect } from "next/navigation";
import { CategoryPieChart } from "@/components/dashboard/category-pie-chart";
import { MonthlyTrend } from "@/components/dashboard/monthly-trend";
import { RecentItems } from "@/components/dashboard/recent-items";
import { StatCard } from "@/components/dashboard/stat-card";
import { getSessionUserId } from "@/lib/clothing/entry-service";
import { getStatsSummary } from "@/lib/clothing/stats";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/auth/login");

  let summary;
  try {
    summary = await getStatsSummary(userId);
  } catch (error) {
    console.error("Dashboard failed to load", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return (
      <main className="wardrobe-container py-8">
        <h1 className="wardrobe-title">仪表盘</h1>
        <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          统计暂时无法加载，请刷新页面重试。
        </p>
      </main>
    );
  }

  const topBrand = summary.brandDistribution[0]?.count ?? 0;

  return (
    <main className="wardrobe-container space-y-6 py-6 sm:py-10">
      <h1 className="wardrobe-title">仪表盘</h1>
      <section className="grid gap-3 sm:grid-cols-3">
        <StatCard label="衣物总数" value={summary.totalItems} />
        <StatCard label="本月新增" value={summary.newThisMonth} />
        <StatCard label="品牌数" value={summary.brandCount} />
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="mb-2 font-semibold">分类分布</h2>
          <CategoryPieChart
            data={summary.categoryDistribution.map((item) => ({
              name: item.name,
              count: item.count,
            }))}
          />
        </article>
        <article className="rounded-xl border bg-card p-4 sm:p-5">
          <h2 className="mb-3 font-semibold">品牌分布</h2>
          {summary.brandDistribution.length === 0 ? (
            <p className="text-sm text-muted-foreground">还没有品牌</p>
          ) : (
            <ul className="space-y-3">
              {summary.brandDistribution.map((item) => (
                <li key={item.brand} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
                  <span className="truncate">{item.brand}</span>
                  <span className="tabular-nums text-muted-foreground">{item.count}</span>
                  <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${Math.max(8, Math.round((item.count / topBrand) * 100))}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
      <article className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="mb-2 font-semibold">近 6 个月新增</h2>
        <MonthlyTrend data={summary.monthlyTrend} />
      </article>
      <article className="rounded-xl border bg-card px-4 sm:px-5">
        <h2 className="pt-4 font-semibold">最近新增</h2>
        <RecentItems items={summary.recentItems} />
      </article>
    </main>
  );
}

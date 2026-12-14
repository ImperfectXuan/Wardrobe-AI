import { NextRequest } from "next/server";
import { entryError, entryJson } from "@/lib/clothing/entry-http";
import { getSessionUserId } from "@/lib/clothing/entry-service";
import { getStatsSummary } from "@/lib/clothing/stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return entryError("AUTH_REQUIRED", "请先登录");
  }

  try {
    const summary = await getStatsSummary(userId);
    return entryJson(summary, 200);
  } catch (error) {
    console.error("Stats summary failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "统计暂时无法加载");
  }
}

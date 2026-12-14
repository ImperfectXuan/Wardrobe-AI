import { entryError, entryJson } from "@/lib/clothing/entry-http";
import { getOwnProfile } from "@/lib/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const profile = await getOwnProfile();
    if (!profile) {
      return entryError("AUTH_REQUIRED", "请先登录");
    }
    return entryJson(profile, 200);
  } catch (error) {
    console.error("GET /api/auth/me failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return entryError("INTERNAL_ERROR", "资料暂时无法加载");
  }
}

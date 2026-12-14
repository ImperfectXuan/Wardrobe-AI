import { redirect } from "next/navigation";
import { AppChrome, type ChromeProfile } from "@/components/layout/app-chrome";
import { getSessionUserId } from "@/lib/clothing/entry-service";
import { getOwnProfile } from "@/lib/profile";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/auth/login");

  let profile: ChromeProfile = { email: "", nickname: null, avatarUrl: null };
  try {
    const loaded = await getOwnProfile();
    if (loaded) {
      profile = {
        email: loaded.email,
        nickname: loaded.nickname,
        avatarUrl: loaded.avatarUrl,
      };
    }
  } catch (error) {
    console.error("App shell profile failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return <AppChrome profile={profile}>{children}</AppChrome>;
}

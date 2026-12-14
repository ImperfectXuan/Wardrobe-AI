import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { browserSupabaseUrl, internalSupabaseUrl, supabaseServerFetch } from "./url";

export async function createServerSupabase() {
  const cookieStore = await cookies();

  return createServerClient(
    browserSupabaseUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: supabaseServerFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Server Component 中无法写 cookie；由 middleware 负责刷新会话
          }
        },
      },
    }
  );
}

/** 服务端用 service role 访问 PostgREST，不读取浏览器会话。 */
export function createServiceSupabase() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  }

  return createSupabaseClient(internalSupabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

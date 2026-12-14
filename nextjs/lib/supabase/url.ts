export function browserSupabaseUrl() {
  return process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
}

export function internalSupabaseUrl() {
  return process.env.SUPABASE_INTERNAL_URL || browserSupabaseUrl();
}

/** 浏览器和 Next 服务端共用公开地址生成会话 cookie 名，服务端请求改写到容器内地址。 */
export function supabaseServerFetch(input: RequestInfo | URL, init?: RequestInit) {
  const browserUrl = browserSupabaseUrl().replace(/\/$/, "");
  const internalUrl = internalSupabaseUrl().replace(/\/$/, "");
  if (!browserUrl || browserUrl === internalUrl) {
    return fetch(input, init);
  }

  const source = input instanceof Request ? input.url : input.toString();
  const rewritten = source.replace(browserUrl, internalUrl);
  if (input instanceof Request) {
    return fetch(new Request(rewritten, input), init);
  }
  return fetch(rewritten, init);
}

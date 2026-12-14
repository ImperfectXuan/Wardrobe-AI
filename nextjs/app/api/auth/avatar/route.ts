import { readOwnAvatar } from "@/lib/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await readOwnAvatar();
  if (!result.ok) {
    return Response.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  return new Response(new Uint8Array(result.body), {
    status: 200,
    headers: {
      "Content-Type": result.mediaType,
      "Content-Length": String(result.body.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}

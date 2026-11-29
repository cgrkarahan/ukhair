import { getStoredResearchCover } from "@/app/lib/blogDatabase";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cover = /^[a-f0-9]{64}$/.test(id) ? await getStoredResearchCover(id) : null;
  if (!cover) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(cover.encoded, "base64")), {
    headers: {
      "Content-Type": cover.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

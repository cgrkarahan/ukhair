import { revalidatePath } from "next/cache";
import { getRecentPostsNeedingCovers, updateResearchCover } from "@/app/lib/blogDatabase";
import { generateResearchCover } from "@/app/lib/higgsfieldImages";

export const maxDuration = 60;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && request.headers.get("authorization") === `Bearer ${secret}`);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const candidates = await getRecentPostsNeedingCovers();
  return Response.json({ slugs: candidates.map(({ post }) => post.slug) });
}

export async function POST(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const slug = new URL(request.url).searchParams.get("slug");
  if (!slug) return Response.json({ error: "slug is required" }, { status: 400 });
  const candidate = (await getRecentPostsNeedingCovers()).find(({ post }) => post.slug === slug);
  if (!candidate) return Response.json({ status: "skipped", slug });

  try {
    const result = await generateResearchCover(candidate.post);
    if (!result) return Response.json({ error: "HF_CREDENTIALS is missing" }, { status: 503 });
    const { metadata, ...cover } = result;
    const updated = await updateResearchCover(slug, candidate.previousSource, cover, metadata);
    if (updated) {
      revalidatePath("/blog");
      revalidatePath(`/blog/${slug}`);
    }
    return Response.json({ status: updated ? "updated" : "skipped", slug });
  } catch (error) {
    console.warn("Research cover backfill failed", slug, error instanceof Error ? error.message : "Unknown error");
    return Response.json({ error: "Cover generation failed", slug }, { status: 502 });
  }
}

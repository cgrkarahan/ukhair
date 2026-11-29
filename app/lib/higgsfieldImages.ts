import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";
import type { ResearchImageSelection } from "./openverseImages";
import { getStoredResearchCover, saveResearchCover } from "./blogDatabase";

const origin = "https://api.higgsfield.ai";
const model = "higgsfield-ai/soul/v2/standard";

type CoverArticle = { slug: string; title: string; description: string };

export async function generateResearchCover(article: CoverArticle): Promise<ResearchImageSelection | null> {
  const key = process.env.HF_CREDENTIALS?.trim();
  if (!key) return null;

  const id = createHash("sha256").update(`${model}:${article.slug}`).digest("hex");
  const imageSrc = `/api/research-cover/${id}`;
  const selection: ResearchImageSelection = {
    imageSrc,
    imageAlt: `AI-generated editorial illustration for ${article.title}`,
    imagePosition: "center",
    metadata: { provider: "higgsfield", model, sourceId: id, source: imageSrc },
  };
  if (await getStoredResearchCover(id)) return selection;

  const signal = AbortSignal.timeout(28_000);
  const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
  const submit = await fetch(`${origin}/${model}`, {
    method: "POST", headers, signal, redirect: "error",
    body: JSON.stringify({
      prompt: `Create a wide editorial photograph for a UK hair-health research article. Choose one clearly relevant subject based on the title and summary. Use natural daylight, realistic textures and respectful framing. Depict fictional people only. Avoid text, logos, before-and-after effects, visible drug brands, and imagery implying a proven result.\nTitle: ${article.title}\nSummary: ${article.description.slice(0, 400)}`,
      resolution: "1080p", aspect_ratio: "16:9", batch_size: 1, enhance_prompt: false,
    }),
  });
  if (!submit.ok) throw new Error(`Higgsfield submission HTTP ${submit.status}`);
  const { request_id: requestId } = await submit.json();
  if (typeof requestId !== "string" || !/^[\w-]+$/.test(requestId)) {
    throw new Error("Higgsfield returned an invalid request ID");
  }

  while (!signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const response = await fetch(`${origin}/requests/${requestId}/status`, {
      headers, signal, redirect: "error", cache: "no-store",
    });
    if (!response.ok) throw new Error(`Higgsfield status HTTP ${response.status}`);
    const result = await response.json();
    if (["failed", "nsfw", "canceled"].includes(result.status)) {
      throw new Error(`Higgsfield generation ${result.status}`);
    }
    if (result.status !== "completed") continue;

    const url = new URL(result.images?.[0]?.url);
    if (url.protocol !== "https:" || url.hostname !== "d3u0tzju9qaucj.cloudfront.net") {
      throw new Error("Unexpected Higgsfield media host");
    }
    const media = await fetch(url, { signal, redirect: "error" });
    const mime = media.headers.get("content-type")?.split(";")[0];
    if (!media.ok || !mime || !["image/png", "image/jpeg", "image/webp"].includes(mime)) {
      throw new Error("Higgsfield returned an invalid cover image");
    }
    const bytes = Buffer.from(await media.arrayBuffer());
    if (!bytes.length || bytes.length > 16_000_000) {
      throw new Error(`Invalid Higgsfield source size: ${bytes.length} bytes`);
    }
    const cover = await sharp(bytes, { limitInputPixels: 12_000_000 })
      .resize({ width: 1600, height: 900, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    if (cover.length > 4_000_000) throw new Error(`Compressed cover is too large: ${cover.length} bytes`);
    await saveResearchCover(id, "image/webp", cover.toString("base64"));
    return selection;
  }
  throw new Error("Higgsfield cover generation timed out");
}

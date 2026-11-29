import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";
import OpenAI from "openai";
import type { ResearchImageSelection } from "./openverseImages";
import { getStoredResearchCover, saveResearchCover } from "./blogDatabase";

const origin = "https://api.higgsfield.ai";
const model = "higgsfield-ai/soul/v2/standard";

type CoverArticle = { slug: string; title: string; description: string };

async function reviewCover(article: CoverArticle, cover: Buffer) {
  const client = new OpenAI({ timeout: 8_000, maxRetries: 0 });
  const preview = await sharp(cover).resize({ width: 1024, withoutEnlargement: true }).webp().toBuffer();
  const response = await client.responses.create({
    model: process.env.OPENAI_IMAGE_MODEL || "gpt-4.1-mini",
    max_output_tokens: 160,
    input: [{
      role: "user",
      content: [
        { type: "input_text", text: `Review this blog cover for the topic below. Approve only a single coherent photograph directly relevant to the topic. Reject any visible text or pseudo-text, watermark, inset, split screen, collage, before/after layout, or implausible clinical detail. If uncertain, reject. Describe only visible details for alt text. Article topic: ${article.title}` },
        { type: "input_image", image_url: `data:image/webp;base64,${preview.toString("base64")}`, detail: "high" },
      ],
    }],
    text: { format: {
      type: "json_schema", name: "cover_review", strict: true,
      schema: {
        type: "object", additionalProperties: false,
        properties: { approved: { type: "boolean" }, alt: { type: "string" } },
        required: ["approved", "alt"],
      },
    } },
  });
  const result = JSON.parse(response.output_text) as { approved: boolean; alt: string };
  if (result.approved !== true || !result.alt?.trim()) throw new Error("Cover rejected by visual review");
  return result.alt.trim().slice(0, 160);
}

function coverScene(article: CoverArticle) {
  const topic = `${article.title} ${article.description}`.toLowerCase();
  if (/transplant|folliculocentric/.test(topic)) {
    return "A dermatologist gently parts a fictional adult's hair to examine the scalp during a follow-up consultation. Rear three-quarter view, with the hairline and clinician's hands in focus.";
  }
  if (/microscop|histolog|biops/.test(topic)) {
    return "A close-up of a laboratory microscope focusing on an unlabelled glass slide in a dermatopathology lab.";
  }
  if (/traction alopecia/.test(topic)) {
    return "Close-up from the side of a fictional adult with loosely held natural hair, showing the temple and hairline clearly in soft daylight.";
  }
  if (/alopecia areata/.test(topic)) {
    return "A fictional adult seen from behind during a scalp consultation, with a small patch of hair loss visible among natural hair.";
  }
  if (/diet|nutrition/.test(topic)) {
    return "A fictional adult with naturally textured hair preparing a simple meal of vegetables and pulses in a bright kitchen, candid side view.";
  }
  if (/female pattern|women with/.test(topic)) {
    return "A close overhead view of a fictional adult woman with mildly widened central hair parting during a scalp consultation.";
  }
  return "A close view of a fictional adult's scalp and hair as a dermatologist examines the parting with a handheld dermatoscope.";
}

export async function generateResearchCover(article: CoverArticle): Promise<ResearchImageSelection | null> {
  const key = process.env.HF_CREDENTIALS?.trim();
  if (!key) return null;

  const id = createHash("sha256").update(`${model}:photo-v3:${article.slug}`).digest("hex");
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
      prompt: `${coverScene(article)} One full-bleed landscape photograph, one continuous scene, natural textures and soft daylight. All surfaces and objects are blank and unbranded. No lettering, numbers, captions, logos, symbols, page layouts, inset photos, split screens or collages. No before-and-after presentation.`,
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
    selection.imageAlt = await reviewCover(article, cover);
    await saveResearchCover(id, "image/webp", cover.toString("base64"));
    return selection;
  }
  throw new Error("Higgsfield cover generation timed out");
}

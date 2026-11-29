import "server-only";

import { createHash } from "node:crypto";
import sharp from "sharp";
import type { ResearchImageSelection } from "./openverseImages";
import { getStoredResearchCover, saveResearchCover } from "./blogDatabase";

const origin = "https://api.higgsfield.ai";
const model = "higgsfield-ai/soul/v2/standard";

type CoverArticle = { slug: string; title: string; description: string };

const articleScenes: Readonly<Record<string, string>> = {
  "a-sterile-folliculocentric-acneiform-eruption-mimicking-infection-after-hair":
    "Wide candid photograph across a bright consultation room. A fictional adult and a dermatologist sit facing one another during a follow-up appointment, both visible from the waist up.",
  "describing-patient-characteristics-treatment-patterns-and-disease-burden-among":
    "A quiet waist-up portrait of a fictional adult at home by a window, with a small patch of hair loss visible near one temple. They look out the window.",
  "epidemiology-behavioral-determinants-symptom-burden-and-severity-of-traction-alopecia":
    "Side profile in a softly lit bedroom. A fictional adult gathers their natural hair loosely with both hands, with the temple and hairline in focus.",
  "molecular-mechanisms-of-programmed-cell-death-in-androgenetic-alopecia":
    "Macro photograph of a microscope objective just above a small unstained tissue slide in a research laboratory, with a softly blurred cool blue background.",
  "comparative-efficacy-and-safety-of-oral-versus-injectional-dutasteride-and-other":
    "Overhead still life on a pale clinical worktop with a plain pill cup and a capped unused syringe, arranged in the same physical space in natural window light.",
  "central-centrifugal-cicatricial-alopecia-in-black-women-diagnostic-challenges-and":
    "Overhead photograph of a fictional Black woman with natural tightly curled hair during a dermatology consultation. A clinician gently parts a small area at the crown for examination.",
  "low-dose-oral-versus-topical-minoxidil-in-androgenetic-alopecia-a-randomized":
    "Low-angle still life of an unlabelled amber dropper bottle and a plain pill cup on a warm wooden bathroom shelf, with both objects in a single continuous frame.",
  "redefining-the-safe-donor-area-in-follicular-unit-excision-toward-dynamic":
    "Eye-level photograph from directly behind a fictional adult with short cropped hair, showing the back and sides of the scalp clearly while seated in a quiet clinic.",
  "lichen-planopilaris-after-hair-transplantation-and-facial-surgical-procedures-a":
    "A three-quarter profile of a fictional adult at a clinical follow-up with their hair swept back. The camera focuses on the temple while a clinician listens in soft focus.",
  "forty-eight-week-real-world-outcomes-of-ritlecitinib-in-alopecia-areata-delayed":
    "Candid outdoor portrait of a fictional adult with patchy hair loss walking beside greenery on an overcast day, framed from the shoulders up.",
  "therapeutic-ranking-of-oral-janus-kinase-jak-inhibitors-for-severe-alopecia-areata-a":
    "A single overhead photograph of a fictional adult's hand holding a plain sealed blister pack above a dark neutral desk, soft directional daylight, entirely unbranded.",
  "topical-minoxidil-for-female-pattern-hair-loss-clinical-outcomes-in-postmenopausal":
    "A fictional older woman with silver hair and a widened central part at a softly lit dressing table, holding a plain dropper bottle at rest. Frame from slightly above and to the side.",
  "microneedle-frequency-adjunct-to-2-minoxidil-in-female-androgenetic-alopecia-a":
    "Close-up still life of an unbranded scalp microneedling roller resting on a folded white towel, with a small plain amber bottle softly out of focus behind it.",
  "radiation-induced-alopecia-a-scoping-review-what-the-study-found":
    "Wide photograph of an empty radiotherapy room, with a linear accelerator and treatment couch as the only focal subjects in the same continuous scene.",
};

function coverScene(article: CoverArticle) {
  const articleScene = articleScenes[article.slug];
  if (articleScene) return articleScene;
  const topic = `${article.title} ${article.description}`.toLowerCase();
  const pick = (...scenes: string[]) =>
    scenes[createHash("sha256").update(article.slug).digest().readUInt32BE() % scenes.length];
  if (/folliculocentric/.test(topic)) {
    return "Wide candid photograph across a bright consultation room. A fictional adult and a dermatologist sit facing one another during a follow-up appointment, both visible from the waist up.";
  }
  if (/traction alopecia/.test(topic)) {
    return "Side-profile photograph in a softly lit bedroom. A fictional adult gathers their natural hair loosely with their hands, leaving their temple and hairline visible.";
  }
  if (/disease burden|patient characteristics/.test(topic) && /alopecia areata/.test(topic)) {
    return "A quiet waist-up portrait of a fictional adult at home by a window. A small patch of hair loss is visible at one temple. The person looks out the window.";
  }
  if (/transplant|folliculocentric/.test(topic)) {
    return pick(
      "Close rear three-quarter photograph of a clinician gently parting a fictional adult's hair for a scalp examination.",
      "Eye-level side photograph of a fictional adult discussing hair restoration with a clinician in a bright consultation room.",
      "Over-the-shoulder photograph of a clinician examining the donor area at the back of a fictional adult's head.",
    );
  }
  if (/microscop|histolog|biops/.test(topic)) {
    return "A close-up of a laboratory microscope focusing on an unlabelled glass slide in a dermatopathology lab.";
  }
  if (/alopecia areata/.test(topic)) {
    return pick(
      "A fictional adult seen from behind during a scalp consultation, with a small patch of hair loss visible among natural hair.",
      "Close side-profile portrait of a fictional adult in daylight, with a visible small patch of hair loss near the temple.",
      "An overhead close-up of parted natural hair and a small round patch of hair loss on the scalp of a fictional adult.",
    );
  }
  if (/diet|nutrition/.test(topic)) {
    return "A fictional adult with naturally textured hair preparing a simple meal of vegetables and pulses in a bright kitchen, candid side view.";
  }
  if (/female pattern|women with/.test(topic)) {
    return "A close overhead view of a fictional adult woman with mildly widened central hair parting during a scalp consultation.";
  }
  return pick(
    "An overhead view of a fictional adult's scalp parting during a dermatoscope examination.",
    "A calm side-profile portrait of a fictional adult with visible thinning at the temple in natural window light.",
    "A candid medium shot of a fictional adult checking their hairline with a small handheld mirror in a bright room.",
  );
}

export async function generateResearchCover(article: CoverArticle): Promise<ResearchImageSelection | null> {
  const key = process.env.HF_CREDENTIALS?.trim();
  if (!key) return null;

  const id = createHash("sha256").update(`${model}:photo-v6:${article.slug}`).digest("hex");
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
      prompt: `Take one natural landscape photograph from a single camera viewpoint. ${coverScene(article)} The same scene fills the entire frame. No text, logos, or additional pictures.`,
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

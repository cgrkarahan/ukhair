/**
 * Copies each website lead into the shared Lead Hub Google Sheet (all brands, all
 * sources, de-duplicated there). Set LEAD_HUB_URL to the Apps Script web app URL
 * including ?token=...&brand=...&source=website. Unset = skipped.
 * Best-effort: never throws and never blocks the lead email for more than 5s.
 */
export async function sendToLeadHub(lead: Record<string, string | undefined>): Promise<void> {
  const url = process.env.LEAD_HUB_URL;
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error("[lead-hub] HTTP", res.status);
  } catch (err) {
    console.error("[lead-hub] failed:", err instanceof Error ? err.message : err);
  }
}

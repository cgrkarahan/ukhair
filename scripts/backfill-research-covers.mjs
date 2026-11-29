const secret = process.env.CRON_SECRET;
if (!secret) throw new Error("CRON_SECRET is required");

const endpoint = new URL("/api/cron/backfill-research-covers", "https://www.ukhairtransplant.co");
const headers = { Authorization: `Bearer ${secret}` };
const listing = await fetch(endpoint, { headers, redirect: "error" });
if (!listing.ok) throw new Error(`Production cover listing returned HTTP ${listing.status}`);
const { slugs } = await listing.json();
console.log(`Found ${slugs.length} recent posts needing a cover`);

for (const slug of slugs) {
  endpoint.searchParams.set("slug", slug);
  try {
    const response = await fetch(endpoint, { method: "POST", headers, redirect: "error" });
    const result = await response.json();
    console.log(slug, result.status ?? result.error ?? response.status);
    if (!response.ok) process.exitCode = 1;
  } catch {
    console.error(slug, "Request failed. Check production logs before retrying.");
    process.exitCode = 1;
  }
}

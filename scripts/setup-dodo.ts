/**
 * bun run setup:dodo [production-url]
 *
 * Sets up Dodo Payments from config/plans.ts, safely and repeatably:
 * - finds out whether DODO_API_KEY is a test or live key,
 * - creates the four Plus products (India and international, monthly and
 *   yearly), or reuses the ones it made before,
 * - registers the webhook for <production-url>/api/billing/webhook,
 * - writes DODO_ENVIRONMENT, the product IDs and the webhook secret into .env.
 * Prints names and IDs only, never secrets.
 */
import DodoPayments from "dodopayments";
import { prices, type Price } from "../config/plans";
import { fillBlanks, readValues } from "./lib/dotenv-file";

const envPath = new URL("../.env", import.meta.url).pathname;
const prodUrl = (process.argv[2] ?? "https://khaana-khaya.vercel.app").replace(/\/+$/, "");
const values = readValues(await Bun.file(envPath).text());
const apiKey = values.get("DODO_API_KEY");
if (!apiKey) {
  console.error("❌ DODO_API_KEY is not set in .env");
  process.exit(1);
}

async function detect(): Promise<"test_mode" | "live_mode"> {
  for (const environment of ["live_mode", "test_mode"] as const) {
    try {
      const client = new DodoPayments({ bearerToken: apiKey, environment, maxRetries: 0 });
      await client.products.list({ page_size: 1 });
      return environment;
    } catch (err) {
      const status = err instanceof DodoPayments.APIError ? err.status : undefined;
      if (status !== 401 && status !== 403) throw err;
    }
  }
  throw new Error("DODO_API_KEY works in neither live nor test mode.");
}

const environment = await detect();
console.log(`✅ DODO_API_KEY is a ${environment === "live_mode" ? "LIVE" : "test"} key`);
const dodo = new DodoPayments({ bearerToken: apiKey, environment });

const envName = (p: Price) => `DODO_PRODUCT_${p.region.toUpperCase()}_${p.interval.toUpperCase()}`;
const productName = (p: Price) => `Khaana Khaya Plus (${p.region === "in" ? "India" : "International"}, ${p.interval === "year" ? "yearly" : "monthly"})`;
const key = (p: Price) => `plus_${p.region}_${p.interval}`;

const existing = new Map<string, { id: string; price: number | null | undefined; currency: string | null | undefined }>();
for await (const item of dodo.products.list({ recurring: true, page_size: 100 })) {
  const k = item.metadata.kk_key;
  if (typeof k === "string") existing.set(k, { id: item.product_id, price: item.price, currency: item.currency });
}

const updates: Record<string, string> = { DODO_ENVIRONMENT: environment };
for (const p of prices) {
  const price = {
    type: "recurring_price" as const,
    currency: p.currency,
    price: p.amount,
    payment_frequency_count: 1,
    payment_frequency_interval: p.interval === "year" ? ("Year" as const) : ("Month" as const),
    subscription_period_count: 20,
    subscription_period_interval: "Year" as const,
    tax_inclusive: true,
  };
  const description =
    p.region === "in"
      ? "More calls from Mummy every day, longer calls, all six reminders and the Sunday note. Price includes GST."
      : "More calls from Mummy every day, longer calls, all six reminders and the Sunday note. Price includes tax.";
  const found = existing.get(key(p));
  if (found) {
    if (found.price !== p.amount || found.currency !== p.currency) {
      await dodo.products.update(found.id, { price, name: productName(p), description });
      console.log(`✅ updated  ${envName(p).padEnd(24)} ${found.id}  ${p.label}/${p.interval}`);
    } else console.log(`✅ reused   ${envName(p).padEnd(24)} ${found.id}  ${p.label}/${p.interval}`);
    updates[envName(p)] = found.id;
  } else {
    const made = await dodo.products.create({ name: productName(p), description, tax_category: "saas", price, metadata: { kk_key: key(p) } });
    console.log(`✅ created  ${envName(p).padEnd(24)} ${made.product_id}  ${p.label}/${p.interval}`);
    updates[envName(p)] = made.product_id;
  }
}

const hookUrl = `${prodUrl}/api/billing/webhook`;
let hookId: string | null = null;
for await (const w of dodo.webhooks.list({ limit: 100 })) if (w.url === hookUrl) hookId = w.id;
if (!hookId) {
  const made = await dodo.webhooks.create({
    url: hookUrl,
    description: "Khaana Khaya subscriptions",
    filter_types: [
      "subscription.active",
      "subscription.renewed",
      "subscription.updated",
      "subscription.plan_changed",
      "subscription.on_hold",
      "subscription.paused",
      "subscription.unpaused",
      "subscription.cancelled",
      "subscription.failed",
      "subscription.expired",
      "subscription.past_due",
    ],
  });
  hookId = made.id;
  console.log(`✅ created  webhook ${hookUrl}`);
} else console.log(`✅ reused   webhook ${hookUrl}`);
updates.DODO_WEBHOOK_SECRET = (await dodo.webhooks.retrieveSecret(hookId)).secret;

// IDs may change if the key changes mode, so these are replaced; nothing else in .env is touched.
let text = await Bun.file(envPath).text();
const lines = text.split("\n").filter((l) => !Object.keys(updates).some((k) => l.startsWith(`${k}=`)));
text = lines.join("\n");
const out = fillBlanks(text, updates);
await Bun.write(envPath, out.text);
console.log(`✅ wrote ${out.written.join(", ")} to .env (values not shown)`);

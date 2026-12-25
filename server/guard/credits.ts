import { optionalEnv } from "../env";
import { istDate, redis } from "../redis";

/**
 * Daily credit guard (₹). Every Sarvam call adds its real estimated cost here;
 * nothing new starts once the day's cap is reached. Step 9 adds the Postgres
 * ledger; this Redis total is the fast check.
 */
const key = () => `credits:spent:${istDate()}`;

export async function creditsSpentToday(): Promise<number> {
  const v = await redis().get<number | string>(key());
  return v === null ? 0 : Number(v);
}

export async function creditsLeftToday(): Promise<number> {
  return optionalEnv().dailyCreditCap - (await creditsSpentToday());
}

export async function addCredits(inr: number): Promise<void> {
  if (!(inr > 0)) return;
  const k = key();
  await redis().incrbyfloat(k, Number(inr.toFixed(4)));
  await redis().expire(k, 60 * 60 * 48);
}

/** Concurrent calls across all instances. Returns a release function, or null if full. */
export async function claimCallSlot(): Promise<(() => Promise<void>) | null> {
  const k = "calls:active";
  const n = await redis().incr(k);
  await redis().expire(k, 300);
  if (n > optionalEnv().maxConcurrentCalls) {
    await redis().decr(k);
    return null;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    const left = await redis().decr(k);
    if (left < 0) await redis().set(k, 0);
  };
}

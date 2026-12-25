import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { env } from "../env";
import * as schema from "./schema";

let cached: { url: string; db: ReturnType<typeof make> } | null = null;

function make(url: string) {
  return drizzle({ client: neon(url), schema });
}

/** Throws MissingEnvError if DATABASE_URL is not set. */
export function db() {
  const { DATABASE_URL } = env("database");
  if (cached?.url !== DATABASE_URL) cached = { url: DATABASE_URL, db: make(DATABASE_URL) };
  return cached.db;
}

export { schema };

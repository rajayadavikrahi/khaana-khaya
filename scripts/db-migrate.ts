/** bun run db:migrate: applies drizzle/ migrations to DATABASE_URL. */
import { migrate } from "drizzle-orm/neon-http/migrator";
import { db } from "../server/db/client";

await migrate(db(), { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
console.log("✅ migrations applied");

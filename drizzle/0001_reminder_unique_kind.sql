DROP INDEX "reminder_user_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "reminder_user_kind_idx" ON "reminder" USING btree ("user_id","kind");
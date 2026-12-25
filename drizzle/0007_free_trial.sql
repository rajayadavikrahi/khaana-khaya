ALTER TABLE "profile" ADD COLUMN "device_hash" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "heedeo_visitor_id" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "trial_checked_at" timestamp;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "trial_blocked_reason" text;
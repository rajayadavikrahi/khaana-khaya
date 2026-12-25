ALTER TABLE "call" ADD COLUMN "channel" text DEFAULT 'app' NOT NULL;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "provider_call_id" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "phone_verified_hash" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "phone_verified_at" timestamp;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "call_channel" text DEFAULT 'app' NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "bolna_agent_id" text;
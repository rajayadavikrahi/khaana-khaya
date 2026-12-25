CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_error" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"day" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"mode" text NOT NULL,
	"reminder_kind" text,
	"language" text NOT NULL,
	"voice_kind" text NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"duration_seconds" integer,
	"end_reason" text,
	"result" text,
	"dodged" boolean DEFAULT false NOT NULL,
	"gentle" boolean DEFAULT false NOT NULL,
	"photo_checked" boolean DEFAULT false NOT NULL,
	"cost_inr" numeric DEFAULT '0' NOT NULL,
	"median_latency_ms" integer,
	"latencies" jsonb,
	"transcript_sealed" text,
	"transcript_delete_after" timestamp,
	"voice_failed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dodge_alert" (
	"user_id" text NOT NULL,
	"day" text NOT NULL,
	"sent_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "dodge_alert_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
CREATE TABLE "ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp DEFAULT now() NOT NULL,
	"day" text NOT NULL,
	"user_id" text,
	"kind" text NOT NULL,
	"cost_inr" numeric NOT NULL,
	"usage" jsonb
);
--> statement-breakpoint
CREATE TABLE "mummy" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"link_token_hash" text NOT NULL,
	"link_expires_at" timestamp NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"language" text DEFAULT 'hi' NOT NULL,
	"voice_kind" text DEFAULT 'none' NOT NULL,
	"sarvam_voice_id_sealed" text,
	"voice_sample_sealed" text,
	"name_sealed" text,
	"consent_transcript_sealed" text,
	"consent_score" numeric,
	"consent_at" timestamp,
	"notes_sealed" text,
	"notes_confirmed_at" timestamp,
	"dodge_alert_agreed" boolean DEFAULT false NOT NULL,
	"push_subscription_sealed" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mummy_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "mummy_link_token_hash_unique" UNIQUE("link_token_hash")
);
--> statement-breakpoint
CREATE TABLE "profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"adult_confirmed_at" timestamp,
	"first_name" text,
	"language" text DEFAULT 'hi' NOT NULL,
	"time_zone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"quiet_start" text DEFAULT '23:00' NOT NULL,
	"quiet_end" text DEFAULT '07:00' NOT NULL,
	"dodge_alert_agreed" boolean DEFAULT false NOT NULL,
	"user_phone_sealed" text,
	"mummy_phone_sealed" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"endpoint_hash" text NOT NULL,
	"subscription_sealed" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscription_endpoint_hash_unique" UNIQUE("endpoint_hash")
);
--> statement-breakpoint
CREATE TABLE "reminder" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"time" text NOT NULL,
	"days" integer DEFAULT 127 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"label_sealed" text,
	"next_run_at" timestamp,
	"qstash_message_id" text,
	"last_fired_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "sunday_note" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"week_of" text NOT NULL,
	"text_sealed" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dodge_alert" ADD CONSTRAINT "dodge_alert_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger" ADD CONSTRAINT "ledger_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mummy" ADD CONSTRAINT "mummy_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder" ADD CONSTRAINT "reminder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sunday_note" ADD CONSTRAINT "sunday_note_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "app_error_day_idx" ON "app_error" USING btree ("day");--> statement-breakpoint
CREATE INDEX "call_user_started_idx" ON "call" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "call_transcript_delete_idx" ON "call" USING btree ("transcript_delete_after");--> statement-breakpoint
CREATE INDEX "ledger_day_idx" ON "ledger" USING btree ("day");--> statement-breakpoint
CREATE INDEX "push_user_idx" ON "push_subscription" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reminder_user_idx" ON "reminder" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reminder_next_idx" ON "reminder" USING btree ("next_run_at");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sunday_user_week_idx" ON "sunday_note" USING btree ("user_id","week_of");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");
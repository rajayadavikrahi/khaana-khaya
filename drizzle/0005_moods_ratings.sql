CREATE TABLE "mummy_mood" (
	"mummy_id" text NOT NULL,
	"mood" text NOT NULL,
	"clip_sealed" text NOT NULL,
	"seconds" numeric NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mummy_mood_mummy_id_mood_pk" PRIMARY KEY("mummy_id","mood")
);
--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "rating" integer;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "rating_tags" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "share_summary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mummy_mood" ADD CONSTRAINT "mummy_mood_mummy_id_mummy_id_fk" FOREIGN KEY ("mummy_id") REFERENCES "public"."mummy"("id") ON DELETE cascade ON UPDATE no action;
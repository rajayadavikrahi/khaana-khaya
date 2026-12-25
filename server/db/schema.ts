import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/* ---------- Better Auth core tables ---------- */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ---------- App tables. Anything personal is sealed (AES-256-GCM) in *_sealed columns. ---------- */

export const profile = pgTable("profile", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  adultConfirmedAt: timestamp("adult_confirmed_at"),
  /** What Mummy calls them, if she didn't set a nickname. */
  firstName: text("first_name"),
  /** Hindi and Marathi verbs carry gender: how Mummy should talk to them. */
  addressAs: text("address_as", { enum: ["son", "daughter", "neutral"] }).notNull().default("neutral"),
  language: text("language").notNull().default("hi"),
  timeZone: text("time_zone").notNull().default("Asia/Kolkata"),
  /** "HH:MM" in their time zone. No calls between these. */
  quietStart: text("quiet_start").notNull().default("23:00"),
  quietEnd: text("quiet_end").notNull().default("07:00"),
  /** The user agreed that Mummy is told after three dodges in a day. */
  dodgeAlertAgreed: boolean("dodge_alert_agreed").notNull().default(false),
  /** The child lets Mummy see weekly counts (calls, meals, dodges) on her page. Never transcripts. */
  shareSummary: boolean("share_summary").notNull().default(false),
  userPhoneSealed: text("user_phone_sealed"),
  mummyPhoneSealed: text("mummy_phone_sealed"),
  /** SHA-256 of the number that answered a verification call. Verified only while it matches the saved number. */
  phoneVerifiedHash: text("phone_verified_hash"),
  phoneVerifiedAt: timestamp("phone_verified_at"),
  /** Where reminders ring: the app (push) or the real phone. */
  callChannel: text("call_channel", { enum: ["app", "phone"] }).notNull().default("app"),
  /** This user's Mummy agent at Bolna. */
  bolnaAgentId: text("bolna_agent_id"),
  /** Free-trial abuse checks: a hash of this browser's device id, Heedeo's visitor id, and a refusal if any. */
  deviceHash: text("device_hash"),
  heedeoVisitorId: text("heedeo_visitor_id"),
  trialCheckedAt: timestamp("trial_checked_at"),
  trialBlockedReason: text("trial_blocked_reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const mummy = pgTable(
  "mummy",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
    /** sha256 of the private link token. The token itself is never stored. */
    linkTokenHash: text("link_token_hash").notNull().unique(),
    /** Setup must finish before this; after setup the same link manages her voice. */
    linkExpiresAt: timestamp("link_expires_at").notNull(),
    status: text("status", { enum: ["invited", "active", "paused"] }).notNull().default("invited"),
    language: text("language").notNull().default("hi"),
    voiceKind: text("voice_kind", { enum: ["none", "cloned", "stock"] }).notNull().default("none"),
    sarvamVoiceIdSealed: text("sarvam_voice_id_sealed"),
    /** Her live-recorded clip, kept only for the ref_audio fallback and deleted with her voice. */
    voiceSampleSealed: text("voice_sample_sealed"),
    nameSealed: text("name_sealed"),
    consentTranscriptSealed: text("consent_transcript_sealed"),
    consentScore: numeric("consent_score"),
    consentAt: timestamp("consent_at"),
    notesSealed: text("notes_sealed"),
    /** How she talks (rhythm and her own phrases), confirmed by her. AES-256-GCM. */
    styleSealed: text("style_sealed"),
    notesConfirmedAt: timestamp("notes_confirmed_at"),
    dodgeAlertAgreed: boolean("dodge_alert_agreed").notNull().default(false),
    pushSubscriptionSealed: text("push_subscription_sealed"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
);

export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    endpointHash: text("endpoint_hash").notNull().unique(),
    subscriptionSealed: text("subscription_sealed").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("push_user_idx").on(t.userId)],
);

export const reminderKinds = ["breakfast", "lunch", "dinner", "water", "medicine", "sleep"] as const;

export const reminder = pgTable(
  "reminder",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: reminderKinds }).notNull(),
    /** "HH:MM" in the user's time zone. */
    time: text("time").notNull(),
    /** Bitmask of days, Sunday = 1 << 0 ... Saturday = 1 << 6. */
    days: integer("days").notNull().default(127),
    enabled: boolean("enabled").notNull().default(true),
    /** E.g. the medicine name. Sealed. */
    labelSealed: text("label_sealed"),
    nextRunAt: timestamp("next_run_at"),
    qstashMessageId: text("qstash_message_id"),
    lastFiredAt: timestamp("last_fired_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reminder_user_kind_idx").on(t.userId, t.kind), index("reminder_next_idx").on(t.nextRunAt)],
);

export const call = pgTable(
  "call",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    mode: text("mode", { enum: ["demo", "now", "scheduled", "test"] }).notNull(),
    reminderKind: text("reminder_kind"),
    language: text("language").notNull(),
    voiceKind: text("voice_kind").notNull(),
    startedAt: timestamp("started_at").notNull().defaultNow(),
    endedAt: timestamp("ended_at"),
    durationSeconds: integer("duration_seconds"),
    endReason: text("end_reason"),
    /** Best answer status in the call: done, will_do, not_done, dodging, unclear, gentle. */
    result: text("result"),
    dodged: boolean("dodged").notNull().default(false),
    gentle: boolean("gentle").notNull().default(false),
    photoChecked: boolean("photo_checked").notNull().default(false),
    costInr: numeric("cost_inr").notNull().default("0"),
    medianLatencyMs: integer("median_latency_ms"),
    latencies: jsonb("latencies").$type<number[]>(),
    transcriptSealed: text("transcript_sealed"),
    transcriptDeleteAfter: timestamp("transcript_delete_after"),
    voiceFailed: boolean("voice_failed").notNull().default(false),
    /** "Did that sound like Mummy?" 1 = yes, -1 = no. */
    rating: integer("rating"),
    /** Comma-separated: too_fast, too_slow, too_harsh, too_soft, not_her_words. */
    ratingTags: text("rating_tags"),
    /** "app" for calls in the browser, "phone" for real phone calls through Bolna. */
    channel: text("channel", { enum: ["app", "phone"] }).notNull().default("app"),
    /** Bolna's execution id for a phone call. */
    providerCallId: text("provider_call_id"),
  },
  (t) => [index("call_user_started_idx").on(t.userId, t.startedAt), index("call_transcript_delete_idx").on(t.transcriptDeleteAfter)],
);

export const dodgeAlert = pgTable(
  "dodge_alert",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** IST date, YYYY-MM-DD */
    day: text("day").notNull(),
    sentAt: timestamp("sent_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const sundayNote = pgTable(
  "sunday_note",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    weekOf: text("week_of").notNull(),
    textSealed: text("text_sealed").notNull(),
    status: text("status", { enum: ["draft", "sent"] }).notNull().default("draft"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sunday_user_week_idx").on(t.userId, t.weekOf)],
);

/** Every rupee spent on Sarvam. No personal data. */
export const ledger = pgTable(
  "ledger",
  {
    id: text("id").primaryKey(),
    at: timestamp("at").notNull().defaultNow(),
    day: text("day").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    costInr: numeric("cost_inr").notNull(),
    usage: jsonb("usage"),
  },
  (t) => [index("ledger_day_idx").on(t.day)],
);

/** Errors for the admin page. Kind and short message only, no personal data. */
export const appError = pgTable(
  "app_error",
  {
    id: text("id").primaryKey(),
    at: timestamp("at").notNull().defaultNow(),
    day: text("day").notNull(),
    kind: text("kind").notNull(),
    message: text("message").notNull(),
  },
  (t) => [index("app_error_day_idx").on(t.day)],
);

export const nowSql = sql`now()`;

/** One row per user: their Dodo Payments subscription, as last confirmed with Dodo. */
export const subscription = pgTable(
  "subscription",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    dodoSubscriptionId: text("dodo_subscription_id").notNull().unique(),
    dodoCustomerId: text("dodo_customer_id").notNull(),
    productId: text("product_id").notNull(),
    region: text("region", { enum: ["in", "intl"] }).notNull(),
    interval: text("interval", { enum: ["month", "year"] }).notNull(),
    /** Dodo status: pending, active, on_hold, paused, cancelled, failed, expired, past_due. */
    status: text("status").notNull(),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    currentPeriodEnd: timestamp("current_period_end"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("subscription_customer_idx").on(t.dodoCustomerId)],
);

/** Her mood clips: calm, scold, happy. Each one becomes that mood's voice on calls. AES-256-GCM. */
export const mummyMood = pgTable(
  "mummy_mood",
  {
    mummyId: text("mummy_id").notNull().references(() => mummy.id, { onDelete: "cascade" }),
    mood: text("mood", { enum: ["calm", "scold", "happy"] }).notNull(),
    clipSealed: text("clip_sealed").notNull(),
    seconds: numeric("seconds").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.mummyId, t.mood] })],
);

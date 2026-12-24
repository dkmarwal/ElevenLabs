import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("user"), // user | admin
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  plan: text("plan").notNull().default("starter"),
  creditBalance: integer("credit_balance").notNull().default(10000),
  monthlyQuota: integer("monthly_quota").notNull().default(10000),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const workspaceMembers = pgTable("workspace_members", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("owner"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const voices = pgTable("voices", {
  id: text("id").primaryKey(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  language: text("language").notNull(), // e.g. "en", "hi", "en-in"
  languageLabel: text("language_label").notNull(),
  accent: text("accent").notNull(),
  gender: text("gender").notNull(), // female | male
  age: text("age").notNull().default("adult"),
  useCase: text("use_case").notNull(), // narration | conversational | news | explainer | audiobook
  providerVoice: text("provider_voice").notNull(),
  isCustom: boolean("is_custom").notNull().default(false),
  isPublic: boolean("is_public").notNull().default(true),
  previewText: text("preview_text").notNull(),
  sampleAudioKey: text("sample_audio_key"),
  qualityScore: integer("quality_score"),
  consentVerified: boolean("consent_verified").notNull().default(false),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  keyPrefix: text("key_prefix").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  creditsUsed: integer("credits_used").notNull().default(0),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const generations = pgTable("generations", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  voiceId: text("voice_id")
    .notNull()
    .references(() => voices.id),
  voiceName: text("voice_name").notNull(),
  text: text("text").notNull(),
  characterCount: integer("character_count").notNull(),
  creditsUsed: integer("credits_used").notNull(),
  language: text("language").notNull().default("en"),
  format: text("format").notNull().default("mp3"),
  speed: doublePrecision("speed").notNull().default(1.0),
  stability: doublePrecision("stability").notNull().default(0.5),
  similarity: doublePrecision("similarity").notNull().default(0.75),
  style: doublePrecision("style").notNull().default(0.2),
  emotion: text("emotion").notNull().default("neutral"),
  providerUsed: text("provider_used").notNull(),
  status: text("status").notNull().default("completed"),
  audioKey: text("audio_key").notNull(),
  durationMs: integer("duration_ms").notNull().default(0),
  waveformPeaks: jsonb("waveform_peaks").$type<number[]>().notNull().default([]),
  apiKeyId: uuid("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const creditTransactions = pgTable("credit_transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  apiKeyId: uuid("api_key_id").references(() => apiKeys.id, { onDelete: "set null" }),
  generationId: uuid("generation_id").references(() => generations.id, { onDelete: "set null" }),
  type: text("type").notNull(), // signup_bonus | tts_debit | api_tts_debit | topup | refund
  amount: integer("amount").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  description: text("description").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const billingOrders = pgTable("billing_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(), // stripe | razorpay
  externalOrderId: text("external_order_id").notNull().unique(),
  planId: text("plan_id").notNull(),
  creditsGranted: integer("credits_granted").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull().default("pending"), // pending | paid | failed
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
});

export const mediaJobs = pgTable("media_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tool: text("tool").notNull(), // sfx | music | isolator | changer | stt | dubbing | video | production | ads
  title: text("title").notNull(),
  prompt: text("prompt").notNull().default(""),
  outputKey: text("output_key"),
  outputFormat: text("output_format").notNull().default("mp3"),
  durationMs: integer("duration_ms").notNull().default(0),
  creditsUsed: integer("credits_used").notNull().default(0),
  waveformPeaks: jsonb("waveform_peaks").$type<number[]>().notNull().default([]),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  isFavorite: boolean("is_favorite").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const audiobooks = pgTable("audiobooks", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  author: text("author").notNull().default(""),
  defaultVoiceId: text("default_voice_id").notNull().default("aria-en"),
  chapters: jsonb("chapters")
    .$type<
      Array<{
        id: string;
        title: string;
        voiceId: string;
        text: string;
        audioKey?: string | null;
        durationMs?: number;
      }>
    >()
    .notNull()
    .default([]),
  compiledAudioKey: text("compiled_audio_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const audioNativeWidgets = pgTable("audio_native_widgets", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  voiceId: text("voice_id").notNull(),
  text: text("text").notNull(),
  audioKey: text("audio_key").notNull(),
  theme: text("theme").notNull().default("dark"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

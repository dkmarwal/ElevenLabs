import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import type { Pool } from "pg";
import * as schema from "./schema";
import { seedCatalogVoices } from "./seed";

const nodeRequire = createRequire(import.meta.url);

type DbInstance = ReturnType<typeof drizzlePg<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __voxDb?: DbInstance;
  __voxPgPool?: Pool;
  __voxPglite?: PGlite;
  __voxDbInitPromise?: Promise<void>;
  __voxExecRaw?: (sqlText: string) => Promise<void>;
};

const DDL_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';

CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'starter',
  credit_balance integer NOT NULL DEFAULT 10000,
  monthly_quota integer NOT NULL DEFAULT 10000,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voices (
  id text PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL,
  language text NOT NULL,
  language_label text NOT NULL,
  accent text NOT NULL,
  gender text NOT NULL,
  age text NOT NULL DEFAULT 'adult',
  use_case text NOT NULL,
  provider_voice text NOT NULL,
  is_custom boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT true,
  preview_text text NOT NULL,
  sample_audio_key text,
  quality_score integer,
  consent_verified boolean NOT NULL DEFAULT false,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  credits_used integer NOT NULL DEFAULT 0,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  voice_id text NOT NULL REFERENCES voices(id),
  voice_name text NOT NULL,
  text text NOT NULL,
  character_count integer NOT NULL,
  credits_used integer NOT NULL,
  language text NOT NULL DEFAULT 'en',
  format text NOT NULL DEFAULT 'mp3',
  speed double precision NOT NULL DEFAULT 1.0,
  stability double precision NOT NULL DEFAULT 0.5,
  similarity double precision NOT NULL DEFAULT 0.75,
  style double precision NOT NULL DEFAULT 0.2,
  emotion text NOT NULL DEFAULT 'neutral',
  provider_used text NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  audio_key text NOT NULL,
  duration_ms integer NOT NULL DEFAULT 0,
  waveform_peaks jsonb NOT NULL DEFAULT '[]'::jsonb,
  api_key_id uuid REFERENCES api_keys(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  api_key_id uuid REFERENCES api_keys(id) ON DELETE SET NULL,
  generation_id uuid REFERENCES generations(id) ON DELETE SET NULL,
  type text NOT NULL,
  amount integer NOT NULL,
  balance_after integer NOT NULL,
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  external_order_id text NOT NULL UNIQUE,
  plan_id text NOT NULL,
  credits_granted integer NOT NULL,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS media_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool text NOT NULL,
  title text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  output_key text,
  output_format text NOT NULL DEFAULT 'mp3',
  duration_ms integer NOT NULL DEFAULT 0,
  credits_used integer NOT NULL DEFAULT 0,
  waveform_peaks jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_favorite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audiobooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  author text NOT NULL DEFAULT '',
  default_voice_id text NOT NULL DEFAULT 'aria-en',
  chapters jsonb NOT NULL DEFAULT '[]'::jsonb,
  compiled_audio_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audio_native_widgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  voice_id text NOT NULL,
  text text NOT NULL,
  audio_key text NOT NULL,
  theme text NOT NULL DEFAULT 'dark',
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

function resolvePgliteDir(rawUrl: string): string {
  const stripped = rawUrl.replace(/^pglite:\/\//, "");
  const repoRoot = path.resolve(process.cwd(), "../..");
  const target = path.isAbsolute(stripped)
    ? stripped
    : path.resolve(repoRoot, stripped.replace(/^\.\//, ""));
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function getOrCreateDb(): DbInstance {
  if (globalForDb.__voxDb) return globalForDb.__voxDb;

  const dbUrl = process.env.DATABASE_URL || "pglite://./.local-data/pgdata";
  if (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://")) {
    const { Pool: PgPool } = nodeRequire("pg") as typeof import("pg");
    const pool = new PgPool({ connectionString: dbUrl });
    globalForDb.__voxPgPool = pool;
    globalForDb.__voxExecRaw = async (sqlText: string) => {
      await pool.query(sqlText);
    };
    globalForDb.__voxDb = drizzlePg(pool, { schema });
  } else {
    const { PGlite: PGliteCtor } = nodeRequire("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
    const dataDir = resolvePgliteDir(dbUrl);
    const client = new PGliteCtor(dataDir);
    globalForDb.__voxPglite = client;
    globalForDb.__voxExecRaw = async (sqlText: string) => {
      await client.exec(sqlText);
    };
    globalForDb.__voxDb = drizzlePglite(client, { schema }) as unknown as DbInstance;
  }

  return globalForDb.__voxDb;
}

export const db: DbInstance = new Proxy({} as DbInstance, {
  get(_target, prop, receiver) {
    const instance = getOrCreateDb();
    const value = Reflect.get(instance as object, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export async function ensureDatabaseInitialized(): Promise<void> {
  if (!globalForDb.__voxDbInitPromise) {
    globalForDb.__voxDbInitPromise = (async () => {
      getOrCreateDb();
      if (globalForDb.__voxExecRaw) {
        await globalForDb.__voxExecRaw(DDL_SQL);
      }
      await seedCatalogVoices(db);
    })();
  }
  return globalForDb.__voxDbInitPromise;
}

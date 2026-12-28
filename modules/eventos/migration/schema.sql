-- REVIEW ONLY. Run in a disposable Supabase/Postgres environment first.
BEGIN;
CREATE SCHEMA IF NOT EXISTS eventos_private;
REVOKE ALL ON SCHEMA eventos_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS eventos_private.import_batches (
  fingerprint text PRIMARY KEY CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz NOT NULL DEFAULT now(),
  source_counts jsonb NOT NULL CHECK (jsonb_typeof(source_counts) = 'object')
);
CREATE TABLE IF NOT EXISTS eventos_private.source_records (
  root text NOT NULL CHECK (root IN ('eventos_premium','calendario_eventos','clientes_cadastro')),
  source_key text NOT NULL CHECK (length(source_key) > 0),
  kind text NOT NULL CHECK (kind IN ('funil','calendario','cliente','metadata')),
  payload jsonb NOT NULL,
  batch_fingerprint text NOT NULL REFERENCES eventos_private.import_batches(fingerprint),
  PRIMARY KEY (root, source_key, batch_fingerprint)
);
-- Upgrade pre-existing v1 staging table without discarding prior imports.
ALTER TABLE eventos_private.source_records ADD COLUMN IF NOT EXISTS kind text;
-- v1 rows (if any) remain unclassified; no assumption about their original shape.
CREATE TABLE IF NOT EXISTS eventos_private.link_candidates (
  batch_fingerprint text NOT NULL,
  left_root text NOT NULL, left_key text NOT NULL,
  right_root text NOT NULL, right_key text NOT NULL,
  basis text NOT NULL CHECK (basis IN ('phone_name_date','phone_date','name_date')),
  unit_conflict boolean NOT NULL,
  ambiguous boolean NOT NULL,
  decision text NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','accepted','rejected')),
  PRIMARY KEY (batch_fingerprint,left_root,left_key,right_root,right_key),
  FOREIGN KEY (left_root,left_key,batch_fingerprint) REFERENCES eventos_private.source_records(root,source_key,batch_fingerprint),
  FOREIGN KEY (right_root,right_key,batch_fingerprint) REFERENCES eventos_private.source_records(root,source_key,batch_fingerprint),
  CHECK (left_root <> right_root)
);
ALTER TABLE eventos_private.link_candidates ENABLE ROW LEVEL SECURITY;
-- Each export is a distinct immutable snapshot; no destructive upsert.
CREATE TABLE IF NOT EXISTS eventos_private.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_root text NOT NULL DEFAULT 'eventos_premium' CHECK (event_root = 'eventos_premium'),
  event_source_key text NOT NULL,
  batch_fingerprint text NOT NULL,
  provider_document_id text UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','signed','cancelled','expired','error')),
  private_object_path text UNIQUE,
  signed_sha256 text CHECK (signed_sha256 ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (event_root,event_source_key,batch_fingerprint)
    REFERENCES eventos_private.source_records(root,source_key,batch_fingerprint),
  CHECK (status <> 'signed' OR (provider_document_id IS NOT NULL AND private_object_path IS NOT NULL AND signed_sha256 IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS records_by_batch ON eventos_private.source_records(batch_fingerprint,root);
ALTER TABLE eventos_private.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE eventos_private.source_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE eventos_private.contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA eventos_private FROM PUBLIC, anon, authenticated;
-- No front-end grants or policies. Access remains denied until an explicit tenancy/access design is approved.
COMMIT;

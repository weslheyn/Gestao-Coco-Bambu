-- Homologation only. No objects, bucket or historic links are deleted.
BEGIN;
DROP POLICY IF EXISTS ep_manual_pdf_insert ON storage.objects;
-- Defense in depth: future permissive policies cannot enable uploads to this bucket for clients.
CREATE POLICY ep_contracts_no_client_upload ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
WITH CHECK (bucket_id <> 'eventos-contratos-private');
CREATE POLICY ep_contracts_no_client_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
USING (bucket_id <> 'eventos-contratos-private') WITH CHECK (bucket_id <> 'eventos-contratos-private');
ALTER TABLE public.ep_contracts DROP CONSTRAINT ep_contracts_check;
ALTER TABLE public.ep_contracts ADD CONSTRAINT ep_signed_provider_required CHECK(state <> 'signed' OR (provider_id IS NOT NULL AND length(trim(provider_id))>0));
-- Legacy columns retained for non-destructive compatibility; new links must not reference a copied PDF.
ALTER TABLE public.ep_contracts ADD CONSTRAINT ep_no_new_pdf_copy CHECK(object_path IS NULL) NOT VALID;
COMMIT;

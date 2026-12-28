-- Isolated homologation. Manual attachments are NOT verified DocSales signatures.
BEGIN;
CREATE POLICY ep_manual_pdf_read ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='eventos-contratos-private'
 AND name ~ '^manual/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
 AND EXISTS (SELECT 1 FROM public.ep_records r
 WHERE r.id::text=split_part(storage.objects.name,'/',2) AND r.kind='funil')
);
CREATE POLICY ep_manual_pdf_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='eventos-contratos-private'
 AND name ~ '^manual/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'
 AND EXISTS (SELECT 1 FROM public.ep_records r
 WHERE r.id::text=split_part(storage.objects.name,'/',2) AND r.kind='funil'
 AND r.stage IN ('Fechado','Realizado') AND ep_security.can_access(r.scope,true))
);
-- No overwrite/delete; signed DocSales namespace and ep_contracts remain backend-only.
COMMIT;

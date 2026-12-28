-- Only isolated Eventos-Premium-Homologacao.
BEGIN;
CREATE TABLE public.ep_contract_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 record_id uuid NOT NULL REFERENCES public.ep_records(id),
 record_revision bigint NOT NULL CHECK(record_revision>0),
 requested_by uuid NOT NULL DEFAULT auth.uid(),
 state text NOT NULL DEFAULT 'draft' CHECK(state='draft'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(record_id,record_revision)
);
CREATE INDEX ep_contract_drafts_record_idx ON public.ep_contract_drafts(record_id);
ALTER TABLE public.ep_contract_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_contract_drafts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_contract_drafts TO authenticated;
GRANT INSERT(record_id,record_revision) ON public.ep_contract_drafts TO authenticated;
CREATE POLICY ep_drafts_read ON public.ep_contract_drafts FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id));
CREATE POLICY ep_drafts_create ON public.ep_contract_drafts FOR INSERT TO authenticated
WITH CHECK (requested_by=auth.uid() AND state='draft' AND EXISTS(
  SELECT 1 FROM public.ep_records r WHERE r.id=record_id
  AND r.kind='funil' AND r.stage IN ('Fechado','Realizado')
  AND r.revision=record_revision AND ep_security.can_access(r.scope,true)
));
-- No update/delete/client state advancement, no external calls.
COMMIT;

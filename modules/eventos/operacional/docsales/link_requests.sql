-- Exclusively Eventos-Premium-Homologacao; metadata only, no PDFs.
BEGIN;
CREATE TABLE public.ep_contract_link_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 record_id uuid NOT NULL REFERENCES public.ep_records(id),
 record_revision bigint NOT NULL CHECK(record_revision > 0),
 provider_id text NOT NULL CHECK(provider_id ~ '^[-a-zA-Z0-9_]{1,120}$'),
 requested_by uuid NOT NULL DEFAULT auth.uid(),
 state text NOT NULL DEFAULT 'pending_review' CHECK(state='pending_review'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(record_id,record_revision,provider_id)
);
CREATE INDEX ep_contract_link_requests_provider_idx ON public.ep_contract_link_requests(provider_id);
ALTER TABLE public.ep_contract_link_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_contract_link_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_contract_link_requests TO authenticated;
GRANT INSERT(record_id,record_revision,provider_id) ON public.ep_contract_link_requests TO authenticated;
-- 'pendente' is accessible only to general management; enforce confirmed account and write permission.
CREATE POLICY ep_link_requests_read ON public.ep_contract_link_requests FOR SELECT TO authenticated
 USING (ep_security.can_access('pendente',true) AND EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id));
CREATE POLICY ep_link_requests_create ON public.ep_contract_link_requests FOR INSERT TO authenticated
 WITH CHECK (ep_security.can_access('pendente',true) AND requested_by=auth.uid() AND state='pending_review'
 AND EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil'
 AND r.stage IN ('Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado')
 AND r.revision=record_revision));
CREATE FUNCTION public.ep_can_request_contract_link() RETURNS boolean
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT ep_security.can_access('pendente',true)
 $$;
REVOKE ALL ON FUNCTION public.ep_can_request_contract_link() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ep_can_request_contract_link() TO authenticated;
-- No client update/delete/approval. Queue rows never open access to DocSales.
COMMIT;
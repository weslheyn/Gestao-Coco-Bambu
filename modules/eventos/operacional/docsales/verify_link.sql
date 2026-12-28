-- Homologation only. Preserve original records and legacy requests.
BEGIN;
ALTER TABLE public.ep_contract_link_requests
 ADD COLUMN verified_by uuid,
 ADD COLUMN verified_at timestamptz,
 ADD COLUMN contract_id uuid REFERENCES public.ep_contracts(id);
ALTER TABLE public.ep_contract_link_requests DROP CONSTRAINT ep_contract_link_requests_state_check;
ALTER TABLE public.ep_contract_link_requests ADD CONSTRAINT ep_link_verification_consistent CHECK (
 (state='pending_review' AND verified_by IS NULL AND verified_at IS NULL AND contract_id IS NULL)
 OR (state='verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL AND contract_id IS NOT NULL)
);
-- Private, narrowly scoped privileged write. Only trusted server role can call the wrapper.
CREATE FUNCTION ep_security.verify_contract_link(p_request uuid,p_actor uuid,p_provider_id text,p_deal_id text,p_state text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE q public.ep_contract_link_requests%ROWTYPE; e public.ep_records%ROWTYPE; c public.ep_contracts%ROWTYPE;
 BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u JOIN ep_security.allowed_accounts a ON a.email=lower(u.email)
  WHERE u.id=p_actor AND u.email_confirmed_at IS NOT NULL AND a.enabled AND a.scope='geral' AND a.can_write)
 THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.ep_contract_link_requests WHERE id=p_request FOR UPDATE;
 IF NOT FOUND OR p_provider_id IS DISTINCT FROM q.provider_id OR p_deal_id IS DISTINCT FROM q.record_id::text
 OR p_state IS NULL OR p_state NOT IN ('draft','pending','signed','cancelled','error')
 THEN RAISE EXCEPTION 'invalid proof' USING ERRCODE='22023'; END IF;
 IF q.state='verified' THEN RETURN q.contract_id; END IF;
 SELECT * INTO e FROM public.ep_records WHERE id=q.record_id FOR UPDATE;
 IF NOT FOUND OR e.kind<>'funil' OR e.revision<>q.record_revision OR e.stage NOT IN ('Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado')
 THEN RAISE EXCEPTION 'stale request' USING ERRCODE='22023'; END IF;
 INSERT INTO public.ep_contracts(record_id,provider_id,state) VALUES(e.id,q.provider_id,p_state)
 ON CONFLICT(provider_id) DO NOTHING;
 SELECT * INTO c FROM public.ep_contracts WHERE provider_id=q.provider_id;
 IF NOT FOUND OR c.record_id IS DISTINCT FROM e.id THEN RAISE EXCEPTION 'document already linked elsewhere' USING ERRCODE='23505'; END IF;
 UPDATE public.ep_contract_link_requests SET state='verified',verified_by=p_actor,verified_at=pg_catalog.now(),contract_id=c.id WHERE id=q.id;
 RETURN c.id;
 END $$;
REVOKE ALL ON FUNCTION ep_security.verify_contract_link(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA ep_security TO service_role;
GRANT EXECUTE ON FUNCTION ep_security.verify_contract_link(uuid,uuid,text,text,text) TO service_role;
CREATE FUNCTION public.ep_verify_contract_link(p_request uuid,p_actor uuid,p_provider_id text,p_deal_id text,p_state text)
 RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT ep_security.verify_contract_link(p_request,p_actor,p_provider_id,p_deal_id,p_state)
 $$;
REVOKE ALL ON FUNCTION public.ep_verify_contract_link(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.ep_verify_contract_link(uuid,uuid,text,text,text) TO service_role;
COMMIT;
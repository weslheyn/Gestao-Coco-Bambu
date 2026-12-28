-- Exclusively Eventos-Premium-Homologacao. No historical data is updated by this migration.
BEGIN;
ALTER TABLE public.ep_history ADD COLUMN from_scope text, ADD COLUMN to_scope text;
CREATE OR REPLACE FUNCTION ep_security.record_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT ep_security.can_access(NEW.scope,true) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF TG_OP='UPDATE' THEN
   IF OLD.scope IS DISTINCT FROM NEW.scope AND (OLD.scope<>'pendente' OR NEW.scope NOT IN ('barra','recreio') OR OLD.kind<>'funil' OR NOT ep_security.can_access('pendente',true)) THEN
     RAISE EXCEPTION 'Classificação não autorizada' USING ERRCODE='42501';
   END IF;
   NEW.revision=OLD.revision+1; NEW.updated_at=now();
   INSERT INTO public.ep_history(record_id,actor,action,from_stage,to_stage,from_scope,to_scope)
   VALUES(NEW.id,auth.uid(),CASE WHEN OLD.scope IS DISTINCT FROM NEW.scope THEN 'unit_classified' ELSE 'updated' END,OLD.stage,NEW.stage,OLD.scope,NEW.scope);
 ELSE
   INSERT INTO public.ep_history(record_id,actor,action,to_stage,to_scope) VALUES(NEW.id,auth.uid(),'created',NEW.stage,NEW.scope);
 END IF;
 RETURN NEW;
END $$;
-- Direct scope column remains unavailable to the client. Private function validates caller and row.
CREATE FUNCTION ep_security.classify_event_unit(p_record uuid,p_revision bigint,p_scope text)
 RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE rev bigint;
 BEGIN
 IF auth.uid() IS NULL OR NOT ep_security.can_access('pendente',true) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN ('barra','recreio') THEN RAISE EXCEPTION 'Unidade inválida' USING ERRCODE='22023'; END IF;
 UPDATE public.ep_records SET scope=p_scope WHERE id=p_record AND revision=p_revision AND scope='pendente' AND kind='funil' RETURNING revision INTO rev;
 IF rev IS NULL THEN RAISE EXCEPTION 'Evento já classificado ou alterado' USING ERRCODE='22023'; END IF;
 RETURN rev;
 END $$;
REVOKE ALL ON FUNCTION ep_security.classify_event_unit(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ep_security.classify_event_unit(uuid,bigint,text) TO authenticated;
CREATE FUNCTION public.ep_classify_event_unit(p_record uuid,p_revision bigint,p_scope text) RETURNS bigint
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT ep_security.classify_event_unit(p_record,p_revision,p_scope) $$;
REVOKE ALL ON FUNCTION public.ep_classify_event_unit(uuid,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ep_classify_event_unit(uuid,bigint,text) TO authenticated;

ALTER TABLE public.ep_contract_drafts
 ADD COLUMN model_intent text CHECK(model_intent IN ('barra_standard','recreio_standard')),
 ADD COLUMN document_identifier text NOT NULL DEFAULT '' CHECK(length(document_identifier)<=32),
 ADD COLUMN billing_address text NOT NULL DEFAULT '' CHECK(length(billing_address)<=500),
 ADD COLUMN signer_name text NOT NULL DEFAULT '' CHECK(length(signer_name)<=160),
 ADD COLUMN payment_terms text NOT NULL DEFAULT '' CHECK(length(payment_terms)<=1000),
 ADD COLUMN draft_revision bigint NOT NULL DEFAULT 1 CHECK(draft_revision>0),
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
GRANT INSERT(model_intent,document_identifier,billing_address,signer_name,payment_terms) ON public.ep_contract_drafts TO authenticated;
GRANT UPDATE(model_intent,document_identifier,billing_address,signer_name,payment_terms) ON public.ep_contract_drafts TO authenticated;
DROP POLICY ep_drafts_create ON public.ep_contract_drafts;
CREATE POLICY ep_drafts_create ON public.ep_contract_drafts FOR INSERT TO authenticated
 WITH CHECK(requested_by=auth.uid() AND state='draft' AND EXISTS(
 SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil'
 AND r.stage IN ('Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado')
 AND r.revision=record_revision AND ep_security.can_access(r.scope,true)
 AND ((r.scope='barra' AND model_intent='barra_standard') OR (r.scope='recreio' AND model_intent='recreio_standard'))));
CREATE POLICY ep_drafts_edit ON public.ep_contract_drafts FOR UPDATE TO authenticated
 USING(state='draft' AND EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil'
 AND r.revision=record_revision AND r.stage IN ('Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado') AND ep_security.can_access(r.scope,true)))
 WITH CHECK(state='draft' AND EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil'
 AND r.revision=record_revision AND r.stage IN ('Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado') AND ep_security.can_access(r.scope,true)
 AND ((r.scope='barra' AND model_intent='barra_standard') OR (r.scope='recreio' AND model_intent='recreio_standard'))));
CREATE FUNCTION ep_security.contract_draft_change() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN NEW.draft_revision=OLD.draft_revision+1;NEW.updated_at=pg_catalog.now();RETURN NEW;END $$;
REVOKE ALL ON FUNCTION ep_security.contract_draft_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_contract_draft_update BEFORE UPDATE ON public.ep_contract_drafts FOR EACH ROW EXECUTE FUNCTION ep_security.contract_draft_change();
-- Metadata only. No provider ID, PDF, external calls or state advancement.
COMMIT;
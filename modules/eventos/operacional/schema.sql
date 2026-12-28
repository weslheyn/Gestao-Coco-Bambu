-- Exclusively Eventos-Premium-Homologacao. Do not apply to production.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ep_security;
REVOKE ALL ON SCHEMA ep_security FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS ep_security.allowed_accounts (
 email text PRIMARY KEY CHECK (email=lower(trim(email))),
 scope text NOT NULL CHECK(scope IN ('geral','barra','recreio')),
 can_write boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE ep_security.allowed_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ep_security.allowed_accounts FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION ep_security.can_access(p_scope text,p_write boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT 1 FROM auth.users u JOIN ep_security.allowed_accounts a ON a.email=lower(u.email)
 WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL AND a.enabled
 AND (a.scope='geral' OR a.scope=p_scope) AND (NOT p_write OR a.can_write))
$$;
REVOKE ALL ON FUNCTION ep_security.can_access(text,boolean) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA ep_security TO authenticated;
GRANT EXECUTE ON FUNCTION ep_security.can_access(text,boolean) TO authenticated;

CREATE TABLE IF NOT EXISTS public.ep_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('funil','calendario','cliente','agenda')),
 source_root text,
 source_key text,
 source_batch text,
 scope text NOT NULL DEFAULT 'pendente' CHECK(scope IN ('barra','recreio','pendente')),
 name text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 email text NOT NULL DEFAULT '',
 event_date text NOT NULL DEFAULT '',
 event_time text NOT NULL DEFAULT '',
 room text NOT NULL DEFAULT '',
 shift text NOT NULL DEFAULT '',
 event_type text NOT NULL DEFAULT '',
 package text NOT NULL DEFAULT '',
 guests text NOT NULL DEFAULT '',
 amount numeric,
 legacy_status text NOT NULL DEFAULT '',
 stage text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 revision bigint NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source_root,source_key,source_batch),
 FOREIGN KEY(source_root,source_key,source_batch) REFERENCES eventos_private.source_records(root,source_key,batch_fingerprint) MATCH FULL,
 CHECK(kind <> 'funil' OR stage IN ('Lead','Proposta enviada','Visita do espaço','Negociação 1','Negociação 2','Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado','Recuperação','Sem resposta','Cancelado','Perdido','Perdido/Cancelado','A revisar'))
);
CREATE INDEX IF NOT EXISTS ep_records_scope_kind_idx ON public.ep_records(scope,kind);
ALTER TABLE public.ep_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_records FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ep_records TO authenticated;
GRANT INSERT(kind,scope,name,phone,email,event_date,event_time,room,shift,event_type,package,guests,amount,stage,notes) ON public.ep_records TO authenticated;
GRANT UPDATE(name,phone,email,event_date,event_time,room,shift,event_type,package,guests,amount,stage,notes) ON public.ep_records TO authenticated;
CREATE POLICY ep_records_select ON public.ep_records FOR SELECT TO authenticated USING (ep_security.can_access(scope,false));
CREATE POLICY ep_records_insert ON public.ep_records FOR INSERT TO authenticated WITH CHECK (ep_security.can_access(scope,true) AND source_root IS NULL AND source_key IS NULL AND source_batch IS NULL AND kind IN ('funil','cliente','agenda'));
CREATE POLICY ep_records_update ON public.ep_records FOR UPDATE TO authenticated USING (ep_security.can_access(scope,true) AND kind IN ('funil','cliente','agenda')) WITH CHECK (ep_security.can_access(scope,true) AND kind IN ('funil','cliente','agenda'));

INSERT INTO public.ep_records(kind,source_root,source_key,source_batch,scope,name,phone,email,event_date,event_time,room,shift,event_type,package,guests,amount,legacy_status,stage,notes)
SELECT kind,root,source_key,batch_fingerprint,
 CASE lower(trim(coalesce(payload->>'unidade',''))) WHEN 'barra' THEN 'barra' WHEN 'recreio' THEN 'recreio' WHEN 'coco bambu barra' THEN 'barra' WHEN 'coco bambu recreio' THEN 'recreio' ELSE 'pendente' END,
 coalesce(payload->>'cliente',payload->>'nome',''),coalesce(payload->>'telefone',''),coalesce(payload->>'email',''),
 coalesce(payload->>'data',payload->>'dataEvento',''),coalesce(payload->>'horario',''),
 CASE WHEN kind='funil' THEN coalesce(payload->>'salao',payload->>'unidade','') ELSE coalesce(payload->>'salao','') END,
 coalesce(payload->>'turno',''),coalesce(payload->>'tipo',payload->>'tipoEvento',''),coalesce(payload->>'pacote',payload->>'cardapio',''),coalesce(payload->>'pessoas',''),
 CASE WHEN payload->>'valorTotal' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (payload->>'valorTotal')::numeric ELSE NULL END,
 coalesce(payload->>'status',''),
 CASE WHEN kind='funil' AND payload->>'status' NOT IN ('Lead','Proposta enviada','Visita do espaço','Negociação 1','Negociação 2','Reunião de alinhamento','Contrato enviado','Assinatura cliente','Assinatura diretoria','Fechado','Realizado','Recuperação','Sem resposta','Cancelado','Perdido','Perdido/Cancelado') THEN 'A revisar' ELSE coalesce(payload->>'status','') END,
 coalesce(payload->>'observacoes',payload->>'observacao','')
FROM eventos_private.source_records WHERE kind IN ('funil','calendario','cliente')
ON CONFLICT(source_root,source_key,source_batch) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ep_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 left_id uuid NOT NULL REFERENCES public.ep_records(id),
 right_id uuid NOT NULL REFERENCES public.ep_records(id),
 basis text NOT NULL,
 ambiguous boolean NOT NULL,
 unit_conflict boolean NOT NULL,
 decision text NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','accepted','rejected')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 UNIQUE(left_id,right_id), CHECK(left_id<>right_id)
);
ALTER TABLE public.ep_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_links FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_links TO authenticated;
GRANT UPDATE(decision) ON public.ep_links TO authenticated;
CREATE POLICY ep_links_read ON public.ep_links FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=left_id) AND EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=right_id)
);
CREATE POLICY ep_links_review ON public.ep_links FOR UPDATE TO authenticated USING (ep_security.can_access('pendente',true)) WITH CHECK (ep_security.can_access('pendente',true));
INSERT INTO public.ep_links(left_id,right_id,basis,ambiguous,unit_conflict)
SELECT l.id,r.id,c.basis,c.ambiguous,c.unit_conflict FROM eventos_private.link_candidates c
JOIN public.ep_records l ON (l.source_root,l.source_key,l.source_batch)=(c.left_root,c.left_key,c.batch_fingerprint)
JOIN public.ep_records r ON (r.source_root,r.source_key,r.source_batch)=(c.right_root,c.right_key,c.batch_fingerprint)
ON CONFLICT(left_id,right_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ep_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),record_id uuid NOT NULL REFERENCES public.ep_records(id),
 actor uuid, at timestamptz NOT NULL DEFAULT now(), action text NOT NULL, from_stage text,to_stage text
);
ALTER TABLE public.ep_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_history TO authenticated;
CREATE POLICY ep_history_read ON public.ep_history FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id));
CREATE OR REPLACE FUNCTION ep_security.record_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT ep_security.can_access(NEW.scope,true) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF TG_OP='UPDATE' THEN
   NEW.revision=OLD.revision+1; NEW.updated_at=now();
   INSERT INTO public.ep_history(record_id,actor,action,from_stage,to_stage) VALUES(NEW.id,auth.uid(),'updated',OLD.stage,NEW.stage);
 ELSE
   INSERT INTO public.ep_history(record_id,actor,action,to_stage) VALUES(NEW.id,auth.uid(),'created',NEW.stage);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.record_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ep_record_update BEFORE UPDATE ON public.ep_records FOR EACH ROW EXECUTE FUNCTION ep_security.record_change();
CREATE TRIGGER ep_record_insert AFTER INSERT ON public.ep_records FOR EACH ROW EXECUTE FUNCTION ep_security.record_change();
CREATE OR REPLACE FUNCTION ep_security.review_change() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT ep_security.can_access('pendente',true) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
 IF NEW.decision='accepted' AND (OLD.ambiguous OR OLD.unit_conflict) THEN RAISE EXCEPTION 'Vínculo exige revisão administrativa'; END IF;
 NEW.reviewed_by=auth.uid(); NEW.reviewed_at=now(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.review_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_link_review BEFORE UPDATE ON public.ep_links FOR EACH ROW EXECUTE FUNCTION ep_security.review_change();

CREATE TABLE IF NOT EXISTS public.ep_contracts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), record_id uuid NOT NULL REFERENCES public.ep_records(id),
 provider_id text UNIQUE, state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','pending','signed','cancelled','error')),
 object_path text UNIQUE, sha256 text CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 CHECK(state <> 'signed' OR (provider_id IS NOT NULL AND object_path IS NOT NULL AND sha256 IS NOT NULL)),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ep_contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_contracts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_contracts TO authenticated;
CREATE POLICY ep_contracts_read ON public.ep_contracts FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('eventos-contratos-private','eventos-contratos-private',false,10485760,ARRAY['application/pdf']) ON CONFLICT(id) DO NOTHING;
CREATE POLICY ep_signed_pdf_read ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='eventos-contratos-private' AND EXISTS(SELECT 1 FROM public.ep_contracts c WHERE c.object_path=storage.objects.name AND c.state='signed')
);
-- No client upload, no send, no public download. Backend DocSales remains disabled.
COMMIT;

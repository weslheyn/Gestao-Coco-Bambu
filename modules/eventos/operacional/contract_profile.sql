-- Isolated Events: one canonical event document profile; private read-only template.
BEGIN;
ALTER TABLE public.ep_records ADD COLUMN contract_profile jsonb;
GRANT INSERT(contract_profile),UPDATE(contract_profile) ON public.ep_records TO authenticated;
CREATE FUNCTION ep_security.validate_contract_profile() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text; v jsonb; maxlen int;
BEGIN
 IF NEW.contract_profile IS NULL THEN RETURN NEW; END IF;
 IF NEW.kind<>'funil' OR jsonb_typeof(NEW.contract_profile)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(NEW.contract_profile))<>16 OR NOT(NEW.contract_profile ?& ARRAY['document_identifier','billing_address','signer_name','event_end','layout','payment_terms','payment_method','menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee','menu_equipment','menu_playroom','menu_other','child_age']) THEN RAISE EXCEPTION 'Dados do contrato inválidos' USING ERRCODE='22023'; END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(NEW.contract_profile) LOOP
  maxlen:=CASE WHEN k='document_identifier' THEN 32 WHEN k='event_end' THEN 5 WHEN k='signer_name' THEN 160 ELSE 1500 END;
  IF jsonb_typeof(v)<>'string' OR length(v#>>'{}')>maxlen THEN RAISE EXCEPTION 'Campo de contrato inválido' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF NEW.contract_profile->>'event_end'<>'' AND NEW.contract_profile->>'event_end' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Horário final inválido' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.validate_contract_profile() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_contract_profile_validate BEFORE INSERT OR UPDATE ON public.ep_records FOR EACH ROW EXECUTE FUNCTION ep_security.validate_contract_profile();
CREATE TABLE public.ep_contract_reference(id text PRIMARY KEY, sections jsonb NOT NULL);
ALTER TABLE public.ep_contract_reference ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_contract_reference FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_contract_reference TO authenticated;
CREATE POLICY ep_reference_read ON public.ep_contract_reference FOR SELECT TO authenticated USING(ep_security.can_access('recreio',false));
CREATE OR REPLACE FUNCTION ep_security.prepare_service_order() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public.ep_records%ROWTYPE; k text; last_revision int; items jsonb:='[]'::jsonb; groups jsonb:='{}'::jsonb;
BEGIN
 SELECT * INTO r FROM public.ep_records WHERE id=NEW.record_id;
 IF NOT FOUND OR r.kind<>'funil' OR r.scope<>'recreio' OR NOT ep_security.can_access(r.scope,true) THEN RAISE EXCEPTION 'Evento sem autorização operacional' USING ERRCODE='42501'; END IF;
 IF r.revision<>NEW.record_revision THEN RAISE EXCEPTION 'Evento alterado; reabra antes de criar revisão' USING ERRCODE='40001'; END IF;
 SELECT coalesce(max(revision),0) INTO last_revision FROM public.ep_service_orders WHERE record_id=NEW.record_id;
 IF NEW.revision<>last_revision+1 THEN RAISE EXCEPTION 'Revisão desatualizada' USING ERRCODE='40001'; END IF;
 IF jsonb_typeof(NEW.planning)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(NEW.planning))<>15 OR NOT (NEW.planning ?& ARRAY['menu','food_restrictions','kitchen_notes','bar_notes','layout','tables','seats','ready_by','decor_materials','equipment','schedule','team','responsibles','guest_adjustments','general_notes']) THEN RAISE EXCEPTION 'Planejamento inválido' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY ARRAY['menu','food_restrictions','kitchen_notes','bar_notes','layout','tables','seats','ready_by','decor_materials','equipment','schedule','team','responsibles','guest_adjustments','general_notes'] LOOP
  IF jsonb_typeof(NEW.planning->k)<>'string' OR length(NEW.planning->>k)>1500 THEN RAISE EXCEPTION 'Campo operacional inválido' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF r.financial->'version'='2'::jsonb THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('description',x->>'description','unit',x->>'unit','qty',x->'qty')),'[]'::jsonb) INTO items FROM jsonb_array_elements(r.financial->'extras') x;
  FOREACH k IN ARRAY ARRAY['adults','children','extra_adults','extra_children'] LOOP
   groups:=groups||jsonb_build_object(k,r.financial->k->'qty');
  END LOOP;
 END IF;
 NEW.snapshot:=jsonb_build_object('name',r.name,'phone',r.phone,'event_date',r.event_date,'event_time',r.event_time,'room',r.room,'shift',r.shift,'event_type',r.event_type,'package',r.package,'guests',r.guests,'stage',r.stage,'groups',groups,'extras',items,'signer_name',r.contract_profile->>'signer_name','event_end',r.contract_profile->>'event_end','layout',r.contract_profile->>'layout','menu',jsonb_build_object('menu_starters',r.contract_profile->>'menu_starters','menu_mains',r.contract_profile->>'menu_mains','menu_desserts',r.contract_profile->>'menu_desserts','menu_drinks',r.contract_profile->>'menu_drinks','menu_coffee',r.contract_profile->>'menu_coffee','menu_equipment',r.contract_profile->>'menu_equipment','menu_playroom',r.contract_profile->>'menu_playroom','menu_other',r.contract_profile->>'menu_other'));
 NEW.created_at:=now();
 RETURN NEW;
END $$;
COMMIT;

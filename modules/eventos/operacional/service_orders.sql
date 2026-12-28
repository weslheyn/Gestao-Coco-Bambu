-- Isolated Events homologation. Append-only operational document revisions.
BEGIN;
CREATE TABLE public.ep_service_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 record_id uuid NOT NULL REFERENCES public.ep_records(id),
 record_revision bigint NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 planning jsonb NOT NULL,
 snapshot jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(record_id,revision)
);
ALTER TABLE public.ep_service_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_service_orders FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_service_orders TO authenticated;
GRANT INSERT(record_id,record_revision,revision,planning) ON public.ep_service_orders TO authenticated;
CREATE POLICY ep_os_read ON public.ep_service_orders FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil' AND ep_security.can_access(r.scope,false)));
CREATE POLICY ep_os_insert ON public.ep_service_orders FOR INSERT TO authenticated
 WITH CHECK (EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id AND r.kind='funil' AND r.scope='recreio' AND ep_security.can_access(r.scope,true)));
CREATE FUNCTION ep_security.prepare_service_order() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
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
 NEW.snapshot:=jsonb_build_object('name',r.name,'phone',r.phone,'event_date',r.event_date,'event_time',r.event_time,'room',r.room,'shift',r.shift,'event_type',r.event_type,'package',r.package,'guests',r.guests,'stage',r.stage,'groups',groups,'extras',items);
 NEW.created_at:=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.prepare_service_order() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_os_prepare BEFORE INSERT ON public.ep_service_orders FOR EACH ROW EXECUTE FUNCTION ep_security.prepare_service_order();
COMMIT;

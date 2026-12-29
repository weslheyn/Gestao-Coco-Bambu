-- Eventos Premium: catálogo local de cardápios com revisão imutável.
CREATE TABLE public.ep_package_menu_revisions (
 package_name text NOT NULL CHECK (package_name IN ('Kids Bronze','Kids Prata','Kids Ouro','Coffee Break','Coquetel','Pérola','Bronze','Silver','Gold','Premium','Evento Buffet','Mini Coffee + Buffet')),
 revision integer NOT NULL CHECK (revision > 0),
 state text NOT NULL CHECK (state IN ('draft','active')),
 menu jsonb NOT NULL,
 docsales_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 PRIMARY KEY(package_name,revision)
);
ALTER TABLE public.ep_package_menu_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_package_menu_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT(package_name,revision,state,menu,docsales_fields,created_at) ON public.ep_package_menu_revisions TO authenticated;
GRANT INSERT(package_name,revision,state,menu,docsales_fields) ON public.ep_package_menu_revisions TO authenticated;
CREATE POLICY ep_package_menu_read ON public.ep_package_menu_revisions FOR SELECT TO authenticated
 USING ((SELECT public.ep_can_request_contract_link()) OR (state='active' AND (SELECT ep_security.can_access('recreio',false))));
CREATE POLICY ep_package_menu_insert ON public.ep_package_menu_revisions FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.ep_can_request_contract_link()) AND (SELECT ep_security.can_access('recreio',true)) AND created_by=(SELECT auth.uid()));
CREATE FUNCTION ep_security.validate_package_menu_revision() RETURNS trigger
 LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text; v jsonb; choice text; domain jsonb; prev int; has_food boolean:=false;
BEGIN
 IF jsonb_typeof(NEW.menu) IS DISTINCT FROM 'object' OR jsonb_typeof(NEW.docsales_fields) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'Cardápio inválido' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(NEW.menu))<>8 OR NOT (NEW.menu ?& ARRAY['menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee','menu_equipment','menu_playroom','menu_other']) THEN
  RAISE EXCEPTION 'Categorias do cardápio inválidas' USING ERRCODE='22023';
 END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(NEW.menu) LOOP
  IF jsonb_typeof(v)<>'string' OR length(v#>>'{}')>1500 THEN RAISE EXCEPTION 'Texto do cardápio inválido' USING ERRCODE='22023'; END IF;
  IF k IN ('menu_starters','menu_mains','menu_desserts','menu_drinks','menu_coffee') AND length(btrim(v#>>'{}'))>0 THEN has_food:=true; END IF;
 END LOOP;
 IF NEW.state='active' AND NOT has_food THEN RAISE EXCEPTION 'Informe alimentos ou bebidas antes de ativar' USING ERRCODE='22023'; END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(NEW.docsales_fields) LOOP
  IF NOT(k=ANY(ARRAY['entradas','camarao','peixes','carne_frango','carne','frango','lagosta','massas','arroz','saladas','sobremesa','buffet','buffet_infantil','coquetel','ilha_gourmet','bebidas','coffee_break','audio_visual','brinquedoteca'])) OR jsonb_typeof(v)<>'string' OR length(v#>>'{}')>1500 OR length(btrim(v#>>'{}'))=0 THEN
   RAISE EXCEPTION 'Campo oficial inválido' USING ERRCODE='22023';
  END IF;
  SELECT f INTO domain FROM public.ep_docsales_catalog c CROSS JOIN LATERAL jsonb_array_elements(c.catalog->'fields') f WHERE c.id='recreio' AND f->>'variable'=k;
  IF domain IS NULL OR jsonb_typeof(domain->'options') IS DISTINCT FROM 'array' OR domain->>'field_type' NOT IN ('lov','lomv') OR (domain->>'field_type'='lov' AND strpos(v#>>'{}',chr(10))>0) THEN
   RAISE EXCEPTION 'Campo sem correspondência oficial' USING ERRCODE='22023';
  END IF;
  FOREACH choice IN ARRAY string_to_array(v#>>'{}',chr(10)) LOOP
   IF NOT ((domain->'options') ? choice) THEN RAISE EXCEPTION 'Opção ausente no catálogo oficial' USING ERRCODE='22023'; END IF;
  END LOOP;
 END LOOP;
 SELECT coalesce(max(revision),0) INTO prev FROM public.ep_package_menu_revisions WHERE package_name=NEW.package_name;
 IF NEW.revision<>prev+1 THEN RAISE EXCEPTION 'Revisão desatualizada; atualize a central' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.validate_package_menu_revision() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_package_menu_validate BEFORE INSERT ON public.ep_package_menu_revisions FOR EACH ROW EXECUTE FUNCTION ep_security.validate_package_menu_revision();

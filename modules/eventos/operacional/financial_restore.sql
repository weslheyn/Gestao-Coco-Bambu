-- Additive, isolated Events homologation. Never overwrite historic amount or original payload.
BEGIN;
ALTER TABLE public.ep_records ADD COLUMN financial jsonb;
GRANT INSERT(financial), UPDATE(financial) ON public.ep_records TO authenticated;
CREATE TABLE public.ep_financial_legacy (
 record_id uuid PRIMARY KEY REFERENCES public.ep_records(id),
 financial jsonb NOT NULL,
 origin text NOT NULL DEFAULT ''
);
ALTER TABLE public.ep_financial_legacy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ep_financial_legacy FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ep_financial_legacy TO authenticated;
CREATE POLICY ep_financial_legacy_read ON public.ep_financial_legacy FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.ep_records r WHERE r.id=record_id));
INSERT INTO public.ep_financial_legacy(record_id,financial,origin)
SELECT r.id,jsonb_build_object(
 'people',s.payload->'pessoas','price',s.payload->'valorPessoa','rate',s.payload->'taxaServicoPct',
 'extra_people',s.payload->'pessoasExcedentes','extra_price',s.payload->'valorPessoaExcedente',
 'extra_rate',coalesce(s.payload->'taxaExcedentePct',s.payload->'taxaServicoPct'),
 'consumption_rate',coalesce(s.payload->'taxaExtrasPct',s.payload->'taxaServicoPct'),
 'extras',CASE WHEN jsonb_typeof(s.payload->'extrasItens')='array' THEN s.payload->'extrasItens'
 WHEN jsonb_typeof(s.payload->'consumosExtras')='array' THEN s.payload->'consumosExtras'
 ELSE jsonb_build_array(coalesce(s.payload->'extra1',s.payload->'consumoExtra1','0'::jsonb),coalesce(s.payload->'extra2',s.payload->'consumoExtra2','0'::jsonb),coalesce(s.payload->'extra3',s.payload->'consumoExtra3','0'::jsonb)) END
),coalesce(s.payload->>'origem','')
FROM public.ep_records r JOIN eventos_private.source_records s ON (s.root,s.source_key,s.batch_fingerprint)=(r.source_root,r.source_key,r.source_batch)
WHERE r.kind='funil' ON CONFLICT(record_id) DO NOTHING;
-- Validate normalized numbers and derive amount atomically only when explicitly saving a budget.
CREATE FUNCTION ep_security.financial_total(f jsonb) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; v numeric; a numeric; b numeric; c numeric:=0; x jsonb;
BEGIN
 IF f IS NULL OR jsonb_typeof(f)<>'object' OR NOT (f ?& array['people','price','rate','extra_people','extra_price','extra_rate','consumption_rate','extras']) OR (SELECT count(*) FROM jsonb_object_keys(f))<>8 THEN RAISE EXCEPTION 'Orçamento inválido' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY ARRAY['people','price','rate','extra_people','extra_price','extra_rate','consumption_rate'] LOOP
  IF jsonb_typeof(f->k)<>'number' THEN RAISE EXCEPTION 'Valor inválido' USING ERRCODE='22023'; END IF;
  v:=(f->>k)::numeric;
  IF v<0 OR v>100000000 OR scale(v)>2 OR (k IN ('people','extra_people') AND (v<>trunc(v) OR v>1000000)) OR (k IN ('rate','extra_rate','consumption_rate') AND v>100)
  THEN RAISE EXCEPTION 'Valor fora do limite' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF jsonb_typeof(f->'extras')<>'array' OR jsonb_array_length(f->'extras')>50 THEN RAISE EXCEPTION 'Extras inválidos' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(f->'extras') LOOP
  IF jsonb_typeof(x)<>'number' THEN RAISE EXCEPTION 'Extra inválido' USING ERRCODE='22023'; END IF;
  v:=(x#>>'{}')::numeric;
  IF v<0 OR v>100000000 OR scale(v)>2 THEN RAISE EXCEPTION 'Extra fora do limite' USING ERRCODE='22023'; END IF;
  c:=c+v;
 END LOOP;
 a:=(f->>'people')::numeric*(f->>'price')::numeric;
 b:=(f->>'extra_people')::numeric*(f->>'extra_price')::numeric;
 RETURN a+round(a*(f->>'rate')::numeric/100,2)+b+round(b*(f->>'extra_rate')::numeric/100,2)+c+round(c*(f->>'consumption_rate')::numeric/100,2);
END $$;
REVOKE ALL ON FUNCTION ep_security.financial_total(jsonb) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION ep_security.apply_financial() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.financial IS NOT NULL AND (TG_OP='INSERT' OR NEW.financial IS DISTINCT FROM OLD.financial) THEN
  IF NEW.kind<>'funil' THEN RAISE EXCEPTION 'Orçamento apenas no funil' USING ERRCODE='22023'; END IF;
  NEW.amount=ep_security.financial_total(NEW.financial);
  NEW.guests=(NEW.financial->>'people');
 ELSIF TG_OP='UPDATE' AND OLD.financial IS NOT NULL AND (NEW.financial IS NULL OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.guests IS DISTINCT FROM OLD.guests) THEN
  RAISE EXCEPTION 'Altere o orçamento detalhado' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.apply_financial() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_financial_calculate BEFORE INSERT OR UPDATE ON public.ep_records FOR EACH ROW EXECUTE FUNCTION ep_security.apply_financial();
COMMIT;
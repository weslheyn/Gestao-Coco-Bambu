-- Additive compatibility: no updates to existing data.
BEGIN;
CREATE OR REPLACE FUNCTION ep_security.financial_total(f jsonb) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE k text; v numeric; a numeric; b numeric; c numeric:=0; x jsonb; q numeric; price numeric; rate numeric; item jsonb; total numeric:=0;
BEGIN
 IF f->'version'='2'::jsonb THEN
  IF jsonb_typeof(f)<>'object' OR NOT(f ?& array['version','adults','children','extra_adults','extra_children','extras']) OR (SELECT count(*) FROM jsonb_object_keys(f))<>6 THEN RAISE EXCEPTION 'Orçamento detalhado inválido' USING ERRCODE='22023'; END IF;
  FOREACH k IN ARRAY ARRAY['adults','children','extra_adults','extra_children'] LOOP
   item:=f->k;
   IF jsonb_typeof(item)<>'object' OR NOT(item ?& array['qty','price','rate']) OR (SELECT count(*) FROM jsonb_object_keys(item))<>3 OR jsonb_typeof(item->'qty')<>'number' OR jsonb_typeof(item->'price')<>'number' OR jsonb_typeof(item->'rate')<>'number' THEN RAISE EXCEPTION 'Grupo de convidados inválido' USING ERRCODE='22023'; END IF;
   q:=(item->>'qty')::numeric; price:=(item->>'price')::numeric; rate:=(item->>'rate')::numeric;
   IF q<0 OR q>1000000 OR q<>trunc(q) OR price<0 OR price>100000000 OR scale(price)>2 OR rate<0 OR rate>100 OR scale(rate)>2 THEN RAISE EXCEPTION 'Limites financeiros inválidos' USING ERRCODE='22023'; END IF;
   total:=total+q*price+round(q*price*rate/100,2);
  END LOOP;
  IF jsonb_typeof(f->'extras')<>'array' OR jsonb_array_length(f->'extras')>5 THEN RAISE EXCEPTION 'Até cinco extras' USING ERRCODE='22023'; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(f->'extras') LOOP
   IF jsonb_typeof(item)<>'object' OR NOT(item ?& array['description','unit','qty','price','service']) OR (SELECT count(*) FROM jsonb_object_keys(item))<>5 OR jsonb_typeof(item->'description')<>'string' OR length(trim(item->>'description')) NOT BETWEEN 1 AND 120 OR jsonb_typeof(item->'unit')<>'string' OR item->>'unit' NOT IN ('pessoa','unidade') OR jsonb_typeof(item->'qty')<>'number' OR jsonb_typeof(item->'price')<>'number' OR jsonb_typeof(item->'service')<>'boolean' THEN RAISE EXCEPTION 'Extra inválido' USING ERRCODE='22023'; END IF;
   q:=(item->>'qty')::numeric; price:=(item->>'price')::numeric;
   IF q<1 OR q>1000000 OR q<>trunc(q) OR price<0 OR price>100000000 OR scale(price)>2 THEN RAISE EXCEPTION 'Extra fora do limite' USING ERRCODE='22023'; END IF;
   total:=total+q*price+CASE WHEN (item->>'service')::boolean THEN round(q*price*0.13,2) ELSE 0 END;
  END LOOP;
  IF total>90071992547409.91 THEN RAISE EXCEPTION 'Total fora do limite seguro' USING ERRCODE='22023'; END IF;
  RETURN total;
 END IF;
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
CREATE OR REPLACE FUNCTION ep_security.apply_financial() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.financial IS DISTINCT FROM OLD.financial AND EXISTS(SELECT 1 FROM public.ep_contracts c WHERE c.record_id=OLD.id AND c.state='signed') THEN RAISE EXCEPTION 'Contrato assinado: orçamento bloqueado' USING ERRCODE='22023'; END IF;
 IF NEW.financial IS NOT NULL AND (TG_OP='INSERT' OR NEW.financial IS DISTINCT FROM OLD.financial) THEN
  IF NEW.kind<>'funil' THEN RAISE EXCEPTION 'Orçamento apenas no funil' USING ERRCODE='22023'; END IF;
  NEW.amount=ep_security.financial_total(NEW.financial);
  IF NEW.financial->'version'='2'::jsonb THEN
   NEW.guests=((NEW.financial->'adults'->>'qty')::numeric+(NEW.financial->'children'->>'qty')::numeric+(NEW.financial->'extra_adults'->>'qty')::numeric+(NEW.financial->'extra_children'->>'qty')::numeric)::text;
  ELSE NEW.guests=(NEW.financial->>'people'); END IF;
 ELSIF TG_OP='UPDATE' AND OLD.financial IS NOT NULL AND (NEW.financial IS NULL OR NEW.amount IS DISTINCT FROM OLD.amount OR NEW.guests IS DISTINCT FROM OLD.guests) THEN
  RAISE EXCEPTION 'Altere o orçamento detalhado' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION ep_security.recreio_room_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.kind='funil' AND (TG_OP='INSERT' OR NEW.room IS DISTINCT FROM OLD.room) THEN
  IF TG_OP='INSERT' AND NEW.scope<>'recreio' THEN RAISE EXCEPTION 'Novos eventos somente no Recreio' USING ERRCODE='22023'; END IF;
  IF NEW.scope='recreio' AND coalesce(NEW.room,'') NOT IN ('','Salão Leblon','Salão Jeri','Leblon + Jeri','Loja inteira') THEN RAISE EXCEPTION 'Salão indisponível para reserva' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ep_security.recreio_room_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ep_recreio_room_guard BEFORE INSERT OR UPDATE ON public.ep_records FOR EACH ROW EXECUTE FUNCTION ep_security.recreio_room_guard();
COMMIT;

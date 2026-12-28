"""Offline staging preparation. No network or connection credentials."""
import argparse
import base64
import collections
import datetime
import hashlib
import json
import os
import re
import unicodedata
from pathlib import Path
from decimal import Decimal

ROOTS = ("eventos_premium", "calendario_eventos", "clientes_cadastro")

def pairs_unique(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError("Chave JSON duplicada")
        result[k] = v
    return result

def read_json(path):
    raw = Path(path).read_bytes()
    data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=pairs_unique, parse_float=Decimal,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("Número JSON inválido")))
    if not isinstance(data, (dict, list)):
        raise ValueError("Exportação deve conter objeto ou array")
    return data, hashlib.sha256(raw).hexdigest()

def exact_json(data):
    if isinstance(data, Decimal):
        return str(data)
    if isinstance(data, dict):
        return "{" + ",".join(json.dumps(k,ensure_ascii=False)+":"+exact_json(v) for k,v in sorted(data.items())) + "}"
    if isinstance(data, list):
        return "[" + ",".join(exact_json(v) for v in data) + "]"
    return json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)

def digest(data):
    return hashlib.sha256(exact_json(data).encode()).hexdigest()

def rows_for(data, root):
    """Split verified shapes only; metadata retains original subtree and key."""
    if not isinstance(data, dict):
        raise ValueError("Esperado objeto Firebase")
    rows = []
    def add(path, kind, value):
        rows.append({"root":root,"source_key":path,"kind":kind,"payload":value})
    def collection(value, prefix, kind):
        if not isinstance(value, dict):
            raise ValueError("Coleção precisa ser objeto")
        if not value:
            add(prefix, "metadata", value)
        for k, v in value.items():
            if "/" in k or not isinstance(v,dict):
                raise ValueError("Registro Firebase inválido")
            if v.get("id") != k:
                raise ValueError("Identificador não corresponde à chave Firebase")
            add(prefix+"/"+k if prefix else k,kind,v)
    if root == "eventos_premium":
        if "eventos" not in data:
            raise ValueError("Coleção eventos ausente")
        for k,v in data.items():
            if k=="eventos": collection(v,"eventos","funil")
            else: add(k,"metadata",v)
    elif root == "calendario_eventos":
        for k,v in data.items():
            if re.fullmatch(r"[0-9]{4}",k):
                if not isinstance(v,dict) or "eventos" not in v:
                    raise ValueError("Partição do calendário sem eventos")
                for sub,payload in v.items():
                    if sub=="eventos": collection(payload,k+"/eventos","calendario")
                    else: add(k+"/"+sub,"metadata",payload)
            else: add(k,"metadata",v)
    elif root == "clientes_cadastro":
        collection(data,"","cliente")
    else:
        raise ValueError("Raiz não autorizada")
    return rows

def rebuild(rows, root):
    out={}
    for row in rows:
        if row["root"] != root: continue
        parts=row["source_key"].split("/")
        target=out
        for k in parts[:-1]:
            target=target.setdefault(k,{})
        if parts[-1] in target: raise ValueError("Caminho duplicado")
        target[parts[-1]]=row["payload"]
    return out

def norm(value):
    return " ".join("".join(c for c in unicodedata.normalize("NFKD", str(value or "").casefold()) if not unicodedata.combining(c)).split())

def phone(value):
    digits=re.sub(r"[^0-9]","",str(value or ""))
    if len(digits) in (12,13) and digits.startswith("55"): digits=digits[2:]
    return digits if len(digits) in (10,11) and len(set(digits))>2 else ""

def date(value):
    try: return datetime.date.fromisoformat(str(value)).isoformat()
    except (ValueError,TypeError): return ""

def match_name(value):
    n=norm(value)
    if len(n)<5 or n in ("cliente","cliente nao informado","a definir","sem nome","nao informado"): return ""
    return n

def suggest(rows):
    groups={k:[r for r in rows if r["kind"]==k] for k in ("funil","calendario","cliente")}
    candidates=[]
    for left,right in (("funil","calendario"),("cliente","funil"),("cliente","calendario")):
        for a in groups[left]:
            x=a["payload"]
            for b in groups[right]:
                y=b["payload"]
                d=date(x.get("dataEvento") if left=="cliente" else x.get("data"))
                if not d or d!=date(y.get("data")): continue
                p=phone(x.get("telefone"))
                same_phone=bool(p and p==phone(y.get("telefone")))
                n=match_name(x.get("nome") if left=="cliente" else x.get("cliente"))
                same_name=bool(n and n==match_name(y.get("cliente")))
                if not (same_phone or same_name): continue
                ua,ub=norm(x.get("unidade")),norm(y.get("unidade"))
                conflict=bool(ua and ub and ua!=ub)
                candidates.append({"left_root":a["root"],"left_key":a["source_key"],
                                   "right_root":b["root"],"right_key":b["source_key"],
                                   "basis":"phone_name_date" if same_phone and same_name else ("phone_date" if same_phone else "name_date"),
                                   "unit_conflict":conflict})
    left_counts=collections.Counter((p["left_root"],p["left_key"],p["right_root"]) for p in candidates)
    right_counts=collections.Counter((p["right_root"],p["right_key"],p["left_root"]) for p in candidates)
    for p in candidates:
        p["ambiguous"]=left_counts[p["left_root"],p["left_key"],p["right_root"]]>1 or right_counts[p["right_root"],p["right_key"],p["left_root"]]>1
    return candidates

def prepare_data(data):
    rows=[]
    for root in ROOTS:
        if root not in data: raise ValueError("Raiz obrigatória ausente")
        rows.extend(rows_for(data[root],root))
    hashes={r:digest(data[r]) for r in ROOTS}
    for root in ROOTS:
        if digest(rebuild(rows,root))!=hashes[root]: raise ValueError("Reconstrução divergente")
    fp=digest({"version":2,"roots":hashes})
    candidates=suggest(rows)
    counts=dict(collections.Counter(r["root"] for r in rows))
    kinds=dict(collections.Counter(r["kind"] for r in rows))
    report={"fingerprint":fp,"counts":counts,"kinds":kinds,"root_digests":hashes,
            "calendar_years":dict(collections.Counter(r["source_key"].split("/")[0] for r in rows if r["kind"]=="calendario")),
            "suggestions":len(candidates),"ambiguous":sum(p["ambiguous"] for p in candidates),
            "unit_conflicts":sum(p["unit_conflict"] for p in candidates),
            "suggestions_by_pair":dict(collections.Counter(p["left_root"]+" -> "+p["right_root"] for p in candidates))}
    return report,rows,candidates

def packed(data):
    encoded=base64.b64encode(exact_json(data).encode()).decode()
    return f"convert_from(decode('{encoded}','base64'),'UTF8')::jsonb"

def sql_for(report, rows, candidates):
    fp=report["fingerprint"]
    parts=["-- PRIVATE: reversible customer data. NEVER commit or serve over HTTP.",
           "BEGIN;",
           "CREATE TEMP TABLE eventos_incoming (root text, source_key text, kind text, payload jsonb, PRIMARY KEY(root,source_key)) ON COMMIT DROP;",
           f"INSERT INTO eventos_private.import_batches(fingerprint,source_counts) VALUES ('{fp}', {packed(report['counts'])}) ON CONFLICT DO NOTHING;"]
    for offset in range(0,len(rows),25):
        expr=packed(rows[offset:offset+25])
        parts.append(f"INSERT INTO eventos_incoming(root,source_key,kind,payload) SELECT x->>'root',x->>'source_key',x->>'kind',x->'payload' FROM jsonb_array_elements({expr}) x;")
    parts.append(f"INSERT INTO eventos_private.source_records(root,source_key,kind,payload,batch_fingerprint) SELECT root,source_key,kind,payload,'{fp}' FROM eventos_incoming ON CONFLICT DO NOTHING;")
    parts.append(f"DO $$ BEGIN IF EXISTS (SELECT 1 FROM eventos_incoming i LEFT JOIN eventos_private.source_records s ON s.root=i.root AND s.source_key=i.source_key AND s.batch_fingerprint='{fp}' WHERE s.root IS NULL OR s.kind IS DISTINCT FROM i.kind OR s.payload IS DISTINCT FROM i.payload) THEN RAISE EXCEPTION 'Payload mismatch'; END IF; END $$;")
    for offset in range(0,len(candidates),50):
        expr=packed(candidates[offset:offset+50])
        parts.append(f"INSERT INTO eventos_private.link_candidates(batch_fingerprint,left_root,left_key,right_root,right_key,basis,unit_conflict,ambiguous) SELECT '{fp}',x->>'left_root',x->>'left_key',x->>'right_root',x->>'right_key',x->>'basis',(x->>'unit_conflict')::boolean,(x->>'ambiguous')::boolean FROM jsonb_array_elements({expr}) x ON CONFLICT DO NOTHING;")
    for root,count in report["counts"].items():
        parts.append(f"DO $$ BEGIN IF (SELECT count(*) FROM eventos_private.source_records WHERE batch_fingerprint='{fp}' AND root='{root}') <> {count} THEN RAISE EXCEPTION 'Import count mismatch'; END IF; END $$;")
    parts.append(f"DO $$ BEGIN IF (SELECT count(*) FROM eventos_private.link_candidates WHERE batch_fingerprint='{fp}') <> {len(candidates)} THEN RAISE EXCEPTION 'Candidate count mismatch'; END IF; END $$;")
    return "\n".join(parts+["COMMIT;",""])

def safe_create(path,text):
    with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w",encoding="utf-8") as f:
        f.write(text)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--backup",required=True, help="Full Firebase JSON, kept private")
    p.add_argument("--private-sql",help="New private file outside Git")
    args=p.parse_args()
    data,_=read_json(args.backup)
    report,rows,candidates=prepare_data(data)
    if args.private_sql:
        target=Path(args.private_sql).resolve()
        if any((parent/".git").exists() for parent in target.parents) or "modules" in target.parts:
            p.error("Private SQL must be outside repository and modules")
        safe_create(target,sql_for(report,rows,candidates))
    print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=="__main__": main()

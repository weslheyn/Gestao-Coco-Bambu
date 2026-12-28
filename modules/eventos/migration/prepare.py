"""Offline backup inspection and SQL generation. No network, no credentials, no production connection."""
import argparse
import base64
import collections
import hashlib
import json
import os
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

def records(data, root):
    if root == "eventos_premium":
        if not isinstance(data, dict) or "eventos" not in data:
            raise ValueError("Esperado export do nó eventos_premium contendo eventos")
        sub = data["eventos"]
        if not isinstance(sub, (dict, list)):
            raise ValueError("eventos precisa ser objeto ou array")
        # Preserve all other children, including settings not yet mapped.
        items = [(f"meta/{k}", v) for k, v in data.items() if k != "eventos"]
        items += [(f"eventos/{k}", v) for k, v in children(sub)]
        return items
    return children(data)

def children(data):
    if isinstance(data, list):
        return [(str(i), v) for i, v in enumerate(data) if v is not None]
    return list(data.items())

def exact_json(data):
    if isinstance(data, Decimal):
        return str(data)
    if isinstance(data, dict):
        return "{" + ",".join(json.dumps(k,ensure_ascii=False)+":"+exact_json(v) for k,v in data.items()) + "}"
    if isinstance(data, list):
        return "[" + ",".join(exact_json(v) for v in data) + "]"
    return json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)

def packed(data):
    # PostgreSQL SQL literal is ASCII base64 only: no quote injection.
    encoded = base64.b64encode(exact_json(data).encode()).decode()
    return f"convert_from(decode('{encoded}','base64'),'UTF8')::jsonb"

def safe_create(path, text):
    path = Path(path)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
        f.write(text)

def prepare(sources):
    counts, hashes, rows = {}, {}, []
    fields = collections.Counter()
    for root in ROOTS:
        if root not in sources:
            continue
        data, hashes[root] = read_json(sources[root])
        recs = records(data, root)
        counts[root] = len(recs)
        for key, payload in recs:
            rows.append({"root": root, "source_key": key, "payload": payload})
            # Field names only for known operational keys; never report dynamic keys or values.
            if root == "eventos_premium" and key.startswith("eventos/") and isinstance(payload, dict):
                fields.update(k for k in ("id","cliente","telefone","email","data","status","unidade","salao","turno","pessoas","pacote","valorTotal","valorEstimado","historico","diretores","contratoTotal","criadoEm","atualizadoEm") if k in payload)
    fingerprint = hashlib.sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest()
    return {"fingerprint": fingerprint, "counts": counts, "sha256": hashes,"event_field_presence":dict(fields)}, rows

def sql_for(report, rows):
    fp = report["fingerprint"]
    parts = ["-- PRIVATE: contains reversible customer data. NEVER commit or serve over HTTP.",
             "BEGIN;",
             f"INSERT INTO eventos_private.import_batches(fingerprint,source_counts) VALUES ('{fp}', {packed(report['counts'])}) ON CONFLICT DO NOTHING;"]
    for offset in range(0,len(rows),100):
        expr = packed(rows[offset:offset+100])
        parts.append(f"INSERT INTO eventos_private.source_records(root,source_key,payload,batch_fingerprint) SELECT x->>'root', x->>'source_key', x->'payload', '{fp}' FROM jsonb_array_elements({expr}) x ON CONFLICT DO NOTHING;")
    for root, count in report["counts"].items():
        parts.append(f"DO $$ BEGIN IF (SELECT count(*) FROM eventos_private.source_records WHERE batch_fingerprint='{fp}' AND root='{root}') <> {count} THEN RAISE EXCEPTION 'Import count mismatch'; END IF; END $$;")
    return "\n".join(parts+["COMMIT;",""])

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--eventos",required=True)
    p.add_argument("--calendario",required=True)
    p.add_argument("--clientes")
    p.add_argument("--private-sql",help="Optional NEW file outside any Git checkout; contains customer data")
    args = p.parse_args()
    sources = {"eventos_premium":args.eventos,"calendario_eventos":args.calendario}
    if args.clientes: sources["clientes_cadastro"]=args.clientes
    report, rows = prepare(sources)
    if args.private_sql:
        target=Path(args.private_sql).resolve()
        if any((parent/".git").exists() for parent in target.parents) or "modules" in target.parts:
            p.error("Private SQL must be outside repository and modules")
        safe_create(target,sql_for(report,rows))
    print(json.dumps(report,ensure_ascii=False,indent=2))

if __name__ == "__main__":
    main()

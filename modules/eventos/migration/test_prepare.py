import json
import re
import base64
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal
from prepare import prepare_data, sql_for, read_json, rows_for, rebuild, safe_create

def fixture():
    e={"id":"e1","cliente":"Pessoa Teste","telefone":"21912345678","data":"2027-01-02","valorTotal":Decimal("123.45000000000000001"),"historico":[{"status":"Lead"}],"unidade":"Teste A"}
    c={"id":"c1","cliente":"Pessoa Teste","telefone":"+55 (21) 91234-5678","data":"2027-01-02","unidade":"Teste B"}
    return {"eventos_premium":{"eventos":{"e1":e,"e2":{"id":"e2","valorTotal":0}},"config":{"meta":10}},
            "calendario_eventos":{"2026":{"eventos":{}},"2027":{"eventos":{"c1":c},"config":{"x":1}},"_meta":{"version":1}},
            "clientes_cadastro":{"p1":{"id":"p1","nome":"Pessoa Teste","telefone":"21912345678","dataEvento":"2027-01-02"}}}

class MigrationTests(unittest.TestCase):
    def test_preserve_roundtrip(self):
        d=fixture(); report,rows,pairs=prepare_data(d)
        self.assertEqual(report["kinds"],{"funil":2,"calendario":1,"cliente":1,"metadata":4})
        for root in d: self.assertEqual(d[root],rebuild(rows,root))
        self.assertEqual(report,prepare_data(d)[0])
        self.assertEqual(report["suggestions"],3)
        self.assertEqual(report["unit_conflicts"],1)
    def test_sql_payload(self):
        report,rows,pairs=prepare_data(fixture())
        sql=sql_for(report,rows,pairs)
        self.assertNotIn("Pessoa Teste",sql)
        decoded=[json.loads(base64.b64decode(x),parse_float=Decimal) for x in re.findall(r"decode\('([A-Za-z0-9+/=]+)'",sql)]
        self.assertEqual(decoded[1],rows)
        self.assertEqual(decoded[2],pairs)
        self.assertIn("Payload mismatch",sql)
        self.assertIn("ON CONFLICT DO NOTHING",sql)
        self.assertTrue(sql.endswith("COMMIT;\n"))
    def test_ambiguous_never_auto_link(self):
        d=fixture(); d["calendario_eventos"]["2027"]["eventos"]["c2"]=dict(d["calendario_eventos"]["2027"]["eventos"]["c1"],id="c2")
        report,_,pairs=prepare_data(d)
        self.assertGreater(report["ambiguous"],0)
        self.assertTrue(all("decision" not in pair for pair in pairs))
    def test_no_date_no_link(self):
        d=fixture(); d["clientes_cadastro"]["p1"]["dataEvento"]=""
        self.assertEqual(prepare_data(d)[0]["suggestions"],1)
    def test_wrong_id_rejected(self):
        with self.assertRaises(ValueError): rows_for({"eventos":{"a":{"id":"b"}}},"eventos_premium")
    def test_missing_root_refused(self):
        with self.assertRaises(ValueError): prepare_data({"eventos_premium":{}})
    def test_duplicate_key_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"x"; p.write_text('{"a":1,"a":2}')
            with self.assertRaises(ValueError): read_json(p)
    def test_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"private.sql"; safe_create(p,"x")
            with self.assertRaises(FileExistsError): safe_create(p,"y")
            self.assertEqual(p.read_text(),"x")

if __name__=="__main__": unittest.main()

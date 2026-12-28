import base64
import json
import re
import tempfile
import unittest
from pathlib import Path
from decimal import Decimal
from prepare import prepare, sql_for, read_json, records, safe_create

class MigrationTests(unittest.TestCase):
    def test_records_preserved_and_repeatable(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)
            e={"eventos":{"fake_1":{"cliente":"Fictício ' SQL","valorTotal":123.45,"historico":[{"status":"Lead"}]},"fake_2":{"valorTotal":0,"status":"Fechado"}},"config":{"meta":100}}
            c={"fake_calendar":{"eventoId":"fake_1"}}
            for name,data in (("e",e),("c",c)): (p/name).write_text(json.dumps(data),encoding="utf8")
            sources={"eventos_premium":p/"e","calendario_eventos":p/"c"}
            report,rows=prepare(sources)
            self.assertEqual(report["counts"],{"eventos_premium":3,"calendario_eventos":1})
            self.assertEqual(report,prepare(sources)[0])
            self.assertEqual(rows[1]["payload"]["valorTotal"],Decimal("123.45"))
            self.assertEqual(rows[1]["payload"]["cliente"],e["eventos"]["fake_1"]["cliente"])
            self.assertEqual(rows[2]["payload"]["valorTotal"],0)
            self.assertNotIn("Fictício",json.dumps(report))
            sql=sql_for(report,rows)
            self.assertNotIn("Fictício",sql)
            decoded=[json.loads(base64.b64decode(x),parse_float=Decimal) for x in re.findall(r"decode\('([A-Za-z0-9+/=]+)'",sql)]
            self.assertEqual(decoded[1],rows)
            self.assertIn("ON CONFLICT DO NOTHING",sql)
            self.assertIn("Import count mismatch",sql)
            self.assertTrue(sql.endswith("COMMIT;\n"))
    def test_reject_duplicate_json(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"x"; p.write_text('{"a":1,"a":2}')
            with self.assertRaises(ValueError): read_json(p)
    def test_missing_root_refused(self):
        with self.assertRaises(ValueError): records({"wrong":{}}, "eventos_premium")
    def test_sparse_array_indices(self):
        self.assertEqual(records([None,{"x":1},None,0],"calendario_eventos"),[("1",{"x":1}),("3",0)])
    def test_no_overwrite(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"private.sql"; safe_create(p,"x")
            with self.assertRaises(FileExistsError): safe_create(p,"y")
            self.assertEqual(p.read_text(),"x")

if __name__=="__main__": unittest.main()

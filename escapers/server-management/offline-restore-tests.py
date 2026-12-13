import importlib.util
from pathlib import Path
import sqlite3
import tempfile
import unittest
spec=importlib.util.spec_from_file_location("offline_restore",Path(__file__).with_name("offline-restore.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
G="123456789012345678"
class RestoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.dir=Path(self.tmp.name)
        self.live=self.dir/"escapers.sqlite"
        self.backup=self.dir/"backup.sqlite"
        self.create(self.live,G,"old")
        self.create(self.backup,G,"new")
    def tearDown(self): self.tmp.cleanup()
    def create(self,p,g,value):
        with sqlite3.connect(p) as d:
            d.execute("CREATE TABLE events(guild TEXT,value TEXT)")
            d.execute("CREATE TABLE sources(guild TEXT)")
            d.execute("INSERT INTO events VALUES(?,?)",(g,value))
    def get(self,p):
        with sqlite3.connect(p) as d: return d.execute("SELECT value FROM events").fetchone()[0]
    def call(self,**kw):
        return m.restore(self.live,self.backup,G,"example.service",**kw)
    def test_dry_run_no_write(self):
        self.assertIn("Dry run",self.call())
        self.assertEqual(self.get(self.live),"old")
    def test_apply_and_preserve_previous(self):
        checks=[]
        self.call(apply=True,confirm="RESTORE",service_check=lambda s:checks.append(s))
        self.assertEqual(self.get(self.live),"new")
        self.assertEqual(len(checks),2)
        old=list(self.dir.glob("escapers-pre-restore-*.sqlite"))
        self.assertEqual(len(old),1)
        self.assertEqual(self.get(old[0]),"old")
    def test_service_refusal(self):
        def refuse(s): raise ValueError("active")
        with self.assertRaises(ValueError): self.call(apply=True,confirm="RESTORE",service_check=refuse)
        self.assertEqual(self.get(self.live),"old")
    def test_confirmation_required(self):
        with self.assertRaises(ValueError): self.call(apply=True)
        self.assertEqual(self.get(self.live),"old")
    def test_foreign_guild(self):
        self.backup.unlink()
        self.create(self.backup,"987654321098765432","other")
        with self.assertRaises(ValueError): self.call()
    def test_sidecars_refused(self):
        Path(str(self.live)+"-wal").touch()
        with self.assertRaises(ValueError): self.call()
    def test_corrupt_backup(self):
        self.backup.write_bytes(b"not a database")
        with self.assertRaises(sqlite3.Error): self.call()
if __name__=="__main__": unittest.main()

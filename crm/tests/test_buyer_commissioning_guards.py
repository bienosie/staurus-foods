import os
from pathlib import Path
import subprocess
import unittest

ROOT=Path(__file__).resolve().parents[2]
class BuyerCommissioningGuards(unittest.TestCase):
    def test_wrong_target_and_missing_explicit_commissioning_stop_before_connection(self):
        valid={'GITHUB_REPOSITORY':'bienosie/staurus-foods','GITHUB_REF':'refs/heads/feature/phase-2-buyer-crm','FOODS_REPOSITORY_PUBLIC':'true','GITHUB_RUN_ID':'123','GITHUB_SHA':'a'*40,'FOODS_BACKUP_DATABASE_PASSWORD':'TEST_ONLY_NOT_A_PASSWORD','FOODS_BUYER_COMMISSION':'true'}
        for key,value in [('GITHUB_REPOSITORY','other/repo'),('GITHUB_REF','refs/heads/main'),('FOODS_REPOSITORY_PUBLIC','false'),('GITHUB_RUN_ID','bad'),('GITHUB_SHA','bad'),('FOODS_BUYER_COMMISSION','false')]:
            with self.subTest(key=key):
                result=subprocess.run(['node','crm/scripts/commission-buyers.mjs'],cwd=ROOT,env={**os.environ,**valid,key:value},capture_output=True,text=True,timeout=10)
                self.assertNotEqual(result.returncode,0)
                self.assertIn('ERR_ASSERTION',result.stderr)
                self.assertNotIn(valid['FOODS_BACKUP_DATABASE_PASSWORD'],result.stdout+result.stderr)
                self.assertEqual(result.stdout,'')

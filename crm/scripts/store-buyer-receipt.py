"""Store aggregate commissioning evidence privately beside the reviewed release."""
import importlib.util
import json
import os
from pathlib import Path
import re

spec=importlib.util.spec_from_file_location('receipt',Path(__file__).with_name('buyer-hosted-receipt.py'))
receipt=importlib.util.module_from_spec(spec);spec.loader.exec_module(receipt)

def run(env):
    receipt.identity(env)
    release_sha=env.get('FOODS_PAUSED_BUYER_SHA','')
    if not re.fullmatch(r'[0-9a-f]{40}',release_sha):raise ValueError('Reviewed release required')
    result=json.loads(Path(env['FOODS_HOSTED_RECEIPT_PATH']+'.verified').read_text())
    if result.get('source_commit')!=env['GITHUB_SHA'] or result.get('run_id')!=env['GITHUB_RUN_ID'] or result.get('project_ref')!='fpseihhfrkhpbmpahqgm':raise ValueError('Receipt identity differs')
    for field in ['hosted_receipt','exact_retry_same_receipt','changed_replay_denied','temporary_files_removed','database_receipt_verified','one_application_after_retry','synthetic_application_closed','commercial_records_unchanged','owner_admin_preserved']:
        if result.get(field) is not True:raise ValueError('Incomplete hosted receipt')
    def operation(sftp):
        release=receipt.release;base=receipt.base;route=receipt.route
        route.inspect(sftp);release.disabled(sftp);release.supplier_snapshot(sftp)
        folder=route.HOME+'/private-auth/foods-buyer-releases/'+release_sha;base.directory(sftp,folder,0o700)
        prior=json.loads(base.read(sftp,folder+'/receipt.json'))
        if prior.get('status')!='released-paused' or prior.get('source_commit')!=release_sha:raise ValueError('Reviewed release differs')
        for name,data in release.bundle().items():
            if prior['files'][name]['new_sha256']!=base.digest(data) or base.read(sftp,route.HOME+'/public_html/'+name)!=data:raise ValueError('Source or public files changed')
        base.write_new(sftp,folder+'/hosted-'+env['GITHUB_RUN_ID']+'.json',(json.dumps(result,indent=2)+'\n').encode(),0o600)
        return {'hosted_evidence_saved':True,'reviewed_release':release_sha,'run_id':env['GITHUB_RUN_ID'],'buyer_intake_enabled':False}
    print(json.dumps(receipt.route.connection.main(operation)))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Buyer evidence storage stopped: '+type(error).__name__)

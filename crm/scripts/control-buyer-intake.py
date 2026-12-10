"""Open a tested buyer release, rehearse its pause switch, or pause independently."""
import importlib.util
import json
import os
from pathlib import Path
import re

def module(name, filename):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(filename))
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
release=module('buyer_release','release-buyer-paused.py')
private=module('supplier_control','control-supplier-intake.py')
base=release.base;route=release.route

def identity(env):
    release.identity({**env,'FOODS_PAUSED_BUYER_RELEASE':'true'})
    if env.get('FOODS_BUYER_ACTION') not in ['open','pause']:raise ValueError('Explicit buyer action required')
    if env['FOODS_BUYER_ACTION']=='open':
        if env.get('FOODS_BUYER_ACTIVATION_AUTHORISED')!='true':raise ValueError('Buyer activation authorisation required')
        for key in ['FOODS_PAUSED_BUYER_SHA','FOODS_HOSTED_BUYER_SHA']:
            if not re.fullmatch(r'[0-9a-f]{40}',env.get(key,'')):raise ValueError('Reviewed source required')
        if not re.fullmatch(r'\d+',env.get('FOODS_HOSTED_BUYER_RUN','')):raise ValueError('Hosted evidence run required')

def verify_public(active,page):
    if base.http('https://staurusfoods.com/enquire.html')!=(200,page):raise ValueError('Buyer page differs')
    status,raw=base.http('https://staurusfoods.com/api/enquiry.php',post=True)
    message='Please complete every required field.' if active else 'Buyer submissions are temporarily paused. If an earlier enquiry is unconfirmed, keep its reference and contact info@staurusfoods.com.'
    if status!=(400 if active else 503) or json.loads(raw)!=dict(success=False,message=message):raise ValueError('Buyer intake state not confirmed')

def active_page():
    html=(release.ROOT/'site/enquire.html').read_bytes()
    old=b'src="assets/main.js"'
    if html.count(old)!=1:raise ValueError('Buyer script boundary changed')
    version=base.digest((release.ROOT/'site/assets/main.js').read_bytes())[:12]
    return html.replace(old,('src="assets/main.js?v='+version+'"').encode())

def control(sftp,env):
    identity(env);route.inspect(sftp)
    path=route.HOME+'/private-auth/foods-buyer-live/config.json';raw,config=release.config(sftp)
    public=route.HOME+'/public_html';page=public+'/enquire.html'
    paused=release.bundle();active=active_page()
    states={value:(json.dumps(dict(config,enabled=value),sort_keys=True)+'\n').encode() for value in [False,True]}
    def set_flag(value):
        current=base.read(sftp,path)
        if current not in [raw,*states.values()]:raise ValueError('Buyer configuration changed independently')
        private.private_replace(sftp,path,states[value],current,env['GITHUB_RUN_ID'])
    def pause():
        # The private switch must work even if the page or a release receipt drifts.
        set_flag(False)
        current=base.read(sftp,page,True)
        if current not in [active,paused['enquire.html']]:raise ValueError('Buyer paused; changed page needs review')
        if current!=paused['enquire.html']:base.replace(sftp,page,paused['enquire.html'],current,env['GITHUB_RUN_ID'])
        verify_public(False,paused['enquire.html'])
    opening=env['FOODS_BUYER_ACTION']=='open'
    if not opening:
        pause()
        return dict(action='pause',source_commit=env['GITHUB_SHA'],run_id=env['GITHUB_RUN_ID'],buyer_intake_enabled=False,public_pause_verified=True,valid_submissions_by_control=0)
    if config['enabled']:raise ValueError('Buyer already open; reconcile before repeating')
    supplier_before=release.supplier_snapshot(sftp)
    folder=route.HOME+'/private-auth/foods-buyer-releases/'+env['FOODS_PAUSED_BUYER_SHA'];base.directory(sftp,folder,0o700)
    receipt=json.loads(base.read(sftp,folder+'/receipt.json'))
    if receipt.get('source_commit')!=env['FOODS_PAUSED_BUYER_SHA'] or receipt.get('status')!='released-paused' or receipt.get('rollback_to_original_verified') is not True or set(receipt['files'])!=set(release.FILES):raise ValueError('Reviewed release receipt differs')
    for name,data in paused.items():
        if receipt['files'][name]['new_sha256']!=base.digest(data) or base.read(sftp,public+'/'+name)!=data:raise ValueError('Reviewed public files changed')
    hosted=json.loads(base.read(sftp,folder+'/hosted-'+env['FOODS_HOSTED_BUYER_RUN']+'.json'))
    if hosted.get('source_commit')!=env['FOODS_HOSTED_BUYER_SHA'] or hosted.get('run_id')!=env['FOODS_HOSTED_BUYER_RUN'] or hosted.get('project_ref')!='fpseihhfrkhpbmpahqgm':raise ValueError('Hosted evidence identity differs')
    for key in ['hosted_receipt','exact_retry_same_receipt','changed_replay_denied','temporary_files_removed','database_receipt_verified','one_application_after_retry','synthetic_application_closed','commercial_records_unchanged','owner_admin_preserved']:
        if hosted.get(key) is not True:raise ValueError('Incomplete hosted evidence')
    audit=folder+'/open-'+env['GITHUB_RUN_ID']+'.json'
    if base.read(sftp,audit,True) is not None:raise ValueError('Existing activation needs reconciliation')
    def open_form():
        set_flag(True)
        base.replace(sftp,page,active,paused['enquire.html'],env['GITHUB_RUN_ID'])
        verify_public(True,active)
    try:
        open_form();pause();open_form()
        if release.supplier_snapshot(sftp)!=supplier_before:raise ValueError('Supplier state changed independently')
        if release.config(sftp)[1]['enabled'] is not True:raise ValueError('Buyer flag changed independently')
        result=dict(action='open',source_commit=env['GITHUB_SHA'],run_id=env['GITHUB_RUN_ID'],reviewed_release=env['FOODS_PAUSED_BUYER_SHA'],
            hosted_evidence_run=env['FOODS_HOSTED_BUYER_RUN'],buyer_intake_enabled=True,public_form_verified=True,live_pause_and_reopen_verified=True,
            invalid_posts_rejected=True,valid_submissions_by_control=0,supplier_files_and_configuration_unchanged=True,
            payment_process='manual',incremental_service_cost_usd=0)
        base.write_new(sftp,audit,(json.dumps(result,indent=2)+'\n').encode(),0o600)
        return result
    except BaseException:
        pause();raise

def run(env):
    identity(env)
    print(json.dumps(route.connection.main(lambda sftp:control(sftp,env))))

if __name__=='__main__':
    try:run(os.environ)
    except Exception as error:raise SystemExit('Buyer intake control stopped: '+type(error).__name__)

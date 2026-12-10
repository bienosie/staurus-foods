"""Enable, observe and close one fixed normal-browser walkthrough after guard access is confirmed."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys
import time

spec=importlib.util.spec_from_file_location('owner_guard',Path(__file__).with_name('prepare-owner-browser-guard.py'))
guard=importlib.util.module_from_spec(spec);spec.loader.exec_module(guard)
receipt=guard.receipt

def tracked_wrapper(body,private,expires):
    original=receipt.wrapper(body,private,expires,True).decode()
    tracking='''ob_start(function($output) use ($browserId) {
 $result=json_decode($output,true);
 if(http_response_code()===200 && is_array($result) && ($result['success']??false)===true && ($result['reference']??null)===$browserId){
  $file=@fopen('PRIVATE_PATH/browser-result.json','x');
  if($file){chmod('PRIVATE_PATH/browser-result.json',0600);fwrite($file,json_encode(['request_id'=>$browserId,'status'=>200]));fflush($file);fclose($file);}
 }
 return $output;
});
'''.replace('PRIVATE_PATH',private)
    needle="require __DIR__.'/handler.php';"
    if original.count(needle)!=1:raise ValueError('Handler boundary changed')
    return original.replace(needle,tracking+needle).encode()

def run(env,mode):
    receipt.identity(env)
    prepare=env.get('FOODS_OWNER_PREPARE_RUN','')
    if not re.fullmatch(r'\d+',prepare) or env.get('FOODS_OWNER_BROWSER_CONFIRMED')!='true':raise ValueError('Observed owner browser access is required')
    if mode not in ['--enable','--wait','--cleanup']:raise ValueError('Unknown walkthrough action')
    name='supplier-receipt-'+prepare+'-1'
    public=receipt.route.HOME+'/public_html/'+name
    private=receipt.route.HOME+'/private-auth/'+name
    apache=receipt.route.APACHE+'/private-auth/'+name
    body=receipt.fixture(name);body.update(utm_medium='',utm_content='',utm_term='')
    def operation(sftp):
        receipt.route.inspect(sftp)
        if mode=='--enable':
            if not stat.S_ISDIR(sftp.lstat(public).st_mode) or sftp.normalize(public)!=public:raise ValueError('Prepared guard directory changed')
            if set(sftp.listdir(public))!={'.htaccess','guard.txt'}:raise ValueError('Prepared guard files changed')
            for filename,expected in [('.htaccess',guard.access_file()),('guard.txt',guard.GUARD)]:
                if not stat.S_ISREG(sftp.lstat(public+'/'+filename).st_mode):raise ValueError('Unsafe guard file')
                with sftp.open(public+'/'+filename,'rb') as f:
                    if f.read(20000)!=expected:raise ValueError('Guard bytes changed')
            try:sftp.lstat(private)
            except FileNotFoundError:pass
            else:raise ValueError('Private test directory already exists')
            sftp.mkdir(private,0o700);sftp.chmod(private,0o700)
            def put(path,data,permissions):
                with sftp.open(path,'wx') as f:sftp.chmod(path,permissions);f.write(data)
                with sftp.open(path,'rb') as f:
                    if hashlib.sha256(f.read()).digest()!=hashlib.sha256(data).digest():raise ValueError('Uploaded bytes differ')
            expires=int(time.time())+600
            put(private+'/config.php',receipt.private_config(env.get('FOODS_SUPPLIER_SERVER_KEY','')),0o600)
            put(public+'/handler.php',(receipt.ROOT/'site/api/supplier.php').read_bytes(),0o644)
            put(public+'/relay.php',tracked_wrapper(body,apache,expires),0o644)
            html=(receipt.ROOT/'site/supply.html').read_text().replace('assets/supplier-registration.','supplier-registration.').replace('action="api/supplier.php"','action="relay.php"')
            for filename,data in [('supply.html',html.encode()),('supplier-registration.js',(receipt.ROOT/'site/assets/supplier-registration.js').read_bytes()),('supplier-registration.css',(receipt.ROOT/'site/assets/supplier-registration.css').read_bytes()),('supplier-privacy.html',(receipt.ROOT/'site/supplier-privacy.html').read_bytes())]:put(public+'/'+filename,data,0o644)
            return {'form_url':'https://staurusfoods.com/'+name+'/supply.html?utm_source=hosted-relay-commissioning&utm_campaign='+name,'expires_unix':expires,'synthetic_company':body['company'],'public_intake_enabled':False}
        if mode=='--wait':
            if not stat.S_ISDIR(sftp.lstat(private).st_mode) or sftp.normalize(private)!=private:raise ValueError('Unsafe result directory')
            for _ in range(36):
                try:attrs=sftp.lstat(private+'/browser-result.json')
                except FileNotFoundError:time.sleep(10);continue
                if not stat.S_ISREG(attrs.st_mode) or attrs.st_size>1000 or stat.S_IMODE(attrs.st_mode)!=0o600:raise ValueError('Unsafe browser result')
                with sftp.open(private+'/browser-result.json','rb') as f:result=json.loads(f.read(1001))
                if result.get('status')!=200 or not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}',result.get('request_id','')):raise ValueError('Invalid browser receipt')
                result.update(project_ref=receipt.PROJECT,source_commit=env['GITHUB_SHA'],run_id=env['GITHUB_RUN_ID'],prepare_run=prepare,
                    test_company=body['company'],campaign=name,server_confirmed_receipt=True,owner_browser_observation_recorded_separately=True,
                    temporary_public_and_private_files_removed=False,public_intake_enabled=False,mail_sent=False,payment_automation=False)
                with open(env['FOODS_HOSTED_RECEIPT_PATH'],'x',opener=lambda p,f:os.open(p,f,0o600)) as f:json.dump(result,f)
                return result
            raise ValueError('Browser receipt not confirmed; reconcile before retrying')
        receipt.cleanup(sftp,public,private)
        target=Path(env['FOODS_HOSTED_RECEIPT_PATH'])
        if target.exists():
            data=json.loads(target.read_text())
            if data.get('run_id')!=env['GITHUB_RUN_ID'] or data.get('source_commit')!=env['GITHUB_SHA']:raise ValueError('Runner receipt mismatch')
            data['temporary_public_and_private_files_removed']=True
            target.write_text(json.dumps(data))
        return {'temporary_public_and_private_files_removed':True,'existing_authentication_file_unchanged':True}
    print(json.dumps(receipt.route.connection.main(operation)),flush=True)

if __name__=='__main__':
    try:run(os.environ,sys.argv[1])
    except Exception as error:raise SystemExit('Owner browser walkthrough stopped: '+type(error).__name__)

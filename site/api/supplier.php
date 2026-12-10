<?php
declare(strict_types=1);
// Disabled until the supplier journey, privacy notice and recovery are commissioned.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function sf_supplier_reply(int $status, string $message, ?string $reference=null): never {
    http_response_code($status);
    echo json_encode(['success'=>$status===200,'message'=>$message,'reference'=>$reference]);
    exit;
}
function sf_supplier_private_config(): bool {
    // Fixed sibling of the web root. No request-supplied path and no executable secrets file.
    $parent=dirname(__DIR__,2).'/private-auth';
    $dir=$parent.'/foods-supplier-live';
    if (!file_exists($dir) && !is_link($dir)) return true; // Existing environment-only installations/tests.
    $file=$dir.'/config.json'; $rate=$dir.'/rate';
    foreach ([$parent,$dir,$rate] as $path)
        if (is_link($path) || !is_dir($path)) return false;
    if (is_link($file) || !is_file($file) || !is_readable($file)) return false;
    if ((fileperms($dir)&0777)!==0700 || (fileperms($rate)&0777)!==0700 || (fileperms($file)&0777)!==0600) return false;
    $raw=file_get_contents($file,false,null,0,4097);
    if ($raw===false || strlen($raw)>4096) return false;
    $config=json_decode($raw,true);
    $keys=['schema_version','enabled','project_ref','server_key'];
    if (!is_array($config) || array_diff(array_keys($config),$keys) || array_diff($keys,array_keys($config))
        || $config['schema_version']!==1 || !is_bool($config['enabled'])
        || $config['project_ref']!=='fpseihhfrkhpbmpahqgm' || !is_string($config['server_key'])
        || !preg_match('/^sb_secret_[A-Za-z0-9_-]{20,200}$/D',$config['server_key'])) return false;
    putenv('SF_SUPPLIER_INTAKE_ENABLED='.($config['enabled']?'true':'false'));
    putenv('SF_CRM_URL=https://fpseihhfrkhpbmpahqgm.supabase.co');
    putenv('SF_CRM_SECRET_KEY='.$config['server_key']);
    putenv('SF_SUPPLIER_RATE_DIR='.$rate);
    return true;
}
if (($_SERVER['REQUEST_METHOD'] ?? '')!=='POST') { header('Allow: POST'); sf_supplier_reply(405,'Please use the supplier application form.'); }
if (!sf_supplier_private_config()) sf_supplier_reply(503,'Registration is temporarily unavailable.');
if (getenv('SF_SUPPLIER_INTAKE_ENABLED')!=='true') sf_supplier_reply(503,'Supplier registration is not open yet. Please contact info@staurusfoods.com.');
if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0)>12000) sf_supplier_reply(413,'Application is too large.');
if (($_SERVER['CONTENT_TYPE'] ?? '')!=='application/x-www-form-urlencoded') sf_supplier_reply(415,'Unsupported submission type.');
if (!in_array($_SERVER['HTTP_ORIGIN'] ?? '',['https://staurusfoods.com','https://www.staurusfoods.com'],true)) sf_supplier_reply(403,'Please use the Staurus Foods website.');
foreach ($_POST as $value) if (!is_string($value)) sf_supplier_reply(400,'Invalid application details.');
if (($_POST['website'] ?? '')!=='') sf_supplier_reply(400,'Please review the application and try again.');
$request=$_POST['request_id'] ?? '';
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iD',$request)) sf_supplier_reply(400,'Please reload the form before submitting.');
$payload=[];
foreach (['company','country','contact_name','contact_role','email','telephone','supplier_type','sourcing_locations','commodity','quantity','availability','contact_permission'] as $key) {
    $v=trim($_POST[$key] ?? '');
    if (strlen($v)>1500 || preg_match('/[\x00-\x1f\x7f]/',$v)) sf_supplier_reply(400,'A field is too long or contains invalid characters.');
    $payload[$key]=$v;
}
$payload['email']=strtolower($payload['email']);
$payload['telephone']=preg_replace('/[ ()-]/','',$payload['telephone']);
$payload['source']='supplier-website';
$payload['privacy_version']='2026-12-09';
$utm=[];
foreach (['utm_source','utm_medium','utm_campaign','utm_content','utm_term'] as $key) {
    $v=trim($_POST[$key] ?? '');
    if (strlen($v)>450 || preg_match('/[\x00-\x1f\x7f]/',$v)) sf_supplier_reply(400,'Invalid campaign reference.');
    if ($v!=='') $utm[$key]=$v;
}
$payload['utm']=(object)$utm;
foreach (['company','country','contact_name','contact_role','supplier_type','sourcing_locations','commodity','quantity','availability'] as $key)
    if ($payload[$key]==='') sf_supplier_reply(400,'Please complete the required fields.');
if ($payload['contact_permission']!=='application_follow_up') sf_supplier_reply(400,'Please agree to follow-up about this application.');
if (($payload['email']==='' && $payload['telephone']==='') || ($payload['email']!=='' && !filter_var($payload['email'],FILTER_VALIDATE_EMAIL)) || ($payload['telephone']!=='' && !preg_match('/^\+[1-9][0-9]{7,14}$/D',$payload['telephone'])))
    sf_supplier_reply(400,'Enter an email or telephone with country code, for example +2348070710922.');
if (!in_array($payload['supplier_type'],['producer','aggregator','processor','exporter','other'],true) || !in_array($payload['commodity'],['Dried hibiscus flowers','Sesame seeds','Soya beans','Raw cashew nuts','Cocoa beans','Shea butter','Other dry agricultural commodity'],true)) sf_supplier_reply(400,'Please select a valid supplier type and commodity.');
$url=(string)getenv('SF_CRM_URL'); $secret=(string)getenv('SF_CRM_SECRET_KEY');
if ($url!=='https://fpseihhfrkhpbmpahqgm.supabase.co' || $secret==='' || !function_exists('curl_init')) sf_supplier_reply(503,'Registration is temporarily unavailable. Please keep your details and try again.');
// One bounded private file. IPs are keyed hashes, not request bodies. No forwarded-IP trust.
// The global ceiling bounds disk, database and request expenditure on shared hosting.
$dir=(string)getenv('SF_SUPPLIER_RATE_DIR');
if ($dir==='' || !is_dir($dir) || !is_writable($dir) || is_link($dir)) sf_supplier_reply(503,'Registration is temporarily unavailable.');
$real=realpath($dir); $web=realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__);
if ($real===false || $web===false || $real===$web || str_starts_with($real,$web.DIRECTORY_SEPARATOR)) sf_supplier_reply(503,'Registration is temporarily unavailable.');
$fp=@fopen($real.'/supplier-rate.json','c+');
if (!$fp || !flock($fp,LOCK_EX)) sf_supplier_reply(503,'Registration is temporarily unavailable.');
try {
    @chmod($real.'/supplier-rate.json',0600);
    $raw=stream_get_contents($fp,100000);
    $history=$raw===''?[]:json_decode($raw,true);
    if (!is_array($history)) sf_supplier_reply(503,'Registration is temporarily unavailable.');
    $now=time(); $history=array_values(array_filter($history,fn($v)=>is_array($v) && is_int($v['at']??null) && $v['at']>$now-86400));
    $ip=hash_hmac('sha256',(string)($_SERVER['REMOTE_ADDR'] ?? 'unknown'),$secret);
    $recent=array_filter($history,fn($v)=>($v['ip']??'')===$ip && $v['at']>$now-3600);
    if (count($history)>=100 || count($recent)>=8) sf_supplier_reply(429,'Registration is busy. Please retry later using the same details.');
    $history[]=['ip'=>$ip,'at'=>$now];
    $encoded=json_encode($history); rewind($fp);
    if (!ftruncate($fp,0) || fwrite($fp,$encoded)!==strlen($encoded) || !fflush($fp)) sf_supplier_reply(503,'Registration is temporarily unavailable.');
} finally { flock($fp,LOCK_UN); fclose($fp); }
$body=json_encode(['p_request_id'=>$request,'p_payload'=>$payload]);
if ($body===false) sf_supplier_reply(400,'Invalid text encoding.');
$ch=curl_init($url.'/rest/v1/rpc/sf_submit_supplier_application');
$headers=['Content-Type: application/json','apikey: '.$secret];
if (!str_starts_with($secret,'sb_secret_')) $headers[]='Authorization: Bearer '.$secret;
curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>$headers,CURLOPT_RETURNTRANSFER=>true,CURLOPT_CONNECTTIMEOUT=>3,CURLOPT_TIMEOUT=>10,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS]);
$response=curl_exec($ch); $status=curl_getinfo($ch,CURLINFO_RESPONSE_CODE); curl_close($ch);
$result=is_string($response)?json_decode($response,true):null;
if ($status===200 && $result===$request) sf_supplier_reply(200,'Your application is recorded for review. Registration is not approval, an order or a promise to buy.',$request);
if ($status===400 && is_array($result) && in_array($result['code']??'',['22023','23514','23502'],true)) sf_supplier_reply(400,'Please check your application fields and try again.');
if ($status===409) sf_supplier_reply(409,'These submission details have changed. Contact info@staurusfoods.com with your reference before starting another application.',$request);
// A timeout may follow a committed insert. Never claim failure or send a fallback email.
sf_supplier_reply(503,'We cannot confirm receipt yet. Retry the same details and reference to avoid a duplicate.',$request);

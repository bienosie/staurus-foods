<?php
declare(strict_types=1);
// Private buyer settings are independent of the enabled supplier route.
function sf_buyer_config(): array {
    $parent=dirname(__DIR__,2).'/private-auth';
    $dir=$parent.'/foods-buyer-live';
    $unavailable=['mode'=>'unavailable'];
    if (!file_exists($dir) && !is_link($dir)) {
        // Preserve the existing email-only release until the private buyer setup exists.
        if (getenv('SF_CRM_ENABLED')!=='true') return ['mode'=>'email_only'];
        return ['mode'=>'capture','url'=>(string)getenv('SF_CRM_URL'),
            'secret'=>(string)getenv('SF_CRM_SECRET_KEY'),'rate_dir'=>(string)getenv('SF_BUYER_RATE_DIR')];
    }
    $file=$dir.'/config.json'; $rate=$dir.'/rate';
    foreach ([$parent,$dir,$rate] as $path)
        if (is_link($path) || !is_dir($path)) return $unavailable;
    if (is_link($file) || !is_file($file) || !is_readable($file)) return $unavailable;
    if ((fileperms($dir)&0777)!==0700 || (fileperms($rate)&0777)!==0700 || (fileperms($file)&0777)!==0600) return $unavailable;
    $raw=file_get_contents($file,false,null,0,4097);
    if ($raw===false || strlen($raw)>4096) return $unavailable;
    $config=json_decode($raw,true); $keys=['schema_version','enabled','project_ref','server_key'];
    if (!is_array($config) || array_diff(array_keys($config),$keys) || array_diff($keys,array_keys($config))
        || $config['schema_version']!==1 || !is_bool($config['enabled'])
        || $config['project_ref']!=='fpseihhfrkhpbmpahqgm' || !is_string($config['server_key'])
        || !preg_match('/^sb_secret_[A-Za-z0-9_-]{20,200}$/D',$config['server_key'])) return $unavailable;
    return ['mode'=>$config['enabled']?'capture':'paused','url'=>'https://fpseihhfrkhpbmpahqgm.supabase.co',
        'secret'=>$config['server_key'],'rate_dir'=>$rate];
}

// One bounded file, keyed IP hashes only, with independent buyer ceilings.
// Return 200 to proceed, 429 when full, or 503 on unsafe/unavailable storage.
function sf_buyer_rate_limit(array $config): int {
    $dir=$config['rate_dir']??''; $secret=$config['secret']??'';
    if ($dir==='' || $secret==='' || !is_dir($dir) || !is_writable($dir) || is_link($dir) || (fileperms($dir)&0777)!==0700) return 503;
    $real=realpath($dir); $web=realpath($_SERVER['DOCUMENT_ROOT']??dirname(__DIR__));
    if ($real===false || $web===false || $real===$web || str_starts_with($real,$web.DIRECTORY_SEPARATOR)) return 503;
    $path=$real.'/buyer-rate.json';
    if (is_link($path) || (file_exists($path) && (!is_file($path) || (fileperms($path)&0777)!==0600 || filesize($path)>32768))) return 503;
    $mask=umask(0077);
    try {$fp=@fopen($path,'c+');} finally {umask($mask);}
    if ($fp===false) return 503;
    try {
        if (!flock($fp,LOCK_EX)) return 503;
        $stat=fstat($fp);
        if (!$stat || $stat['size']>32768 || ($stat['mode']&0777)!==0600 || $stat['nlink']!==1) return 503;
        $raw=stream_get_contents($fp,32769);
        if ($raw===false || strlen($raw)>32768) return 503;
        // Associative decoding maps {} and [] to the same PHP value; reject objects first.
        if ($raw!=='' && !is_array(json_decode($raw))) return 503;
        $history=$raw===''?[]:json_decode($raw,true);
        if (!is_array($history) || !array_is_list($history) || count($history)>100) return 503;
        $now=time();
        foreach ($history as $item) {
            if (!is_array($item) || count($item)!==2 || !is_int($item['at']??null) || $item['at']<0 || $item['at']>$now+60
                || !is_string($item['ip']??null) || !preg_match('/^[0-9a-f]{64}$/D',$item['ip'])) return 503;
        }
        $history=array_values(array_filter($history,fn($v)=>$v['at']>$now-86400));
        $ip=hash_hmac('sha256','buyer|'.(string)($_SERVER['REMOTE_ADDR']??'unknown'),$secret);
        $recent=array_filter($history,fn($v)=>$v['ip']===$ip && $v['at']>$now-3600);
        if (count($history)>=100 || count($recent)>=8) return 429;
        $history[]=['ip'=>$ip,'at'=>$now];$encoded=json_encode($history);
        if ($encoded===false || !rewind($fp) || !ftruncate($fp,0) || fwrite($fp,$encoded)!==strlen($encoded) || !fflush($fp)) return 503;
        return 200;
    } finally {flock($fp,LOCK_UN);fclose($fp);}
}

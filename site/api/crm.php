<?php
declare(strict_types=1);
/** Optional Phase 2 adapter. Disabled unless explicitly commissioned server-side. */
function sf_crm_submit(array $values, array $post, array $config): array {
    if ($config['mode'] === 'email_only') return ['state'=>'disabled'];
    if ($config['mode'] !== 'capture') return ['state'=>'unavailable'];
    $requestId = is_string($post['request_id'] ?? null) ? strtolower($post['request_id']) : '';
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D', $requestId)) {
        return ['state'=>'invalid'];
    }
    $unconfirmed = ['state'=>'unconfirmed', 'reference'=>$requestId];
    $url = $config['url'];
    $secret = $config['secret'];
    if ($url !== 'https://fpseihhfrkhpbmpahqgm.supabase.co' || $secret === '' || !function_exists('curl_init')) {
        error_log('Staurus Foods CRM configuration unavailable');
        return $unconfirmed;
    }
    $utm = [];
    foreach (['utm_source','utm_medium','utm_campaign','utm_content','utm_term'] as $key) {
        if (is_string($post[$key] ?? null)) $utm[$key] = mbSafeTruncate($post[$key]);
    }
    $payload = $values;
    $payload['privacy_confirmation'] = 'Accepted';
    $payload['source'] = 'buyer-website';
    $payload['privacy_version'] = '2026-12-10';
    $payload['utm'] = (object)$utm;
    $body = json_encode(['p_request_id'=>$requestId, 'p_payload'=>$payload]);
    if ($body === false) return ['state'=>'invalid'];
    $rate=sf_buyer_rate_limit($config);
    if ($rate!==200) return ['state'=>$rate===429?'limited':'unavailable','reference'=>$requestId];
    $ch = curl_init($url . '/rest/v1/rpc/sf_submit_buyer_application');
    $headers = ['Content-Type: application/json', 'apikey: ' . $secret];
    // Legacy service_role JWTs require Authorization; new secret API keys do not.
    if (!str_starts_with($secret, 'sb_secret_')) $headers[] = 'Authorization: Bearer ' . $secret;
    curl_setopt_array($ch, [CURLOPT_POST=>true, CURLOPT_POSTFIELDS=>$body,
        CURLOPT_HTTPHEADER=>$headers, CURLOPT_RETURNTRANSFER=>true,
        CURLOPT_CONNECTTIMEOUT=>2, CURLOPT_TIMEOUT=>5, CURLOPT_FOLLOWLOCATION=>false,
        CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS]);
    $response = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $id = is_string($response) ? json_decode($response, true) : null;
    if ($status === 200 && $id === $requestId) {
        return ['state'=>'recorded', 'reference'=>$requestId];
    }
    if ($status === 409 && is_array($id) && ($id['code'] ?? '') === 'PT409') {
        return ['state'=>'conflict', 'reference'=>$requestId];
    }
    // Never log payloads, credentials, response bodies or buyer email addresses.
    error_log('Staurus Foods CRM capture unconfirmed');
    return $unconfirmed;
}
function mbSafeTruncate(string $value): string {
    $value = preg_replace('/[\x00-\x1F\x7F]+/u',' ', $value) ?? '';
    // Keep valid UTF-8 without requiring mbstring on shared hosting.
    preg_match('/^.{0,150}/us', $value, $match);
    return $match[0] ?? '';
}

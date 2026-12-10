<?php
declare(strict_types=1);
/** Optional Phase 2 adapter. Disabled unless explicitly commissioned server-side. */
function sf_crm_submit(array $values, array $post): array {
    if (getenv('SF_CRM_ENABLED') !== 'true') return ['state'=>'disabled'];
    $requestId = is_string($post['request_id'] ?? null) ? strtolower($post['request_id']) : '';
    if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D', $requestId)) {
        return ['state'=>'invalid'];
    }
    $unconfirmed = ['state'=>'unconfirmed', 'reference'=>$requestId];
    $url = (string)getenv('SF_CRM_URL');
    $secret = (string)getenv('SF_CRM_SECRET_KEY');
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
    $payload['source'] = 'website';
    $payload['utm'] = (object)$utm;
    $body = json_encode(['p_request_id'=>$requestId, 'p_payload'=>$payload]);
    if ($body === false) return ['state'=>'invalid'];
    $ch = curl_init($url . '/rest/v1/rpc/sf_create_enquiry');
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
    if ($status === 200 && is_string($id) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D', $id)) {
        return ['state'=>'recorded', 'reference'=>$requestId, 'enquiry_id'=>$id];
    }
    if ($status === 400 && is_array($id) && ($id['code'] ?? '') === '22023'
        && ($id['message'] ?? '') === 'Request ID already used for different details') {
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

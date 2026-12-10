<?php
declare(strict_types=1);
/*
 * Staurus Foods buyer enquiry endpoint.
 * Email transport, with optional explicitly commissioned CRM capture.
 * SMTP relay/credentials can be introduced in CloudNext private configuration if
 * the hosting account cannot reliably deliver via PHP mail().
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply(int $status, string $message, ?string $reference = null): never {
    http_response_code($status);
    $body = ['success' => $status === 200, 'message' => $message];
    if ($reference !== null) $body['reference'] = $reference;
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    reply(405, 'This endpoint accepts enquiry submissions only.');
}
require_once __DIR__.'/buyer-config.php';
$buyerConfig=sf_buyer_config();
if (in_array($buyerConfig['mode'],['paused','unavailable'],true)) {
    reply(503, 'Buyer submissions are temporarily paused. If an earlier enquiry is unconfirmed, keep its reference and contact info@staurusfoods.com.');
}
if (isset($_SERVER['CONTENT_LENGTH']) && (int)$_SERVER['CONTENT_LENGTH'] > 12000) {
    reply(413, 'The enquiry is too large.');
}
if (!str_starts_with((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/x-www-form-urlencoded')) {
    reply(415, 'Unsupported submission type.');
}
$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$allowed = ['https://staurusfoods.com', 'https://www.staurusfoods.com'];
if ($origin !== '' && !in_array($origin, $allowed, true)) {
    reply(403, 'Please submit this form from the Staurus Foods website.');
}
if ($buyerConfig['mode']==='capture' && $origin==='') reply(403, 'Please submit this form from the Staurus Foods website.');
// Reject non-scalar inputs before casting, logging or contacting either transport.
foreach ($_POST as $value) {
    if (!is_string($value)) reply(400, 'Please submit a single value for each field.');
}
if ((string)($_POST['website'] ?? '') !== '') {
    reply(200, 'Thank you for your enquiry.');
}
if (isset($_POST['submitted_at']) && time() - (int)$_POST['submitted_at'] < 3) {
    reply(400, 'Please review the details and try again.');
}
$keys = ['name','company','email','destination','commodity','quantity','type','requirements'];
$values = [];
foreach ($keys as $key) {
    $v = trim((string)($_POST[$key] ?? ''));
    $v = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? '';
    if (strlen($v) > ($key === 'requirements' ? 6000 : 500)) {
        reply(400, 'A field exceeds its permitted length.');
    }
    $values[$key] = $v;
}
foreach (['name','company','email','destination','commodity','quantity','requirements'] as $key) {
    if ($values[$key] === '') {
        reply(400, 'Please complete every required field.');
    }
}
if (!filter_var($values['email'], FILTER_VALIDATE_EMAIL)) {
    reply(400, 'Please enter a valid business email.');
}
if ((string)($_POST['privacy_confirmation'] ?? '') !== 'Accepted') {
    reply(400, 'Please confirm you have read the privacy notice.');
}
$permittedProducts = ['Dried hibiscus flowers', 'Raw cashew nuts', 'Cocoa beans', 'Sesame seeds', 'Soya beans', 'Shea butter', 'Other dry agricultural commodity'];
if (!in_array($values['commodity'], $permittedProducts, true)) {
    reply(400, 'Please choose a valid commodity.');
}
if ($buyerConfig['mode'] === 'capture' && !in_array($values['type'], ['Product quotation','Sample request','Long-term sourcing discussion'], true)) {
    reply(400, 'Please choose a valid enquiry type.');
}

// Best-effort abuse throttling without collecting inquiry details in web-accessible storage.
// Requires private OS temporary directory with a writable filesystem.
if ($buyerConfig['mode']==='email_only') {
$ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
$bucket = hash('sha256', $ip . '|staurus-foods-form-v1');
$limitFile = sys_get_temp_dir() . '/sf-form-' . $bucket;
$fp = @fopen($limitFile, 'c+');
if ($fp === false) {
    reply(503, 'Enquiry service is temporarily unavailable. Please email info@staurusfoods.com.');
}
try {
    if (!flock($fp, LOCK_EX)) {
        reply(503, 'Enquiry service is temporarily unavailable.');
    }
    $history = json_decode(stream_get_contents($fp) ?: '[]', true);
    $history = is_array($history) ? array_filter($history, fn($t) => is_int($t) && $t > time()-3600) : [];
    if (count($history) >= 4) {
        reply(429, 'Too many requests. Please try again later or email us directly.');
    }
    $history[] = time();
    rewind($fp); ftruncate($fp, 0);
    fwrite($fp, json_encode(array_values($history))); fflush($fp);
} finally {
    flock($fp, LOCK_UN); fclose($fp);
}
}
$labels = ['name'=>'Name', 'company'=>'Company', 'email'=>'Email', 'destination'=>'Destination', 'commodity'=>'Commodity', 'quantity'=>'Quantity', 'type'=>'Enquiry type', 'requirements'=>'Requirements'];
require_once __DIR__ . '/crm.php';
$crm = sf_crm_submit($values, $_POST, $buyerConfig);
if (in_array($crm['state'], ['limited','unavailable'], true)) {
    reply($crm['state']==='limited'?429:503, 'Buyer submissions are temporarily unavailable. Keep your details and reference, and retry later or contact info@staurusfoods.com.', $crm['reference']??null);
}
if ($crm['state'] === 'invalid') {
    reply(400, 'Please reload the form and submit with JavaScript enabled, or email info@staurusfoods.com.');
}
if ($crm['state'] === 'conflict') {
    reply(409, 'This reference was already used for different details. Please contact info@staurusfoods.com with the reference so we can reconcile your enquiry.', $crm['reference']);
}
if ($crm['state'] === 'unconfirmed') {
    reply(503, 'Receipt is unconfirmed. Retry the same details, or contact info@staurusfoods.com quoting this reference before sending a new enquiry.', $crm['reference']);
}
$recorded = $crm['state'] === 'recorded';
$reference = $crm['reference'] ?? null;
$lines = ["New buyer enquiry received through staurusfoods.com", ""];
if ($reference !== null) $lines[] = 'Buyer review queue submission reference: ' . $reference;
foreach ($labels as $key=>$label) {
    $lines[] = $label . ': ' . $values[$key];
}
$lines[] = '';
$lines[] = 'This message was generated by the Staurus Foods enquiry form.';
$message = implode("\n", $lines);
$subject = 'Staurus Foods buyer enquiry: ' . $values['commodity'];
$headers = ['From: Staurus Foods Website <info@staurusfoods.com>', 'Reply-To: ' . $values['email'], 'Content-Type: text/plain; charset=UTF-8', 'X-Auto-Response-Suppress: All'];
$accepted = @mail('info@staurusfoods.com', $subject, $message, implode("\r\n", $headers));
if (!$accepted) {
    error_log('Staurus Foods enquiry transport rejected message');
    if ($recorded) {
        reply(200, 'Thank you. Your enquiry has been recorded for review. We will respond by email.', $reference);
    }
    reply(503, 'We could not submit your enquiry. Please email info@staurusfoods.com directly.');
}
reply(200, $recorded
    ? 'Thank you. Your enquiry has been recorded for review. We will respond by email.'
    : 'Thank you. Your enquiry has been accepted for delivery. We will review it and respond by email.', $reference);

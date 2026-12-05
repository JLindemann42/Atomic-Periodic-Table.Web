<?php
/**
 * Purchase confirmation email for Atomic - Periodic Table (web), on the site's own web hosting (no Firebase server).
 *
 * The website calls this once after it has registered a Stripe purchase in the buyer's account
 * (users/{uid}.webPurchases, see src/static/account.js). It:
 *   1. verifies the Firebase ID token (Google's signature, audience, issuer, expiry), so the mail can only go to the
 *      signed-in user's own, verified address - never to an address someone types in;
 *   2. reads that user's account from Firestore with the same token and confirms the purchase is registered there;
 *   3. sends one mail per purchase (and at most MAX_PER_DAY per account per day), in the buyer's language.
 *
 * Files next to this one, written by the build: mail-config.json (project id, sender), mail-texts.json (the mail in
 * every language). Runtime files go to ./data/, which the build closes to the web with its own .htaccess.
 *
 * Self-check after uploading: open /api/purchase-mail.php?check - it sends nothing and reports PHP, OpenSSL, mail()
 * and whether Google's signing keys can be fetched.
 *
 * Sending: through Simply's mail server with a login (SMTP, websmtp.simply.com:587, STARTTLS), as Simply recommends for
 * scripts and so the mail is DKIM-signed, when api/data/smtp.json exists:
 *   { "host": "websmtp.simply.com", "port": 587, "username": "noreply@jlindemann.se", "password": "..." }
 * That file is uploaded by hand (never in the repository or the zip); data/ is closed to the web. Without it, PHP's
 * mail() is used.
 *
 * Test mail: POST { idToken, test: true } (the website's /account/?testmail does it) sends a short test mail to the
 * signed-in user's own address, without a purchase, and reports what it found in the account. It counts towards the
 * daily limit, so it cannot be used to flood anyone, and it can only ever reach the caller's own verified address.
 *
 * Written for PHP 7.4+ (no newer syntax), with OpenSSL and either allow_url_fopen or cURL.
 */
declare(strict_types=1);

const MAX_PER_DAY = 5;
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const PLANS = [
    'pro' => 'Web PRO',
    'pro_plus' => 'Web PRO+',
    'pro_plus_upgrade' => 'Web PRO+',
    'ultimate' => 'PRO+ Ultimate',
    'ultimate_upgrade' => 'PRO+ Ultimate',
];

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply(int $code, array $body): void
{
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function dataDir(): string
{
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    // Closed to the web even when the folder was made here rather than uploaded.
    if (!is_file($dir . '/.htaccess')) @file_put_contents($dir . '/.htaccess', "Require all denied\n");
    return $dir;
}

/** GET a URL; returns [status, body, headers] or null. Uses file_get_contents, or cURL where URL fopen is off. */
function httpGet(string $url, array $headers = []): ?array
{
    if (ini_get('allow_url_fopen')) {
        $ctx = stream_context_create(['http' => [
            'method' => 'GET',
            'header' => implode("\r\n", $headers),
            'timeout' => 8,
            'ignore_errors' => true,
        ]]);
        $body = @file_get_contents($url, false, $ctx);
        if ($body === false) return null;
        $status = 0;
        foreach ($http_response_header ?? [] as $h) {
            if (preg_match('#^HTTP/\S+\s+(\d+)#', $h, $m)) $status = (int) $m[1];
        }
        return [$status, $body, $http_response_header ?? []];
    }
    if (function_exists('curl_init')) {
        $respHeaders = [];
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$respHeaders) {
                $respHeaders[] = trim($line);
                return strlen($line);
            },
        ]);
        $body = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return $body === false ? null : [$status, (string) $body, $respHeaders];
    }
    return null;
}

/** Google's current public certificates for Firebase ID tokens, cached as long as Google says they are valid. */
function googleCerts(): array
{
    $cache = dataDir() . '/google-certs.json';
    if (is_file($cache)) {
        $c = json_decode((string) file_get_contents($cache), true);
        if (is_array($c) && ($c['expires'] ?? 0) > time() && is_array($c['certs'] ?? null)) return $c['certs'];
    }
    $res = httpGet(CERTS_URL);
    if (!$res || $res[0] !== 200) return [];
    $certs = json_decode($res[1], true);
    if (!is_array($certs)) return [];
    $maxAge = 3600;
    foreach ($res[2] as $h) {
        if (preg_match('/max-age=(\d+)/i', $h, $m)) $maxAge = (int) $m[1];
    }
    @file_put_contents($cache, json_encode(['expires' => time() + $maxAge, 'certs' => $certs]));
    return $certs;
}

function b64url(string $s): string
{
    $d = base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
    return $d === false ? '' : $d;
}

/** The token's claims when it is a valid Firebase ID token for this project, else null. */
function verifyIdToken(string $token, string $projectId): ?array
{
    $parts = explode('.', $token);
    if (count($parts) !== 3) return null;
    $header = json_decode(b64url($parts[0]), true);
    $claims = json_decode(b64url($parts[1]), true);
    $sig = b64url($parts[2]);
    if (!is_array($header) || !is_array($claims) || $sig === '') return null;
    if (($header['alg'] ?? '') !== 'RS256' || !is_string($header['kid'] ?? null)) return null;
    $cert = googleCerts()[$header['kid']] ?? null;
    if (!$cert) return null;
    if (openssl_verify($parts[0] . '.' . $parts[1], $sig, $cert, OPENSSL_ALGO_SHA256) !== 1) return null;
    $now = time();
    if (($claims['aud'] ?? '') !== $projectId) return null;
    if (($claims['iss'] ?? '') !== 'https://securetoken.google.com/' . $projectId) return null;
    if (!is_int($claims['exp'] ?? null) || $claims['exp'] < $now) return null;
    if (!is_int($claims['iat'] ?? null) || $claims['iat'] > $now + 300) return null;
    $sub = $claims['sub'] ?? '';
    if (!is_string($sub) || $sub === '' || strlen($sub) > 128) return null;
    return $claims;
}

/** Does users/{uid}.webPurchases (read as the user, through Firestore's REST API) hold this purchase? */
function purchaseRegistered(string $projectId, string $uid, string $idToken, string $product, string $session): ?bool
{
    $url = 'https://firestore.googleapis.com/v1/projects/' . rawurlencode($projectId)
        . '/databases/(default)/documents/users/' . rawurlencode($uid) . '?mask.fieldPaths=webPurchases';
    $res = httpGet($url, ['Authorization: Bearer ' . $idToken]);
    if (!$res) return null;
    if ($res[0] === 404) return false;
    if ($res[0] !== 200) return null;
    $doc = json_decode($res[1], true);
    foreach ($doc['fields']['webPurchases']['arrayValue']['values'] ?? [] as $v) {
        $f = $v['mapValue']['fields'] ?? [];
        $p = $f['product']['stringValue'] ?? '';
        $s = $f['session']['stringValue'] ?? '';
        if ($p === $product && ($session === '' || $s === $session)) return true;
    }
    return false;
}

function fillText(string $s, array $vars): string
{
    return preg_replace_callback('/\{(\w+)\}/', function ($m) use ($vars) {
        return array_key_exists($m[1], $vars) ? (string) $vars[$m[1]] : $m[0];
    }, $s);
}

/** A header value without line breaks (no header injection). */
function headerSafe(string $s): string
{
    return trim(preg_replace('/[\r\n]+/', ' ', $s));
}

$config = json_decode((string) @file_get_contents(__DIR__ . '/mail-config.json'), true);
$texts = json_decode((string) @file_get_contents(__DIR__ . '/mail-texts.json'), true);
if (!is_array($config) || !is_array($texts)) reply(500, ['error' => 'not configured']);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    if (!isset($_GET['check'])) reply(405, ['error' => 'POST only']);
    reply(200, [
        'php' => PHP_VERSION,
        'openssl' => extension_loaded('openssl'),
        'mail' => function_exists('mail'),
        'http' => (bool) ini_get('allow_url_fopen') || function_exists('curl_init'),
        'googleKeys' => count(googleCerts()),
        'dataWritable' => is_writable(dataDir()),
        'from' => $config['from'] ?? null,
        'sendsVia' => smtpConfig() ? 'smtp ' . smtpConfig()['host'] : 'mail() (no data/smtp.json)',
    ]);
}
if ($method !== 'POST') reply(405, ['error' => 'POST only']);

$raw = (string) file_get_contents('php://input', false, null, 0, 16384);
$in = json_decode($raw, true);
if (!is_array($in)) reply(400, ['error' => 'bad request']);

$idToken = is_string($in['idToken'] ?? null) ? $in['idToken'] : '';
$product = is_string($in['product'] ?? null) ? $in['product'] : '';
$session = is_string($in['session'] ?? null) ? $in['session'] : '';
$lang = is_string($in['lang'] ?? null) ? $in['lang'] : 'en';
$test = ($in['test'] ?? false) === true;
if (!$test && !array_key_exists($product, PLANS)) reply(400, ['error' => 'unknown product']);
if ($session !== '' && !preg_match('/^cs_(live|test)_[A-Za-z0-9]{1,200}$/', $session)) reply(400, ['error' => 'bad session']);

$claims = verifyIdToken($idToken, (string) $config['projectId']);
if (!$claims) reply(401, ['error' => 'not signed in']);
$email = $claims['email'] ?? '';
if (!is_string($email) || !($claims['email_verified'] ?? false) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(400, ['error' => 'no verified email']);
}
$uid = (string) $claims['sub'];

// Once per purchase, and at most MAX_PER_DAY mails per account per day.
$dir = dataDir();
$sentFile = $dir . '/sent-' . hash('sha256', $uid . '|' . $product . '|' . $session) . '.txt';
if (!$test && is_file($sentFile)) reply(200, ['sent' => false, 'reason' => 'already sent']);
$countFile = $dir . '/count-' . hash('sha256', $uid) . '-' . gmdate('Ymd') . '.txt';
$count = is_file($countFile) ? (int) file_get_contents($countFile) : 0;
if ($count >= MAX_PER_DAY) reply(429, ['error' => 'too many mails today for this account (limit ' . MAX_PER_DAY . ')']);

$from = headerSafe((string) $config['from']);
$fromName = headerSafe((string) $config['fromName']);
$replyTo = headerSafe((string) ($config['replyTo'] ?? ''));
$lastMailError = '';

/** The SMTP login from data/smtp.json, or null when the file is not there (then mail() is used). */
function smtpConfig(): ?array
{
    $file = dataDir() . '/smtp.json';
    if (!is_file($file)) return null;
    $c = json_decode((string) file_get_contents($file), true);
    if (!is_array($c) || !is_string($c['username'] ?? null) || !is_string($c['password'] ?? null)) return null;
    return [
        'host' => is_string($c['host'] ?? null) ? $c['host'] : 'websmtp.simply.com',
        'port' => (int) ($c['port'] ?? 587),
        'username' => $c['username'],
        'password' => $c['password'],
    ];
}

/** One SMTP command (or none) and its reply; throws when the reply code is not the expected one. */
function smtpCmd($sock, ?string $line, array $expect): string
{
    if ($line !== null) fwrite($sock, $line . "\r\n");
    $reply = '';
    while (($l = fgets($sock, 2048)) !== false) {
        $reply .= $l;
        if (strlen($l) < 4 || $l[3] !== '-') break; // "250-..." continues, "250 ..." ends
    }
    $code = (int) substr($reply, 0, 3);
    if (!in_array($code, $expect, true)) {
        $shown = $line !== null && stripos($line, 'AUTH') === 0 ? 'AUTH' : ($line !== null ? strtok($line, ' ') : 'connect');
        throw new RuntimeException($shown . ': ' . trim($reply ?: 'no reply'));
    }
    return $reply;
}

/** Send through an SMTP server with STARTTLS and AUTH LOGIN. */
function smtpSend(array $c, string $from, string $to, string $message): void
{
    $sock = @stream_socket_client('tcp://' . $c['host'] . ':' . $c['port'], $errno, $errstr, 15);
    if (!$sock) throw new RuntimeException("connect {$c['host']}:{$c['port']}: $errstr");
    stream_set_timeout($sock, 15);
    try {
        $ehloName = preg_replace('/[^A-Za-z0-9.-]/', '', (string) ($_SERVER['SERVER_NAME'] ?? 'localhost')) ?: 'localhost';
        smtpCmd($sock, null, [220]);
        smtpCmd($sock, 'EHLO ' . $ehloName, [250]);
        smtpCmd($sock, 'STARTTLS', [220]);
        if (!stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
            throw new RuntimeException('STARTTLS: TLS handshake failed');
        }
        smtpCmd($sock, 'EHLO ' . $ehloName, [250]);
        smtpCmd($sock, 'AUTH LOGIN', [334]);
        smtpCmd($sock, base64_encode($c['username']), [334]);
        smtpCmd($sock, base64_encode($c['password']), [235]);
        smtpCmd($sock, 'MAIL FROM:<' . $from . '>', [250]);
        smtpCmd($sock, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtpCmd($sock, 'DATA', [354]);
        // Dot-stuffing: a line that starts with "." gets another one.
        $data = preg_replace('/^\./m', '..', $message);
        fwrite($sock, $data . "\r\n.\r\n");
        smtpCmd($sock, null, [250]);
        smtpCmd($sock, 'QUIT', [221, 250]);
    } finally {
        fclose($sock);
    }
}

/**
 * Send a text/plain UTF-8 mail from the configured sender: through SMTP with a login when data/smtp.json is there,
 * else with mail(). True when the mail server accepted it; the reason otherwise is in $lastMailError.
 */
function sendMail(string $to, string $subject, string $body, string $from, string $fromName): bool
{
    global $replyTo, $lastMailError;
    $lastMailError = '';
    $subjectHeader = '=?UTF-8?B?' . base64_encode(headerSafe($subject)) . '?=';
    $common = [
        'From: =?UTF-8?B?' . base64_encode($fromName) . '?= <' . $from . '>',
        $replyTo !== '' ? 'Reply-To: ' . $replyTo : null,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
        'Auto-Submitted: auto-generated',
    ];
    $common = array_values(array_filter($common));
    $encodedBody = chunk_split(base64_encode($body), 76, "\r\n");
    $smtp = smtpConfig();
    if ($smtp) {
        $domain = substr(strrchr($from, '@') ?: '@localhost', 1);
        $message = implode("\r\n", array_merge([
            'Date: ' . date('r'),
            'Message-ID: <' . bin2hex(random_bytes(16)) . '@' . $domain . '>',
            'To: <' . $to . '>',
            'Subject: ' . $subjectHeader,
        ], $common)) . "\r\n\r\n" . $encodedBody;
        try {
            smtpSend($smtp, $from, $to, $message);
            return true;
        } catch (Throwable $e) {
            $lastMailError = 'smtp ' . $e->getMessage();
            return false;
        }
    }
    $ok = @mail($to, $subjectHeader, $encodedBody, implode("\r\n", $common), '-f' . $from);
    if (!$ok) $lastMailError = 'mail() refused the message';
    return $ok;
}

if ($test) {
    // What a purchase mail would find in this account, to tell where a missing purchase mail stopped.
    $url = 'https://firestore.googleapis.com/v1/projects/' . rawurlencode((string) $config['projectId'])
        . '/databases/(default)/documents/users/' . rawurlencode($uid) . '?mask.fieldPaths=webPurchases&mask.fieldPaths=entitlements';
    $res = httpGet($url, ['Authorization: Bearer ' . $idToken]);
    $doc = $res && $res[0] === 200 ? json_decode($res[1], true) : null;
    $purchases = [];
    foreach ($doc['fields']['webPurchases']['arrayValue']['values'] ?? [] as $v) {
        $f = $v['mapValue']['fields'] ?? [];
        $purchases[] = ($f['product']['stringValue'] ?? '?') . ' ' . ($f['session']['stringValue'] ?? '');
    }
    $ent = [];
    foreach ($doc['fields']['entitlements']['mapValue']['fields'] ?? [] as $k => $v) {
        $ent[$k] = $v['stringValue'] ?? ($v['booleanValue'] ?? null);
    }
    $body = implode("\r\n", [
        'This is a test mail from the Atomic - Periodic Table website.',
        '',
        'If you can read this, the website can send purchase confirmations to ' . $email . '.',
        '',
        'Sent ' . gmdate('Y-m-d H:i') . ' UTC from ' . $from . '.',
    ]) . "\r\n";
    $sent = sendMail($email, 'Atomic - Periodic Table: test mail', $body, $from, $fromName);
    if ($sent) @file_put_contents($countFile, (string) ($count + 1));
    reply($sent ? 200 : 502, [
        'sent' => $sent,
        'to' => $email,
        'from' => $from,
        'accountReadable' => $doc !== null,
        'accountStatus' => $res ? $res[0] : null,
        'entitlements' => (object) $ent,
        'webPurchases' => $purchases,
        'mailsToday' => $count + ($sent ? 1 : 0),
        'sendsVia' => smtpConfig() ? 'smtp ' . smtpConfig()['host'] : 'mail()',
        'error' => $lastMailError ?: null,
    ]);
}

$registered = purchaseRegistered((string) $config['projectId'], $uid, $idToken, $product, $session);
if ($registered === null) reply(502, ['error' => 'account not readable']);
if (!$registered) reply(404, ['error' => 'purchase not registered']);

$t = $texts[$lang] ?? $texts['en'];
$name = is_string($claims['name'] ?? null) && $claims['name'] !== '' ? $claims['name'] : $email;
$vars = ['plan' => PLANS[$product], 'name' => $name, 'email' => $email, 'session' => $session];
$siteUrl = rtrim((string) $config['siteUrl'], '/') . '/';
$lines = [
    fillText($t['greeting'], $vars),
    '',
    fillText($t['thanks'], $vars),
    '',
    fillText($t['use'], $vars),
    $siteUrl,
    '',
    fillText($t['receipt'], $vars),
];
if ($session !== '') $lines[] = fillText($t['order'], $vars);
array_push($lines, '', fillText($t['signoff'], $vars), (string) $config['fromName']);
$body = implode("\r\n", $lines) . "\r\n";

if (!sendMail($email, fillText($t['subject'], $vars), $body, $from, $fromName)) reply(502, ['error' => 'mail failed', 'detail' => $lastMailError]);
@file_put_contents($sentFile, gmdate('c'));
@file_put_contents($countFile, (string) ($count + 1));
reply(200, ['sent' => true]);

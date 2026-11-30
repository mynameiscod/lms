import crypto from 'crypto';

/**
 * Web Push without a library: the message is encrypted for one browser (RFC 8291, aes128gcm) and
 * the request is signed with the server's VAPID key (RFC 8292). Browsers' push services (Google,
 * Mozilla, Apple, Microsoft) all accept exactly this.
 *
 *   payload ──encrypt with the browser's p256dh + auth──▶ body
 *   POST body to the subscription endpoint, "Authorization: vapid t=<JWT>, k=<public key>"
 *   201 = queued; 404 / 410 = the browser dropped this subscription (delete it).
 */

export const b64u = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64u = (s: string) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

const hmac = (key: Buffer, data: Buffer) => crypto.createHmac('sha256', key).update(data).digest();

export interface VapidKeys { publicKey: string; privateKey: string } // both base64url: 65-byte point, 32-byte scalar

export function generateVapidKeys(): VapidKeys {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

/** The P-256 private key as a KeyObject (JWK needs x/y, so they come from the public point). */
function privateKeyObject(keys: VapidKeys) {
  const pub = fromB64u(keys.publicKey);
  return crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: keys.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
}

/** The VAPID Authorization header value for an endpoint (its origin is the audience). */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): string {
  const aud = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const data = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(data), { key: privateKeyObject(keys), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64u(sig)}, k=${keys.publicKey}`;
}

/**
 * RFC 8291 encryption, one record. `salt` and `asPrivate` are only passed by tests (the RFC's own
 * example); normally both are fresh for every message.
 */
export function encryptPayload(
  payload: Buffer, uaPublicB64: string, authSecretB64: string,
  test?: { salt: Buffer; asPrivate: Buffer },
): Buffer {
  const uaPublic = fromB64u(uaPublicB64);
  const authSecret = fromB64u(authSecretB64);
  if (uaPublic.length !== 65 || authSecret.length < 16) throw new Error('bad subscription keys');
  const ecdh = crypto.createECDH('prime256v1');
  if (test) ecdh.setPrivateKey(test.asPrivate); else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const salt = test?.salt || crypto.randomBytes(16);

  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

export interface PushSubscriptionKeys { endpoint: string; p256dh: string; auth: string }
export interface PushResult { ok: boolean; status: number; gone: boolean; error?: string }

/** Send one notification. Never throws. */
export async function sendWebPush(
  sub: PushSubscriptionKeys, payload: Record<string, unknown>, keys: VapidKeys, subject: string,
  opts: { ttlSeconds?: number; urgency?: 'high' | 'normal'; fetchImpl?: typeof fetch } = {},
): Promise<PushResult> {
  try {
    if (!/^https:\/\//i.test(sub.endpoint)) return { ok: false, status: 0, gone: true, error: 'not an https endpoint' };
    const body = encryptPayload(Buffer.from(JSON.stringify(payload)), sub.p256dh, sub.auth);
    const res = await (opts.fetchImpl || fetch)(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidAuthorization(sub.endpoint, keys, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opts.ttlSeconds ?? 3600),
        Urgency: opts.urgency || 'high',
      },
      body: body as any,
    });
    const ok = res.status >= 200 && res.status < 300;
    let error: string | undefined;
    if (!ok) error = `push service said ${res.status}${await res.text().then((t) => (t ? `: ${t.slice(0, 160)}` : '')).catch(() => '')}`;
    return { ok, status: res.status, gone: res.status === 404 || res.status === 410, error };
  } catch (e: any) {
    return { ok: false, status: 0, gone: e?.message === 'bad subscription keys', error: e?.message || 'push failed' };
  }
}

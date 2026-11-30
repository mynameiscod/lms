import crypto from 'crypto';
import { encryptPayload, fromB64u, b64u, generateVapidKeys, vapidAuthorization, sendWebPush } from '../utils/webPush';

/** RFC 8291 section 5: the worked example, byte for byte. */
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  message: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** The browser's side (RFC 8291 decryption), written independently of the sender. */
function decrypt(msg: Buffer, uaPrivate: Buffer, authSecret: Buffer): string {
  const salt = msg.subarray(0, 16); const idlen = msg[20]; const asPublic = msg.subarray(21, 21 + idlen); const ct = msg.subarray(21 + idlen);
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(uaPrivate);
  const uaPublic = ecdh.getPublicKey();
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdh.computeSecret(asPublic), authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}

describe('web push', () => {
  it('matches the RFC 8291 example exactly', () => {
    const out = encryptPayload(Buffer.from(RFC.plaintext), RFC.uaPublic, RFC.auth, { salt: fromB64u(RFC.salt), asPrivate: fromB64u(RFC.asPrivate) });
    expect(b64u(out)).toBe(RFC.message);
  });

  it('a fresh message decrypts on the browser side', () => {
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const out = encryptPayload(Buffer.from('{"title":"New lead"}'), b64u(ua.getPublicKey()), b64u(auth));
    expect(decrypt(out, ua.getPrivateKey(), auth)).toBe('{"title":"New lead"}');
  });

  it('signs a VAPID token the public key verifies', () => {
    const keys = generateVapidKeys();
    const h = vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', keys, 'mailto:alerts@example.com');
    const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(keys.publicKey);
    const [hd, cl, sig] = jwt.split('.');
    expect(JSON.parse(fromB64u(cl).toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'mailto:alerts@example.com' });
    const pub = fromB64u(keys.publicKey);
    const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: 'jwk' });
    expect(crypto.verify('sha256', Buffer.from(`${hd}.${cl}`), { key, dsaEncoding: 'ieee-p1363' }, fromB64u(sig))).toBe(true);
  });

  it('reports a dropped subscription as gone', async () => {
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const sub = { endpoint: 'https://push.example.com/x', p256dh: b64u(ua.getPublicKey()), auth: b64u(crypto.randomBytes(16)) };
    const fake: any = async () => ({ status: 410, text: async () => 'expired' });
    const r = await sendWebPush(sub, { title: 't' }, generateVapidKeys(), 'mailto:a@b.c', { fetchImpl: fake });
    expect(r).toMatchObject({ ok: false, gone: true, status: 410 });
    const ok: any = async (_u: string, init: any) => { expect(init.headers['Content-Encoding']).toBe('aes128gcm'); return { status: 201, text: async () => '' }; };
    expect((await sendWebPush(sub, { title: 't' }, generateVapidKeys(), 'mailto:a@b.c', { fetchImpl: ok })).ok).toBe(true);
  });
});

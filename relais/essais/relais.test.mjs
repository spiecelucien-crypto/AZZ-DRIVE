// npm install && npm test : le relais tourne dans le moteur de Cloudflare, face à un faux service de notifications qui déchiffre pour vérifier.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createECDH, randomBytes, webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import * as ece from 'http_ece';

const SITE = 'https://vitrioweb.be', CANAL = 'a'.repeat(40);
let mf, faux, port; const recus = []; let reponse = 201;
const dem = (chemin, method = 'GET', corps, origin = SITE) => mf.dispatchFetch('https://relais.test' + chemin, { method, headers: { origin, 'content-type': 'application/json' }, ...(corps === undefined ? {} : { body: typeof corps === 'string' ? corps : JSON.stringify(corps) }) });
function telephone(nom) { const e = createECDH('prime256v1'); e.generateKeys(); const auth = randomBytes(16); return { e, auth, abonne: { endpoint: `http://127.0.0.1:${port}/${nom}`, p256dh: e.getPublicKey('base64url'), auth: auth.toString('base64url') } }; }

before(async () => {
  faux = createServer((q, r) => { const l = []; q.on('data', (d) => l.push(d)).on('end', () => { recus.push({ url: q.url, h: q.headers, corps: Buffer.concat(l) }); r.writeHead(reponse).end(); }); });
  await new Promise((f) => faux.listen(0, '127.0.0.1', f)); port = faux.address().port;
  mf = new Miniflare(convertV4MiniflareOptions({ modules: true, rootPath: fileURLToPath(new URL('..', import.meta.url)), scriptPath: fileURLToPath(new URL('../relais.js', import.meta.url)), compatibilityDate: '2026-12-01', bindings: { ESSAIS: '1' }, durableObjects: { CLES: { className: 'Cles', useSQLite: true }, CANAUX: { className: 'Canal', useSQLite: true } } }));
  await mf.ready;
});
after(async () => { await mf.dispose(); faux.close(); });

test('un message chiffré arrive sur le téléphone relié, signé avec la clé publique du relais', async () => {
  const t = telephone('un'); const { cle } = await (await dem('/cle')).json(); assert.equal(Buffer.from(cle, 'base64url').length, 65);
  assert.deepEqual(await (await dem('/c/' + CANAL, 'PUT', t.abonne)).json(), { relies: 1 });
  const r = await dem('/c/' + CANAL, 'POST', { m: 'message-scelle-par-le-telephone' }); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), SITE); assert.deepEqual(await r.json(), { relies: 1, recus: 1 });
  const q = recus.at(-1); assert.equal(q.h['content-encoding'], 'aes128gcm'); assert.equal(q.h.ttl, '14400');
  const clair = ece.decrypt(q.corps, { version: 'aes128gcm', privateKey: t.e, authSecret: t.auth.toString('base64url') }).toString(); assert.deepEqual(JSON.parse(clair), { c: CANAL, m: 'message-scelle-par-le-telephone' });
  const [, jeton, k] = /^vapid t=([^,]+), k=(.+)$/.exec(q.h.authorization); assert.equal(k, cle); const [a, b, s] = jeton.split('.');
  const pub = await webcrypto.subtle.importKey('raw', Buffer.from(cle, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(s, 'base64url'), Buffer.from(`${a}.${b}`)));
  const c = JSON.parse(Buffer.from(b, 'base64url')); assert.equal(c.aud, `http://127.0.0.1:${port}`); assert.ok(c.exp - Date.now() / 1000 < 86400 && c.exp > Date.now() / 1000);
});
test('même téléphone relié deux fois : un seul message ; deuxième téléphone : deux', async () => {
  const c = 'b'.repeat(40), t = telephone('deux'), v = telephone('trois'); await dem('/c/' + c, 'PUT', t.abonne); assert.equal((await (await dem('/c/' + c, 'PUT', t.abonne)).json()).relies, 1); await dem('/c/' + c, 'PUT', v.abonne);
  assert.deepEqual(await (await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).json(), { relies: 2, recus: 2 });
  await dem('/c/' + c, 'DELETE', v.abonne); assert.equal((await (await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).json()).relies, 1);
});
test('téléphone désabonné : retiré du canal', async () => {
  const c = 'c'.repeat(40); await dem('/c/' + c, 'PUT', telephone('quatre').abonne); reponse = 410;
  assert.deepEqual(await (await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).json(), { relies: 0, recus: 0 }); reponse = 201; const n = recus.length;
  assert.deepEqual(await (await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).json(), { relies: 0, recus: 0 }); assert.equal(recus.length, n);
});
test('ce qui est refusé', async () => {
  const bon = telephone('cinq').abonne, c = '/c/' + 'd'.repeat(40);
  assert.equal((await dem('/cle', 'GET', undefined, 'https://ailleurs.example')).headers.get('access-control-allow-origin'), null); // clé publique, mais pas pour un autre site
  assert.equal((await dem('/c/' + 'a'.repeat(40), 'POST', { m: 'x'.repeat(30) }, 'https://ailleurs.example')).status, 403);
  assert.equal((await dem('/c/' + 'a'.repeat(40), 'POST', { m: 'x'.repeat(30) }, '')).status, 403);
  for (const endpoint of ['https://exemple.com/x', 'https://fcm.googleapis.com.exemple.com/x', 'http://fcm.googleapis.com/x', 'https://moi@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'file:///etc/passwd', 'x']) assert.equal((await dem(c, 'PUT', { ...bon, endpoint })).status, 400, endpoint);
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://db5p.notify.windows.com/w/?token=x']) assert.equal((await dem(c, 'PUT', { ...bon, endpoint })).status, 200, endpoint);
  assert.equal((await dem(c, 'PUT', { ...bon, p256dh: 'court' })).status, 400);
  assert.equal((await dem('/c/pas-une-empreinte', 'POST', { m: 'x'.repeat(30) })).status, 404);
  assert.equal((await dem(c, 'POST', '{')).status, 400); assert.equal((await dem(c, 'POST', { m: 'x'.repeat(5000) })).status, 413); assert.equal((await dem(c, 'POST', { m: '<b>' })).status, 400);
  assert.equal((await dem(c, 'OPTIONS')).status, 204);
});
test('au plus vingt messages par heure et par canal', async () => {
  const c = 'e'.repeat(40); await dem('/c/' + c, 'PUT', telephone('six').abonne); let s; for (let i = 0; i < 20; i++) { s = (await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).status; assert.equal(s, 200); }
  assert.equal((await dem('/c/' + c, 'POST', { m: 'x'.repeat(30) })).status, 429);
});
test('la clé publique est la même à chaque demande', async () => { const a = (await (await dem('/cle')).json()).cle, b = (await (await dem('/cle')).json()).cle; assert.equal(a, b); });

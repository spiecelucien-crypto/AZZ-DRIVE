// npm install && npm test : les comptes tournent dans le moteur de Cloudflare, avec un faux téléphone qui signe comme un vrai.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const SITE = 'https://vitrioweb.be', RP = 'vitrioweb.be', APERCU = 'https://0123abcd-drop-c0356746-adc.relaispose.workers.dev';
let mf, base, n = 0;
const options = (limites) => convertV4MiniflareOptions({
  modules: true, rootPath: fileURLToPath(new URL('..', import.meta.url)), scriptPath: fileURLToPath(new URL('../comptes.js', import.meta.url)), compatibilityDate: '2026-12-01', d1Databases: { BASE: 'essai' },
  bindings: { APERCUS: '^https://[0-9a-f]{8}-drop-c0356746-adc\\.relaispose\\.workers\\.dev$', SITE_APERCU: 'relaispose.workers.dev' }, ...(limites ? { ratelimits: { LIMITE_ENTREE: { namespace_id: '4102', simple: { limit: 3, period: 60 } } } } : {}),
});
const prepare = async (m) => { const b = await m.getD1Database('BASE'); for (const q of readFileSync(new URL('../base.sql', import.meta.url), 'utf8').replace(/--.*/g, '').split(';').map((x) => x.trim()).filter(Boolean)) await b.prepare(q).run(); return b; };
const dem = async (nom, corps, { jeton, origine = SITE, m = mf } = {}) => {
  const [method, chemin] = nom.split(' '), r = await m.dispatchFetch('https://comptes.test' + chemin, { method, headers: { origin: origine, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.' + (m === mf ? ++n % 250 : 1), ...(jeton ? { authorization: 'Bearer ' + jeton } : {}) }, ...(corps === undefined ? {} : { body: typeof corps === 'string' ? corps : JSON.stringify(corps) }) });
  const t = await r.text(); return { s: r.status, h: r.headers, ...(t ? JSON.parse(t) : {}) };
};
const u = (b) => Buffer.from(b).toString('base64url'), sha = (b) => createHash('sha256').update(b).digest();

// Un téléphone : crée une clé d'accès, puis signe avec elle. Chaque réglage peut être faussé pour vérifier que c'est refusé.
function telephone(algo = -7) {
  const { publicKey, privateKey } = algo === -7 ? generateKeyPairSync('ec', { namedCurve: 'P-256' }) : generateKeyPairSync('rsa', { modulusLength: 2048 }), id = randomBytes(20); let compteur = 0;
  const client = (type, defi, origine) => Buffer.from(JSON.stringify({ type, challenge: defi, origin: origine, crossOrigin: false }));
  const auth = (rp, drapeaux, c, suite = Buffer.alloc(0)) => { const t = Buffer.alloc(5); t[0] = drapeaux; t.writeUInt32BE(c, 1); return Buffer.concat([sha(rp), t, suite]); };
  return {
    id: u(id), set compteur(v) { compteur = v; },
    cree: (defi, { origine = SITE, rp = RP, drapeaux = 0x45, autreId } = {}) => { const l = Buffer.alloc(2); l.writeUInt16BE(id.length); return { id: autreId || u(id), algo, spki: u(publicKey.export({ type: 'spki', format: 'der' })), client: u(client('webauthn.create', defi, origine)), auth: u(auth(rp, drapeaux, compteur, Buffer.concat([Buffer.alloc(16), l, id, Buffer.from('clé')]))) }; },
    entre: (defi, { origine = SITE, rp = RP, drapeaux = 5, type = 'webauthn.get' } = {}) => { const c = client(type, defi, origine), a = auth(rp, drapeaux, compteur); return { id: u(id), client: u(c), auth: u(a), sig: u(sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }; },
  };
}
const defi = async (o) => (await dem('POST /defi', {}, o)).defi;
const compte = async (t = telephone(), corps = {}) => ({ t, ...(await dem('POST /compte', { pseudo: 'Nora', cle: t.cree(await defi()), ...corps })) });

before(async () => { mf = new Miniflare(options()); await mf.ready; base = await prepare(mf); });
after(async () => { await mf.dispose(); });

test('créer un compte, revenir avec la clé d\'accès, retrouver sa voiture', async () => {
  for (const algo of [-7, -257]) {
    const c = await compte(telephone(algo), { reglages: { car: { model: 'citadine', vid: 'peugeot-208', color: '#e8b30d', plate: '1-ABC-234' }, voix: 'jeanne', vue: 'derriere', favorites: { home: 'ici' } } });
    assert.equal(c.s, 200); assert.equal(c.compte.pseudo, 'Nora'); assert.equal(c.compte.cles, 1); assert.match(c.code, /^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
    const r = await dem('POST /entre', c.t.entre(await defi())); assert.equal(r.s, 200); assert.notEqual(r.jeton, c.jeton);
    assert.deepEqual((await dem('GET /moi', undefined, { jeton: r.jeton })).compte.reglages, { car: { model: 'citadine', vid: 'peugeot-208', color: '#e8b30d' }, voix: 'jeanne', vue: 'derriere' }, 'ni plaque ni adresse');
  }
});
test('le code de secours ouvre le compte, même mal recopié, et le nouveau code remplace l\'ancien', async () => {
  const c = await dem('POST /compte', { pseudo: 'Sans clé' }); assert.equal(c.s, 200); assert.equal(c.compte.cles, 0);
  const r = await dem('POST /entre-code', { code: ' ' + c.code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l') }); assert.equal(r.s, 200); assert.equal(r.compte.pseudo, 'Sans clé');
  const neuf = await dem('POST /code', {}, { jeton: r.jeton }); assert.equal((await dem('POST /entre-code', { code: c.code })).s, 403); assert.equal((await dem('POST /entre-code', { code: neuf.code })).s, 200);
  assert.equal((await dem('POST /entre-code', { code: neuf.code.slice(0, -1) + (neuf.code.endsWith('A') ? 'B' : 'A') })).s, 403); assert.equal((await dem('POST /entre-code', { code: 'AAAA' })).s, 400);
  const t = telephone(), a = await dem('POST /cle', { cle: t.cree(await defi()) }, { jeton: r.jeton }); assert.equal(a.compte.cles, 1); assert.equal((await dem('POST /entre', t.entre(await defi()))).s, 200);
});
test('une signature fausse, rejouée ou venue d\'ailleurs est refusée', async () => {
  const c = await compte(), d = await defi(), bon = c.t.entre(d); assert.equal((await dem('POST /entre', bon)).s, 200);
  assert.deepEqual([(await dem('POST /entre', bon)).s, (await dem('POST /entre', bon)).erreur], [400, 'defi'], 'rejouée');
  const non = async (corps, quoi) => { const r = await dem('POST /entre', corps); assert.ok(r.s >= 400 && r.s < 500 && !r.jeton, `${quoi} : ${r.s} ${r.erreur}`); };
  await non(c.t.entre(await defi(), { origine: 'https://faux.example' }), 'autre site'); await non(c.t.entre(await defi(), { rp: 'faux.example' }), 'autre domaine');
  await non(c.t.entre(await defi(), { drapeaux: 1 }), 'sans visage ni code'); await non(c.t.entre(await defi(), { type: 'webauthn.create' }), 'mauvaise sorte');
  await non(c.t.entre(u(randomBytes(32))), 'demande inventée'); await non({ ...telephone().entre(await defi()), id: c.t.id }, 'autre téléphone'); await non(telephone().entre(await defi()), 'clé inconnue');
  const s = c.t.entre(await defi()); await non({ ...s, sig: s.sig.slice(0, -4) }, 'signature coupée'); await non({ ...s, sig: 'MAYCAQECAQE' }, 'signature bricolée'); await non({ id: c.t.id }, 'vide');
  const cre = async (x, quoi) => { const r = await dem('POST /compte', { pseudo: 'X', cle: x }); assert.ok(r.s >= 400 && r.s < 500, quoi); }, t = telephone();
  await cre(t.cree(await defi(), { origine: 'https://faux.example' }), 'création depuis un autre site'); await cre(t.cree(await defi(), { autreId: c.t.id }), 'identifiant volé'); await cre(t.cree(u(randomBytes(32))), 'création sans demande');
});
test('une clé recopiée est repérée par son compteur', async () => {
  const c = await compte(); c.t.compteur = 7; assert.equal((await dem('POST /entre', c.t.entre(await defi()))).s, 200); assert.equal((await dem('POST /entre', c.t.entre(await defi()))).erreur, 'copie'); c.t.compteur = 8; assert.equal((await dem('POST /entre', c.t.entre(await defi()))).s, 200);
});
test('seuls nos sites entrent, et un aperçu ne donne pas accès à vitrioweb.be', async () => {
  for (const o of ['https://faux.example', 'https://vitrioweb.be.faux.example', 'http://vitrioweb.be', 'https://relaispose.relaispose.workers.dev', '']) { const r = await dem('POST /defi', {}, { origine: o }); assert.equal(r.s, 403, o); assert.equal(r.h.get('access-control-allow-origin'), null); }
  const v = await dem('OPTIONS /moi'); assert.equal(v.s, 204); assert.equal(v.h.get('access-control-allow-origin'), SITE); assert.match(v.h.get('access-control-allow-headers'), /authorization/);
  const t = telephone(), o = { origine: APERCU, rp: 'relaispose.workers.dev' }, c = await dem('POST /compte', { pseudo: 'Essai', cle: t.cree(await defi({ origine: APERCU }), o) }, { origine: APERCU }); assert.equal(c.s, 200);
  assert.equal((await dem('POST /entre', t.entre(await defi({ origine: APERCU }), o), { origine: APERCU })).s, 200); assert.equal((await dem('POST /entre', t.entre(await defi()))).s, 404);
});
test('rien ne passe sans session, et sortir ferme la porte', async () => {
  for (const nom of ['GET /moi', 'PUT /moi', 'POST /cle', 'POST /code', 'POST /sortie', 'DELETE /moi']) { assert.equal((await dem(nom, nom.startsWith('GET') ? undefined : {})).s, 401, nom); assert.equal((await dem(nom, nom.startsWith('GET') ? undefined : {}, { jeton: 'x'.repeat(43) })).s, 401, nom); }
  const c = await compte(), b = await dem('POST /entre-code', { code: c.code }); assert.equal(b.compte.appareils, 2); await dem('POST /sortie', {}, { jeton: b.jeton }); assert.equal((await dem('GET /moi', undefined, { jeton: b.jeton })).s, 401); assert.equal((await dem('GET /moi', undefined, { jeton: c.jeton })).s, 200);
  for (let i = 0; i < 11; i++) await dem('POST /entre-code', { code: c.code }); assert.equal((await dem('GET /moi', undefined, { jeton: c.jeton })).s, 401, 'plus de dix appareils : le plus ancien sort');
});
test('le nom et les réglages sont nettoyés', async () => {
  const c = await compte(); assert.equal((await dem('PUT /moi', { pseudo: '  <b>Zoé\u202e\n du   garage de la gare ' }, { jeton: c.jeton })).compte.pseudo, 'bZoé du garage de la gare'.slice(0, 24).trim());
  assert.equal((await dem('PUT /moi', { pseudo: ' \u200b ' }, { jeton: c.jeton })).erreur, 'pseudo'); assert.deepEqual((await dem('PUT /moi', { reglages: { car: { model: '"><script>', color: 'red' }, voix: 'a b', __proto__: 1, position: [4, 50] } }, { jeton: c.jeton })).compte.reglages, {});
  assert.equal((await dem('PUT /moi', { reglages: [] }, { jeton: c.jeton })).s, 400); assert.equal((await dem('PUT /moi', '{', { jeton: c.jeton })).erreur, 'format'); assert.equal((await dem('PUT /moi', JSON.stringify({ x: 'a'.repeat(9999) }), { jeton: c.jeton })).s, 413); assert.equal((await dem('POST /constructor', {})).s, 404);
});
test('supprimer efface tout, et la base ne contient ni jeton ni code en clair', async () => {
  const c = await compte(), autre = await compte(), tout = async () => JSON.stringify(await Promise.all(['comptes', 'cles', 'sessions', 'defis'].map(async (t) => (await base.prepare('SELECT * FROM ' + t).all()).results)));
  const avant = await tout(), code = c.code.replaceAll('-', ''); assert.ok(!avant.includes(c.jeton) && !avant.includes(code) && !avant.includes(code.slice(8)) && !avant.includes(c.code)); assert.ok(avant.includes(c.t.id)); assert.ok(!/192\.0\.2/.test(avant), 'aucune adresse IP');
  assert.equal((await dem('DELETE /moi', {}, { jeton: c.jeton })).s, 200); const apres = await tout(); assert.ok(!apres.includes(c.t.id) && !apres.includes(code.slice(0, 8))); assert.equal((await dem('POST /entre-code', { code: c.code })).s, 403); assert.equal((await dem('POST /entre', c.t.entre(await defi()))).s, 404); assert.equal((await dem('GET /moi', undefined, { jeton: autre.jeton })).s, 200);
});
test('la nuit efface les comptes oubliés depuis deux ans', async () => {
  const c = await compte(), garde = await compte(), id = c.code.slice(0, 9).replace('-', ''); await base.prepare('UPDATE comptes SET vu = vu - 731 WHERE id = ?').bind(id).run(); await base.prepare('INSERT INTO defis VALUES (?, 1)').bind('vieux').run();
  await (await mf.getWorker()).scheduled({ cron: '17 3 * * *' }); assert.equal((await dem('GET /moi', undefined, { jeton: c.jeton })).s, 401); assert.equal(await base.prepare('SELECT count(*) n FROM cles WHERE compte = ?').bind(id).first('n'), 0); assert.equal(await base.prepare('SELECT count(*) n FROM defis WHERE id = ?').bind('vieux').first('n'), 0); assert.equal((await dem('GET /moi', undefined, { jeton: garde.jeton })).s, 200);
});
test('les essais de code en série sont arrêtés', async () => {
  const m = new Miniflare(options(true)); try { await m.ready; await prepare(m); const s = []; for (let i = 0; i < 6; i++) s.push((await dem('POST /entre-code', { code: 'A'.repeat(24) }, { m })).s); assert.deepEqual(s, [403, 403, 403, 429, 429, 429]); } finally { await m.dispose(); }
});

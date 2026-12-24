// Lecture des tuiles vectorielles (format Mapbox Vector Tile), sans dépendance.
// decode(octets, couches) -> { couche: [{ p: propriétés, t: type, g: [[x, y, x, y…], …] }] }
const texte = new TextDecoder();

class Lecteur {
  constructor(b, i = 0, fin = b.length) { this.b = b; this.i = i; this.fin = fin; }
  v() {
    const b = this.b;
    let o = b[this.i++];
    if (o < 0x80) return o;
    let r = o & 0x7f, m = 128;
    do { o = b[this.i++]; r += (o & 0x7f) * m; m *= 128; } while (o >= 0x80);
    return r;
  }
  sous() { const n = this.v(); const r = new Lecteur(this.b, this.i, this.i + n); this.i += n; return r; }
  chaine() { const n = this.v(); const s = texte.decode(this.b.subarray(this.i, this.i + n)); this.i += n; return s; }
  passe(w) { if (w === 0) this.v(); else if (w === 1) this.i += 8; else if (w === 2) { const n = this.v(); this.i += n; } else if (w === 5) this.i += 4; }
}

function valeur(r) {
  let out = null;
  while (r.i < r.fin) {
    const k = r.v(), n = k >> 3;
    if (n === 1) out = r.chaine();
    else if (n === 2 || n === 3) {
      const d = new DataView(r.b.buffer, r.b.byteOffset + r.i);
      out = n === 2 ? d.getFloat32(0, true) : d.getFloat64(0, true);
      r.i += n === 2 ? 4 : 8;
    } else if (n === 4 || n === 5) { const v = r.v(); out = v > 9e15 ? v - 18446744073709551616 : v; }
    else if (n === 6) { const v = r.v(); out = v % 2 ? -(v + 1) / 2 : v / 2; }
    else if (n === 7) out = !!r.v();
    else r.passe(k & 7);
  }
  return out;
}

function geometrie(r, fermer) {
  const lignes = [];
  let x = 0, y = 0, cur = null;
  while (r.i < r.fin) {
    const c = r.v(), op = c & 7;
    let n = c >> 3;
    if (op === 7) { if (cur && fermer && cur.length > 4) { /* anneau fermé implicitement */ } continue; }
    while (n--) {
      const a = r.v(), b = r.v();
      x += (a >> 1) ^ -(a & 1);
      y += (b >> 1) ^ -(b & 1);
      if (op === 1) { cur = [x, y]; lignes.push(cur); } else cur.push(x, y);
    }
  }
  return lignes;
}

export function decode(octets, couches) {
  const out = {};
  const r = new Lecteur(octets);
  while (r.i < r.fin) {
    const k = r.v();
    if (k >> 3 !== 3) { r.passe(k & 7); continue; }
    const c = r.sous();
    let nom = '', etendue = 4096;
    const cles = [], vals = [], feats = [];
    while (c.i < c.fin) {
      const q = c.v(), n = q >> 3;
      if (n === 1) nom = c.chaine();
      else if (n === 2) feats.push(c.sous());
      else if (n === 3) cles.push(c.chaine());
      else if (n === 4) vals.push(valeur(c.sous()));
      else if (n === 5) etendue = c.v();
      else c.passe(q & 7);
    }
    if (couches && !couches.includes(nom)) continue;
    const liste = (out[nom] = out[nom] || []);
    for (const f of feats) {
      const p = {};
      let t = 0, g = null;
      while (f.i < f.fin) {
        const q = f.v(), n = q >> 3;
        if (n === 2) { const s = f.sous(); while (s.i < s.fin) { const a = s.v(), b = s.v(); p[cles[a]] = vals[b]; } }
        else if (n === 3) t = f.v();
        else if (n === 4) g = f.sous();
        else f.passe(q & 7);
      }
      if (!g) continue;
      liste.push({ p, t, g: geometrie(g, t === 3), e: etendue });
    }
  }
  return out;
}

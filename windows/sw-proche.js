// Reçoit les notifications sur le téléphone du proche, même page fermée.
importScripts('js/canal.js');
const { ouvre, canaux, note } = self.AZZ_CANAL;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function recoit(donnees) {
  let titre = 'AZZ DRIVE', texte = 'Nouveau message', lien = '', id = '';
  try {
    const { c, m } = donnees.json(), k = (await canaux()).find((x) => x.id === c); id = c;
    const d = await ouvre(k.canal, m); titre = String(d.titre).slice(0, 80); texte = String(d.texte).slice(0, 240); lien = typeof d.lien === 'string' ? d.lien : '';
    await note({ t: d.t || Date.now(), titre, texte, lien });
  } catch { /* canal oublié ou message abîmé : le navigateur exige quand même une notification */ }
  for (const f of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) f.postMessage('message');
  return self.registration.showNotification(titre, { body: texte, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'azz-' + id.slice(0, 8), renotify: true, data: { lien } });
}
self.addEventListener('push', (e) => e.waitUntil(recoit(e.data)));
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const l = e.notification.data && e.notification.data.lien;
  // Seulement une page de ce site : le suivi du trajet, sinon la liste des messages
  const u = l && new URL(l, location.href).origin === location.origin ? l : 'proche.html'; e.waitUntil(self.clients.openWindow(u));
});

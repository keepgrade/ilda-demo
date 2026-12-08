/*
 * ILDA 휴대폰 알림. Workbox 서비스 워커가 importScripts 로 불러온다 (vite.config.ts).
 * 서버가 보내는 내용: { title, body, url, tag }
 */
const appUrl = path => new URL(String(path || '/').replace(/^\//, ''), self.registration.scope).href;
// 애플(iOS·맥 사파리)은 알림을 띄우지 않으면 알림 권한을 거둬 가므로 항상 띄운다
const APPLE = /iPhone|iPad|iPod|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Android/.test(self.navigator.userAgent);

self.addEventListener('push', event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : '' }; }
  const url = appUrl(d.url);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // 열려 있는 앱에는 바로 알려서 숫자·대화를 새로 불러오게 한다
    for (const w of wins) w.postMessage({ type: 'ilda:push', data: d });
    // 그 대화방을 이미 보고 있으면 알림은 띄우지 않는다
    const watching = wins.some(w => w.visibilityState === 'visible' && w.focused && w.url === url);
    if (watching && !APPLE) return;
    await self.registration.showNotification(d.title || 'ILDA', {
      body: d.body || '',
      tag: d.tag,
      renotify: Boolean(d.tag),
      icon: appUrl('icons/icon-192.png'),
      lang: 'ko',
      data: { url: d.url || '/' },
    });
  })());
});

// 알림을 누르면 그 화면을 연다. 앱이 열려 있으면 그 창으로
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(x => x.url.startsWith(self.registration.scope)) || wins[0];
    if (w) {
      await w.focus();
      w.postMessage({ type: 'ilda:open', path });
      return;
    }
    await self.clients.openWindow(appUrl(path));
  })());
});

// 브라우저가 알림 주소를 바꾸면 서버에 새 주소를 알린다
self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    const r = await fetch('/api/push/key', { credentials: 'include' });
    const { key } = await r.json();
    if (!key) return;
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4));
    const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, ch => ch.charCodeAt(0)) });
    await fetch('/api/push/subscribe', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
  })());
});

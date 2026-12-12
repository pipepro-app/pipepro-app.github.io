// Guarda os arquivos do app para abrir sem sinal. Os dados ficam no localStorage do app.
const VERSAO = 'pipe-pro-v0.6.0';
const MAPA = 'pipe-pro-mapa'; // imagens de satélite já vistas (ficam entre versões)
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'shp.js', 'pdf.js', 'manifest.webmanifest', 'img/logo-pipepro.png', 'img/fundo-login.webp', 'img/favicon.png', 'img/icon-192.png', 'img/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO && k !== MAPA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return; // chamadas à API passam direto
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // arquivos do app: tenta a rede (para pegar atualização) e cai no cache sem sinal
    e.respondWith(fetch(req).then(r => {
      const copia = r.clone();
      caches.open(VERSAO).then(c => c.put(req, copia));
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
  } else if (url.hostname === 'server.arcgisonline.com') {
    // satélite: usa o que já foi visto; sem sinal, o mapa mostra só os contornos
    e.respondWith(caches.open(MAPA).then(c => c.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      const copia = res.clone();
      caches.open(VERSAO).then(c => c.put(req, copia));
      return res;
    })));
  }
});

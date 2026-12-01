const cache = 'siget-v3';

const archivos = [
  '/',
  '/index.html',
  '/502.html',
  '/manifest.webmanifest',
  '/css/estilos.css',
  '/js/app.js',
  '/js/api.js',
  '/js/dom.js',
  '/js/iconos.js',
  '/js/instalacion.js',
  '/js/reintentar.js',
  '/js/vistas/acceso.js',
  '/js/vistas/administracion.js',
  '/js/vistas/auditorias.js',
  '/js/vistas/movimientos.js',
  '/js/vistas/panel.js',
  '/js/vistas/productos.js',
  '/iconos/icono.svg',
  '/iconos/icono-180.png',
  '/iconos/icono-192.png',
  '/iconos/icono-512.png',
  '/iconos/icono-maskable-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(cache).then((c) => c.addAll(archivos)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== cache).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function redPrimero(peticion) {
  const almacen = await caches.open(cache);
  try {
    const respuesta = await fetch(peticion);
    if (respuesta.ok) {
      await almacen.put(peticion, respuesta.clone());
    }
    return respuesta;
  } catch (error) {
    const guardada = await almacen.match(peticion, { ignoreSearch: true })
      ?? (peticion.mode === 'navigate' ? await almacen.match('/index.html') : undefined);
    if (guardada) {
      return guardada;
    }
    throw error;
  }
}

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }
  evento.respondWith(redPrimero(evento.request));
});

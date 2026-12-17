/* Pause PWA Service Worker —— 仅提供「应用外壳」离线能力与静态资源缓存。
   /api 与 /recaps 由后端动态提供，一律走网络，绝不缓存，保证数据最新。 */
const CACHE = 'pause-shell-v1'
const SHEL = ['/', '/index.html', '/manifest.webmanifest', '/app-icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHEL)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // 后端接口与日总结图：网络优先，绝不缓存，失败时才尝试离线壳
  if (url.origin === self.location.origin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/recaps/'))) {
    e.respondWith(fetch(req).then((res) => res).catch(() => caches.match('/')))
    return
  }

  // 页面导航：网络优先，离线时回退到缓存的壳
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone()
        caches.open(CACHE).then((c) => c.put('/index.html', copy))
        return res
      }).catch(() => caches.match('/'))
    )
    return
  }

  // 其余静态资源（含 Vite 带内容哈希的产物）：缓存优先 + 后台更新
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit
      return fetch(req).then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
    })
  )
})
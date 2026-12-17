const SHELL="birthday-shell-6b5df4cf66e2ca21f2a1",FILES=["/offline.html","/manifest.webmanifest","/app-fonts.css","/app-fonts.js","/ru22-icon-v2-167.png","/ru22-icon-v2-180.png","/ru22-icon-v2-192.png","/ru22-icon-v2-32.png","/ru22-icon-v2-512.png","/assets/index-B-BLQ-Qz.js","/assets/index-houX1t2h.css"],HD='birthday-hd-assets-v1',META='/__birthday_hd_manifest';
const grants=new Map();
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('birthday-shell-')&&n!==SHELL).map(n=>caches.delete(n))))])));
async function authorize(id){const saved=grants.get(id);if(saved&&Date.now()-saved<60000)return true;try{const r=await fetch('/api/v1/session',{credentials:'include',cache:'no-store'});if(r.ok){grants.set(id,Date.now());return true}}catch{}return false}
self.addEventListener('message',e=>{const port=e.ports[0];if(e.data?.type==='HD_PING'){port?.postMessage({version:1});return}if(e.data?.type==='HD_READY')e.waitUntil((async()=>{const ok=await authorize(e.source?.id||'');port?.postMessage({ok})})())});
async function fromHD(request,clientId){
 const u=new URL(request.url),media=u.pathname.startsWith('/api/v1/media/');
 if(media&&!await authorize(clientId))return fetch(request);
 // Native HEVC decoding can reject a synthetic cached 206 even when its
 // bytes match. Keep legacy players on the original server response. The
 // current bonus player reads a validated complete local Blob instead.
 if(u.pathname==='/api/v1/media/bonus-film')return fetch(request);
 const cache=await caches.open(HD),meta=await cache.match(META);if(!meta)return fetch(request);
 const manifest=await meta.json(),resource=manifest.resources.find(r=>new URL(r.url,self.location.origin).pathname===u.pathname);if(!resource)return fetch(request);
 const key=new URL(resource.url,self.location.origin);key.searchParams.set('hdv',resource.revision);const stored=await cache.match(key.href);if(!stored)return fetch(request);
 const range=request.headers.get('Range');if(!range)return stored;
 const blob=await stored.blob(),match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
 let start=match[1]?Number(match[1]):Math.max(0,blob.size-Number(match[2]));let end=match[1]?(match[2]?Math.min(Number(match[2]),blob.size-1):blob.size-1):blob.size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=blob.size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
 const headers=new Headers(stored.headers);headers.delete('Content-Encoding');headers.set('Content-Length',String(end-start+1));headers.set('Content-Range',`bytes ${start}-${end}/${blob.size}`);headers.set('Accept-Ranges','bytes');headers.set('X-Birthday-Cache','hit');return new Response(blob.slice(start,end+1),{status:206,headers});
}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET'||e.request.headers.has('X-Birthday-Preload'))return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));return}
 if(u.pathname.startsWith('/api/v1/media/')||u.pathname.startsWith('/assets/')||u.pathname.startsWith('/images/')||u.pathname.startsWith('/ru22-')){e.respondWith(fromHD(e.request,e.clientId));return}
 if(FILES.includes(u.pathname))e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});

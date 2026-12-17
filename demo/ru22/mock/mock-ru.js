/* 茹的22岁 · 纯前端演示层
 * 1) 用内存 store 顶替 Fetch API（/api/v1/*）
 * 2) 用内存 CacheStorage + 假 service worker 顶替 HD 资源下载门禁，
 *    这样在任何普通 http 页面（非安全上下文、手机局域网 IP）也能跑起来
 */
(function () {
  'use strict';
  var D = window.__RU22_DEMO__ || { experience: {}, state: {}, draws: [] };
  var state = JSON.parse(JSON.stringify(D.state));
  var pool = (D.draws || []).slice();
  var drawCount = 0;
  var session = { authenticated: true, participantId: 'demo' };

  /* ---------- 安全上下文 / service worker / caches 假实现 ---------- */
  try {
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  } catch (e) {}

  function FakeCache() { this.map = new Map(); }
  FakeCache.prototype._key = function (req) {
    if (typeof req === 'string') return new URL(req, location.href).href;
    return req && req.url ? req.url : String(req);
  };
  FakeCache.prototype.match = function (req) {
    var hit = this.map.get(this._key(req));
    return Promise.resolve(hit ? hit.clone() : undefined);
  };
  FakeCache.prototype.put = function (req, res) {
    this.map.set(this._key(req), res);
    return Promise.resolve();
  };
  FakeCache.prototype.add = function (req) {
    var self = this;
    return fetch(req).then(function (r) { return self.put(req, r); });
  };
  FakeCache.prototype.addAll = function (reqs) {
    var self = this;
    return Promise.all(reqs.map(function (r) { return self.add(r); }));
  };
  FakeCache.prototype.delete = function (req) {
    return Promise.resolve(this.map.delete(this._key(req)));
  };
  FakeCache.prototype.keys = function () {
    return Promise.resolve(Array.from(this.map.keys()).map(function (u) { return new Request(u); }));
  };

  var stores = new Map();
  var cachesStub = {
    open: function (name) {
      if (!stores.has(name)) stores.set(name, new FakeCache());
      return Promise.resolve(stores.get(name));
    },
    keys: function () { return Promise.resolve(Array.from(stores.keys())); },
    has: function (name) { return Promise.resolve(stores.has(name)); },
    delete: function (name) { return Promise.resolve(stores.delete(name)); },
    match: function (req) {
      var list = Array.from(stores.values());
      return (function next(i) {
        if (i >= list.length) return Promise.resolve(undefined);
        return list[i].match(req).then(function (r) { return r || next(i + 1); });
      })(0);
    }
  };
  try {
    Object.defineProperty(window, 'caches', { value: cachesStub, configurable: true });
  } catch (e) {
    try { window.caches = cachesStub; } catch (_) {}
  }

  var swController = {
    state: 'activated',
    scriptURL: new URL('sw.js', location.href).href,
    postMessage: function (data, transfer) {
      var ports = transfer || [];
      var reply = data && data.type === 'HD_PING' ? { ok: true, version: 1 } : { ok: true };
      setTimeout(function () {
        ports.forEach(function (p) { try { p.postMessage(reply); } catch (e) {} });
      }, 8);
    }
  };
  var swContainer = {
    controller: swController,
    ready: Promise.resolve({ active: swController, scope: new URL('./', location.href).href }),
    register: function () {
      return Promise.resolve({ scope: new URL('./', location.href).href, active: swController });
    },
    getRegistration: function () { return Promise.resolve(undefined); },
    getRegistrations: function () { return Promise.resolve([]); },
    addEventListener: function () {},
    removeEventListener: function () {},
    startMessages: function () {}
  };
  try {
    Object.defineProperty(navigator, 'serviceWorker', { value: swContainer, configurable: true });
  } catch (e) {
    try { navigator.serviceWorker = swContainer; } catch (_) {}
  }

  /* ---------- fetch 拦截 ---------- */
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  var requestId = 0;

  function respond(data, status) {
    return Promise.resolve(new Response(JSON.stringify({
      data: data, requestId: 'demo-' + (++requestId)
    }), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    }));
  }

  function fail(status, code, message) {
    return Promise.resolve(new Response(JSON.stringify({
      error: { code: code, message: message }, requestId: 'demo-' + (++requestId)
    }), {
      status: status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    }));
  }

  function body(init) {
    try {
      if (!init || !init.body) return {};
      if (typeof init.body === 'string') return JSON.parse(init.body);
      return {};
    } catch (e) { return {}; }
  }

  function bump() { state.version = (state.version || 0) + 1; }

  function drawOne() {
    if (!pool.length) return null;
    var item = pool[drawCount % pool.length];
    drawCount += 1;
    var record = {
      id: item.id + '-demo-' + drawCount,
      giftId: item.giftId,
      title: item.title,
      message: item.message,
      ordinal: state.draws.length + 1
    };
    state.draws.push(record);
    return record;
  }

  function api(path, init) {
    var method = (init && init.method) || 'GET';
    if (path === '/session') return respond(session);
    if (path === '/resources') return respond({ version: 'demo-1', resources: [], totalBytes: 0 });
    if (path === '/experience') return respond(D.experience);
    if (path === '/me/state') return respond(state);

    if (path === '/me/check-in' && method === 'PUT') {
      var b = body(init);
      state.birthdayInput = b.birthdayInput || state.birthdayInput;
      state.mood = b.mood || state.mood;
      bump();
      return respond(state);
    }
    if (path === '/me/progress' && method === 'PATCH') {
      var p = body(init);
      if (p.lastScene) state.lastScene = p.lastScene;
      if (p.completedSteps) {
        p.completedSteps.forEach(function (s) {
          if (state.completedSteps.indexOf(s) < 0) state.completedSteps.push(s);
        });
      }
      bump();
      return respond(state);
    }
    if (path === '/me/draws' && method === 'POST') {
      var draw = drawOne();
      if (!draw) return fail(409, 'GIFTS_EXHAUSTED', '心意已全部收到。');
      bump();
      return respond({ draw: draw, state: state, replayed: false });
    }
    if (path === '/me/photo' && method === 'PUT') {
      var file = null;
      try {
        if (init && init.body && init.body.get) file = init.body.get('photo');
      } catch (e) {}
      if (file) {
        state.photo = { url: URL.createObjectURL(file), version: (state.photoVersion || 0) + 1 };
      }
      state.photoVersion = (state.photoVersion || 0) + 1;
      bump();
      return respond(state);
    }
    return fail(404, 'NOT_FOUND', '演示环境没有这个接口。');
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    var u;
    try { u = new URL(url, location.href); } catch (e) { return realFetch ? realFetch(input, init) : Promise.reject(e); }
    if (u.origin === location.origin && u.pathname.indexOf('/api/v1/') === 0) {
      return api(u.pathname.slice('/api/v1'.length), init);
    }
    if (u.origin === location.origin && u.pathname.indexOf('/api/v1') === 0) {
      return api('/', init);
    }
    return realFetch ? realFetch(input, init) : Promise.reject(new Error('no fetch'));
  };

  /* ---------- 小提示：标题栏加一个演示标记 ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    var link = document.querySelector('link[rel="manifest"]');
    if (link) link.href = './manifest.webmanifest';
  });
})();

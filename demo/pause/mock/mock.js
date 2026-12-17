/* Pause · 离线演示补丁
 * 只做一件事：把前端发出的 /api/* 请求接到本机静态快照上。
 * 产品代码与构建产物一行未改；没有 Node 服务，也没有任何外部请求。
 * AI 分析由本地规则生成（离线演示用），不是真实模型输出。
 */
(function () {
  'use strict';

  var nativeFetch = window.fetch.bind(window);
  var BASE = new URL('./mock/api/', document.baseURI).href;
  var cache = {};
  var events = null;
  var nextId = 9000;

  function load(name) {
    if (cache[name]) return cache[name];
    cache[name] = nativeFetch(BASE + name + '.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('fixture ' + name + ' ' + r.status);
        return r.text();
      })
      .then(function (txt) { return JSON.parse(txt.replace(/^\uFEFF/, '')); });
    return cache[name];
  }

  function json(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clamp(n) { return Math.max(0, Math.min(10, Math.round(n))); }
  function cut(s, n) { s = String(s).trim(); return s.length > n ? s.slice(0, n) + '…' : s; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function nowStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function hit(t, list) {
    for (var i = 0; i < list.length; i++) if (t.indexOf(list[i]) >= 0) return true;
    return false;
  }

  /* ---------- 本地规则：把一段话拆成产品要的那份结构 ---------- */
  var ANX = ['焦虑', '紧张', '慌', '担心', '害怕', '不安', '忐忑', '压力', '怕'];
  var ANG = ['烦', '生气', '愤怒', '委屈', '崩溃', '受不了', '火大', '气死', '憋'];
  var SAD = ['难过', '失落', '想哭', '难受', '孤单', '孤独', '低落', '没意思', '空'];
  var TIRE = ['累', '疲惫', '困', '撑不住', '没力气', '熬夜', '熬'];
  var HEAVY = ['工作', '老板', '领导', '同事', '客户', '考试', '论文', '面试', '离职', '裁', '钱', '房租', '贷款', '分手', '吵架', '家人', '生病', '医院', '毕业', '项目'];
  var URG = ['现在', '马上', '立刻', '今天', '今晚', '明天', '截止', 'deadline', '来不及', '赶紧', '必须', '刚'];
  var OTHER = ['他', '她', '他们', '别人', '对方', '朋友', '同学', '老师', '群里'];

  function emotionOf(t) {
    var out = [];
    if (hit(t, ANX)) out.push('焦虑、紧张');
    if (hit(t, ANG)) out.push('烦躁、委屈');
    if (hit(t, SAD)) out.push('低落、难受');
    if (hit(t, TIRE)) out.push('疲惫');
    return out.length ? out.slice(0, 2).join('、') : '有点不安';
  }

  function analyze(text) {
    var t = String(text || '').trim();
    var strong = /非常|特别|太|超级|完全|极度|崩溃|受不了|根本|真的/.test(t);
    var heavy = hit(t, HEAVY);
    var urgent = hit(t, URG);
    var other = hit(t, OTHER);
    var neg = /不|没|错|失败|搞砸|完蛋|丢人|尴尬/.test(t);

    var impact = heavy ? 6 : 3;
    if (/裁|离职|分手|生病|医院|考试|论文|截止|房租/.test(t)) impact += 1;
    impact = clamp(impact);

    var urgency = urgent ? 7 : 3;
    if (/马上|立刻|来不及|截止|deadline/.test(t)) urgency += 1;
    urgency = clamp(urgency);

    var intensity = clamp(5 + (strong ? 2 : 0) + (/[!！]/.test(t) ? 1 : 0) + (hit(t, ANG) || hit(t, SAD) ? 1 : 0));
    var controllability = clamp((other ? 4 : 7) - (heavy ? 1 : 0));
    var persistence = clamp(3 + (heavy ? 2 : 0) + (urgent ? 1 : 0));

    var priority;
    if (impact >= 7 && urgency >= 7) priority = 'L4';
    else if (impact >= 6 && urgency >= 6) priority = 'L3';
    else if (impact <= 3 && urgency <= 3) priority = 'L1';
    else priority = 'L2';

    var mode;
    if (priority === 'L4' || priority === 'L3') mode = 'solving';
    else if (intensity >= 7) mode = 'stabilizing';
    else if (intensity >= 5 || neg) mode = 'analyzing';
    else mode = 'listening';

    var seg = t.split(/[。！？；\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
    var facts = (seg.length ? seg : [t]).slice(0, 3).map(function (x) { return cut(x, 70); });

    var interpretations = [];
    if (neg) interpretations.push('（推测）你正在用「我是不是做错了」来解释这件事');
    if (other) interpretations.push('（推测）你把对方的反应理解成了对自己的评价');
    interpretations.push('（推测）你担心它带来的后果，比它现在已经造成的后果更糟');
    interpretations = interpretations.slice(0, 3);

    var predictions = ['（推测）如果此刻继续在脑子里重播，情绪会比事情本身先变糟'];
    if (urgent) predictions.push('（推测）拖到必须处理的那一刻，可选项通常会比现在更少');
    else predictions.push('（推测）事情大概率会按它自己的节奏推进，不会因为你今晚想通或想不通而改变');

    var unknowns = [];
    if (other) unknowns.push('对方现在的状态和他真实的打算');
    unknowns.push('这件事接下来最可能怎么发展');
    unknowns.push('你手上还缺哪一个能一锤定音的信息');
    unknowns = unknowns.slice(0, 3);

    var opening;
    var analysis;
    if (mode === 'stabilizing') {
      opening = '先不急着把这件事想明白，你现在这个状态，稳住比想清楚更要紧。';
      analysis = '情绪强度到了 ' + intensity + '/10，而现实影响是 ' + impact + '/10。也就是说，先压到你的不是事情本身，而是它带来的感觉。这个阶段越想越乱，把身体稳下来比继续分析更划算——你真正能决定的，是现在做什么、什么时候再处理它。';
    } else if (mode === 'solving') {
      opening = '这件事确实需要处理，我们直接看现在能动的第一步。';
      analysis = '现实影响 ' + impact + '/10、紧急程度 ' + urgency + '/10，已经进入需要处理的区间。安慰解决不了它，能解决它的是具体动作。先把「今天之内能推进的一步」挑出来，其余的先排到后面。';
    } else if (mode === 'analyzing') {
      opening = '先拆开看：哪些是已经发生的，哪些是你脑子里的推演。';
      analysis = '现实影响 ' + impact + '/10，紧急程度 ' + urgency + '/10，都还在中等范围。它值得被想清楚，但不值得被反复重播。把「确定知道的」和「我猜的」分成两栏，通常情绪会跟着降下来——因为大部分重量来自第二栏。';
    } else {
      opening = '这件事在你心里占了一点位置，不过它现在还没有那么大。';
      analysis = '从你现在给的信息看，现实影响 ' + impact + '/10、紧急程度 ' + urgency + '/10，属于可以先放一放的类型。你不需要马上得出结论，也不用马上做对什么。今天先过完，明天再看它还剩下多少分量。';
    }

    var alts = [];
    if (other) alts.push('对方的反应可能更多和他自己的状态有关，而不一定是在针对你。');
    alts.push('你现在的判断建立在很少的信息上，再多等一会儿，信息会自己变。');
    alts.push('就算结果不理想，也只说明这件事没做成，不等于你这个人被否定了。');
    alts = alts.slice(0, 3);

    var solution;
    if (mode === 'solving') {
      solution = [
        { title: '写下今天必须推进的那一件事', why: '现实影响高的时候，行动比感受更能降低焦虑', how: '只写一件，具体到「打开哪个文件、发给谁、几点前」。' },
        { title: '把剩下的任务拆成 15 分钟一块', why: '压力常常来自模糊的总量，而不是单块工作', how: '列出三块，做完一块就划掉，不提前想下一块。' },
        { title: '遇到卡点时只问一个具体问题', why: '减少在「万一不行」上的空转', how: '把「怎么办」换成「下一步我需要谁给我哪个信息」。' },
      ];
    } else if (mode === 'stabilizing') {
      solution = [
        { title: '做三次慢呼吸，把注意力放回身体', why: '先降生理唤醒，情绪才不会替你下结论', how: '吸气 4 秒、停 2 秒、呼气 6 秒，重复三次，脚踩实地面。' },
        { title: '把手机放到够不着的地方十分钟', why: '反复查看会让同一件事在脑子里重播', how: '定一个 10 分钟计时，这段时间只做一件不用动脑的小事。' },
        { title: '只写事实那一栏，不写猜测', why: '把事实和推演分开，重量会立刻变轻', how: '写三行「已经发生的」，写完就停。' },
      ];
    } else if (mode === 'analyzing') {
      solution = [
        { title: '画两栏：确定知道的 / 我猜的', why: '大部分情绪重量来自第二栏', how: '每条猜测后面补一句「我凭什么这么确定」，答不上来的就先放下。' },
        { title: '给这件事一个「再想」的时间点', why: '避免它在一天里反复插队', how: '定今晚或明早的一个时间，在此之前想到就记一行，不展开。' },
        { title: '找一个人只说事实，不下结论', why: '说出口会自动整理，也容易被校准', how: '用三句话讲完发生了什么，讲完先问对方「你觉得我还漏了什么」。' },
      ];
    } else {
      solution = [
        { title: '先允许它就这样，不急着处理', why: '影响有限的事，处理成本可能比它本身更高', how: '对自己说一句「这件事可以明天再说」，然后去做手上的事。' },
        { title: '把今天剩下的一件小事做完', why: '具体的完成感比反复思考更能稳住状态', how: '挑一件 20 分钟内能结束的事，做完就停。' },
        { title: '睡前写一行今天还算顺利的地方', why: '给一天一个不依赖这件事的收尾', how: '一句话就够，不用总结，也不用有意义。' },
      ];
    }

    var nextAction = {
      solving: '现在写下今天必须推进的一件事，然后只做它的第一步。',
      stabilizing: '先做三次慢呼吸，再把手机放远十分钟。',
      analyzing: '画两栏「已知 / 我猜的」，把猜测逐条标上依据。',
      listening: '先不处理它，去做一件 20 分钟内能结束的小事。',
    }[mode];

    return {
      opening_message: opening,
      emotion: emotionOf(t),
      event_summary: cut(seg[0] || t, 48),
      facts: facts,
      interpretations: interpretations,
      predictions: predictions,
      unknowns: unknowns,
      real_impact: impact,
      urgency: urgency,
      emotion_intensity: intensity,
      controllability: controllability,
      persistence: persistence,
      priority: priority,
      mode: mode,
      analysis: analysis,
      alternative_perspectives: alts,
      solution: solution,
      next_action: nextAction,
    };
  }

  /* ---------- 路由 ---------- */
  async function route(path, method, body) {
    var url = path;

    if (url === '/api/health') return json(await load('health'));

    if (url === '/api/greeting') return json(await load('greeting'));

    if (url.indexOf('/api/analyze') === 0) {
      var text = (body && typeof body.text === 'string') ? body.text : '';
      if (!text.trim()) return json({ ok: false, error: '内容不能为空' }, 400);
      await wait(1400);
      return json({ ok: true, data: analyze(text) });
    }

    if (url.indexOf('/api/events/save') === 0) {
      var a = body && body.analysis;
      var raw = (body && typeof body.text === 'string') ? body.text.trim() : '';
      if (!a || !raw) return json({ ok: false, error: '缺少 text 或 analysis' }, 400);
      var list = await load('events');
      if (!events) events = list.events;
      var ev = {
        id: nextId++,
        name: cut(a.event_summary || raw, 60),
        date: today(),
        raw: raw,
        status: 'recorded',
        created_at: nowStr(),
        emotion: a.emotion,
        event_summary: a.event_summary,
        priority: a.priority,
        mode: a.mode,
        real_impact: a.real_impact,
        urgency: a.urgency,
        emotion_intensity: a.emotion_intensity,
        controllability: a.controllability,
        persistence: a.persistence,
        next_action: a.next_action,
        analysis: a.analysis,
      };
      events.unshift(ev);
      return json({ ok: true, event_id: ev.id, conversation_id: 1 });
    }

    if (url.indexOf('/api/events') === 0) {
      var e = await load('events');
      return json({ ok: true, events: events || e.events });
    }

    if (url.indexOf('/api/growth/pause') === 0) return json({ ok: true });

    if (/^\/api\/growth\/\d+/.test(url)) return json(await load('growth'));

    if (url.indexOf('/api/daily-practice/complete') === 0) {
      var d = JSON.parse(JSON.stringify(await load('daily')));
      d.practice.completed = true;
      d.practice.completed_at = nowStr();
      d.practice.feedback = (body && body.feedback) || null;
      d.stats.todayCompleted = true;
      d.stats.weekCompleted = (d.stats.weekCompleted || 0) + 1;
      d.stats.streak = (d.stats.streak || 0) + 1;
      return json(d);
    }

    if (url.indexOf('/api/daily-practice') === 0) return json(await load('daily'));

    if (url.indexOf('/api/daily-recap/generate') === 0) {
      await wait(900);
      return json(await load('recap'));
    }

    if (url.indexOf('/api/daily-recap') === 0) {
      var r = await load('recap');
      return json(r);
    }

    if (/^\/api\/users\/\d+\/profile/.test(url)) {
      var p = await load('profile');
      if (method === 'PUT') {
        Object.assign(p.user, body || {});
        return json({ ok: true, user: p.user });
      }
      return json(p);
    }

    if (/^\/api\/users\/\d+\/goals/.test(url)) {
      var g = await load('profile');
      if (method === 'PUT') {
        var goals = Array.isArray(body) ? body : (body && body.goals) || [];
        return json({ ok: true, goals: goals });
      }
      return json({ ok: true, goals: g.goals || [] });
    }

    if (/^\/api\/users\/\d+\/recap/.test(url)) return json(await load('recap'));

    if (url.indexOf('/api/conversations') === 0) return json({ ok: true, conversation_id: 1 });

    return json({ ok: true });
  }

  window.fetch = function (input, init) {
    var req = (typeof input === 'string') ? { url: input, method: (init && init.method) || 'GET' }
      : { url: input && input.url, method: (init && init.method) || (input && input.method) || 'GET' };
    var raw = req.url || '';
    var path = raw;
    try { path = new URL(raw, location.href).pathname + (new URL(raw, location.href).search || ''); } catch (e) {}

    if (path.indexOf('/api/') !== 0) return nativeFetch(input, init);

    var body = init && init.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    var p = path.split('?')[0];
    return route(p, (req.method || 'GET').toUpperCase(), body).catch(function (err) {
      return json({ ok: false, error: String(err && err.message || err) }, 500);
    });
  };

  document.title = 'Pause · 离线演示';
})();

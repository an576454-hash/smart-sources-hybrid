import DASHBOARD from './dashboard.js';

const MAX_PER_CRON = 3;
const memCache = new Map();
const UA = 'SmartSourcesHybrid/1.0';

// ---------- Supabase REST ----------
async function db(env, path, { method = 'GET', body, prefer } = {}) {
  const key = env.SUPABASE_SECRET_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json', 'User-Agent': UA };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // legacy service_role
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`database ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

// ---------- Adapters: raw text -> normalized items ----------
const clean = (s = '') => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&amp;/g, '&').trim();
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 200);
const isoDate = s => { const d = new Date(s); return s && !isNaN(d) ? d.toISOString() : null; };
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : null);
const dig = (obj, path) => (path ? String(path).split('.').reduce((o, k) => o?.[k], obj) : obj);

export const adapters = {
  frankfurter(text) {
    return JSON.parse(text).map(r => ({
      kind: 'reference_rate', key: `rate:${r.base}:${r.quote}:${r.date}`,
      title: `${r.base}/${r.quote}`, value: r.rate, published_at: isoDate(r.date),
      data: { base: r.base, quote: r.quote, rate_date: r.date, note: 'reference rate, not bank buy/sell' },
      url: 'https://frankfurter.dev',
    }));
  },
  opentdb(text) {
    const j = JSON.parse(text);
    if (j.response_code !== 0) throw new Error(`opentdb response_code ${j.response_code}`);
    const d = decodeURIComponent;
    return j.results.map(q => ({
      kind: 'question', key: `q:${norm(d(q.question))}`, title: d(q.question),
      data: { category: d(q.category), difficulty: d(q.difficulty), correct: d(q.correct_answer),
        incorrect: q.incorrect_answers.map(d), license: 'CC BY-SA 4.0', attribution: 'Open Trivia Database' },
      url: 'https://opentdb.com',
    }));
  },
  // Egyptian bank/dealer buy-sell rates. One item per currency, latest values only (no per-seller history).
  daleelak(text) {
    const list = JSON.parse(text).assets;
    if (!Array.isArray(list)) throw new Error('daleelak: assets missing');
    const num = v => (typeof v === 'number' && v > 0 ? v : null);
    return list.filter(a => /^[A-Z]{3}-EGP$/.test(a.id || '') && Array.isArray(a.sellers)).map(a => {
      const base = a.id.slice(0, 3);
      const sellers = a.sellers.map(s => ({ name: s.seller, name_ar: s.sellerAr, buy: num(s.buy), sell: num(s.sell) }))
        .filter(s => s.name && (s.buy || s.sell));
      return { kind: 'bank_rate', key: `bank:${base}`, title: `${base}/EGP`, published_at: isoDate(a.observedAt),
        url: 'https://getdaleelak.com',
        data: { base, quote: 'EGP', observed_at: a.observedAt, sellers, attribution: 'Daleelak',
          note: 'indicative rates, not financial advice' } };
    }).filter(i => i.data.sellers.length);
  },
  thesportsdb(text) {
    return (JSON.parse(text).events || []).map(e => ({
      kind: 'event', key: `event:${norm(e.strEvent)}:${e.dateEvent}`, title: e.strEvent,
      published_at: null,
      data: { league: e.strLeague, date: e.dateEvent, time_utc: e.strTime, home_score: e.intHomeScore,
        away_score: e.intAwayScore, attribution: 'TheSportsDB' },
      url: 'https://www.thesportsdb.com',
    }));
  },
  rss(text) {
    const blocks = text.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g);
    if (!blocks) throw new Error('not an RSS/Atom feed');
    return blocks.slice(0, 30).map(b => {
      const tag = n => clean(b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`))?.[1]);
      const title = tag('title');
      const link = tag('link') || clean(b.match(/<link[^>]*href="([^"]+)"/)?.[1]);
      // headline + link only: no article bodies are copied
      return { kind: 'headline', key: `h:${norm(title)}`, title, url: safeUrl(link),
        published_at: isoDate(tag('pubDate') || tag('published') || tag('updated')), data: {} };
    }).filter(i => i.title);
  },
  // generic JSON: config = {items, title, value, date, url, kind}
  json(text, config = {}) {
    const list = dig(JSON.parse(text), config.items);
    if (!Array.isArray(list)) throw new Error('config.items does not point to an array');
    return list.slice(0, 100).map(r => {
      const title = String(dig(r, config.title || 'title') ?? '');
      const raw = config.value ? dig(r, config.value) : undefined;
      const date = config.date ? dig(r, config.date) : undefined;
      return { kind: config.kind || 'record', key: `j:${norm(title)}:${String(date ?? '').slice(0, 10)}`, title,
        value: raw === undefined || raw === null || isNaN(Number(raw)) ? null : Number(raw),
        published_at: isoDate(date), url: safeUrl(config.url ? dig(r, config.url) : null), data: {} };
    }).filter(i => i.title);
  },
};

async function fetchSource(source) {
  if (!source.url.startsWith('https://')) throw new Error('only https sources are allowed');
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(source.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (res.ok) return await res.text();
      last = new Error(`source HTTP ${res.status}`);
      if (res.status < 500) break; // do not hammer 4xx / 429
    } catch (e) { last = e; }
  }
  throw last;
}

function parse(source, text) {
  const list = adapters[source.adapter](text, source.config || {});
  const unique = [...new Map(list.map(i => [i.key, i])).values()];
  if (!unique.length) throw new Error('source returned no items');
  return unique;
}

export async function runSource(env, source) {
  const started = Date.now();
  const nextAt = mins => new Date(Date.now() + mins * 60000).toISOString();
  try {
    const items = parse(source, await fetchSource(source));
    const now = new Date().toISOString();
    await db(env, 'items?on_conflict=source_id,dedupe_key', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: items.map(i => ({ source_id: source.id, category: source.category, kind: i.kind, dedupe_key: i.key,
        title: i.title, value: i.value ?? null, data: i.data, url: i.url ?? null,
        published_at: i.published_at ?? null, last_seen_at: now })),
    });
    await db(env, 'rpc/refresh_verification', { method: 'POST', body: { p_category: source.category } });
    await db(env, `sources?id=eq.${source.id}`, { method: 'PATCH', body: {
      status: 'ok', consecutive_failures: 0, last_error: null, last_success_at: now,
      next_run_at: nextAt(source.interval_minutes) } });
    await db(env, 'runs', { method: 'POST', body: { source_id: source.id, ok: true,
      item_count: items.length, duration_ms: Date.now() - started } });
    return { ok: true, items: items.length };
  } catch (e) {
    const error = String(e.message || e).slice(0, 300);
    // old data stays untouched; retry sooner
    await db(env, `sources?id=eq.${source.id}`, { method: 'PATCH', body: {
      status: 'error', consecutive_failures: (source.consecutive_failures || 0) + 1, last_error: error,
      next_run_at: nextAt(30) } });
    await db(env, 'runs', { method: 'POST', body: { source_id: source.id, ok: false,
      duration_ms: Date.now() - started, error } });
    if (source.backup_source_id) {
      await db(env, `sources?id=eq.${Number(source.backup_source_id)}&enabled=is.true&terms_verified=is.true`,
        { method: 'PATCH', body: { next_run_at: new Date().toISOString() } });
    }
    return { ok: false, error };
  }
}

export async function runDue(env) {
  const due = await db(env, `sources?enabled=is.true&terms_verified=is.true&next_run_at=lte.${new Date().toISOString()}&order=next_run_at.asc&limit=${MAX_PER_CRON}`);
  for (const s of due) await runSource(env, s);
  return due.length;
}

// ---------- HTTP ----------
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'X-API-Key, Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data),
  { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra } });
export const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

async function publicApi(req, env, url) {
  const key = req.headers.get('X-API-Key');
  if (!key) return json({ error: 'missing X-API-Key' }, 401, CORS);
  const [app] = await db(env, `apps?key_hash=eq.${await sha256(key)}&active=is.true&select=id,category`);
  if (!app) return json({ error: 'invalid key' }, 401, CORS);
  if (url.pathname !== '/v1/items') return json({ error: 'not found' }, 404, CORS);

  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit')) || 20, 1), 100);
  const kind = (url.searchParams.get('kind') || '').replace(/[^a-z_]/g, '');
  const verified = url.searchParams.get('verified') === '1';
  const cacheKey = `${app.category}|${limit}|${kind}|${verified}`;
  let hit = memCache.get(cacheKey);
  if (!hit || Date.now() - hit.at > 60000) {
    let q = `items?category=eq.${encodeURIComponent(app.category)}&order=published_at.desc.nullslast,last_seen_at.desc&limit=${limit}`
      + '&select=kind,title,value,data,url,published_at,last_seen_at,verification,sources(name,reliability)';
    if (kind) q += `&kind=eq.${kind}`;
    if (verified) q += '&verification=eq.corroborated';
    hit = { at: Date.now(), body: { app: app.id, fetched_at: new Date().toISOString(), items: await db(env, q) } };
    memCache.set(cacheKey, hit);
  }
  return json(hit.body, 200, { ...CORS, 'Cache-Control': 'private, max-age=60' });
}

const FIELDS = ['name', 'url', 'adapter', 'category', 'config', 'interval_minutes', 'reliability',
  'enabled', 'terms_verified', 'terms_note', 'backup_source_id'];
const pick = o => Object.fromEntries(FIELDS.filter(f => f in o).map(f => [f, o[f]]));

async function adminApi(req, env, url) {
  const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 16 || await sha256(token) !== await sha256(env.ADMIN_TOKEN))
    return json({ error: 'unauthorized' }, 401);
  const [, , , resource, id, action] = url.pathname.split('/'); // /admin/api/<resource>/<id>/<action>
  const body = ['POST', 'PATCH'].includes(req.method) ? await req.json().catch(() => ({})) : {};

  if (resource === 'overview' && req.method === 'GET') {
    const [stats, sources, runs, apps] = await Promise.all([
      db(env, 'rpc/engine_stats', { method: 'POST', body: {} }),
      db(env, 'sources?order=id.asc'),
      db(env, 'runs?order=id.desc&limit=20&select=ok,item_count,duration_ms,error,created_at,sources(name)'),
      db(env, 'apps?order=id.asc&select=id,name,category,active,key_hash'),
    ]);
    return json({ stats, sources, runs, apps: apps.map(({ key_hash, ...a }) => ({ ...a, has_key: !!key_hash })) });
  }
  if (resource === 'sources') {
    if (req.method === 'POST' && !id) {
      const s = pick(body);
      if (!s.name || !String(s.url).startsWith('https://') || !adapters[s.adapter] || !s.category)
        return json({ error: 'name, https url, adapter, category are required' }, 400);
      return json(await db(env, 'sources', { method: 'POST', body: s, prefer: 'return=representation' }), 201);
    }
    const n = Number(id);
    if (!Number.isInteger(n)) return json({ error: 'bad id' }, 400);
    const [source] = await db(env, `sources?id=eq.${n}`);
    if (!source) return json({ error: 'not found' }, 404);
    if (action === 'test' && req.method === 'POST') { // fetch + parse only, nothing saved
      try { const items = parse(source, await fetchSource(source)); return json({ ok: true, count: items.length, sample: items[0] }); }
      catch (e) { return json({ ok: false, error: String(e.message || e) }); }
    }
    if (action === 'run' && req.method === 'POST') {
      if (!source.enabled || !source.terms_verified) return json({ error: 'enable the source first' }, 400);
      return json(await runSource(env, source));
    }
    if (req.method === 'PATCH') {
      const changes = pick(body);
      const next = { ...source, ...changes };
      if (next.enabled && !next.terms_verified) return json({ error: 'verify the source terms before enabling' }, 400);
      if (!String(next.url).startsWith('https://')) return json({ error: 'https only' }, 400);
      await db(env, `sources?id=eq.${n}`, { method: 'PATCH', body: changes });
      return json({ ok: true });
    }
    if (req.method === 'DELETE') { await db(env, `sources?id=eq.${n}`, { method: 'DELETE' }); return json({ ok: true }); }
  }
  if (resource === 'apps' && action === 'key' && req.method === 'POST') {
    const key = 'ssh_' + [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    const rows = await db(env, `apps?id=eq.${encodeURIComponent(id)}`,
      { method: 'PATCH', body: { key_hash: await sha256(key) }, prefer: 'return=representation' });
    return rows.length ? json({ key }) : json({ error: 'not found' }, 404);
  }
  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      if (url.pathname === '/' || url.pathname === '/admin')
        return new Response(DASHBOARD, { headers: { 'Content-Type': 'text/html; charset=utf-8',
          'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
      if (url.pathname === '/health') return json({ ok: true, time: new Date().toISOString() });
      if (url.pathname.startsWith('/admin/api/')) return await adminApi(req, env, url);
      if (url.pathname.startsWith('/v1/') && req.method === 'GET') return await publicApi(req, env, url);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(e);
      // details only for admin routes
      return json({ error: url.pathname.startsWith('/admin/') ? String(e.message) : 'internal error' }, 500, CORS);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await runDue(env);
      const d = new Date(event.scheduledTime);
      if (d.getUTCHours() === 3 && d.getUTCMinutes() < 15) await db(env, 'rpc/cleanup_old', { method: 'POST', body: {} });
    })());
  },
};

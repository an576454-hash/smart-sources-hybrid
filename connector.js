// Small connector for your apps. The app key is read-only and limited to the app's category.
// Note: any key shipped inside HTML/JS can be seen by users. Rotate it from the dashboard if abused.
// NEVER put SUPABASE_SECRET_KEY or ADMIN_TOKEN in an app.
export function createSmartSources({ baseUrl, apiKey, ttlMs = 5 * 60 * 1000 }) {
  const cache = new Map();
  return async function getItems({ kind, limit = 20, verified = false } = {}) {
    const q = new URLSearchParams({ limit });
    if (kind) q.set('kind', kind);
    if (verified) q.set('verified', '1');
    const key = q.toString();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
    try {
      const res = await fetch(`${baseUrl}/v1/items?${key}`, { headers: { 'X-API-Key': apiKey } });
      if (!res.ok) throw new Error(`SmartSources ${res.status}`);
      const data = await res.json();
      cache.set(key, { at: Date.now(), data });
      return data;
    } catch (e) {
      if (hit) return { ...hit.data, stale: true }; // last good data
      throw e;
    }
  };
}

// Remote operational state store backed 100% by PostgreSQL (table: app_shared_state)
// Replaces browser localStorage for business data so all devices/browsers share the deployed DB.

const API_BASE = '/api/app-state';

const memoryCache = new Map();
let hydrated = false;
let hydratePromise = null;

function cloneValue(val) {
  if (val === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

async function fetchJson(url = '', method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
  };
  if (body !== null && body !== undefined) {
    opts.body = JSON.stringify(body);
  }
  const resp = await fetch(`${API_BASE}${url}`, opts);
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`AppState API ${resp.status}: ${txt}`);
  }
  return resp.status === 204 ? null : resp.json();
}

function sameValue(a, b) {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

// Gộp các lần ghi dồn dập vào cùng một khóa: chỉ gửi giá trị cuối cùng sau một khoảng nghỉ ngắn.
const WRITE_DELAY_MS = 300;
const pendingWrites = new Map();

function scheduleWrite(key) {
  const existing = pendingWrites.get(key);
  if (existing) {
    clearTimeout(existing.timer);
  }
  const entry = existing || {};
  if (!existing) {
    entry.promise = new Promise((resolve) => { entry.resolve = resolve; });
  }
  entry.timer = setTimeout(() => {
    pendingWrites.delete(key);
    const value = memoryCache.get(key);
    fetchJson(`/${encodeURIComponent(key)}`, 'PUT', { value })
      .catch((err) => {
        console.warn(`[remoteStateStore] Save "${key}" warning:`, err.message);
        return null;
      })
      .then(entry.resolve);
  }, WRITE_DELAY_MS);
  pendingWrites.set(key, entry);
  return entry.promise;
}

function notifyUpdated(key) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('nexusport:remote_state_updated', { detail: { key } }));
}

export const remoteStateStore = {
  isHydrated: () => hydrated,

  hydrate: async (force = false) => {
    if (hydratePromise && !force) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const res = await fetchJson('', 'GET');
        const data = res?.data && typeof res.data === 'object' ? res.data : {};
        memoryCache.clear();
        Object.entries(data).forEach(([k, v]) => {
          memoryCache.set(k, v);
        });
        hydrated = true;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('nexusport:remote_state_updated', { detail: { hydrated: true } }));
          window.dispatchEvent(new CustomEvent('nexusport:manifest_synced', { detail: { type: 'REMOTE_STATE_HYDRATED' } }));
        }
        return data;
      } catch (err) {
        console.warn('[remoteStateStore] Hydrate warning:', err.message);
        return {};
      } finally {
        hydratePromise = null;
      }
    })();
    return hydratePromise;
  },

  get: (key, fallback = null) => {
    if (!hydrated && !hydratePromise && typeof window !== 'undefined') {
      remoteStateStore.hydrate().catch(() => {});
    }
    if (!memoryCache.has(key)) return cloneValue(fallback);
    const val = memoryCache.get(key);
    return val === null || val === undefined ? cloneValue(fallback) : cloneValue(val);
  },

  set: (key, value) => {
    const copy = cloneValue(value);
    // Giá trị không đổi: không ghi lên server và không phát sự kiện (tránh vòng lặp đồng bộ -> ghi -> sự kiện -> đồng bộ)
    if (memoryCache.has(key) && sameValue(memoryCache.get(key), copy)) {
      return pendingWrites.get(key)?.promise || Promise.resolve(null);
    }
    memoryCache.set(key, copy);
    notifyUpdated(key);
    return scheduleWrite(key);
  },

  remove: (key) => {
    const pending = pendingWrites.get(key);
    if (pending) { clearTimeout(pending.timer); pendingWrites.delete(key); pending.resolve(null); }
    memoryCache.delete(key);
    notifyUpdated(key);
    return fetchJson(`/${encodeURIComponent(key)}`, 'DELETE').catch((err) => {
      console.warn(`[remoteStateStore] Delete "${key}" warning:`, err.message);
      return null;
    });
  },

  clearAll: () => {
    pendingWrites.forEach((p) => { clearTimeout(p.timer); p.resolve(null); });
    pendingWrites.clear();
    memoryCache.clear();
    notifyUpdated('*');
    return fetchJson('', 'DELETE').catch((err) => {
      console.warn('[remoteStateStore] ClearAll warning:', err.message);
      return null;
    });
  },
};

if (typeof window !== 'undefined') {
  remoteStateStore.hydrate().catch(() => {});
}

/**
 * The service (api/share/[id].js) on this computer, for tests: a stand-in for the Redis
 * store that knows only the commands the service uses.
 */
import service from '../api/share/[id].js';

const STORE = 'http://store.test';

export function localService() {
  /** key -> { fields, until } */
  const kept = new Map();
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const at = (key) => {
    if (kept.has(key) && kept.get(key).until <= now()) kept.delete(key);
    return kept.get(key);
  };
  const open = (key) => at(key) ?? kept.set(key, { fields: new Map(), until: Infinity }).get(key);
  const commands = {
    HGET: (key, field) => at(key)?.fields.get(field) ?? null,
    HMGET: (key, ...fields) => fields.map((f) => at(key)?.fields.get(f) ?? null),
    HSET: (key, field, value) => { open(key).fields.set(field, value); return 1; },
    HSETNX: (key, field, value) => { if (at(key)?.fields.has(field)) return 0; open(key).fields.set(field, value); return 1; },
    HDEL: (key, field) => (at(key)?.fields.delete(field) ? 1 : 0),
    EXPIRE: (key, seconds) => { if (!at(key)) return 0; at(key).until = now() + seconds * 1000; return 1; },
  };
  const outside = globalThis.fetch;
  process.env.KV_REST_API_URL = STORE;
  process.env.KV_REST_API_TOKEN = 'test';
  globalThis.fetch = async (url, init) => (String(url) === `${STORE}/pipeline`
    ? Response.json(JSON.parse(init.body).map(([name, ...args]) => ({ result: commands[name](...args) })))
    : outside(url, init));
  return {
    kept,
    later: (days) => { ahead += days * 86_400_000; },
    fetch: (url, init) => service.fetch(new Request(url, init)),
  };
}

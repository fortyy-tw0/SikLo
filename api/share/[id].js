/**
 * Holds shared calendars, one small locked text for each link, so a link can stay the same
 * while its dates change. A Vercel Function beside the website, with an Upstash Redis store.
 *
 * It cannot read what it holds. The key is made from the part of the link after "#" and the
 * code, and neither is ever sent here (lib/share.ts). It stores no names, accounts or
 * internet addresses. What it can see: that some calendar was updated or fetched, and when.
 * Vercel, which runs it, sees the internet address of each visit, as it does for the website.
 *
 *   PUT    /api/share/<id>   the locked text, with the owner's token. The first one creates it.
 *   GET    /api/share/<id>   200 the locked text, 404 never seen or long unused, 410 sharing stopped
 *   DELETE /api/share/<id>   stops sharing: the text is erased at once, a marker stays for a while
 *
 * Checked in share-service/service.test.ts.
 */
const KEEP_SECONDS = 90 * 86_400;                 // same as KEEP_DAYS in lib/share.ts
const MOST = 16_000;
const CHANGES_A_MINUTE = 30;

const HEADERS = {
  'Access-Control-Allow-Origin': '*',             // the phone apps have their own addresses; the token protects writing
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  'Content-Type': 'text/plain',
  'X-Content-Type-Options': 'nosniff',
};
const answer = (status, body = null) => new Response(body, { status, headers: HEADERS });

/** Sends commands to the store in order, and gives their results. */
async function redis(...commands) {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('The store is not connected to this project');
  const r = await fetch(`${url}/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(commands),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`The store answered ${r.status}`);
  return (await r.json()).map(({ result, error }) => {
    if (error) throw new Error(`The store refused a command: ${error}`);
    return result;
  });
}

/** Only a fingerprint of the token is kept, so reading the store does not let anyone write. */
async function fingerprint(token) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Changes from each internet address in this minute. Only in memory, never stored. */
let minute = 0, changes = new Map();
function tooMany(request) {
  const now = Math.floor(Date.now() / 60_000), who = request.headers.get('x-real-ip') ?? '';
  if (now !== minute) { minute = now; changes = new Map(); }
  changes.set(who, (changes.get(who) ?? 0) + 1);
  return changes.get(who) > CHANGES_A_MINUTE;
}

async function handle(request) {
  if (request.method === 'OPTIONS') return answer(204);
  const id = new URL(request.url).pathname.match(/^\/api\/share\/([0-9a-f]{32})$/)?.[1];
  if (!id) return answer(404);
  const key = `share:${id}`;

  if (request.method === 'GET') {
    const [[body, ended]] = await redis(['HMGET', key, 'body', 'ended']);
    return ended ? answer(410) : body ? answer(200, body) : answer(404);
  }

  if (request.method !== 'PUT' && request.method !== 'DELETE') return answer(405);
  const token = request.headers.get('Authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!token) return answer(401);
  if (tooMany(request)) return answer(429);
  const me = await fingerprint(token);

  if (request.method === 'DELETE') {
    const [owner] = await redis(['HGET', key, 'owner']);
    if (owner === me) await redis(['HSET', key, 'ended', '1'], ['HDEL', key, 'body'], ['EXPIRE', key, KEEP_SECONDS]);
    return answer(204);
  }

  if (Number(request.headers.get('Content-Length') ?? 0) > MOST) return answer(413);
  const body = await request.text();
  if (body.length > MOST) return answer(413);
  if (!/^[A-Za-z0-9+/]{40,}={0,2}$/.test(body)) return answer(400);
  const [, [owner, stopped]] = await redis(['HSETNX', key, 'owner', me], ['HMGET', key, 'owner', 'ended'], ['EXPIRE', key, KEEP_SECONDS]);
  if (owner !== me) return answer(403);
  if (stopped) return answer(410);
  const [, ended] = await redis(['HSET', key, 'body', body], ['HGET', key, 'ended']);
  if (!ended) return answer(204);
  await redis(['HDEL', key, 'body']);             // stopped from another phone in the same moment
  return answer(410);
}

export default {
  async fetch(request) {
    try {
      return await handle(request);
    } catch (e) {
      console.error(e instanceof Error ? e.message : 'Unknown problem');
      return answer(503);
    }
  },
};

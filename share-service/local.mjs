/**
 * The service at http://localhost:8787, kept in memory, for trying sharing on this computer
 * and on the simulators: node share-service/local.mjs
 */
import { createServer } from 'node:http';
import { localService } from './fake.mjs';

const local = localService();
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const r = await local.fetch(`http://localhost:8787${req.url}`, {
    method: req.method, headers: req.headers.authorization ? { Authorization: req.headers.authorization } : {},
    ...(chunks.length && { body: Buffer.concat(chunks) }),
  });
  console.log(req.method, r.status);
  res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
}).listen(8787, () => console.log('Shared calendars at http://localhost:8787'));

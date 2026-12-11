/**
 * bridgeee server: WebSocket rooms + static hosting of the built web app.
 * One process, rooms in memory (GAME_SPEC.md §6).
 */
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { ClientMsg, Room, ServerMsg, normalizeCode, pickRoomCode } from '@bridgeee/engine';

const PORT = Number(process.env.PORT ?? 8787);
const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = resolve(process.env.WEB_DIST ?? join(here, '../../web/dist'));
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const rooms = new Map<string, Room>();

/* ------------------------------------------------------------------ */
/* Static files                                                         */
/* ------------------------------------------------------------------ */
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  }
  let rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  let file = resolve(WEB_DIST, rel);
  if (!file.startsWith(WEB_DIST)) { res.writeHead(403); return res.end(); }
  try {
    const st = await stat(file);
    if (st.isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(WEB_DIST, 'index.html'); // SPA fallback (/r/CODE)
    rel = 'index.html';
  }
  try {
    const body = await readFile(file);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const immutable = rel.startsWith('assets/');
    res.writeHead(200, { 'content-type': type, 'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found. Build the web app first: npm run build');
  }
}

/* ------------------------------------------------------------------ */
/* WebSockets                                                           */
/* ------------------------------------------------------------------ */
const http = createServer((req, res) => { serveStatic(req, res).catch(e => { log('static error', e); res.writeHead(500); res.end(); }); });
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 8 * 1024 });

function send(ws: WebSocket, m: ServerMsg) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

const alive = new WeakMap<WebSocket, boolean>();

wss.on('connection', ws => {
  let room: Room | null = null;
  let pid: string | null = null;
  let tokens = 40, last = Date.now();
  // one function per connection: the room uses it to tell this socket apart from a newer one for the same player
  const sendHere = (m: ServerMsg) => send(ws, m);
  alive.set(ws, true);
  ws.on('pong', () => alive.set(ws, true));

  ws.on('message', raw => {
    // simple token bucket: 20 msgs/s sustained, bursts of 40
    const now = Date.now();
    tokens = Math.min(40, tokens + ((now - last) / 1000) * 20); last = now;
    if (tokens < 1) return;
    tokens--;

    let msg: ClientMsg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof (msg as { type?: unknown }).type !== 'string') return;

    if (!room) {
      if (msg.type !== 'hello' && msg.type !== 'host') return;
      if (typeof msg.playerId !== 'string' || typeof msg.secret !== 'string' || msg.playerId.length > 64 || msg.secret.length > 128) return;
      if (msg.type === 'host') {
        const code = pickRoomCode(c => rooms.has(c));
        const r = new Room({
          code, settings: msg.settings, log,
          onIdle: () => { rooms.delete(code); log('room closed', code); },
        });
        rooms.set(code, r);
        log('room opened', code);
        room = r;
      } else {
        const r = rooms.get(normalizeCode(msg.room));
        if (!r || r.closed) return send(ws, { type: 'error', code: 'notFound', message: 'We couldn’t find that table' });
        room = r;
      }
      const res = room.join(msg, sendHere);
      if (!res.ok) {
        send(ws, { type: 'error', code: res.code, message: res.message });
        room = null;
        return;
      }
      pid = msg.playerId;
      return;
    }
    room.handle(pid!, msg);
  });

  ws.on('close', () => {
    if (room && pid) room.disconnect(pid, sendHere);
  });
  ws.on('error', () => {});
});

// keep-alive pings so proxies don't drop idle sockets; a socket that missed the last ping is dead
// (phones often drop connections without closing them), so end it and let the room see the disconnect
setInterval(() => {
  for (const ws of wss.clients) {
    if (alive.get(ws) === false) { ws.terminate(); continue; }
    alive.set(ws, false);
    if (ws.readyState === WebSocket.OPEN) ws.ping();
  }
}, 25000).unref();

http.listen(PORT, () => log(`bridgeee server on http://localhost:${PORT}  (static: ${WEB_DIST})`));

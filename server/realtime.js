import { WebSocketServer, WebSocket } from 'ws';

let wss = null;
let authorizeFn = null;
let getStateFn = null;
const channels = new Map(); // sessionId -> Set<WebSocket>
let heartbeat = null;

function addClient(sessionId, ws) {
  let set = channels.get(sessionId);
  if (!set) {
    set = new Set();
    channels.set(sessionId, set);
  }
  set.add(ws);
  ws._ljSessionId = sessionId;
  ws._ljAlive = true;
}

function removeClient(ws) {
  const sessionId = ws._ljSessionId;
  if (!sessionId) return;
  const set = channels.get(sessionId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) channels.delete(sessionId);
}

/**
 * Attaches a WebSocket endpoint at /ws for payment-session updates.
 * Connection URL: /ws?session=<paymentSessionId>&token=<sessionToken>
 */
export function attachRealtime(server, { authorize, getState }) {
  authorizeFn = authorize;
  getStateFn = getState;
  wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', (ws, _req, url) => {
    const sessionId = String(url.searchParams.get('session') || '');
    const token = String(url.searchParams.get('token') || '');
    if (!sessionId || !token || !authorizeFn || !authorizeFn(sessionId, token)) {
      try {
        ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Ungültige Payment-Session.' }));
      } catch {
        /* ignore */
      }
      ws.close(4401, 'unauthorized');
      return;
    }
    addClient(sessionId, ws);
    try {
      ws.send(JSON.stringify({ type: 'connection:ready', sessionId }));
      const state = getStateFn?.(sessionId);
      if (state) ws.send(JSON.stringify({ type: 'payment:update', session: state }));
    } catch (error) {
      console.error('[ws] Initialer State fehlgeschlagen:', error.message);
    }
    ws.on('pong', () => {
      ws._ljAlive = true;
    });
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
      } catch {
        /* ignore malformed client messages */
      }
    });
    ws.on('close', () => removeClient(ws));
    ws.on('error', () => removeClient(ws));
  });

  heartbeat = setInterval(() => {
    if (!wss) return;
    for (const ws of wss.clients) {
      if (ws._ljAlive === false) {
        ws.terminate();
        continue;
      }
      ws._ljAlive = false;
      try {
        ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, 30_000);
  heartbeat.unref?.();
}

export function broadcastPayment(sessionId, session) {
  const set = channels.get(sessionId);
  if (!set || set.size === 0) return;
  const message = JSON.stringify({ type: 'payment:update', session });
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(message);
      } catch {
        /* ignore */
      }
    }
  }
}

export function closeRealtime() {
  if (heartbeat) clearInterval(heartbeat);
  if (wss) {
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  }
  channels.clear();
}

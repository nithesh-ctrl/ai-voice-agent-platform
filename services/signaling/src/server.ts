import { WebSocket, WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';

const port = Number(process.env.SIGNALING_PORT ?? 8080);
const apiKey = process.env.SIGNALING_API_KEY ?? '';
const rateLimit = Number(process.env.SIGNALING_RATE_LIMIT ?? 120);
const rateWindowMs = Number(process.env.SIGNALING_RATE_WINDOW_MS ?? 60_000);
const wss = new WebSocketServer({ port });
const rooms = new Map<string, Set<WebSocket>>();
const clientIds = new WeakMap<WebSocket, string>();
const clientRooms = new WeakMap<WebSocket, string>();
const rateWindows = new WeakMap<WebSocket, number[]>();

type SignalMessage = {
  type: 'join' | 'offer' | 'answer' | 'ice-candidate' | 'transcript' | 'leave' | 'ping';
  roomId?: string;
  token?: string;
  payload?: unknown;
  targetId?: string;
};

function send(socket: WebSocket, message: object): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function leave(socket: WebSocket): void {
  const roomId = clientRooms.get(socket);
  if (!roomId) return;
  const members = rooms.get(roomId);
  members?.delete(socket);
  for (const peer of members ?? []) send(peer, { type: 'peer-left', peerId: clientIds.get(socket) });
  if (members?.size === 0) rooms.delete(roomId);
  clientRooms.delete(socket);
}

wss.on('connection', (socket) => {
  rateWindows.set(socket, []);
  const clientId = randomUUID();
  clientIds.set(socket, clientId);
  send(socket, { type: 'connected', clientId });

  socket.on('message', (raw) => {
    let message: SignalMessage;
    try { message = JSON.parse(raw.toString()) as SignalMessage; }
    catch { send(socket, { type: 'error', code: 'INVALID_JSON' }); return; }

    const now = Date.now();
    const window = rateWindows.get(socket) ?? [];
    while (window.length && window[0] !== undefined && now - window[0] > rateWindowMs) window.shift();
    window.push(now);
    rateWindows.set(socket, window);
    if (window.length > rateLimit) {
      send(socket, { type: 'error', code: 'RATE_LIMITED' });
      return;
    }

    if (apiKey && message.token !== apiKey) {
      send(socket, { type: 'error', code: 'UNAUTHORIZED' });
      return;
    }

    if (message.type === 'ping') { send(socket, { type: 'pong' }); return; }
    if (message.type === 'leave') { leave(socket); send(socket, { type: 'left' }); return; }

    if (message.type === 'join') {
      const roomId = message.roomId?.trim();
      if (!roomId || roomId.length > 100) { send(socket, { type: 'error', code: 'INVALID_ROOM' }); return; }
      leave(socket);
      const members = rooms.get(roomId) ?? new Set<WebSocket>();
      if (members.size >= 2) { send(socket, { type: 'error', code: 'ROOM_FULL' }); return; }
      members.add(socket);
      rooms.set(roomId, members);
      clientRooms.set(socket, roomId);
      send(socket, { type: 'joined', roomId, clientId, peers: [...members].filter(p => p !== socket).map(p => clientIds.get(p)) });
      for (const peer of members) if (peer !== socket) send(peer, { type: 'peer-joined', peerId: clientId });
      return;
    }

    const roomId = clientRooms.get(socket);
    if (!roomId) { send(socket, { type: 'error', code: 'JOIN_REQUIRED' }); return; }
    const members = rooms.get(roomId);
    if (!members) return;
    const peers = [...members].filter(peer => peer !== socket);
    const target = message.targetId ? peers.find(peer => clientIds.get(peer) === message.targetId) : peers[0];
    if (!target) { send(socket, { type: 'error', code: 'PEER_NOT_FOUND' }); return; }
    if (!['offer', 'answer', 'ice-candidate', 'transcript'].includes(message.type)) {
      send(socket, { type: 'error', code: 'UNSUPPORTED_MESSAGE' }); return;
    }
    send(target, { type: message.type, from: clientId, payload: message.payload });
  });

  socket.on('close', () => leave(socket));
  socket.on('error', () => leave(socket));
});

console.log(`Signaling server listening on ws://localhost:${port}`);

import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

const port = 18080;
const url = `ws://localhost:${port}`;
let server: ChildProcess;
const messageQueues = new WeakMap<WebSocket, Record<string, unknown>[]>();
const messageWaiters = new WeakMap<WebSocket, Array<(message: Record<string, unknown>) => void>>();

function waitForServer(): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Signaling server did not start')), 5000);
    server.stdout?.on('data', (data) => {
      if (data.toString().includes('Signaling server listening')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    server.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Signaling server exited with code ${code}`));
    });
  });
}

function connect(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    messageQueues.set(socket, []);
    messageWaiters.set(socket, []);
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as Record<string, unknown>;
      const waiter = messageWaiters.get(socket)?.shift();
      if (waiter) waiter(message);
      else messageQueues.get(socket)?.push(message);
    });
    socket.once('open', () => {
      resolve(socket);
    });
    socket.once('error', reject);
  });
}

function nextMessage(socket: WebSocket, label: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const queued = messageQueues.get(socket)?.shift();
    if (queued) {
      resolve(queued);
      return;
    }
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 3000);
    const waiter = (message: Record<string, unknown>) => {
      clearTimeout(timer);
      resolve(message);
    };
    messageWaiters.get(socket)?.push(waiter);
  });
}

function send(socket: WebSocket, message: object): void {
  socket.send(JSON.stringify(message));
}

before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, SIGNALING_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitForServer();
});

after(() => {
  server.kill();
});

test('handles identity, room capacity, relay, isolation, and cleanup', async () => {
  const first = await connect();
  const second = await connect();
  const third = await connect();

  const firstConnected = await nextMessage(first, 'first connected');
  const secondConnected = await nextMessage(second, 'second connected');
  const thirdConnected = await nextMessage(third, 'third connected');
  assert.equal(firstConnected.type, 'connected');
  assert.equal(secondConnected.type, 'connected');
  assert.equal(thirdConnected.type, 'connected');
  assert.notEqual(firstConnected.clientId, secondConnected.clientId);

  send(first, { type: 'join', roomId: 'integration-room' });
  assert.equal((await nextMessage(first, 'first joined')).type, 'joined');

  send(second, { type: 'join', roomId: 'integration-room' });
  assert.equal((await nextMessage(second, 'second joined')).type, 'joined');
  assert.equal((await nextMessage(first, 'first peer-joined')).type, 'peer-joined');

  send(third, { type: 'join', roomId: 'integration-room' });
  assert.deepEqual(await nextMessage(third, 'third room full'), { type: 'error', code: 'ROOM_FULL' });

  send(first, { type: 'offer', payload: { type: 'offer', sdp: 'test-sdp' } });
  const offer = await nextMessage(second, 'offer relay');
  assert.equal(offer.type, 'offer');
  assert.equal((offer.payload as { sdp?: string }).sdp, 'test-sdp');

  send(second, { type: 'answer', payload: { type: 'answer', sdp: 'test-answer' } });
  const answer = await nextMessage(first, 'answer relay');
  assert.equal(answer.type, 'answer');

  send(first, { type: 'ice-candidate', payload: { candidate: 'test-candidate' } });
  const candidate = await nextMessage(second, 'candidate relay');
  assert.equal(candidate.type, 'ice-candidate');

  send(first, { type: 'transcript', payload: { text: 'hello from browser one' } });
  const transcript = await nextMessage(second, 'transcript relay');
  assert.equal(transcript.type, 'transcript');
  assert.equal((transcript.payload as { text?: string }).text, 'hello from browser one');

  send(first, { type: 'leave' });
  assert.equal((await nextMessage(first, 'first left')).type, 'left');
  assert.equal((await nextMessage(second, 'second peer-left')).type, 'peer-left');

  send(second, { type: 'leave' });
  assert.equal((await nextMessage(second, 'second left')).type, 'left');

  send(third, { type: 'join', roomId: 'integration-room' });
  assert.equal((await nextMessage(third, 'third rejoined')).type, 'joined');

  first.close();
  second.close();
  third.close();
});

test('rejects invalid room IDs and malformed JSON', async () => {
  const socket = await connect();
  await nextMessage(socket, 'connected');

  send(socket, { type: 'join', roomId: '   ' });
  assert.deepEqual(await nextMessage(socket, 'invalid room'), { type: 'error', code: 'INVALID_ROOM' });

  socket.send('{invalid-json');
  assert.deepEqual(await nextMessage(socket, 'invalid json'), { type: 'error', code: 'INVALID_JSON' });
  socket.close();
});

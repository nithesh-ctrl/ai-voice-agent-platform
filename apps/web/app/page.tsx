'use client';

import { useEffect, useRef, useState } from 'react';

type Signal =
  | {
      type: 'offer' | 'answer';
      payload: RTCSessionDescriptionInit;
      from?: string;
    }
  | {
      type: 'ice-candidate';
      payload: RTCIceCandidateInit;
      from?: string;
    }
  | {
      type: 'joined';
      roomId: string;
      clientId: string;
      peers: string[];
    }
  | {
      type: 'peer-joined' | 'peer-left';
      peerId: string;
    }
  | {
      type: 'connected';
      clientId: string;
    }
  | {
      type: 'error';
      code: string;
    }
  | {
      type: 'left' | 'pong';
    };
type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';
type CallPhase = 'idle' | 'microphone' | 'signaling' | 'room' | 'waiting' | 'negotiating' | 'connected' | 'error';
const SIGNALING_URL = process.env.NEXT_PUBLIC_SIGNALING_URL ?? 'ws://localhost:8080';
const STUN_URL = process.env.NEXT_PUBLIC_STUN_URL ?? 'stun:stun.l.google.com:19302';
const TURN_URL = process.env.NEXT_PUBLIC_TURN_URL;
const TURN_USERNAME = process.env.NEXT_PUBLIC_TURN_USERNAME;
const TURN_PASSWORD = process.env.NEXT_PUBLIC_TURN_PASSWORD;
const ICE_SERVERS: RTCIceServer[] = [{ urls: STUN_URL }];
if (TURN_URL && TURN_USERNAME && TURN_PASSWORD) {
  ICE_SERVERS.push({
    urls: TURN_URL.split(',').map((url) => url.trim()).filter(Boolean),
    username: TURN_USERNAME,
    credential: TURN_PASSWORD,
  });
}
const PHASE_ORDER: CallPhase[] = ['microphone', 'signaling', 'room', 'waiting', 'negotiating', 'connected'];
const PHASE_LABELS: Record<CallPhase, string> = {
  idle: 'Ready',
  microphone: 'Microphone',
  signaling: 'Signaling',
  room: 'Room',
  waiting: 'Waiting',
  negotiating: 'Connecting',
  connected: 'Connected',
  error: 'Error',
};
const SIGNALING_ERRORS: Record<string, string> = {
  INVALID_JSON: 'The signaling server received an invalid message.',
  INVALID_ROOM: 'Enter a room ID between 1 and 100 characters.',
  ROOM_FULL: 'This room already has two callers. Use a different room.',
  JOIN_REQUIRED: 'Join a room before sending call messages.',
  PEER_NOT_FOUND: 'The other caller has left. Wait for another caller.',
  UNSUPPORTED_MESSAGE: 'This signaling message is not supported.',
};
const MICROPHONE_ERRORS: Record<string, string> = {
  NotAllowedError: 'Microphone permission was denied. Allow microphone access and try again.',
  NotFoundError: 'No microphone was found. Connect or enable a microphone and try again.',
  NotReadableError: 'The microphone is busy or unavailable. Close other apps using it and try again.',
  OverconstrainedError: 'The selected microphone does not support the requested settings.',
};

export default function Home() {
  const [roomId, setRoomId] = useState('demo-room');
  const [status, setStatus] = useState('Disconnected');
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [clientId, setClientId] = useState('');
  const [muted, setMuted] = useState(false);
  const [natStatus, setNatStatus] = useState('Not tested');
  const socket = useRef<WebSocket | null>(null);
  const socketFailed = useRef(false);
  const peer = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteAudio = useRef<HTMLAudioElement | null>(null);
  const statsTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }

  async function reportSelectedCandidate(pc: RTCPeerConnection) {
    const stats = await pc.getStats();
    stats.forEach((report) => {
      if (report.type !== 'candidate-pair') return;
      const pair = report as RTCIceCandidatePairStats;
      if (!pair.nominated || pair.state !== 'succeeded') return;
      const localCandidate = stats.get(pair.localCandidateId);
      const candidateType = localCandidate && 'candidateType' in localCandidate
        && typeof localCandidate.candidateType === 'string'
        ? localCandidate.candidateType
        : undefined;
      if (candidateType === 'relay') setNatStatus('TURN relay used');
      else if (candidateType) setNatStatus(`STUN/direct (${candidateType})`);
    });
  }

  async function ensurePeer() {
    if (peer.current) return peer.current;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.onicecandidate = (event) => {
      if (event.candidate) send({ type: 'ice-candidate', payload: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      const audio = remoteAudio.current;
      if (!audio) return;
      audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      audio.play().catch(() => setStatus('Remote audio playback blocked. Click the page and try again.'));
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setPhase('connected');
        setStatus('Call connected');
        setNatStatus('Checking selected network path…');
        void reportSelectedCandidate(pc);
        if (statsTimer.current) clearInterval(statsTimer.current);
        statsTimer.current = setInterval(() => void reportSelectedCandidate(pc), 2000);
      } else if (pc.connectionState === 'connecting') {
        setPhase('negotiating');
        setStatus('Connecting peer audio…');
      } else if (pc.connectionState === 'failed') {
        if (statsTimer.current) clearInterval(statsTimer.current);
        setPhase('error');
        setStatus('The peer connection failed. Check microphone and network access.');
      }
    };
    const stream = localStream.current ?? await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    localStream.current = stream;
    stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));
    peer.current = pc;
    return pc;
  }

  async function startCall() {
    const pc = await ensurePeer();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send({ type: 'offer', payload: offer });
  }

  async function join() {
    if (!roomId.trim()) {
      setPhase('error');
      setStatus('Enter a room ID before joining.');
      return;
    }
    try {
      setPhase('microphone');
      setStatus('Requesting microphone…');
      localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      socketFailed.current = false;
      setPhase('signaling');
      setConnectionState('connecting');
      setStatus('Connecting to signaling server…');
      const ws = new WebSocket(SIGNALING_URL);
      socket.current = ws;
      ws.onopen = () => {
        if (socket.current !== ws) return;
        setStatus('Connected to socket. Waiting for client identity…');
      };
      ws.onmessage = async (event) => {
        if (socket.current !== ws) return;
        try {
          const message = JSON.parse(event.data) as Signal;
          if (message.type === 'connected') {
            setClientId(message.clientId);
            setConnectionState('connected');
            setPhase('room');
            setStatus('Signaling connected. Joining room…');
            send({ type: 'join', roomId: roomId.trim() });
          }
          if (message.type === 'joined') {
            setConnected(true);
            setPhase('waiting');
            setStatus('Waiting for another caller…');
          }
          if (message.type === 'peer-joined') {
            setPhase('negotiating');
            setStatus('Peer joined. Starting call…');
            await startCall();
          }
          if (message.type === 'offer' && message.payload) {
            setPhase('negotiating');
            const pc = await ensurePeer();
            await pc.setRemoteDescription(message.payload);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: 'answer', payload: answer });
          }
          if (message.type === 'answer' && message.payload && peer.current) await peer.current.setRemoteDescription(message.payload);
          if (message.type === 'ice-candidate' && message.payload && peer.current) await peer.current.addIceCandidate(message.payload);
          if (message.type === 'peer-left') {
            setPhase('waiting');
            setStatus('Peer left the room. Waiting for another caller…');
          }
          if (message.type === 'error') {
            setPhase('error');
            setConnectionState('error');
            setStatus(SIGNALING_ERRORS[message.code] ?? `Signaling error: ${message.code ?? 'unknown'}`);
          }
        } catch (error) {
          setPhase('error');
          setConnectionState('error');
          setStatus(error instanceof Error ? error.message : 'Call setup failed');
        }
      };
      ws.onerror = () => {
        if (socket.current !== ws) return;
        socketFailed.current = true;
        setPhase('error');
        setConnectionState('error');
        setStatus('Could not connect to signaling server');
      };
      ws.onclose = () => {
        if (socket.current !== ws) return;
        socket.current = null;
        setConnected(false);
        setClientId('');
        setPhase('idle');
        if (!socketFailed.current) {
          setConnectionState('disconnected');
          setStatus('Disconnected');
        }
      };
    } catch (error) {
      setPhase('error');
      setConnectionState('error');
      const message = error instanceof DOMException
        ? MICROPHONE_ERRORS[error.name] ?? `Microphone error: ${error.name}`
        : error instanceof Error ? error.message : 'Microphone permission failed';
      setStatus(message);
    }
  }

  function toggleMute() {
    const track = localStream.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setMuted(!track.enabled); }
  }

  function leave() {
    send({ type: 'leave' });
    socket.current?.close(); socket.current = null;
    peer.current?.close(); peer.current = null;
    localStream.current?.getTracks().forEach((track) => track.stop()); localStream.current = null;
    if (remoteAudio.current) remoteAudio.current.srcObject = null;
    socketFailed.current = false;
    if (statsTimer.current) clearInterval(statsTimer.current);
    statsTimer.current = null;
    setConnected(false); setClientId(''); setConnectionState('disconnected'); setPhase('idle'); setMuted(false); setStatus('Disconnected');
  }

  useEffect(() => () => {
    if (statsTimer.current) clearInterval(statsTimer.current);
    socket.current?.close(); peer.current?.close();
    localStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return <main className="shell">
    <section className="panel">
      <div className="eyebrow">SELF-HOSTED REAL-TIME VOICE</div>
      <h1>Voice Agent <span>Platform</span></h1>
      <p className="intro">A first milestone: connect two browser clients through our own signaling server using WebRTC.</p>
      <div className="status-card">
        <div className="status"><i className={connectionState === 'connected' || phase === 'connected' ? 'dot live' : 'dot'} />
          <div><small>{PHASE_LABELS[phase]}</small><strong>{status}</strong></div>
        </div>
        <div className="flow" aria-label="Call connection progress">
          {PHASE_ORDER.map((step, index) => {
            const currentIndex = PHASE_ORDER.indexOf(phase);
            const state = phase === 'error' ? '' : index < currentIndex ? 'done' : index === currentIndex ? 'current' : '';
            return <span className={state} key={step}>{index + 1}. {PHASE_LABELS[step]}</span>;
          })}
        </div>
      </div>
      <label htmlFor="room">Room ID</label>
      <input id="room" value={roomId} onChange={(event) => setRoomId(event.target.value)} disabled={connected} maxLength={100} />
      <div className="actions">
        {!connected ? <button onClick={join}>Join voice room</button> : <><button className="secondary" onClick={toggleMute}>{muted ? 'Unmute microphone' : 'Mute microphone'}</button><button className="danger" onClick={leave}>Leave call</button></>}
      </div>
      {clientId && <div className="identity">Client ID: <code>{clientId}</code></div>}
      {clientId && <div className="identity">Network path: <code>{natStatus}</code></div>}
      <audio ref={remoteAudio} autoPlay playsInline />
      <div className="note"><strong>How this works:</strong> Browser 1 creates an offer, the signaling server relays it to Browser 2, Browser 2 returns an answer, and WebRTC carries the microphone audio directly between them.</div>
      <div className="foot">WebRTC media · Node.js WebSocket signaling · No third-party signaling server</div>
    </section>
  </main>;
}

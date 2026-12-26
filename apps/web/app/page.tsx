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
const SIGNALING_URL = process.env.NEXT_PUBLIC_SIGNALING_URL ?? 'ws://localhost:8080';

export default function Home() {
  const [roomId, setRoomId] = useState('demo-room');
  const [status, setStatus] = useState('Disconnected');
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const socket = useRef<WebSocket | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteAudio = useRef<HTMLAudioElement | null>(null);

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }

  async function ensurePeer() {
    if (peer.current) return peer.current;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pc.onicecandidate = (event) => {
      if (event.candidate) send({ type: 'ice-candidate', payload: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => { if (remoteAudio.current) remoteAudio.current.srcObject = event.streams[0]; };
    pc.onconnectionstatechange = () => setStatus(`Call ${pc.connectionState}`);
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
    if (!roomId.trim()) return;
    try {
      setStatus('Requesting microphone…');
      localStream.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const ws = new WebSocket(SIGNALING_URL);
      socket.current = ws;
      ws.onopen = () => { send({ type: 'join', roomId: roomId.trim() }); setStatus('Joining room…'); };
      ws.onmessage = async (event) => {
        const message = JSON.parse(event.data) as Signal;
        try {
          if (message.type === 'joined') { setConnected(true); setStatus('Waiting for another caller…'); }
          if (message.type === 'peer-joined') { setStatus('Peer joined. Starting call…'); await startCall(); }
          if (message.type === 'offer' && message.payload) {
            const pc = await ensurePeer();
            await pc.setRemoteDescription(message.payload);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: 'answer', payload: answer });
          }
          if (message.type === 'answer' && message.payload && peer.current) await peer.current.setRemoteDescription(message.payload);
          if (message.type === 'ice-candidate' && message.payload && peer.current) await peer.current.addIceCandidate(message.payload);
          if (message.type === 'peer-left') setStatus('Peer left the room');
          if (message.type === 'error') setStatus(`Signaling error: ${message.code ?? 'unknown'}`);
        } catch (error) { setStatus(error instanceof Error ? error.message : 'Call setup failed'); }
      };
      ws.onerror = () => setStatus('Could not connect to signaling server');
      ws.onclose = () => { setConnected(false); setStatus('Disconnected'); };
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Microphone permission failed'); }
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
    setConnected(false); setMuted(false); setStatus('Disconnected');
  }

  useEffect(() => () => {
    socket.current?.close(); peer.current?.close();
    localStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return <main className="shell">
    <section className="panel">
      <div className="eyebrow">SELF-HOSTED REAL-TIME VOICE</div>
      <h1>Voice Agent <span>Platform</span></h1>
      <p className="intro">A first milestone: connect two browser clients through our own signaling server using WebRTC.</p>
      <div className="status"><i className={connected ? 'dot live' : 'dot'} />{status}</div>
      <label htmlFor="room">Room ID</label>
      <input id="room" value={roomId} onChange={(event) => setRoomId(event.target.value)} disabled={connected} maxLength={100} />
      <div className="actions">
        {!connected ? <button onClick={join}>Join voice room</button> : <><button className="secondary" onClick={toggleMute}>{muted ? 'Unmute microphone' : 'Mute microphone'}</button><button className="danger" onClick={leave}>Leave call</button></>}
      </div>
      <audio ref={remoteAudio} autoPlay />
      <div className="note"><strong>How to test:</strong> Start the signaling server, open this page in two browsers or devices, enter the same room ID, and join from both. Use headphones to avoid feedback.</div>
      <div className="foot">WebRTC media · Node.js WebSocket signaling · No third-party signaling server</div>
    </section>
  </main>;
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  mediaDevices,
  permissions,
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  type MediaStream,
} from 'react-native-webrtc';

import { mobileConfig } from './config';
import type { SessionEntry, Signal, VoiceConnectionState } from './types';

const ICE_SERVERS: RTCConfiguration['iceServers'] = [{ urls: mobileConfig.stunUrl }];
const turnUrl = mobileConfig.turnUrl;
if (turnUrl && mobileConfig.turnUsername && mobileConfig.turnPassword) {
  ICE_SERVERS.push({
    urls: turnUrl.split(',').map((url: string) => url.trim()).filter(Boolean),
    username: mobileConfig.turnUsername,
    credential: mobileConfig.turnPassword,
  });
}

export function useVoiceCall() {
  const [connectionState, setConnectionState] = useState<VoiceConnectionState>('idle');
  const [status, setStatus] = useState('Ready');
  const [error, setError] = useState('');
  const [clientId, setClientId] = useState('');
  const [peerId, setPeerId] = useState('');
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [remoteTrackActive, setRemoteTrackActive] = useState(false);
  const [localTranscript, setLocalTranscript] = useState('');
  const [remoteTranscript, setRemoteTranscript] = useState('');
  const [networkStatus, setNetworkStatus] = useState('Checking network…');

  const socket = useRef<WebSocket | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const session = useRef<SessionEntry | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const intentionalClose = useRef(false);
  const connectRef = useRef<(entry: SessionEntry) => Promise<void>>(async () => undefined);

  const send = useCallback((message: object) => {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify(message));
    }
  }, []);

  const ensureLocalStream = useCallback(async () => {
    if (localStream.current) return localStream.current;
    const permission = await permissions.request({ name: 'microphone' });
    if (!permission) {
      throw new Error('Microphone permission was denied. Enable it in device settings.');
    }
    const stream = await mediaDevices.getUserMedia({ audio: true, video: false });
    localStream.current = stream;
    return stream;
  }, []);

  const ensurePeer = useCallback(async () => {
    if (peer.current) return peer.current;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.addEventListener('icecandidate', (event) => {
      if (event.candidate) send({ type: 'ice-candidate', payload: event.candidate.toJSON() });
    });
    pc.addEventListener('track', (event) => {
      setRemoteTrackActive(Boolean(event.streams[0]));
    });
    pc.addEventListener('connectionstatechange', () => {
      setConnectionState(pc.connectionState as VoiceConnectionState);
      if (pc.connectionState === 'connected') setStatus('Call connected');
      if (pc.connectionState === 'failed') setError('Peer connection failed. Check network and audio route.');
    });
    const stream = await ensureLocalStream();
    stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));
    peer.current = pc;
    return pc;
  }, [ensureLocalStream, send]);

  const startCall = useCallback(async () => {
    const pc = await ensurePeer();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    send({ type: 'offer', payload: offer });
  }, [ensurePeer, send]);

  const handleMessage = useCallback(async (raw: string) => {
    try {
      const message = JSON.parse(raw) as Signal;
      if (message.type === 'connected') {
        setClientId(message.clientId);
        setStatus('Signaling connected. Joining room…');
        send({ type: 'join', roomId: session.current?.roomId });
      }
      if (message.type === 'joined') {
        setJoined(true);
        setStatus('Waiting for another caller…');
      }
      if (message.type === 'peer-joined') {
        setPeerId(message.peerId);
        setStatus('Peer joined. Starting call…');
        await startCall();
      }
      if (message.type === 'offer') {
        const pc = await ensurePeer();
        await pc.setRemoteDescription(new RTCSessionDescription(message.payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        send({ type: 'answer', payload: answer });
      }
      if (message.type === 'answer' && peer.current) {
        await peer.current.setRemoteDescription(new RTCSessionDescription(message.payload));
      }
      if (message.type === 'ice-candidate' && peer.current) {
        await peer.current.addIceCandidate(new RTCIceCandidate(message.payload));
      }
      if (message.type === 'transcript') setRemoteTranscript(message.payload.text);
      if (message.type === 'peer-left') {
        setPeerId('');
        setStatus('Peer left. Waiting for another caller…');
      }
      if (message.type === 'error') setError(`Signaling error: ${message.code}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Call setup failed');
    }
  }, [ensurePeer, send, startCall]);

  const scheduleReconnect = useCallback(() => {
    if (intentionalClose.current || !session.current || reconnectAttempts.current >= 3) return;
    reconnectAttempts.current += 1;
    setStatus(`Reconnecting (${reconnectAttempts.current}/3)…`);
    reconnectTimer.current = setTimeout(() => {
      void connectRef.current(session.current as SessionEntry);
    }, 1200 * reconnectAttempts.current);
  }, []);

  const connect = useCallback(async (entry: SessionEntry) => {
    session.current = entry;
    intentionalClose.current = false;
    setConnectionState('connecting');
    setError('');
    setStatus('Requesting microphone…');
    try {
      await ensureLocalStream();
      const ws = new WebSocket(mobileConfig.signalingUrl);
      socket.current = ws;
      ws.onopen = () => {
        if (socket.current !== ws) return;
        setStatus('Connected to signaling server…');
      };
      ws.onmessage = (event) => {
        if (socket.current === ws) void handleMessage(String(event.data));
      };
      ws.onerror = () => {
        if (socket.current === ws) setError('Could not connect to signaling server.');
      };
      ws.onclose = () => {
        if (socket.current !== ws) return;
        socket.current = null;
        setConnectionState('disconnected');
        setJoined(false);
        scheduleReconnect();
      };
    } catch (caught) {
      setConnectionState('error');
      setError(caught instanceof Error ? caught.message : 'Could not start mobile call');
    }
  }, [ensureLocalStream, handleMessage, scheduleReconnect]);

  connectRef.current = connect;

  const connectSession = useCallback(async (entry: SessionEntry) => {
    reconnectAttempts.current = 0;
    await connect(entry);
  }, [connect]);

  const sendTranscript = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLocalTranscript(trimmed);
    send({ type: 'transcript', payload: { text: trimmed } });
  }, [send]);

  const toggleMute = useCallback(() => {
    const track = localStream.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  }, []);

  const leave = useCallback(() => {
    intentionalClose.current = true;
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    send({ type: 'leave' });
    socket.current?.close();
    socket.current = null;
    peer.current?.close();
    peer.current = null;
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    session.current = null;
    setConnectionState('idle');
    setStatus('Ready');
    setError('');
    setJoined(false);
    setPeerId('');
    setMuted(false);
    setRemoteTrackActive(false);
  }, [send]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      setNetworkStatus(state.isConnected ? `Network: ${state.type}` : 'Network unavailable');
      if (state.isConnected && session.current && !socket.current) {
        scheduleReconnect();
      }
    });
    return unsubscribe;
  }, [scheduleReconnect]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && session.current && !socket.current) scheduleReconnect();
    });
    return () => subscription.remove();
  }, [scheduleReconnect]);

  useEffect(() => () => {
    intentionalClose.current = true;
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    socket.current?.close();
    peer.current?.close();
    localStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return {
    connectionState,
    status,
    error,
    clientId,
    peerId,
    joined,
    muted,
    remoteTrackActive,
    localTranscript,
    remoteTranscript,
    networkStatus,
    connectSession,
    sendTranscript,
    toggleMute,
    leave,
  };
}

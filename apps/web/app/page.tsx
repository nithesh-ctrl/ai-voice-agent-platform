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
      type: 'transcript';
      payload: { text: string };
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
type SpeechRecognitionResult = {
  isFinal: boolean;
  0: { transcript: string };
};
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
};
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
const SIGNALING_URL = process.env.NEXT_PUBLIC_SIGNALING_URL ?? 'ws://localhost:8080';
const AI_WS_URL = process.env.NEXT_PUBLIC_AI_WS_URL ?? 'ws://localhost:8000/v1/audio/ws';
const AI_HTTP_URL = process.env.NEXT_PUBLIC_AI_URL ?? 'http://localhost:8000';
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
  const [localLevel, setLocalLevel] = useState(0);
  const [remoteLevel, setRemoteLevel] = useState(0);
  const [remoteReceived, setRemoteReceived] = useState(false);
  const [playbackState, setPlaybackState] = useState<'waiting' | 'playing' | 'blocked'>('waiting');
  const [localTranscript, setLocalTranscript] = useState('');
  const [remoteTranscript, setRemoteTranscript] = useState('');
  const [transcriptionState, setTranscriptionState] = useState<'off' | 'starting' | 'listening' | 'error'>('off');
  const [aiStatus, setAiStatus] = useState('AI service not started');
  const [aiResponse, setAiResponse] = useState('');
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedInput, setSelectedInput] = useState('');
  const [selectedOutput, setSelectedOutput] = useState('default');
  const socket = useRef<WebSocket | null>(null);
  const socketFailed = useRef(false);
  const peer = useRef<RTCPeerConnection | null>(null);
  const localStream = useRef<MediaStream | null>(null);
  const remoteAudio = useRef<HTMLAudioElement | null>(null);
  const aiAudio = useRef<HTMLAudioElement | null>(null);
  const aiSocket = useRef<WebSocket | null>(null);
  const aiCaptureContext = useRef<AudioContext | null>(null);
  const aiCaptureProcessor = useRef<ScriptProcessorNode | null>(null);
  const aiCaptureSource = useRef<MediaStreamAudioSourceNode | null>(null);
  const aiAudioUrl = useRef('');
  const aiSessionId = useRef(crypto.randomUUID());
  const bargeInSent = useRef(false);
  const testToneAudio = useRef<HTMLAudioElement | null>(null);
  const statsTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const localMeterCleanup = useRef<(() => void) | null>(null);
  const remoteMeterCleanup = useRef<(() => void) | null>(null);
  const selectedOutputDevice = useRef('default');
  const recognition = useRef<SpeechRecognitionLike | null>(null);

  function send(message: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }

  function startAiCapture(stream: MediaStream) {
    const sessionId = aiSessionId.current;
    const socket = new WebSocket(`${AI_WS_URL}/${sessionId}`);
    aiSocket.current = socket;
    setAiStatus('Connecting to AI service…');

    socket.onopen = () => {
      setAiStatus('AI listening');
      const context = new AudioContext({ sampleRate: 16000 });
      aiCaptureContext.current = context;
      const source = context.createMediaStreamSource(stream);
      aiCaptureSource.current = source;
      const processor = context.createScriptProcessor(4096, 1, 1);
      aiCaptureProcessor.current = processor;
      const silent = context.createGain();
      silent.gain.value = 0;
      source.connect(processor);
      processor.connect(silent);
      silent.connect(context.destination);
      processor.onaudioprocess = (event) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        const input = event.inputBuffer.getChannelData(0);
        const pcm = new Int16Array(input.length);
        input.forEach((sample, index) => {
          const clamped = Math.max(-1, Math.min(1, sample));
          pcm[index] = clamped < 0 ? clamped * 32768 : clamped * 32767;
        });
        socket.send(pcm.buffer);
      };
      void context.resume();
    };

    socket.onmessage = async (event) => {
      try {
        const result = JSON.parse(event.data) as {
          type?: string;
          transcript?: string;
          response?: string;
          audioBase64?: string;
          audioFormat?: string;
          latencyMs?: number;
          error?: string;
        };
        if (result.type === 'no-speech') return;
        if (result.type === 'pipeline-error') {
          setAiStatus(result.error ?? 'AI pipeline error');
          return;
        }
        if (result.type !== 'ai-response') return;
        setLocalTranscript(result.transcript ?? '');
        setAiResponse(result.response ?? '');
        setAiStatus(`AI response ready · ${result.latencyMs ?? 0} ms`);
        if (!result.audioBase64 || !aiAudio.current) return;
        const bytes = Uint8Array.from(atob(result.audioBase64), (char) => char.charCodeAt(0));
        const blob = new Blob([bytes], { type: result.audioFormat ?? 'audio/wav' });
        if (aiAudioUrl.current) URL.revokeObjectURL(aiAudioUrl.current);
        aiAudioUrl.current = URL.createObjectURL(blob);
        aiAudio.current.src = aiAudioUrl.current;
        const media = aiAudio.current as HTMLMediaElement & { setSinkId?: (sinkId: string) => Promise<void> };
        if (typeof media.setSinkId === 'function') await media.setSinkId(selectedOutputDevice.current);
        await aiAudio.current.play();
      } catch (error) {
        setAiStatus(error instanceof Error ? error.message : 'AI response playback failed');
      }
    };

    socket.onerror = () => setAiStatus('AI service unavailable');
    socket.onclose = () => setAiStatus('AI service disconnected');
  }

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs = devices.filter((device) => device.kind === 'audioinput');
    const outputs = devices.filter((device) => device.kind === 'audiooutput');
    setInputDevices(inputs);
    setOutputDevices(outputs);
    const currentInput = localStream.current?.getAudioTracks()[0]?.getSettings().deviceId;
    if (currentInput) setSelectedInput(currentInput);
    const currentOutput = remoteAudio.current?.sinkId || 'default';
    selectedOutputDevice.current = currentOutput;
    setSelectedOutput(currentOutput);
  }

  async function switchInput(deviceId: string) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
        video: false,
      });
      const track = stream.getAudioTracks()[0];
      if (!track) throw new Error('Selected microphone has no audio track');
      const sender = peer.current?.getSenders().find((item) => item.track?.kind === 'audio');
      if (sender) await sender.replaceTrack(track);
      localStream.current?.getTracks().forEach((item) => item.stop());
      localStream.current = stream;
      localMeterCleanup.current?.();
      localMeterCleanup.current = startAudioMeter(stream, setLocalLevel);
      aiSocket.current?.close();
      aiCaptureProcessor.current?.disconnect();
      aiCaptureSource.current?.disconnect();
      aiCaptureContext.current?.close();
      aiCaptureProcessor.current = null;
      aiCaptureSource.current = null;
      aiCaptureContext.current = null;
      startAiCapture(stream);
      setSelectedInput(deviceId);
      setStatus('Microphone input changed');
      void refreshDevices();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not change microphone input');
    }
  }

  async function switchOutput(deviceId: string) {
    const audio = remoteAudio.current;
    if (!audio) return;
    const media = audio as HTMLMediaElement & { setSinkId?: (sinkId: string) => Promise<void> };
    if (typeof media.setSinkId !== 'function') {
      setStatus('This browser does not support speaker selection.');
      return;
    }
    try {
      await media.setSinkId(deviceId);
      selectedOutputDevice.current = deviceId;
      setSelectedOutput(deviceId);
      setStatus('Speaker output changed');
      await playRemoteAudio();
    } catch {
      setStatus('Could not use the selected speaker.');
    }
  }

  function startTranscription() {
    const speechWindow = window as typeof window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setTranscriptionState('error');
      setStatus('Live transcription is only supported in Chromium-based browsers.');
      return;
    }
    const recognizer = new Recognition();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = 'en-US';
    recognizer.onresult = (event) => {
      let finalText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) finalText += result[0].transcript;
      }
      const text = finalText.trim();
      if (text) {
        setLocalTranscript(text);
        send({ type: 'transcript', payload: { text } });
      }
    };
    recognizer.onerror = (event) => {
      setTranscriptionState('error');
      setStatus(`Transcription error: ${event.error}`);
    };
    recognizer.onend = () => {
      if (recognition.current === recognizer && transcriptionState !== 'error') {
        try {
          recognizer.start();
        } catch {
          setTranscriptionState('error');
        }
      }
    };
    recognition.current = recognizer;
    setTranscriptionState('starting');
    try {
      recognizer.start();
      setTranscriptionState('listening');
    } catch {
      setTranscriptionState('error');
      setStatus('Could not start live transcription.');
    }
  }

  function stopTranscription() {
    recognition.current?.stop();
    recognition.current = null;
    setTranscriptionState('off');
  }

  async function playRemoteAudio() {
    const audio = remoteAudio.current;
    if (!audio) return;
    try {
      audio.muted = false;
      audio.volume = 1;
      const media = audio as HTMLMediaElement & { setSinkId?: (sinkId: string) => Promise<void> };
      if (typeof media.setSinkId === 'function') {
        await media.setSinkId(selectedOutputDevice.current);
      }
      await audio.play();
      setPlaybackState('playing');
      setStatus('Remote audio playback enabled');
    } catch {
      setPlaybackState('blocked');
      setStatus('Remote audio playback blocked. Click Enable remote audio again.');
    }
  }

  function startAudioMeter(stream: MediaStream, onLevel: (level: number) => void): () => void {
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    let lastUpdate = 0;
    void context.resume();

    const update = (time: number) => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      samples.forEach((sample) => {
        const normalized = (sample - 128) / 128;
        sum += normalized * normalized;
      });
      const level = Math.min(100, Math.round(Math.sqrt(sum / samples.length) * 500));
      if (time - lastUpdate > 100) {
        onLevel(level);
        lastUpdate = time;
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void context.close();
    };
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
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      audio.srcObject = stream;
      setRemoteReceived(true);
      remoteMeterCleanup.current?.();
      remoteMeterCleanup.current = startAudioMeter(stream, setRemoteLevel);
      event.track.onended = () => {
        setRemoteReceived(false);
        setRemoteLevel(0);
      };
      void playRemoteAudio();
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
      startAiCapture(localStream.current);
      localMeterCleanup.current?.();
      localMeterCleanup.current = startAudioMeter(localStream.current, setLocalLevel);
      void refreshDevices();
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
          if (message.type === 'transcript' && message.payload) {setRemoteTranscript(message.payload.text);}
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
    localMeterCleanup.current?.();
    remoteMeterCleanup.current?.();
    aiSocket.current?.close();
    aiSocket.current = null;
    aiCaptureProcessor.current?.disconnect();
    aiCaptureSource.current?.disconnect();
    aiCaptureContext.current?.close();
    aiCaptureProcessor.current = null;
    aiCaptureSource.current = null;
    aiCaptureContext.current = null;
    if (aiAudioUrl.current) URL.revokeObjectURL(aiAudioUrl.current);
    aiAudioUrl.current = '';
    setAiStatus('AI service not started');
    setAiResponse('');
    localMeterCleanup.current = null;
    remoteMeterCleanup.current = null;
    stopTranscription();
    socketFailed.current = false;
    if (statsTimer.current) clearInterval(statsTimer.current);
    statsTimer.current = null;
    setLocalLevel(0);
    setRemoteLevel(0);
    setRemoteReceived(false);
    setPlaybackState('waiting');
    setConnected(false); setClientId(''); setConnectionState('disconnected'); setPhase('idle'); setMuted(false); setStatus('Disconnected');
  }

  useEffect(() => () => {
    if (statsTimer.current) clearInterval(statsTimer.current);
    localMeterCleanup.current?.();
    remoteMeterCleanup.current?.();
    aiSocket.current?.close();
    aiCaptureProcessor.current?.disconnect();
    aiCaptureSource.current?.disconnect();
    aiCaptureContext.current?.close();
    if (aiAudioUrl.current) URL.revokeObjectURL(aiAudioUrl.current);
    stopTranscription();
    socket.current?.close(); peer.current?.close();
    localStream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    void refreshDevices();
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices);
  }, []);

  useEffect(() => {
    if (localLevel > 10 && aiAudio.current && !aiAudio.current.paused && !bargeInSent.current) {
      bargeInSent.current = true;
      aiAudio.current.pause();
      aiAudio.current.src = '';
      fetch(`${AI_HTTP_URL}/v1/voice/barge-in?session_id=${aiSessionId.current}`, { method: 'POST' }).catch(() => undefined);
      setTimeout(() => { bargeInSent.current = false; }, 800);
    }
  }, [localLevel]);

  async function testSpeaker() {
    const audio = testToneAudio.current;
    if (!audio) return;
    try {
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 540;
      gain.gain.value = 0.12;
      oscillator.connect(gain);
      gain.connect(destination);
      audio.srcObject = destination.stream;
      const media = audio as HTMLMediaElement & { setSinkId?: (sinkId: string) => Promise<void> };
      if (typeof media.setSinkId === 'function') {
        await media.setSinkId(selectedOutputDevice.current);
      }
      await context.resume();
      await audio.play();
      oscillator.start();
      setTimeout(() => {
        oscillator.stop();
        void context.close();
        audio.srcObject = null;
      }, 500);
      setStatus('Speaker test tone played');
    } catch {
      setStatus('Speaker test failed. Check the browser output device.');
    }

  }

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
      <div className="device-controls">
        <label htmlFor="input-device">Microphone input</label>
        <select id="input-device" value={selectedInput} onChange={(event) => void switchInput(event.target.value)}>
          {inputDevices.length === 0 && <option value="">No microphone found</option>}
          {inputDevices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
        </select>
        <label htmlFor="output-device">Speaker output</label>
        <select id="output-device" value={selectedOutput} onChange={(event) => void switchOutput(event.target.value)}>
          {outputDevices.length === 0 && <option value="default">Default speaker</option>}
          {outputDevices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Speaker ${index + 1}`}</option>)}
        </select>
      </div>
      {clientId && <div className="identity">Client ID: <code>{clientId}</code></div>}
      {clientId && <div className="identity">Network path: <code>{natStatus}</code></div>}
      {connected && <div className="audio-check" aria-live="polite">
        <div className="audio-card">
          <div><strong>Your microphone</strong><span>{muted ? 'Muted' : localLevel > 2 ? 'Speaking detected' : 'Mic quiet'}</span></div>
          <div className="meter"><i style={{ width: `${muted ? 0 : localLevel}%` }} /></div>
        </div>
        <div className="audio-card">
          <div><strong>Remote audio</strong><span>{!remoteReceived ? 'Waiting for remote track' : remoteLevel > 2 ? 'Receiving audio' : 'Remote track quiet'}</span></div>
          <div className="meter"><i style={{ width: `${remoteReceived ? remoteLevel : 0}%` }} /></div>
        </div>
      </div>}
      {remoteReceived && playbackState !== 'playing' && <button className="secondary playback" onClick={playRemoteAudio}>
        Enable remote audio
      </button>}
      {remoteReceived && <button className="secondary playback" onClick={testSpeaker}>Test speaker</button>}
      {remoteReceived && <div className="identity">Playback: <code>{playbackState === 'playing' ? 'Playing' : playbackState === 'blocked' ? 'Blocked by browser' : 'Waiting'}</code></div>}
      {connected && <div className="transcription">
        <div><strong>AI voice agent</strong><span>{aiStatus}</span></div>
        <p>{aiResponse || 'Speak to the microphone. The AI response will appear here.'}</p>
      </div>}
      {connected && <div className="transcription">
      <div>
        <strong>My Transcription</strong>
        <span>
          {transcriptionState === 'listening'
            ? 'Listening'
            : transcriptionState === 'starting'
              ? 'Starting…'
              : transcriptionState === 'error'
                ? 'Unavailable'
                : 'Off'}
        </span>
      </div>

      <p>{localTranscript || 'Your recognized speech will appear here.'}</p>

      <button
        className="secondary"
        onClick={transcriptionState === 'listening' ? stopTranscription : startTranscription}
      >
        {transcriptionState === 'listening' ? 'Stop transcription' : 'Start transcription'}
      </button>

      <div>
        <strong>Remote Participant</strong>
        <span>Received</span>
      </div>

      <p>{remoteTranscript || 'The other participant’s transcription will appear here.'}</p>
    </div>}
      <audio ref={remoteAudio} autoPlay playsInline />
      <audio ref={aiAudio} playsInline />
      <audio ref={testToneAudio} playsInline />
      <div className="note"><strong>How this works:</strong> Browser 1 creates an offer, the signaling server relays it to Browser 2, Browser 2 returns an answer, and WebRTC carries the microphone audio directly between them.</div>
      <div className="foot">WebRTC media · Node.js WebSocket signaling · No third-party signaling server</div>
    </section>
  </main>;
}

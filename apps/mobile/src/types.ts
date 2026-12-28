export type SessionEntry = {
  agentId: string;
  businessId: string;
  roomId: string;
};

export type VoiceConnectionState =
  | 'idle'
  | 'new'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed'
  | 'closed'
  | 'error';

export type Signal =
  | { type: 'connected'; clientId: string }
  | { type: 'joined'; roomId: string; clientId: string; peers: string[] }
  | { type: 'peer-joined'; peerId: string }
  | { type: 'peer-left'; peerId: string }
  | { type: 'offer' | 'answer'; payload: { type: 'offer' | 'answer'; sdp: string }; from?: string }
  | { type: 'ice-candidate'; payload: RTCIceCandidateInit; from?: string }
  | { type: 'transcript'; payload: { text: string }; from?: string }
  | { type: 'error'; code: string }
  | { type: 'left' | 'pong' };

import Constants from 'expo-constants';

type MobileExtra = {
  signalingUrl?: string;
  aiUrl?: string;
  stunUrl?: string;
  turnUrl?: string;
  turnUsername?: string;
  turnPassword?: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as MobileExtra;

export const mobileConfig = {
  signalingUrl: process.env.EXPO_PUBLIC_SIGNALING_URL ?? extra.signalingUrl ?? 'ws://10.0.2.2:8080',
  aiUrl: process.env.EXPO_PUBLIC_AI_URL ?? extra.aiUrl ?? 'http://10.0.2.2:8000',
  stunUrl: process.env.EXPO_PUBLIC_STUN_URL ?? extra.stunUrl ?? 'stun:stun.l.google.com:19302',
  turnUrl: process.env.EXPO_PUBLIC_TURN_URL ?? extra.turnUrl,
  turnUsername: process.env.EXPO_PUBLIC_TURN_USERNAME ?? extra.turnUsername,
  turnPassword: process.env.EXPO_PUBLIC_TURN_PASSWORD ?? extra.turnPassword,
};

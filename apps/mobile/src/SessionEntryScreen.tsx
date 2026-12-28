import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { mobileConfig } from './config';
import type { SessionEntry } from './types';

type Props = {
  onSession: (session: SessionEntry) => void;
};

export function SessionEntryScreen({ onSession }: Props) {
  const [token, setToken] = useState('');
  const [roomId, setRoomId] = useState('demo-room');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void SecureStore.getItemAsync('mobile-session-token').then((saved) => {
      if (saved) setToken(saved);
    });
  }, []);

  async function enterSession() {
    setError('');
    if (!token.trim() || !roomId.trim()) {
      setError('Enter a session token and room ID.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${mobileConfig.aiUrl}/v1/session/entry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim(), room_id: roomId.trim() }),
      });
      const data = await response.json() as SessionEntry & {
        detail?: string | { message?: string };
      };
      if (!response.ok) {
        const detail = typeof data.detail === 'string' ? data.detail : data.detail?.message;
        throw new Error(detail ?? 'Session entry failed.');
      }
      await SecureStore.setItemAsync('mobile-session-token', token.trim());
      onSession({ agentId: data.agentId, businessId: data.businessId, roomId: data.roomId });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Session entry failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>VOICE AGENT MOBILE</Text>
        <Text style={styles.title}>Enter a voice session</Text>
        <Text style={styles.copy}>The session token maps this phone to the configured agent and business context.</Text>
        <Text style={styles.label}>Session token</Text>
        <TextInput
          style={styles.input}
          value={token}
          onChangeText={setToken}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Enter session token"
          placeholderTextColor="#71839b"
        />
        <Text style={styles.label}>Room ID</Text>
        <TextInput
          style={styles.input}
          value={roomId}
          onChangeText={setRoomId}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="demo-room"
          placeholderTextColor="#71839b"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.button} onPress={() => void enterSession()} disabled={loading}>
          {loading ? <ActivityIndicator color="#041512" /> : <Text style={styles.buttonText}>Enter session</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#09111f' },
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  eyebrow: { color: '#20c9aa', fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: '#edf3fb', fontSize: 34, fontWeight: '800', marginTop: 12 },
  copy: { color: '#aab8cb', fontSize: 15, lineHeight: 23, marginBottom: 28 },
  label: { color: '#aab8cb', fontSize: 13, marginBottom: 7 },
  input: {
    borderWidth: 1,
    borderColor: '#354963',
    borderRadius: 12,
    color: '#edf3fb',
    padding: 14,
    marginBottom: 16,
    backgroundColor: '#091321',
  },
  error: { color: '#ff8f8f', marginBottom: 14 },
  button: {
    backgroundColor: '#20c9aa',
    borderRadius: 12,
    alignItems: 'center',
    padding: 15,
  },
  buttonText: { color: '#041512', fontWeight: '800', fontSize: 16 },
});

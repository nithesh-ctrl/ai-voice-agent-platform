import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Speech from 'expo-speech';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';

import { BusinessPanel } from './BusinessPanel';
import { mobileConfig } from './config';
import type { SessionEntry } from './types';
import { useVoiceCall } from './useVoiceCall';

type Props = {
  session: SessionEntry;
  onExit: () => void;
};

export function CallScreen({ session, onExit }: Props) {
  const call = useVoiceCall();
  const [tab, setTab] = useState<'call' | 'transcript' | 'business'>('call');
  const [listening, setListening] = useState(false);
  const [aiStatus, setAiStatus] = useState('AI response not started');
  const [aiResponse, setAiResponse] = useState('');

  const requestAiResponse = useCallback(async (text: string) => {
    setAiStatus('Asking AI…');
    try {
      const response = await fetch(`${mobileConfig.aiUrl}/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const data = await response.json() as { response?: string; detail?: string };
      if (!response.ok) throw new Error(data.detail ?? 'AI response failed.');
      const answer = data.response ?? '';
      setAiResponse(answer);
      setAiStatus('AI response ready');
      Speech.speak(answer);
    } catch (caught) {
      setAiStatus(caught instanceof Error ? caught.message : 'AI response failed.');
    }
  }, []);

  useSpeechRecognitionEvent('result', (event) => {
    if (!event.isFinal) return;
    const text = event.results.map((result) => result.transcript).join(' ').trim();
    if (!text) return;
    call.sendTranscript(text);
    void requestAiResponse(text);
  });

  useSpeechRecognitionEvent('error', (event) => {
    setListening(false);
    setAiStatus(`Speech recognition error: ${event.error}`);
  });

  useSpeechRecognitionEvent('end', () => setListening(false));

  useEffect(() => {
    void call.connectSession(session);
  }, [call.connectSession, session]);

  useEffect(() => () => {
    void Speech.stop();
  }, []);

  async function startTranscription() {
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (permission.status !== 'granted') {
      setAiStatus('Speech recognition permission denied.');
      return;
    }
    ExpoSpeechRecognitionModule.start({
      lang: 'en-US',
      continuous: true,
      interimResults: true,
    });
    setListening(true);
  }

  function stopTranscription() {
    ExpoSpeechRecognitionModule.stop();
    setListening(false);
  }

  function exitCall() {
    stopTranscription();
    call.leave();
    onExit();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>VOICE AGENT MOBILE</Text>
          <Text style={styles.title}>Room {session.roomId}</Text>
        </View>
        <Pressable style={styles.exit} onPress={exitCall}><Text style={styles.exitText}>Exit</Text></Pressable>
      </View>
      <View style={styles.tabs}>
        {(['call', 'transcript', 'business'] as const).map((item) => (
          <Pressable key={item} style={[styles.tab, tab === item && styles.tabActive]} onPress={() => setTab(item)}>
            <Text style={styles.tabText}>{item}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'call' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{call.status}</Text>
              <Text style={styles.copy}>Connection: {call.connectionState}</Text>
              <Text style={styles.copy}>Network: {call.networkStatus}</Text>
              <Text style={styles.copy}>Client ID: {call.clientId || 'Waiting…'}</Text>
              <Text style={styles.copy}>Peer ID: {call.peerId || 'Waiting…'}</Text>
              <Text style={styles.copy}>Remote audio: {call.remoteTrackActive ? 'Track received' : 'Waiting'}</Text>
              {call.error ? <Text style={styles.error}>{call.error}</Text> : null}
            </View>
            <View style={styles.actions}>
              <Pressable style={styles.button} onPress={call.toggleMute}>
                <Text style={styles.buttonText}>{call.muted ? 'Unmute' : 'Mute'}</Text>
              </Pressable>
              <Pressable style={[styles.button, styles.danger]} onPress={exitCall}>
                <Text style={styles.buttonText}>End call</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {tab === 'transcript' ? (
          <View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>My transcript</Text>
              <Text style={styles.transcript}>{call.localTranscript || 'Start speech recognition and speak.'}</Text>
              <Pressable style={styles.button} onPress={listening ? stopTranscription : () => void startTranscription()}>
                <Text style={styles.buttonText}>{listening ? 'Stop listening' : 'Start listening'}</Text>
              </Pressable>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Remote transcript</Text>
              <Text style={styles.transcript}>{call.remoteTranscript || 'Waiting for the other participant.'}</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>AI response</Text>
              <Text style={styles.copy}>{aiStatus}</Text>
              <Text style={styles.transcript}>{aiResponse || 'The AI response will appear here.'}</Text>
            </View>
          </View>
        ) : null}
        {tab === 'business' ? <BusinessPanel agentId={session.agentId} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#09111f' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  eyebrow: { color: '#20c9aa', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#edf3fb', fontSize: 22, fontWeight: '800' },
  exit: { borderWidth: 1, borderColor: '#6d2b3b', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  exitText: { color: '#ff9aaa', fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  tab: { flex: 1, alignItems: 'center', padding: 11, borderRadius: 10, backgroundColor: '#111d30' },
  tabActive: { backgroundColor: '#20c9aa' },
  tabText: { color: '#edf3fb', fontWeight: '800', textTransform: 'capitalize' },
  content: { padding: 16 },
  card: { backgroundColor: '#111d30', borderWidth: 1, borderColor: '#263851', borderRadius: 16, padding: 18, marginBottom: 14 },
  cardTitle: { color: '#edf3fb', fontSize: 18, fontWeight: '800', marginBottom: 10 },
  copy: { color: '#aab8cb', marginBottom: 5 },
  error: { color: '#ff8f8f', marginTop: 8 },
  transcript: { color: '#edf3fb', minHeight: 55, lineHeight: 22, marginBottom: 14 },
  actions: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, alignItems: 'center', backgroundColor: '#20c9aa', borderRadius: 10, padding: 14 },
  danger: { backgroundColor: '#6d2b3b' },
  buttonText: { color: '#041512', fontWeight: '800' },
});

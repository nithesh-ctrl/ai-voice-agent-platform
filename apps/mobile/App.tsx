import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CallScreen } from './src/CallScreen';
import { SessionEntryScreen } from './src/SessionEntryScreen';
import type { SessionEntry } from './src/types';

export default function App() {
  const [session, setSession] = useState<SessionEntry | null>(null);
  return (
    <SafeAreaProvider>
      {session ? (
        <CallScreen session={session} onExit={() => setSession(null)} />
      ) : (
        <SessionEntryScreen onSession={setSession} />
      )}
    </SafeAreaProvider>
  );
}

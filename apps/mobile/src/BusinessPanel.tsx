import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { mobileConfig } from './config';

type Props = {
  agentId: string;
};

export function BusinessPanel({ agentId }: Props) {
  const [action, setAction] = useState('gym_hours');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredDay, setPreferredDay] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [result, setResult] = useState('');

  async function execute() {
    setResult('');
    const entities = action === 'gym_trial_enquiry'
      ? { name, phone, preferred_day: preferredDay }
      : {};
    try {
      const response = await fetch(`${mobileConfig.aiUrl}/v1/business/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent_id: agentId, action, entities, confirmed }),
      });
      const data = await response.json() as { message?: string; detail?: { message?: string } };
      if (!response.ok) throw new Error(data.detail?.message ?? 'Business action failed.');
      setResult(data.message ?? 'Action completed.');
    } catch (caught) {
      setResult(caught instanceof Error ? caught.message : 'Business action failed.');
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Business workflow</Text>
      <Text style={styles.copy}>Agent: {agentId}</Text>
      <View style={styles.actions}>
        {['gym_hours', 'gym_memberships', 'gym_trial_enquiry'].map((item) => (
          <Pressable
            key={item}
            style={[styles.actionButton, action === item && styles.actionSelected]}
            onPress={() => setAction(item)}
          >
            <Text style={styles.actionText}>{item.replace('gym_', '').replace('_', ' ')}</Text>
          </Pressable>
        ))}
      </View>
      {action === 'gym_trial_enquiry' ? (
        <View>
          <Text style={styles.label}>Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} />
          <Text style={styles.label}>Phone</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Text style={styles.label}>Preferred day</Text>
          <TextInput style={styles.input} value={preferredDay} onChangeText={setPreferredDay} />
          <View style={styles.confirm}>
            <Text style={styles.confirmText}>I confirm these details</Text>
            <Switch value={confirmed} onValueChange={setConfirmed} />
          </View>
        </View>
      ) : null}
      <Pressable style={styles.button} onPress={() => void execute()}>
        <Text style={styles.buttonText}>Run action</Text>
      </Pressable>
      {result ? <Text style={styles.result}>{result}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16 },
  title: { color: '#edf3fb', fontSize: 24, fontWeight: '800' },
  copy: { color: '#71839b', marginBottom: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  actionButton: { borderWidth: 1, borderColor: '#354963', borderRadius: 10, padding: 10 },
  actionSelected: { backgroundColor: '#20c9aa', borderColor: '#20c9aa' },
  actionText: { color: '#edf3fb', textTransform: 'capitalize' },
  label: { color: '#aab8cb', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#354963', borderRadius: 10, color: '#edf3fb', padding: 12, marginBottom: 14 },
  confirm: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  confirmText: { color: '#edf3fb' },
  button: { backgroundColor: '#20c9aa', borderRadius: 10, padding: 14, alignItems: 'center' },
  buttonText: { color: '#041512', fontWeight: '800' },
  result: { color: '#dffcf5', backgroundColor: '#0b1728', padding: 14, borderRadius: 10, marginTop: 16 },
});

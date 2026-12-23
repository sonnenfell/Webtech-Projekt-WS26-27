/** Root-Layout der mobilen PflegeRunde-App mit SafeArea, Context und Stack-Navigation. */
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PflegeProvider } from '../context/PflegeContext';
import { useFarben } from '../theme';

export default function RootLayout() {
  const farben = useFarben();

  return (
    <SafeAreaProvider>
      <PflegeProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: farben.bgHeader },
            headerTintColor: farben.textWeiss,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: farben.bgSeite },
            headerBackTitle: 'Zurück',
          }}
        >
          <Stack.Screen name="index" options={{ title: 'PflegeRunde' }} />
          <Stack.Screen
            name="anmelden"
            options={{ title: 'Anmeldung', headerBackVisible: false }}
          />
          <Stack.Screen name="eintrag/[id]" options={{ title: 'Pflege-Details' }} />
          <Stack.Screen name="eintrag/[id]/bearbeiten" options={{ title: 'Eintrag bearbeiten' }} />
          <Stack.Screen name="neu" options={{ title: 'Neuer Eintrag' }} />
          <Stack.Screen name="einstellungen" options={{ title: 'Listeneinstellungen' }} />
          <Stack.Screen name="liste-neu" options={{ title: 'Neue Liste erstellen' }} />
          <Stack.Screen name="liste-beitreten" options={{ title: 'Einer Liste beitreten' }} />
        </Stack>
      </PflegeProvider>
    </SafeAreaProvider>
  );
}

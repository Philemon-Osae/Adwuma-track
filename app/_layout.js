import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startAutomaticSync } from '../utils/autoSync';
import { supabase } from '../utils/supabase';
import { acceptPendingBusinessInvitations } from '../utils/team';
import { getMyBusinesses, getCloudWorkspace } from '../utils/cloud';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [accountDestination, setAccountDestination] = useState(null);

  useEffect(() => {
    // Keep offline changes queued and retry them when connectivity returns or the app foregrounds.
    return startAutomaticSync();
  }, []);

  useEffect(() => {
    if (!supabase) {
      setReady(true);
      return undefined;
    }

    let alive = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return;
      setSession(error ? null : data.session);
      setReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setReady(true);
    });

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setAccountDestination(null);
      return undefined;
    }
    let alive = true;
    setAccountDestination(null);
    (async () => {
      await acceptPendingBusinessInvitations().catch(() => {});
      const businesses = await getMyBusinesses();
      if (businesses.length) {
        // Select/cache the account's business workspace before opening the dashboard.
        await getCloudWorkspace();
        if (alive) setAccountDestination('/(tabs)');
      } else if (alive) {
        setAccountDestination('/onboarding');
      }
    })().catch(() => {
      // Keep existing users able to work offline if the business lookup is unavailable.
      if (alive) setAccountDestination('/(tabs)');
    });
    return () => { alive = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!ready) return;
    const inAuth = segments[0] === 'auth';
    if (!session && !inAuth) router.replace('/auth');
    else if (session && accountDestination && segments[0] !== accountDestination.replace('/', '').split('/')[0]) {
      router.replace(accountDestination);
    }
  }, [ready, session, accountDestination, segments, router]);

  if (!ready || (session && accountDestination === null)) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAF7' }}><ActivityIndicator size="large" color="#00A651" /></View>;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F7FAF7' } }}>
        <Stack.Screen name="auth" />
        <Stack.Screen name="onboarding" />
      </Stack>
    </SafeAreaProvider>
  );
}

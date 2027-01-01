import { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { isSupabaseConfigured, requireSupabase } from '../utils/supabase';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

function normalizeGhanaPhone(value) {
  let input = String(value || '').replace(/[\s()-]/g, '');
  if (input.startsWith('00233')) input = '+' + input.slice(2);
  else if (input.startsWith('233')) input = '+' + input;
  else if (input.startsWith('0') && input.length === 10) input = '+233' + input.slice(1);

  // Ghana mobile numbers have 9 national digits after the +233 country code.
  if (!/^\+233[25]\d{8}$/.test(input)) {
    throw new Error('Enter a valid Ghana mobile number, for example 0241234567 or +233241234567.');
  }
  return input;
}

export default function AuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submitAuth() {
    setMessage('');
    setBusy(true);
    try {
      const client = requireSupabase();
      const normalizedPhone = normalizeGhanaPhone(phone);
      if (password.length < 8) throw new Error('Your password must be at least 8 characters.');
      if (mode === 'signup' && password !== confirmPassword) throw new Error('Your passwords do not match. Check both fields and try again.');

      if (mode === 'signup') {
        if (fullName.trim().length < 2) throw new Error('Enter your full name.');
        const { data, error } = await client.auth.signUp({
          phone: normalizedPhone,
          password,
          options: { data: { full_name: fullName.trim() } }
        });
        if (error) throw error;
        if (data.session) {
          router.replace('/(tabs)');
          return;
        }
        setPendingPhone(normalizedPhone);
        setOtp('');
        setMode('verify');
        setMessage('We sent a verification code by SMS. Enter it below to activate your account.');
      } else {
        const { error } = await client.auth.signInWithPassword({ phone: normalizedPhone, password });
        if (error) throw error;
        router.replace('/(tabs)');
      }
    } catch (error) {
      setMessage(error?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyPhone() {
    setMessage('');
    if (!/^\d{6}$/.test(otp.trim())) {
      setMessage('Enter the 6-digit code sent to your phone.');
      return;
    }
    setBusy(true);
    try {
      const client = requireSupabase();
      const { error } = await client.auth.verifyOtp({
        phone: pendingPhone,
        token: otp.trim(),
        type: 'sms'
      });
      if (error) throw error;
      router.replace('/(tabs)');
    } catch (error) {
      setMessage(error?.message || 'The code could not be verified. Request a new one and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setMessage('');
    setBusy(true);
    try {
      const client = requireSupabase();
      const { error } = await client.auth.resend({ type: 'sms', phone: pendingPhone });
      if (error) throw error;
      setMessage('A new verification code has been requested.');
    } catch (error) {
      setMessage(error?.message || 'Unable to resend the code right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandIcon}><Ionicons name="storefront" size={31} color="#FFFFFF" /></View>
        <Text style={styles.brand}>ADWUMA TRACK</Text>
        <Text style={styles.tagline}>Your Business. Your Money. Your Growth.</Text>

        <View style={styles.card}>
          {!isSupabaseConfigured ? (
            <View style={styles.configNotice}>
              <Ionicons name="settings-outline" size={25} color={DARK} />
              <Text style={styles.cardTitle}>One setup step remains</Text>
              <Text style={styles.body}>Add your Supabase URL and publishable key to a local .env file, then restart Expo. The app will enable sign-in once those values are configured.</Text>
            </View>
          ) : mode === 'verify' ? (
            <>
              <Text style={styles.cardTitle}>Verify your phone</Text>
              <Text style={styles.body}>Enter the 6-digit SMS code sent to {pendingPhone}.</Text>
              <TextInput value={otp} onChangeText={value=>setOtp(value.replace(/\\D/g,'').slice(0,6))} keyboardType="number-pad" maxLength={6} placeholder="6-digit code" accessibilityLabel="Six digit SMS verification code" textContentType="oneTimeCode" autoComplete="sms-otp" style={styles.input} />
              <Pressable onPress={verifyPhone} disabled={busy||otp.trim().length!==6} style={[styles.primaryButton,(busy||otp.trim().length!==6)&&{opacity:0.55}]}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Verify and continue</Text>}
              </Pressable>
              <Pressable onPress={resendCode} disabled={busy} style={styles.secondaryButton}><Text style={styles.secondaryText}>Resend code</Text></Pressable>
              <Pressable
                onPress={() => { setMode('signup'); setOtp(''); setPendingPhone(''); setMessage(''); }}
                disabled={busy}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryText}>Change phone number</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.cardTitle}>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</Text>
              <Text style={styles.body}>{mode === 'signup' ? 'Start managing your business with confidence.' : 'Sign in to continue to your business.'}</Text>
              {mode === 'signup' ? (
                <TextInput value={fullName} onChangeText={setFullName} placeholder="Full name" accessibilityLabel="Full name" maxLength={80} autoCapitalize="words" returnKeyType="next" style={styles.input} />
              ) : null}
              <TextInput value={phone} onChangeText={setPhone} placeholder="Phone number (e.g. 0241234567)" accessibilityLabel="Ghana mobile phone number" keyboardType="phone-pad" autoCapitalize="none" maxLength={16} returnKeyType="next" style={styles.input} />
              <TextInput value={password} onChangeText={setPassword} placeholder="Password (minimum 8 characters)" accessibilityLabel="Password, minimum eight characters" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={mode==='signup'?'newPassword':'password'} maxLength={128} style={styles.input} />
              {mode === 'signup' ? <TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm password" accessibilityLabel="Confirm password" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" maxLength={128} style={styles.input} /> : null}
              <Pressable onPress={submitAuth} disabled={busy} style={styles.primaryButton}>
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{mode === 'signup' ? 'Create account and send OTP' : 'Sign in'}</Text>}
              </Pressable>
              <Pressable disabled={busy} onPress={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setConfirmPassword(''); setPassword(''); setMessage(''); }} style={[styles.switchButton,busy&&{opacity:0.5}]}>
                <Text style={styles.switchText}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New to Adwuma Track? Create an account'}</Text>
              </Pressable>
            </>
          )}
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>
        <Text style={styles.footer}>Built for Ghanaian businesses · Secure account access</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F3F8F4' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 22, paddingTop: 44, paddingBottom: 36 },
  brandIcon: { alignSelf: 'center', width: 62, height: 62, borderRadius: 20, backgroundColor: GREEN, alignItems: 'center', justifyContent: 'center', marginBottom: 13 },
  brand: { textAlign: 'center', color: DARK, fontSize: 20, fontWeight: '900', letterSpacing: 1.5 },
  tagline: { textAlign: 'center', color: '#748278', fontSize: 11, marginTop: 5, marginBottom: 27 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: '#E4ECE5', padding: 21 },
  cardTitle: { color: DARK, fontSize: 21, fontWeight: '900', marginBottom: 7 },
  body: { color: '#718078', fontSize: 12, lineHeight: 18, marginBottom: 18 },
  input: { borderWidth: 1, borderColor: '#DCE7DE', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, fontSize: 14, color: '#173D28', marginBottom: 12, backgroundColor: '#FCFEFC' },
  primaryButton: { backgroundColor: GREEN, minHeight: 49, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  secondaryButton: { padding: 14, alignItems: 'center' },
  secondaryText: { color: DARK, fontWeight: '700', fontSize: 12 },
  switchButton: { paddingTop: 18, alignItems: 'center' },
  switchText: { color: GREEN, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  message: { marginTop: 14, color: '#9A4B22', fontSize: 11, lineHeight: 17 },
  configNotice: { alignItems: 'center', paddingVertical: 8 },
  footer: { textAlign: 'center', color: '#9AA69E', fontSize: 10, marginTop: 24 }
});

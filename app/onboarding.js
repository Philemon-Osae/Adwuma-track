import { useEffect, useState } from 'react';
import {
  ActivityIndicator, ImageBackground, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { createBusinessForCurrentUser, getSignedInUser } from '../utils/cloud';
import { saveBusinessProfile } from '../utils/business';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

export default function OnboardingScreen() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    getSignedInUser().then(user => {
      if (!alive || !user) return;
      setPhone(user.phone || '');
      setOwnerName(String(user.user_metadata?.full_name || '').trim());
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  async function finishSetup() {
    setMessage('');
    if (businessName.trim().length < 2) {
      setMessage('Enter your shop or business name (at least 2 characters).');
      return;
    }
    if (ownerName.trim().length < 2) {
      setMessage('Enter the business owner or contact person name.');
      return;
    }

    setBusy(true);
    try {
      await createBusinessForCurrentUser({ name: businessName.trim(), type: businessType.trim() });
      await saveBusinessProfile({
        name: businessName.trim(),
        type: businessType.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        location: location.trim(),
        email: ''
      });
      router.replace('/(tabs)');
    } catch (error) {
      setMessage(error?.message || 'We could not finish setting up your business. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const field = (value, onChangeText, placeholder, options = {}) => (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      maxLength={options.maxLength || 100}
      returnKeyType="done"
      placeholderTextColor="#91A097"
      style={styles.input}
      editable={!busy}
      autoCapitalize={options.autoCapitalize || 'sentences'}
      keyboardType={options.keyboardType || 'default'}
    />
  );

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <ImageBackground
          source={require('../assets/images/ghana-market-adwuma.jpg')}
          style={styles.hero}
          imageStyle={styles.heroImage}
          resizeMode="cover"
          accessibilityLabel="A busy Ghanaian market with local traders and produce"
        >
          <View style={styles.heroOverlay}>
            <View style={styles.heroBrand}>
              <Ionicons name="storefront" size={17} color="#FFFFFF" />
              <Text style={styles.heroBrandText}>ADWUMA TRACK</Text>
            </View>
            <Text style={styles.heroTitle}>Built for the way Ghana trades.</Text>
            <Text style={styles.heroCopy}>Your business. Your money. Your growth.</Text>
          </View>
        </ImageBackground>

        <View style={styles.card}>
          <View style={styles.step}><Text style={styles.stepText}>STEP 1 OF 1</Text><View style={styles.progress}><View style={styles.progressFill} /></View></View>
          <Text style={styles.title}>Tell us about your shop</Text>
          <Text style={styles.copy}>This creates your business workspace and main branch. You can add more details and team members later.</Text>

          <Text style={styles.label}>BUSINESS / SHOP NAME *</Text>
          {field(businessName, setBusinessName, 'e.g. Adom Provision Store', { maxLength: 80 })}
          <Text style={styles.label}>BUSINESS TYPE (OPTIONAL)</Text>
          {field(businessType, setBusinessType, 'e.g. Provision shop, fashion, pharmacy', { maxLength: 60 })}
          <Text style={styles.label}>OWNER / CONTACT PERSON *</Text>
          {field(ownerName, setOwnerName, 'Your full name', { autoCapitalize: 'words', maxLength: 80 })}
          <Text style={styles.label}>BUSINESS LOCATION (OPTIONAL)</Text>
          {field(location, setLocation, 'Town, area or market', { maxLength: 100 })}
          <Text style={styles.label}>ACCOUNT PHONE NUMBER</Text>
          {field(phone, setPhone, 'Your account phone number', { keyboardType: 'phone-pad', autoCapitalize: 'none', maxLength: 20 })}

          <View style={styles.currency}>
            <Ionicons name="cash-outline" size={20} color={GREEN} />
            <View style={{ flex: 1 }}>
              <Text style={styles.currencyTitle}>Ghanaian Cedi</Text>
              <Text style={styles.currencyCopy}>GH₵ · GHS · Africa/Accra</Text>
            </View>
            <Ionicons name="checkmark-circle" size={20} color={GREEN} />
          </View>

          {message ? <Text style={styles.error}>{message}</Text> : null}
          <Pressable onPress={finishSetup} disabled={busy} style={[styles.primary, busy && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.primaryText}>Create my business</Text><Ionicons name="arrow-forward" size={18} color="#FFFFFF" /></>}
          </Pressable>
          <Text style={styles.secure}><Ionicons name="shield-checkmark-outline" size={13} color={GREEN} /> Your business data is linked to your signed-in account.</Text>
        </View>
        <Text style={styles.footer}>ADWUMA TRACK · YOUR BUSINESS. YOUR MONEY. YOUR GROWTH.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F3F8F4' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 21, paddingTop: 38, paddingBottom: 30 },
  hero: { height: 188, borderRadius: 18, overflow: 'hidden', marginBottom: 19, justifyContent: 'flex-end', backgroundColor: DARK },
  heroImage: { borderRadius: 18 },
  heroOverlay: { flex: 1, justifyContent: 'flex-end', padding: 17, backgroundColor: 'rgba(4, 28, 17, 0.42)' },
  heroBrand: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 9 },
  heroBrandText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  heroTitle: { color: '#FFFFFF', fontSize: 21, lineHeight: 27, fontWeight: '900', maxWidth: 260 },
  heroCopy: { color: '#F1F8F2', fontSize: 11, marginTop: 6, fontWeight: '600' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 21, borderWidth: 1, borderColor: '#E3ECE5', padding: 19 },
  step: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 17 },
  stepText: { color: GREEN, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  progress: { width: 74, height: 5, backgroundColor: '#E6EFE8', borderRadius: 5, overflow: 'hidden' },
  progressFill: { width: '100%', height: '100%', backgroundColor: GREEN },
  title: { color: DARK, fontSize: 21, fontWeight: '900' },
  copy: { color: '#718078', fontSize: 11, lineHeight: 17, marginTop: 6, marginBottom: 14 },
  label: { color: '#68766E', fontSize: 9, fontWeight: '900', letterSpacing: 0.5, marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#DCE7DE', borderRadius: 11, paddingHorizontal: 13, paddingVertical: 12, color: DARK, fontSize: 12, backgroundColor: '#FCFEFC' },
  currency: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F1F8F2', borderRadius: 11, padding: 12, marginTop: 17 },
  currencyTitle: { color: DARK, fontSize: 11, fontWeight: '800' },
  currencyCopy: { color: '#718078', fontSize: 9, marginTop: 3 },
  error: { color: '#A34325', fontSize: 11, lineHeight: 16, marginTop: 13 },
  primary: { minHeight: 49, backgroundColor: GREEN, borderRadius: 13, marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  primaryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  secure: { color: '#718078', fontSize: 9, textAlign: 'center', marginTop: 13 },
  footer: { color: '#9AA69E', fontSize: 8, fontWeight: '800', letterSpacing: 0.7, textAlign: 'center', marginTop: 20 }
});

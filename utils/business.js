import AsyncStorage from '@react-native-async-storage/async-storage';

const BUSINESS_KEY = '@adwuma_track_business_profile_v1';
export const DEFAULT_BUSINESS = {
  name: 'My Business',
  type: '',
  ownerName: '',
  phone: '',
  email: '',
  location: '',
  currency: 'GHS',
  currencySymbol: 'GH₵',
  updatedAt: null
};

export async function getBusinessProfile() {
  try {
    const raw = await AsyncStorage.getItem(BUSINESS_KEY);
    return raw ? { ...DEFAULT_BUSINESS, ...JSON.parse(raw) } : DEFAULT_BUSINESS;
  } catch {
    return DEFAULT_BUSINESS;
  }
}

export async function saveBusinessProfile(input) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Enter your business name.');
  const profile = {
    ...DEFAULT_BUSINESS,
    name,
    type: String(input.type || '').trim(),
    ownerName: String(input.ownerName || '').trim(),
    phone: String(input.phone || '').trim(),
    email: String(input.email || '').trim(),
    location: String(input.location || '').trim(),
    currency: 'GHS',
    currencySymbol: 'GH₵',
    updatedAt: new Date().toISOString()
  };
  await AsyncStorage.setItem(BUSINESS_KEY, JSON.stringify(profile));
  return profile;
}

import AsyncStorage from '@react-native-async-storage/async-storage';

const ACTIVE_BUSINESS_KEY = '@adwuma_track_active_business_v1';
const ACTIVE_BRANCH_KEY_PREFIX = '@adwuma_track_active_branch_v1:';

export async function getLocalBranchContext() {
  const businessId = await AsyncStorage.getItem(ACTIVE_BUSINESS_KEY);
  if (!businessId) return { businessId: null, branchId: null };
  const branchId = await AsyncStorage.getItem(ACTIVE_BRANCH_KEY_PREFIX + businessId);
  return { businessId, branchId: branchId || null };
}

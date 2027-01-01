import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { supabase } from './supabase';
import {
  getCloudWorkspace,
  syncLocalInventory,
  syncLocalCustomers,
  syncLocalSales,
  syncLocalExpenses,
  syncLocalDebtPayments,
  syncLocalSuppliers,
  syncLocalAuditLogs,
} from './cloud';

let activeSync = null;
let lastAttemptAt = 0;
const RETRY_COOLDOWN_MS = 30000;

export async function runAutomaticSync({ force = false } = {}) {
  if (activeSync) return activeSync;
  if (!supabase) return { skipped: true, reason: 'Supabase is not configured.' };

  const now = Date.now();
  if (!force && now - lastAttemptAt < RETRY_COOLDOWN_MS) {
    return { skipped: true, reason: 'A recent sync attempt already ran.' };
  }

  activeSync = (async () => {
    const network = await Network.getNetworkStateAsync();
    if (network.isConnected !== true || network.isInternetReachable === false) {
      return { skipped: true, reason: 'Internet is unavailable.' };
    }
    lastAttemptAt = Date.now();

    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session?.user) return { skipped: true, reason: 'No signed-in user.' };

    const workspace = await getCloudWorkspace();
    if (!workspace.business || !workspace.branch) {
      return { skipped: true, reason: 'No active cloud business.' };
    }

    const completed = [];
    const stages = [
      ['inventory', syncLocalInventory],
      ['customers', syncLocalCustomers],
      ['sales', syncLocalSales],
      ['expenses', syncLocalExpenses],
      ['repayments', syncLocalDebtPayments],
      ['suppliers', syncLocalSuppliers],
      ['activity', syncLocalAuditLogs],
    ];

    for (const [name, action] of stages) {
      await action();
      completed.push(name);
    }
    return { synced: true, completed, businessName: workspace.business.name };
  })();

  try {
    return await activeSync;
  } catch (error) {
    // Local records remain queued and each sync operation is designed for safe retry.
    return { synced: false, error: error?.message || 'Automatic sync failed.' };
  } finally {
    activeSync = null;
  }
}

export function startAutomaticSync() {
  const networkSubscription = Network.addNetworkStateListener(state => {
    if (state.isConnected === true && state.isInternetReachable !== false) {
      runAutomaticSync();
    }
  });

  const appStateSubscription = AppState.addEventListener('change', state => {
    if (state === 'active') runAutomaticSync();
  });

  // Also try once on app startup after the caller has mounted.
  runAutomaticSync();

  return () => {
    networkSubscription.remove();
    appStateSubscription.remove();
  };
}

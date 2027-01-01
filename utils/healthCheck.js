import * as Network from 'expo-network';
import { isSupabaseConfigured, supabase } from './supabase';
import { getSignedInUser, getMyBusinesses, getCloudWorkspace } from './cloud';
import { getLocalProducts } from './inventory';
import { getLocalStockMovements } from './stockMovements';
import { getLocalSales } from './sales';
import { getLocalCustomers } from './customers';
import { getLocalExpenses } from './expenses';
import { getLocalDebtPayments } from './debts';
import { getLocalSuppliers, getLocalSupplierPayments } from './suppliers';
import { getLocalPurchases } from './purchases';
import { getLocalAuditLogs } from './auditLog';

function row(key, label, status, detail) { return { key, label, status, detail }; }

export async function runSystemHealthCheck() {
  const checks = [];
  const network = await Network.getNetworkStateAsync().catch(() => null);
  checks.push(row('network', 'Internet connection',
    network?.isConnected && network?.isInternetReachable !== false ? 'pass' : 'warning',
    network?.isConnected && network?.isInternetReachable !== false
      ? 'Internet is reachable.'
      : 'No confirmed internet connection. Offline records remain on this device.'));

  checks.push(row('config', 'Supabase configuration', isSupabaseConfigured ? 'pass' : 'fail',
    isSupabaseConfigured ? 'Project URL and publishable key are configured.' : 'Supabase URL or publishable key is missing from the app environment.'));

  let user = null;
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      user = data.session?.user || null;
      checks.push(row('auth', 'Signed-in account', user ? 'pass' : 'fail',
        user ? 'A valid signed-in session is available.' : 'No active session. Sign in with your phone number.'));
    } catch (error) {
      checks.push(row('auth', 'Signed-in account', 'fail', error.message || 'Could not read the sign-in session.'));
    }
  } else {
    checks.push(row('auth', 'Signed-in account', 'warning', 'Cannot verify sign-in until Supabase is configured.'));
  }

  let workspace = null;
  if (user) {
    try {
      const businesses = await getMyBusinesses();
      checks.push(row('business', 'Business workspace', businesses.length ? 'pass' : 'warning',
        businesses.length ? businesses.length + ' cloud business workspace(s) available.' : 'No cloud business found. Complete first-run business setup.'));
      if (businesses.length) {
        workspace = await getCloudWorkspace();
        checks.push(row('branch', 'Active branch', workspace.branch?.is_active ? 'pass' : 'fail',
          workspace.branch?.name ? 'Active branch: ' + workspace.branch.name + '.' : 'No active branch found. Contact support before recording stock or sales.'));
        const { data: membership, error } = await supabase.from('business_members')
          .select('role,status').eq('business_id', workspace.business.id).eq('user_id', user.id).maybeSingle();
        if (error) throw error;
        checks.push(row('membership', 'Business access', membership?.status === 'active' ? 'pass' : 'fail',
          membership?.status === 'active' ? 'Your active role is ' + membership.role + '.' : 'Your account does not have an active membership for this business.'));
      }
    } catch (error) {
      checks.push(row('workspace', 'Cloud workspace access', 'fail', error.message || 'Could not load your business workspace.'));
    }
  }

  try {
    const [products, sales, customers, expenses, repayments, suppliers, purchases, supplierPayments, audit] = await Promise.all([
      getLocalProducts(), getLocalSales(), getLocalCustomers(), getLocalExpenses(),
      getLocalDebtPayments(), getLocalSuppliers(), getLocalPurchases(),
      getLocalSupplierPayments(), getLocalAuditLogs()
    ]);
    const pending = products.filter(item => !item.cloudId || !item.cloudBusinessId).length
      + sales.filter(item => !item.cloudSynced).length
      + customers.filter(item => !item.cloudSynced || item.syncStatus === 'pending').length
      + expenses.filter(item => !item.cloudSynced).length
      + repayments.filter(item => !item.cloudSynced).length
      + suppliers.filter(item => !item.cloudSynced).length
      + purchases.filter(item => item.supplierId && !item.cloudSynced).length
      + supplierPayments.filter(item => !item.cloudSynced).length
      + audit.filter(item => !item.cloudSynced).length;
    checks.push(row('local', 'Local business data', 'pass',
      products.length + ' products · ' + sales.length + ' sales · ' + customers.length + ' customers · ' + expenses.length + ' expenses.'));
    checks.push(row('queue', 'Cloud sync queue', pending ? 'warning' : 'pass',
      pending ? pending + ' local records or stock items may still need cloud sync.' : 'No pending records detected in the checked categories.'));
  } catch (error) {
    checks.push(row('local', 'Local business data', 'fail', error.message || 'Could not read local business data.'));
  }

  const failures = checks.filter(item => item.status === 'fail').length;
  const warnings = checks.filter(item => item.status === 'warning').length;
  return {
    checkedAt: new Date().toISOString(),
    checks,
    summary: failures ? 'needs_attention' : warnings ? 'check_warnings' : 'healthy',
    failures,
    warnings
  };
}

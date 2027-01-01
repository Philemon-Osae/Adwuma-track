import { requireSupabase } from './supabase';

export async function getSignedInUser() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  return data.user;
}

export async function getMyBusinesses() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before loading your businesses.');

  const { data, error } = await client
    .from('businesses')
    .select('id, name, business_type, currency, timezone, plan, owner_id, created_at')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function createBusinessForCurrentUser(input) {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before creating a business.');

  const name = String(input?.name || '').trim();
  if (name.length < 2) throw new Error('Enter a business name with at least 2 characters.');

  const { data, error } = await client
    .from('businesses')
    .insert({
      owner_id: user.id,
      name,
      business_type: String(input?.type || '').trim() || null,
      currency: 'GHS',
      timezone: 'Africa/Accra',
    })
    .select('id, name, business_type, currency, timezone, plan, owner_id, created_at')
    .single();

  if (error) throw error;
  // The database's on_business_created_setup trigger creates the owner membership
  // and the initial branch. Do not duplicate those records from the client.
  return data;
}

export async function checkSupabaseConnection() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return {
    connected: true,
    signedIn: Boolean(data.session?.user),
    userId: data.session?.user?.id || null,
  };
}

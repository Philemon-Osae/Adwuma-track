import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireSupabase } from './supabase';
import { getLocalBranchContext } from './branchContext';
export const AUDIT_LOGS_KEY = '@adwuma_track_audit_logs_v1';
const MAX_LOCAL_EVENTS = 3000;
function uuid() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.floor(Math.random() * 16); return (c === 'x' ? r : (r & 3) | 8).toString(16); }); }
export async function getLocalAuditLogs() { try { const raw = await AsyncStorage.getItem(AUDIT_LOGS_KEY); return raw ? JSON.parse(raw) : []; } catch { return []; } }
export async function appendAuditEvent({ action, entityType, entityId = null, summary, metadata = {}, occurredAt, businessId, branchId }) {
 try {
  const context = await getLocalBranchContext();
  const eventBusinessId = businessId || context.businessId;
  if (!eventBusinessId) return null;
  const client = requireSupabase();
  const { data } = await client.auth.getSession();
  const event = { id: uuid(), clientEventId: uuid(), businessId: eventBusinessId, branchId: branchId === undefined ? (context.branchId || null) : branchId,
   actorId: data?.session?.user?.id || null, action: String(action).slice(0,80), entityType: String(entityType).slice(0,60),
   entityId: entityId == null ? null : String(entityId).slice(0,120), summary: String(summary).slice(0,240),
   metadata: metadata && typeof metadata === 'object' ? metadata : {}, occurredAt: occurredAt || new Date().toISOString(), cloudSynced: false };
  const rows = await getLocalAuditLogs();
  await AsyncStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify([event, ...rows].slice(0, MAX_LOCAL_EVENTS)));
  return event;
 } catch { return null; }
}
export async function updateLocalAuditEvent(id, patch) { const rows = await getLocalAuditLogs(); const updated = rows.map(row => row.id === id ? { ...row, ...patch } : row); await AsyncStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(updated)); return updated.find(row => row.id === id) || null; }
export async function getActivityLog(limit = 200) {
 const localRows = await getLocalAuditLogs();
 const context = await getLocalBranchContext();
 const activeBusinessId = context.businessId || null;
 const localForBusiness = localRows.filter(row => !activeBusinessId || row.businessId === activeBusinessId);
 const client = requireSupabase();
 const { data: auth, error: authError } = await client.auth.getSession();
 const user = auth?.session?.user;
 if (authError || !user) return localForBusiness.filter(row => !row.cloudSynced).slice(0,limit);
 try {
  const { data: memberships, error: membershipError } = await client.from('business_members')
   .select('business_id').eq('user_id',user.id).eq('status','active');
  if (membershipError) throw membershipError;
  const ids = (memberships || []).map(row => row.business_id).filter(id => !activeBusinessId || id === activeBusinessId);
  if (!ids.length) return localForBusiness.filter(row => !row.cloudSynced).slice(0,limit);
  const { data, error } = await client.from('audit_logs')
   .select('id,business_id,branch_id,actor_id,action,entity_type,entity_id,summary,metadata,occurred_at,created_at,client_event_id')
   .in('business_id',ids).order('occurred_at',{ascending:false}).limit(limit);
  if (error) throw error;
  const cloud = (data || []).map(row => ({...row,cloudSynced:true}));
  const seen = new Set(cloud.map(row => row.business_id + ':' + row.client_event_id));
  const pending = localRows.filter(row => !row.cloudSynced && ids.includes(row.businessId) && !seen.has(row.businessId + ':' + row.clientEventId));
  const combined = [...cloud,...pending];
  const actorIds = [...new Set(combined.map(row => row.actor_id || row.actorId).filter(Boolean))];
  if (actorIds.length) {
   const { data: profiles } = await client.from('profiles').select('id,full_name').in('id',actorIds);
   const names = new Map((profiles || []).map(profile => [profile.id,profile.full_name]));
   combined.forEach(row => { row.actorName = names.get(row.actor_id || row.actorId) || null; });
  }
  return combined.sort((a,b)=>new Date(b.occurred_at || b.occurredAt || 0)-new Date(a.occurred_at || a.occurredAt || 0)).slice(0,limit);
 } catch {
  return localForBusiness.filter(row => !row.cloudSynced).slice(0,limit);
 }
}

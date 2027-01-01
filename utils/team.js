import { requireSupabase } from './supabase';
import { getCloudWorkspace } from './cloud';
export function normalizeGhanaPhone(value) { const digits=String(value||'').replace(/[^0-9]/g,''); const local=digits.startsWith('233')?digits.slice(3):digits.startsWith('0')?digits.slice(1):digits; if(local.length!==9) throw new Error('Enter a valid Ghana phone number, for example 0241234567.'); return local; }
export async function getBusinessTeam() {
 const client=requireSupabase(),workspace=await getCloudWorkspace(); if(!workspace.business) throw new Error('Select a cloud business first.');
 const [{data:members,error:memberError},{data:invitations,error:inviteError}]=await Promise.all([
 client.from('business_members').select('id,business_id,user_id,role,status,created_at').eq('business_id',workspace.business.id).order('created_at',{ascending:true}),
 client.from('business_invitations').select('id,business_id,phone_last9,role,status,created_at,expires_at').eq('business_id',workspace.business.id).eq('status','pending').order('created_at',{ascending:false})]);
 if(memberError) throw memberError; if(inviteError) throw inviteError;
 const userIds=[...new Set((members||[]).map(m=>m.user_id))];
 const {data:profiles,error:profileError}=userIds.length?await client.from('profiles').select('id,full_name,avatar_url').in('id',userIds):{data:[],error:null};
 if(profileError) throw profileError;
 const profileMap=new Map((profiles||[]).map(p=>[p.id,p]));
 const enriched=(members||[]).map(m=>({...m,profiles:profileMap.get(m.user_id)||null}));
 const {data:auth}=await client.auth.getUser(); const me=enriched.find(m=>m.user_id===auth?.user?.id)||null;
 return {business:workspace.business,members:enriched,invitations:invitations||[],myRole:me?.role||null,myMemberId:me?.id||null};
}
export async function inviteBusinessMember({businessId,phone,role}) { const client=requireSupabase(),phoneLast9=normalizeGhanaPhone(phone); const {data,error}=await client.rpc('create_business_invitation',{p_business_id:businessId,p_phone:phoneLast9,p_role:role}); if(error) throw error; return data?.[0]||null; }
export async function updateBusinessMember({businessId,memberId,role,status}) { const client=requireSupabase(); const {error}=await client.rpc('manage_business_member',{p_business_id:businessId,p_member_id:memberId,p_role:role,p_status:status}); if(error) throw error; }
export async function revokeBusinessInvitation(invitationId) { const client=requireSupabase(); const {error}=await client.rpc('revoke_business_invitation',{p_invitation_id:invitationId}); if(error) throw error; }
export async function acceptPendingBusinessInvitations() { const client=requireSupabase(); const {data,error}=await client.rpc('accept_business_invitations'); if(error) throw error; return Number(data||0); }

export async function updateMyDisplayName(fullName) {
 const clean=String(fullName||'').trim();
 if(clean.length<2) throw new Error('Enter your full name.');
 const client=requireSupabase(),{data:auth,error:authError}=await client.auth.getUser();
 if(authError) throw authError; if(!auth.user) throw new Error('Sign in first.');
 const {error}=await client.from('profiles').update({full_name:clean}).eq('id',auth.user.id);
 if(error) throw error; return clean;
}

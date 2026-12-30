import { supabase } from '@/lib/supabase';

export type AffiliateProfile = { owner: string; code: string };

export function makeFallbackCode(userId: string) {
  return `VS-${userId.replace(/-/g, '').slice(0, 7).toUpperCase()}`;
}

export function referralUrl(code: string) {
  return window.location.origin + '/auth?mode=signup&ref=' + encodeURIComponent(code);
}

export async function getReferralProfile(uid: string) {
  const { data: existing, error: profileError } = await supabase
    .from('affiliate_profiles')
    .select('owner, code')
    .eq('owner', uid)
    .maybeSingle();
  if (profileError) throw profileError;

  let current = existing as AffiliateProfile | null;
  if (!current) {
    const code = makeFallbackCode(uid);
    const { data: created, error: createError } = await supabase
      .from('affiliate_profiles')
      .insert({ owner: uid, code })
      .select('owner, code')
      .single();
    if (createError) throw createError;
    current = created as AffiliateProfile;
  }

  if (!current || current.owner !== uid || !current.code)
    throw Error('Could not confirm your invite link.');
  return current;
}

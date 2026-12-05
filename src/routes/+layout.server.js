import { createSupabaseAdminClient } from '$lib/supabase/admin';
import { userProfileDependency } from '$lib/stores/userStore';

export const load = async ({ locals, depends }) => {
  depends(userProfileDependency);
  if (!locals.user) {
    return {
      user: null,
      dbUser: null
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: dbUser, error } = await admin
    .from('users')
    .select('id, name, email, avatar_url')
    .eq('id', locals.user.id)
    .maybeSingle();
  if (error) console.error('Could not load user profile:', error.message);

  return {
    user: locals.user,
    dbUser: dbUser ?? null
  };
};

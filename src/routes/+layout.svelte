<script>
  import '../app.css';
  import { onMount } from 'svelte';
  import { invalidate, invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { Toaster } from '$lib/components/ui/sonner/index.js';
  import { createSupabaseBrowserClient } from '$lib/supabase/client';
  import { provideUserStore, userProfileDependency } from '$lib/stores/userStore';

  let { data, children } = $props();
  let sessionUserId = $state(undefined);
  const dbUser = $derived(page.data.dbUser ?? null);
  provideUserStore(() => sessionUserId === undefined || sessionUserId === dbUser?.id ? dbUser : null);

  onMount(() => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timeZone) {
      document.cookie = `event-time-zone=${encodeURIComponent(timeZone)}; Path=/; SameSite=Lax; Max-Age=31536000`;
    }

    let refreshTimer;
    let recheckSession = false;
    function refreshProfile(sessionChanged = false) {
      recheckSession ||= sessionChanged;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        const refresh = recheckSession ? invalidateAll() : invalidate(userProfileDependency);
        recheckSession = false;
        void refresh.catch(error => console.error('Could not refresh user profile:', error));
      }, 0);
    }

    function refreshVisibleProfile() {
      if (document.visibilityState === 'visible' && data.user) refreshProfile();
    }
    const profileUpdates = typeof BroadcastChannel === 'function' ? new BroadcastChannel(userProfileDependency) : null;
    profileUpdates?.addEventListener('message', refreshVisibleProfile);

    const { data: { subscription } } = createSupabaseBrowserClient().auth.onAuthStateChange((event, session) => {
      const userId = session?.user.id ?? null;
      const sessionChanged = event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && userId !== data.user?.id);
      if (sessionChanged || event === 'USER_UPDATED') {
        sessionUserId = userId;
        refreshProfile(sessionChanged);
      }
    });
    document.addEventListener('visibilitychange', refreshVisibleProfile);
    return () => {
      clearTimeout(refreshTimer);
      subscription.unsubscribe();
      profileUpdates?.close();
      document.removeEventListener('visibilitychange', refreshVisibleProfile);
    };
  });
</script>

<Toaster />
{@render children()}

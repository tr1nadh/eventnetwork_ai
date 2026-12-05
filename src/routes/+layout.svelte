<script>
  import '../app.css';
  import { onMount } from 'svelte';
  import { Toaster } from '$lib/components/ui/sonner/index.js';

  onMount(() => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timeZone) {
      document.cookie = `event-time-zone=${encodeURIComponent(timeZone)}; Path=/; SameSite=Lax; Max-Age=31536000`;
    }
  });
</script>

<Toaster />
<slot />

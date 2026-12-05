<script>
  import { invalidateAll } from '$app/navigation';
  import { Button } from '$lib/components/ui/button/index.js';

  export let label;
  export let failed = false;
</script>

<div class="workspace-panel space-y-4 p-6">
  {#if failed}
    <p role="alert">Could not load {label}.</p>
    <Button variant="outline" onclick={() => invalidateAll()}>Try again</Button>
  {:else}
    <p class="sr-only" role="status">Loading {label}</p>
    <div class="space-y-4 animate-pulse motion-reduce:animate-none" aria-hidden="true">
      <div class="h-5 w-1/3 rounded bg-white/10"></div>
      <div class="h-3 w-3/4 rounded bg-white/5"></div>
      <div class="h-3 w-1/2 rounded bg-white/5"></div>
    </div>
  {/if}
</div>

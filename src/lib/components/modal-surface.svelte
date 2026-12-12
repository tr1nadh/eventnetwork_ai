<script>
  import { onMount } from 'svelte';

  export let labelledBy;
  export let dismiss;
  export let wide = false;

  let surface;
  onMount(() => {
    const dialog = surface;
    dialog.showModal();
    return () => dialog.close();
  });
</script>

<dialog bind:this={surface} aria-labelledby={labelledBy} oncancel={dismiss}
  class="m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-card text-white shadow-2xl animate-slide-up {wide ? 'max-w-2xl' : 'max-w-sm'}">
  <slot />
</dialog>

<style>
  dialog::backdrop { background: rgb(0 0 0 / 72%); }
  :global(body:has(dialog[open])) { overflow: hidden; }
  dialog :global(button[aria-label]) { min-width: 40px; min-height: 40px; }
</style>

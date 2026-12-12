<script>
  import { LoaderCircle, Save } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';

  export let profile = null;
  export let onSaved;
  let id = profile?.id;
  let work = profile?.what_i_do ?? '';
  let about = profile?.about_me ?? '';
  let saving = false;
  let error = '';

  async function save(event) {
    event.preventDefault();
    if (saving || !work.trim() || !about.trim()) return;
    saving = true;
    error = '';
    try {
      const response = await fetch(id ? '/api/network-cards/' + id : '/api/network-cards', {
        method: id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ what_i_do: work.trim(), about_me: about.trim() })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.card?.id) throw new Error(body.error || 'Could not save your introduction.');
      id = body.card.id;
      work = body.card.what_i_do;
      about = body.card.about_me;
      onSaved(body.card);
    } catch (err) {
      error = err.message || 'Could not save your introduction.';
    } finally {
      saving = false;
    }
  }
</script>

<form class="space-y-4" onsubmit={save}>
  <label class="block text-sm font-medium text-ink-200">
    What I do
    <textarea required disabled={saving} bind:value={work} rows="2" placeholder="Your role or current work"
      class="mt-2 block w-full rounded-lg border border-border bg-white/5 p-3 font-normal leading-6 text-white focus:border-primary"></textarea>
  </label>
  <label class="block text-sm font-medium text-ink-200">
    About me
    <textarea required disabled={saving} bind:value={about} rows="3" placeholder="Your interests and what you’d like to talk about"
      class="mt-2 block w-full rounded-lg border border-border bg-white/5 p-3 font-normal leading-6 text-white focus:border-primary"></textarea>
  </label>
  {#if error}<p role="alert" class="text-sm text-red-300">{error}</p>{/if}
  <Button type="submit" class="w-full gap-2 sm:w-auto" disabled={saving || !work.trim() || !about.trim()}>
    {#if saving}<LoaderCircle class="animate-spin" /> Saving…{:else}<Save /> Save and share QR{/if}
  </Button>
</form>

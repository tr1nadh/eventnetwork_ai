<script>
  import EventOverviewSchedule from "$lib/components/event-overview-schedule.svelte";
  import EventDateTime from "$lib/components/event-date-time.svelte";
  import { page } from '$app/stores';
  import { Copy, Check, ExternalLink, LoaderCircle, MapPin } from '@lucide/svelte';
  import { Button } from '$lib/components/ui/button/index.js';

  export let data;
  export let currentEvent;
  export let currentTime;
  export let timelineItems;
  export let loadingTimeline = false;
  export let timelineError = false;
  export let isEventEnded;
  export let isAttendeeRegistrationFull;
  export let isJoinAfterStartClosed;
  export let joining;
  export let signingIn;
  export let copiedPublicUrl;
  export let copyPublicEventUrl;
  export let joinEvent;

  let showMap = false;
  export let onLocation = undefined;
  $: format = currentEvent.event_format || "offline";
  $: address = currentEvent.location?.trim() || currentEvent.city?.trim();
  $: mapsUrl = currentEvent.google_map_url?.trim();
  export let formatTimelineTimeRange;
</script>

{#snippet registration()}
    <div id="registration" tabindex="-1" class="scroll-mt-6 pb-2 sm:pb-0">
      {#if data.registrationPending}
        <p role="status" class="font-semibold text-amber-200">Spot requested · Awaiting host approval</p>
      {:else if isEventEnded || isAttendeeRegistrationFull || isJoinAfterStartClosed}
        <p class="font-semibold text-ink-200">{isEventEnded ? "Event ended · Registration closed" : isAttendeeRegistrationFull ? "Registration full" : "Registration closed · Event already started"}</p>
      {:else}
        {#if data.user && $page.url.hash === "#registration"}
          <p class="mb-2 text-sm text-ink-200">You are signed in. {currentEvent.is_approval_required ? "Submit your request below." : "Confirm your registration below."}</p>
        {/if}
        <Button id="join-event-btn" onclick={joinEvent} disabled={joining || signingIn} class="h-12 w-full bg-amber-400 px-4 text-sm font-semibold text-slate-950 hover:bg-amber-300 ">
          {#if joining || signingIn}
            <LoaderCircle size={16} class="animate-spin" /> {data.user ? "Submitting…" : "Opening Google…"}
          {:else if currentEvent.is_approval_required}
            {data.user ? "Request a spot" : "Sign in to request a spot"}
          {:else}
            {data.user ? "Register" : "Sign in to register"}
          {/if}
        </Button>
        {#if currentEvent.is_approval_required}
          <p class="mt-3 text-sm leading-6 text-ink-300 sm:mt-2">The host reviews each request.</p>
        {/if}
        {#if currentEvent.is_attendees_register_limited && currentEvent.max_attendees}
          <p class="mt-3 text-sm leading-6 text-ink-300 sm:mt-2">{Math.max(0, currentEvent.max_attendees - (currentEvent.attendees_count || 0))} spots available</p>
        {/if}
      {/if}
    </div>
{/snippet}

{#snippet venueMap()}
  {#if currentEvent.is_venue_enabled && currentEvent.venue_map}
    <details bind:open={showMap} class="rounded-xl border border-white/10 p-4">
      <summary class="cursor-pointer font-semibold text-white">View venue map</summary>
      {#if showMap}
        <div class="mt-4">
          {#await import("$lib/components/venue-map.svelte")}
            <p role="status">Loading venue map…</p>
          {:then module}
            <svelte:component this={module.default} isOrganizer={false} initialZones={currentEvent.venue_map} schedule={timelineItems} />
          {:catch}
            <p role="alert">Couldn’t load the map. Close and reopen it to retry.</p>
          {/await}
        </div>
      {/if}
    </details>
  {/if}
{/snippet}

<article class="max-w-4xl space-y-6 text-white">
  <header class="flex flex-wrap items-center gap-2 text-sm">
    <span class="rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary">{isEventEnded ? 'Ended' : currentEvent.start_time && Date.parse(currentEvent.start_time) <= currentTime ? 'Live' : 'Upcoming'}</span>
    {#if !data.isParticipant && !data.isOrganizer}<span class="rounded-full bg-white/5 px-3 py-1 capitalize">{format}</span>{/if}
    <button onclick={copyPublicEventUrl} class="ml-auto flex min-h-11 items-center gap-2 rounded-lg px-2 text-ink-200 hover:bg-white/5">
      {#if copiedPublicUrl}<Check size={16}/> Link copied{:else}<Copy size={16}/> Copy link{/if}
    </button>
  </header>
  <div class="space-y-3 break-words">
    {#if !data.isParticipant && !data.isOrganizer}<h1 class="text-3xl font-bold tracking-tight sm:text-5xl">{currentEvent.name}</h1>{/if}
    {#if currentEvent.description}<p class="max-w-prose whitespace-pre-line leading-7 text-ink-300">{currentEvent.description}</p>{/if}
  </div>
  <div class="grid min-w-0 gap-4 wrap-anywhere">
    <EventDateTime start={currentEvent.start_time} end={currentEvent.end_time} fallback={currentEvent.date || 'Date to be announced'} />
    {#if format !== 'online' && mapsUrl}
      <a class="inline-flex min-h-11 max-w-full items-center gap-2 justify-self-start rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4"
        href={mapsUrl} target="_blank" rel="noopener noreferrer">
        <MapPin size={18} class="shrink-0" aria-hidden="true" />
        <span class="min-w-0">{address || 'View on Google Maps'}</span>
        <ExternalLink size={15} class="shrink-0" aria-hidden="true" />
        <span class="sr-only">(opens in a new tab)</span>
      </a>
    {:else if format !== 'online' && address}
      <p class="flex items-start gap-2 text-ink-200"><MapPin size={18} class="mt-1 shrink-0" aria-hidden="true" />{address}</p>
    {/if}
    {#if data.user && data.isParticipant && format !== 'offline' && currentEvent.event_meeting_url}
      <a class="inline-flex min-h-11 items-center justify-self-start rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" href={currentEvent.event_meeting_url} target="_blank" rel="noopener noreferrer">Join meeting</a>
    {/if}
  </div>
  {#if !data.isParticipant && !data.isOrganizer}<div class="max-w-sm" class:registration-bar={!isEventEnded && !isAttendeeRegistrationFull && !isJoinAfterStartClosed}>
    {@render registration()}
  </div>{/if}
  {#if !loadingTimeline && !timelineError && timelineItems.length}
    <EventOverviewSchedule items={timelineItems} now={currentTime} formatTime={formatTimelineTimeRange} {onLocation} venueEnabled={currentEvent.is_venue_enabled} />
  {/if}
  {#if format !== 'online'}{@render venueMap()}{/if}
</article>

<style>
  @media (max-width: 767px) {
    .registration-bar {
      position: fixed;
      margin-block: 0;
      inset: auto 0 calc(3.5rem + env(safe-area-inset-bottom));
      max-width: none;
      z-index: 30;
      background: var(--background);
      padding: .75rem 1rem .75rem;
      border-top: 1px solid var(--border);
    }
    article:has(.registration-bar) { padding-bottom: 9rem; }
    .registration-bar :global(p) { margin-block: .25rem; }
  }
</style>

<script>
  import { ArrowUpRight, Check, Clock, Copy, LoaderCircle, Lock, MapPin } from '@lucide/svelte';

  export let event;
  export let status;
  export let userId;
  export let openingSlug;
  export let copiedSlug;
  export let openEvent;
  export let copySlug;
  export let relativeTime = '';

  const day = new Intl.DateTimeFormat(undefined, { day: 'numeric' });
  const month = new Intl.DateTimeFormat(undefined, { month: 'short' });
  const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const year = new Intl.DateTimeFormat(undefined, { year: 'numeric' });
  const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  $: start = Date.parse(event.start_time);
  $: end = Date.parse(event.end_time);
  $: spansDays = new Date(start).toDateString() !== new Date(end).toDateString();
  $: copied = copiedSlug === event.slug;
</script>

<article class="listing">
  <div class="date">
    {#if Number.isFinite(start)}
      <span>{month.format(start)}</span>
      <strong>{day.format(start)}</strong>
      {#if year.format(start) !== year.format()}<span>{year.format(start)}</span>{/if}
    {:else}
      <span>To be set</span>
    {/if}
  </div>
  <div class="min-w-0">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-ink-400">
      <span class="capitalize" class:live={status === 'live'} class:upcoming={status === 'upcoming'}>
        {status}
      </span>
      {#if relativeTime}<span>{relativeTime}</span>{/if}
      {#if event.event_format}<span class="capitalize">{event.event_format}</span>{/if}
      {#if userId && event.created_by === userId}
        <span class="text-primary">Hosting</span>
      {:else if event.joined}
        <span class="flex items-center gap-1 text-emerald-300"><Check size={14} /> Joined</span>
      {/if}
      {#if event.is_approval_required}
        <span class="flex items-center gap-1"><Lock size={12} /> Approval required</span>
      {/if}
    </div>
    <h2 class="my-2 text-lg font-semibold leading-snug tracking-tight sm:text-xl">
      <button id="open-event-{event.slug}" class="open text-left" disabled={Boolean(openingSlug)}
        onclick={() => openEvent(event.slug)}>{event.name}</button>
    </h2>
    <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-300">
      {#if Number.isFinite(start)}
        <span class="flex items-center gap-1.5">
          <Clock size={14} class="shrink-0 text-ink-500" />
          <time datetime={event.start_time}>{clock.format(start)}{#if Number.isFinite(end)} – {spansDays ? shortDate.format(end) + ' ' : ''}{clock.format(end)}{/if}</time>
        </span>
      {/if}
      {#if event.location}
        <span class="flex min-w-0 items-center gap-1.5"><MapPin size={14} class="shrink-0 text-ink-500" />{event.location}</span>
      {/if}
    </div>
    {#if event.description}<p class="mt-2 line-clamp-2 max-w-prose text-sm leading-6 text-ink-400">{event.description}</p>{/if}
  </div>
  <div class="actions">
    <button id="copy-link-{event.slug}" class="copy" onclick={() => copySlug(event.slug)}
      title={copied ? 'Copied' : 'Copy /event/' + event.slug} aria-label="Copy link for {event.name}">
      <span class="hidden max-w-32 truncate text-xs xl:inline">{copied ? "Copied" : "/" + event.slug}</span>
      {#if copied}<Check size={17} class="text-primary" />{:else}<Copy size={16} />{/if}
    </button>
    <span class="view" aria-hidden="true">
      {#if openingSlug === event.slug}<LoaderCircle size={16} class="animate-spin" />
      {:else}View event <ArrowUpRight size={16} />{/if}
    </span>
  </div>
</article>

<style>
  .listing {
    position: relative;
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr) auto;
    gap: 1.5rem;
    padding: 1.6rem .75rem;
    overflow-wrap: anywhere;
    transition: background-color 160ms;
  }
  .listing:not(:first-child) { border-top: 1px solid var(--border); }
  .date { text-align: center; font-size: .875rem; color: var(--muted-foreground); }
  .date strong { display: block; font-size: 2rem; line-height: 1.2; color: var(--foreground); letter-spacing: -.03em; }
  .live { color: #72e1b6; }
  .upcoming { color: var(--primary); }
  .open::after { position: absolute; content: ""; inset: 0; }
  .actions, .copy, .view { display: flex; align-items: center; gap: .5rem; }
  .copy { position: relative; justify-content: center; width: 44px; height: 44px; color: var(--muted-foreground); border-radius: .65rem; }
  @container (min-width: 56rem) { .copy { width: auto; padding-inline: .75rem; } }
  @container (max-width: 56rem) { .copy span { display: none; } }
  .view { font-size: .875rem; font-weight: 550; color: var(--primary); pointer-events: none; }
  @media (hover: hover) {
    .listing:hover { background: var(--sidebar); }
    .copy:hover { color: var(--foreground); background: var(--accent); }
    .open:hover { color: var(--primary); }
  }
  @container (max-width: 47rem) {
    .listing { grid-template-columns: 2.5rem minmax(0,1fr); gap: .4rem 1rem; padding: 1.25rem 0 .75rem; }
    .date strong { font-size: 1.5rem; }
    .actions { grid-column: 2; justify-content: space-between; flex-direction: row-reverse; }
  }
</style>

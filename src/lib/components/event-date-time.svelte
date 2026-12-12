<script>
  import { CalendarDays, Clock3 } from '@lucide/svelte';
  export let start;
  export let end;
  export let fallback = 'Date to be announced';
  function eventDateRows(startValue, endValue) {
    const start = new Date(startValue);
    if (!startValue || Number.isNaN(start.getTime())) return [];
    const end = endValue ? new Date(endValue) : null;
    const validEnd = end && !Number.isNaN(end.getTime());
    const multiDay = validEnd && start.toDateString() !== end.toDateString();
    const date = value => value.toLocaleDateString(undefined, {
      weekday: multiDay ? undefined : 'long', day: 'numeric', month: 'short', year: 'numeric',
    });
    const time = value => value.toLocaleTimeString(undefined, {
      hour: 'numeric', minute: '2-digit', hour12: true,
    });
    const zone = value => new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
      .formatToParts(value).find(part => part.type === 'timeZoneName')?.value ?? '';
    if (multiDay) {
      return [
        { label: 'Start', date: date(start), time: time(start), zone: zone(start) },
        { label: 'End', date: date(end), time: time(end), zone: zone(end) },
      ];
    }
    return [{
      label: '', date: date(start),
      time: time(start) + (validEnd ? ' – ' + time(end) : ''),
      zone: zone(start) + (validEnd && zone(start) !== zone(end) ? ' / ' + zone(end) : ''),
    }];
  }
  $: dateRows = eventDateRows(start, end);
  $: sharedZone = dateRows.length === 2 && dateRows[0].zone === dateRows[1].zone
    ? dateRows[0].zone : '';
</script>

{#if dateRows.length === 2}
  <div class="min-w-0">
    <dl class="grid grid-cols-2 divide-x divide-border sm:max-w-md">
      {#each dateRows as row}
        <div class="grid row-span-3 grid-rows-subgrid gap-1 first:pr-2 last:pl-3 sm:first:pr-6 sm:last:pl-6">
          <dt class="text-xs font-medium text-ink-300">{row.label}</dt>
          <dd class="text-sm font-semibold text-white sm:text-base">{row.date}</dd>
          <dd class="text-sm tabular-nums text-ink-200">
            {row.time}
            {#if !sharedZone}<span class="block text-xs text-ink-400">{row.zone}</span>{/if}
          </dd>
        </div>
      {/each}
    </dl>
    {#if sharedZone}
      <div class="mt-3 flex items-center gap-2 text-xs text-ink-300">
        <Clock3 size={14} /> {sharedZone}
      </div>
    {/if}
  </div>
{:else}
  <div class="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
    <CalendarDays size={18} class="text-ink-400" />
    {#if dateRows.length}
      <p class="font-semibold text-white">{dateRows[0].date}</p>
      <Clock3 size={18} class="text-ink-400" />
      <p class="text-sm tabular-nums text-ink-200">
        {dateRows[0].time} <span class="inline-block text-xs text-ink-300">{dateRows[0].zone}</span>
      </p>
    {:else}
      <p>{fallback}</p>
    {/if}
  </div>
{/if}

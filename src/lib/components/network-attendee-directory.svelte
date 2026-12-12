<script>
  import { onMount } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  export let eventId;
  export let hostId;
  export let viewerId;
  export let connections;
  export let connectingIds;
  export let onConnect;

  let attendees = [];
  let loading = true;
  let search = "";
  $: query = search.trim().toLowerCase();
  $: visible = attendees.filter(person => !query || [person.name, person.role, person.looking_for, person.about]
    .some(value => String(value ?? "").toLowerCase().includes(query)));
  let failed = false;
  const controller = new AbortController();

  async function load() {
    loading = true;
    failed = false;
    try {
      const params = new URLSearchParams({ event_id: eventId, status: "joined", network_profiles_only: "true" });
      const res = await fetch(`/api/attendees?${params}`, { signal: controller.signal });
      if (!res.ok) throw new Error("Could not load attendees");
      const payload = await res.json();
      attendees = payload.attendees.filter(person =>
        !person.is_host && person.user_id !== hostId &&
        (!person.registrationStatus || person.registrationStatus === "joined")
      );
    } catch {
      if (!controller.signal.aborted) failed = true;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    load();
    return () => controller.abort();
  });

  $: byPerson = new Map(connections.map(connection => [
    connection.sender_user_id === viewerId ? connection.receiver_user_id : connection.sender_user_id,
    connection
  ]));

  function requestState(person, connection) {
    if (connection) {
      if (connection.status === "pending") return connection.sender_user_id === viewerId ? "sent" : "received";
      return connection.status;
    }
    return person.connectionStatus || "none";
  }

  const statusLabels = {
    sent: "Request sent", received: "Request received", connected: "Connected",
    accepted: "Connected", met: "Connected", rejected: "Request declined", cancelled: "Request cancelled"
  };
</script>

{#if loading}
  <p class="sr-only" role="status">Loading attendees…</p>
  <div class="people-grid" aria-hidden="true">
    {#each Array(3) as _}
      <div class="workspace-panel animate-pulse space-y-4 p-5 motion-reduce:animate-none">
        <div class="h-5 w-1/2 rounded bg-white/10"></div>
        <div class="space-y-2">
          <div class="h-3 w-20 rounded bg-white/10"></div>
          <div class="h-3 w-full rounded bg-white/5"></div>
        </div>
        <div class="space-y-2">
          <div class="h-3 w-28 rounded bg-white/10"></div>
          <div class="h-3 w-4/5 rounded bg-white/5"></div>
        </div>
        <div class="h-9 w-full rounded-xl bg-white/10"></div>
      </div>
    {/each}
  </div>
{:else if failed}
  <div class="space-y-3 py-6">
    <p role="alert">Couldn’t load attendees.</p>
    <Button variant="outline" onclick={load}>Try again</Button>
  </div>
{:else if !attendees.length}
  <p class="py-6 text-sm text-ink-400">No attendees have completed their networking profile yet.</p>
{:else}
  <input type="search" aria-label="Search networking profiles" placeholder="Search profiles by name, work or interests…"
    bind:value={search} class="mb-4 h-11 w-full rounded-lg border border-border bg-card px-3 text-sm placeholder:text-ink-500 sm:max-w-md" />
  {#if !visible.length}<p role="status" class="py-5 text-ink-400">No profiles match your search.</p>{/if}
  <div class="people-grid">
    {#each visible as person (person.user_id)}
      {@const state = requestState(person, byPerson.get(person.user_id))}
      <article class="workspace-panel flex min-w-0 flex-col gap-4 p-5">
        <h3 class="break-words text-lg font-semibold">{person.name}</h3>
        <dl class="flex-1 space-y-3 text-sm">
          {#each [["What I do", person.role], ["Who I’m looking for", person.looking_for], ["About me", person.about]] as [label, value]}
            <div>
              <dt class="font-semibold text-primary">{label}</dt>
              <dd class="mt-1 leading-6 whitespace-pre-line break-words text-ink-100">{value || "Not provided"}</dd>
            </div>
          {/each}
        </dl>
        {#if person.user_id !== viewerId && !person.is_current_user}
          {#if state === "none"}
            <Button disabled={connectingIds.includes(person.user_id)} onclick={() => onConnect(person)}>
              {connectingIds.includes(person.user_id) ? "Sending…" : "Send request"}
            </Button>
          {:else}
            <p role="status" class="text-sm text-ink-400">{statusLabels[state] || "Request unavailable"}</p>
          {/if}
        {/if}
      </article>
    {/each}
  </div>
{/if}

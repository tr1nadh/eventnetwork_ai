<script>

  import { ArrowLeft, CalendarHeart, Check, ChevronRight, LoaderCircle, Lock, MessageCircle, X } from "@lucide/svelte";
  import { page } from "$app/stores";
  import { replaceState } from "$app/navigation";
  import PageShell from "$lib/components/page-shell.svelte";
  import Sidebar from "$lib/components/sidebar.svelte";

  import { createSupabaseBrowserClient } from "$lib/supabase/client";
  import { goto } from "$app/navigation";
  import { browser } from "$app/environment";
  import { clearAllEventStores } from "$lib/stores/eventStore";
  import { onDestroy } from "svelte";
  import { chatMessagesStore, clearAllChatStores } from "$lib/stores/chatStore";
  import { Avatar, AvatarFallback, AvatarImage } from "$lib/components/ui/avatar/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { toast } from "$lib/components/ui/sonner/index.js";

  export let data;

  let connections = [];
  let search = '';
  $: query = search.trim().toLowerCase();
  $: matches = query ? connections.filter(connection =>
    [connection.profile?.display_name, connection.event_name]
      .some(value => value?.toLowerCase().includes(query))
  ) : connections;
  $: visiblePeople = query
    ? acceptedPeople.filter(person => person.history.some(connection => matchingIds.has(connection.id)))
    : acceptedPeople;
  $: matchingIds = new Set(matches.map(connection => connection.id));
  let loadingConnections = true;
  let connectionsError = false;
  let loadingMoreConnections = false;
  let connectionsPage = 1;
  let connectionsHasMore = false;
  let signingOut = false;
  let selectedConnection = null;
  let selectedHistory = [];
  let selectedRequest = null;
  let updatingRequest = false;
  const supabase = createSupabaseBrowserClient();
  const dateFormatter = new Intl.DateTimeFormat([], { month: "short", day: "numeric", year: "numeric" });

  $: if (browser) loadConnections(data.connectionList);

  async function loadConnections(pending) {
    loadingConnections = true;
    connectionsHasMore = false;
    const result = await pending.catch(() => null);
    if (pending !== data.connectionList) return;
    connections = result?.connections ?? [];
    connectionsPage = 1;
    connectionsHasMore = Boolean(result?.hasMore);
    connectionsError = !result;
    loadingConnections = false;
  }

  function getInitials(name) { return (name ?? "?").split(" ").map((part) => part[0]).filter(Boolean).slice(0, 2).join("").toUpperCase(); }
  function otherUserId(connection) { return connection.sender_user_id === data.user?.id ? connection.receiver_user_id : connection.sender_user_id; }

  let seen = {};
  let inboxChannel;
  let inboxIds = '';
  let inboxVersion = 0;
  const seenKey = id => 'evenai:seen:' + data.user.id + ':' + id;
  const timestamp = message => Date.parse(message?.created_at) || 0;
  const activity = row => timestamp(row.lastMessage) || Date.parse(row.updated_at ?? row.created_at);

  function markSeen(id, message) {
    if (!id || !message?.id || seen[id] === message.id || document.hidden) return;
    seen[id] = message.id;
    try { localStorage.setItem(seenKey(id), message.id); } catch { /* Keep in memory. */ }
  }

  function watchInbox(rows) {
    const ids = rows.filter(row => row.status === 'accepted').map(row => row.id);
    const key = ids.join(',');
    if (key === inboxIds) return;
    inboxIds = key;
    if (inboxChannel) supabase.removeChannel(inboxChannel);
    if (!key) return;
    for (const id of ids) {
      try { seen[id] ??= localStorage.getItem(seenKey(id)); } catch { /* Storage disabled. */ }
    }
    inboxChannel = supabase.channel('inbox-' + data.user.id + '-' + ++inboxVersion);
    for (let i = 0; i < ids.length; i += 100) {
      inboxChannel.on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: 'connection_id=in.(' + ids.slice(i, i + 100).join(',') + ')'
      }, ({ new: message }) => {
        connections = connections.map(row => row.id === message.connection_id && row.status === 'accepted'
          && timestamp(message) >= timestamp(row.lastMessage) ? { ...row, lastMessage: message } : row);
      });
    }
    inboxChannel.subscribe();
  }
  $: if (browser) watchInbox(connections);
  onDestroy(() => { if (inboxChannel) supabase.removeChannel(inboxChannel); });

  function preview(row, stored) {
    const cached = stored[row.id]?.at(-1);
    return timestamp(cached) > timestamp(row.lastMessage) ? { ...row, lastMessage: cached } : row;
  }
  function groupPeople(rows) {
    const people = new Map();
    for (const connection of rows) {
      const userId = otherUserId(connection);
      if (!people.has(userId)) people.set(userId, { userId, profile: connection.profile, connections: [] });
      people.get(userId).connections.push(connection);
    }
    return [...people.values()].map((person) => {
      const history = [...person.connections].sort((a, b) => activity(b) - activity(a));
      return { ...person, connection: history[0], history, hasMet: history.some((connection) => Boolean(connection.met_at)) };
    }).sort((a, b) => activity(b.connection) - activity(a.connection));
  }

  $: acceptedPeople = groupPeople(connections.filter((connection) => connection.status === "accepted").map(row => preview(row, $chatMessagesStore)));
  $: sentRequests = matches.filter((connection) => connection.sender_user_id === data.user?.id && connection.status === "pending");
  $: receivedRequests = matches.filter((connection) => connection.receiver_user_id === data.user?.id && connection.status === "pending");

  async function signOut() {
    signingOut = true;
    await supabase.auth.signOut();
    signingOut = false;
    clearAllEventStores();
    clearAllChatStores();
    await goto("/");
  }

  async function fetchAllConnections() {
    loadingConnections = true;
    try {
      const res = await fetch("/api/connections?filter=all&page=1&limit=50", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch connections");
      const payload = await res.json();
      connections = payload.connections ?? [];
      connectionsPage = 1;
      connectionsHasMore = Boolean(payload.hasMore);
      connectionsError = false;
    } catch {
      toast.error("Could not load connections");
    } finally {
      loadingConnections = false;
    }
  }

  async function loadMoreConnections() {
    if (loadingMoreConnections || !connectionsHasMore) return;
    loadingMoreConnections = true;
    try {
      const nextPage = connectionsPage + 1;
      const res = await fetch(`/api/connections?filter=all&page=${nextPage}&limit=50`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch more connections");
      const payload = await res.json();
      const ids = new Set(connections.map((connection) => connection.id));
      connections = [...connections, ...(payload.connections ?? []).filter((connection) => !ids.has(connection.id))];
      connectionsHasMore = Boolean(payload.hasMore);
      connectionsPage = nextPage;
    } catch {
      toast.error("Could not load more connections");
    } finally {
      loadingMoreConnections = false;
    }
  }

  function isUnread(row, markers = seen) {
    const message = row.lastMessage;
    return message && message.sender_user_id !== data.user.id && markers[row.id] !== message.id;
  }
  const previewTime = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });
  function when(value) {
    const date = new Date(value);
    return date.toDateString() === new Date().toDateString() ? previewTime.format(date) : dateFormatter.format(date);
  }

  // A scanned connection can be older than the currently loaded inbox page.
  $: if (browser && !loadingConnections && $page.url.searchParams.has('chat')) {
    openScannedChat($page.url.searchParams.get('chat'));
  }

  async function openScannedChat(id) {
    const url = new URL($page.url);
    url.searchParams.delete('chat');
    replaceState(url, $page.state);
    let row = connections.find(item => item.id === id && item.status === 'accepted');
    if (!row) {
      try {
        const res = await fetch('/api/connections?filter=connected&connection_id=' + encodeURIComponent(id));
        if (res.ok) row = (await res.json()).connections.find(item => item.id === id && item.status === 'accepted');
      } catch { /* Allow returning to the inbox if the connection is unavailable. */ }
      if (!row) {
        toast.error('Could not open this chat. Please try again.');
        return;
      }
      connections = [row, ...connections.filter(item => item.id !== id)];
    }
    search = '';
    selectedRequest = null;
    selectedHistory = connections.filter(item => item.status === 'accepted' && otherUserId(item) === otherUserId(row))
      .sort((a, b) => activity(b) - activity(a));
    selectedConnection = row;
  }

  function openPerson(person) {
    selectedRequest = null;
    selectedConnection = person.history.find(row => isUnread(row)) ?? person.connection;
    selectedHistory = person.history;
  }

  function selectEventChat(row) {
    if (row.id === selectedConnection?.id) return;
    selectedConnection = row;
  }

  function openPendingRequest(connection, type) {
    selectedConnection = null;
    selectedHistory = [];
    selectedRequest = { ...connection, type };
  }

  function returnToPeople() {
    selectedConnection = null;
    selectedHistory = [];
    selectedRequest = null;
  }

  async function updateRequest(status) {
    if (!selectedRequest || updatingRequest) return;
    updatingRequest = true;
    try {
      const res = await fetch(`/api/connections/${selectedRequest.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ status }) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error ?? "Could not update request");
      toast.success(status === "accepted" ? "Connection accepted" : "Connection request declined");
      selectedRequest = null;
      await fetchAllConnections();
    } catch (error) {
      toast.error("Could not update request", { description: error instanceof Error ? error.message : "Please try again." });
    } finally {
      updatingRequest = false;
    }
  }


</script>

<svelte:head><title>Connections | Evenai</title></svelte:head>

<PageShell fullHeight>
  <Sidebar user={data.user} {signingOut} onSignOut={signOut} />
  <main class="min-h-[calc(100dvh-4.25rem)] lg:min-h-screen">
    <div class="grid min-h-[calc(100dvh-4.25rem)] overflow-hidden bg-background lg:h-dvh lg:min-h-0 lg:grid-cols-[minmax(18rem,28%)_minmax(0,1fr)]">
      <aside class="{selectedConnection || selectedRequest ? 'hidden lg:flex' : 'flex'} min-w-0 min-h-0 flex-col border-b border-white/10 bg-card lg:border-b-0 lg:border-r">
        <header class="border-b border-border px-4 py-5 sm:px-6">
          <h1 class="workspace-title">Connections</h1>
          <input type="search" aria-label="Search loaded connections by name or event" placeholder="Search people or events…"
            bind:value={search} class="mt-4 h-11 w-full rounded-lg border border-border bg-background px-3 text-sm placeholder:text-ink-500 focus:border-primary" />
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto">
          {#if loadingConnections}
            <p class="sr-only" role="status">Loading connections</p>
            {#each Array(6) as _}
              <div class="flex animate-pulse items-center gap-3 border-b border-white/5 px-4 py-3 motion-reduce:animate-none" aria-hidden="true">
                <div class="size-10 shrink-0 rounded-full bg-white/10"></div>
                <div class="flex flex-1 flex-col gap-2">
                  <div class="h-3 w-2/3 rounded bg-white/10"></div>
                  <div class="h-2 w-1/3 rounded bg-white/5"></div>
                </div>
              </div>
            {/each}
          {:else if connectionsError}
            <div class="px-4 py-6">
              <p role="alert">Could not load connections.</p>
              <Button variant="outline" class="mt-4" onclick={() => fetchAllConnections()}>Try again</Button>
            </div>
          {:else}
            <div class="border-b border-white/8 px-4 py-3 text-sm font-semibold text-ink-400">Chats</div>
            {#if visiblePeople.length}
              {#each visiblePeople as person (person.userId)}
                {@const last = person.connection.lastMessage}
                {@const unread = person.history.some(row => isUnread(row, seen))}
                <button type="button" onclick={() => openPerson(person)} class="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/5 {person.hasMet ? 'bg-teal-400/[0.04]' : ''} {person.history.some(row => row.id === selectedConnection?.id) ? 'bg-white/8' : ''}">
                  <Avatar class="size-10 shrink-0 border {person.hasMet ? 'border-teal-400/40' : 'border-white/10'}"><AvatarImage src={person.profile?.avatar_url ?? undefined} /><AvatarFallback>{getInitials(person.profile?.display_name)}</AvatarFallback></Avatar>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-1.5">
                      <span class="flex-1 truncate text-sm font-semibold">{person.profile?.display_name ?? 'Unknown'}</span>
                      {#if person.hasMet}<CalendarHeart size={13} class="shrink-0 text-teal-300" />{/if}
                      {#if last}<time class="text-xs text-ink-400" datetime={last.created_at}>{when(last.created_at)}</time>{/if}
                    </span>
                    <span class="mt-1 flex items-center gap-2 text-xs">
                      <span class="flex-1 truncate {unread ? 'text-white' : 'text-ink-400'}">{last ? (last.sender_user_id === data.user.id ? 'You · ' : '') + last.message : person.connection.event_name ?? 'Connected'}</span>
                      {#if unread}<span class="rounded-full bg-primary/15 px-2 py-0.5 text-primary">New</span>{/if}
                    </span>
                  </span>

                </button>
              {/each}
            {:else}<p class="px-4 py-8 text-center text-sm text-ink-500">{#if query}No matching chats.{:else}No accepted connections yet.<a href="/discover" class="mt-2 block text-primary underline underline-offset-4">Discover events</a>{/if}</p>{/if}
            {#if receivedRequests.length}
              <div class="border-y border-white/8 px-4 py-3 text-sm font-semibold text-cyan-300">Received requests</div>
              {#each receivedRequests as request (request.id)}
                <button type="button" onclick={() => openPendingRequest(request, "received")} class="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/5 {selectedRequest?.id === request.id ? 'bg-cyan-400/10' : ''}">
                  <Avatar class="size-10 shrink-0"><AvatarImage src={request.profile?.avatar_url ?? undefined} /><AvatarFallback>{getInitials(request.profile?.display_name)}</AvatarFallback></Avatar><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium text-white">{request.profile?.display_name ?? "Unknown"}</span><span class="block truncate text-xs text-cyan-300">Wants to connect</span></span><ChevronRight size={16} class="text-ink-500" />
                </button>
              {/each}
            {/if}
            {#if sentRequests.length}
              <div class="border-y border-white/8 px-4 py-3 text-sm font-semibold text-ink-400">Sent requests</div>
              {#each sentRequests as request (request.id)}
                <button type="button" onclick={() => openPendingRequest(request, "sent")} class="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/5 {selectedRequest?.id === request.id ? 'bg-white/8' : ''}">
                  <Avatar class="size-10 shrink-0 opacity-70"><AvatarImage src={request.profile?.avatar_url ?? undefined} /><AvatarFallback>{getInitials(request.profile?.display_name)}</AvatarFallback></Avatar><span class="min-w-0 flex-1"><span class="block truncate text-sm font-medium text-white">{request.profile?.display_name ?? "Unknown"}</span><span class="flex items-center gap-1 text-xs text-amber-300"><Lock size={11} /> Awaiting acceptance</span></span>
                </button>
              {/each}
            {/if}
          {/if}
        </div>
        {#if connectionsHasMore}<div class="border-t border-white/8 p-3"><Button variant="outline" class="w-full border-white/10" disabled={loadingMoreConnections} onclick={loadMoreConnections}>{loadingMoreConnections ? "Loading…" : "Load more"}</Button></div>{/if}
      </aside>
      <section class="{selectedConnection || selectedRequest ? 'flex lg:block' : 'hidden lg:block'} h-[calc(100dvh-4.25rem)] min-h-0 flex-col bg-background lg:h-full">
        <button type="button" class="flex shrink-0 w-full items-center gap-2 border-b border-white/8 bg-card px-4 py-3 text-sm font-medium text-ink-300 hover:bg-white/5 lg:hidden" onclick={returnToPeople}>
          <ArrowLeft size={16} /> People
        </button>
        {#if selectedConnection}
          {#await import("$lib/components/connection-chat-window.svelte")}
            <p class="sr-only" role="status">Loading chat…</p>
            <div class="flex h-full flex-col animate-pulse motion-reduce:animate-none" aria-hidden="true">
              <div class="border-b border-white/8 bg-card px-5 py-4 flex items-center gap-3">
                <div class="size-11 rounded-full bg-white/10"></div>
                <div class="space-y-2">
                  <div class="h-4 w-32 rounded bg-white/10"></div>
                  <div class="h-3 w-20 rounded bg-white/5"></div>
                </div>
              </div>
              <div class="flex-1 space-y-4 p-5">
                <div class="h-12 w-56 rounded-2xl bg-white/8"></div>
                <div class="ml-auto h-10 w-44 rounded-2xl bg-primary/20"></div>
              </div>
            </div>
          {:then module}<svelte:component this={module.default} connection={selectedConnection} currentUserId={data.user?.id} history={selectedHistory} onSeen={markSeen} onSelect={selectEventChat} />{:catch}<p role="alert">Could not load chat. Please reload and retry.</p>{/await}
        {:else if selectedRequest}
          <div class="flex h-full min-h-0 flex-col items-center justify-center rounded-2xl border border-white/8 bg-white/[0.02] px-6 text-center">
            <Avatar class="mb-4 size-16 border border-white/10"><AvatarImage src={selectedRequest.profile?.avatar_url ?? undefined} /><AvatarFallback>{getInitials(selectedRequest.profile?.display_name)}</AvatarFallback></Avatar><h2 class="text-xl font-semibold text-white">{selectedRequest.profile?.display_name ?? "Connection request"}</h2><p class="mt-2 max-w-sm text-sm leading-6 text-ink-400">{selectedRequest.type === "received" ? `Wants to connect with you from ${selectedRequest.event_name}.` : `Your request from ${selectedRequest.event_name} is awaiting acceptance. Chat will unlock once they accept.`}</p>
            {#if selectedRequest.type === "received"}<div class="mt-6 flex gap-3"><Button disabled={updatingRequest} onclick={() => updateRequest("accepted")} class="gap-2"><Check size={16} /> Accept</Button><Button disabled={updatingRequest} variant="outline" onclick={() => updateRequest("rejected")} class="gap-2 border-white/10"><X size={16} /> Decline</Button></div>{:else}<div class="mt-6 inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-sm text-amber-200"><Lock size={14} /> Chat locked until accepted</div>{/if}
          </div>
        {:else}
          <div class="flex h-full min-h-0 flex-col items-center justify-center bg-background px-6 text-center"><div class="mb-5 flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary"><MessageCircle size={28} /></div><h2 class="text-xl font-semibold text-white">Select a conversation</h2><p class="mt-2 max-w-sm text-sm leading-6 text-ink-400">Choose a person to see messages and shared events.</p></div>
        {/if}
      </section>
    </div>
  </main>
</PageShell>

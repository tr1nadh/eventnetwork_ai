<script>
  import { tick, onDestroy } from 'svelte';
  import { MessageCircle, LoaderCircle, Send, CalendarHeart, Sparkles } from '@lucide/svelte';
  import { createSupabaseBrowserClient } from '$lib/supabase/client';
  import { chatMessagesStore, setConnectionMessages, appendConnectionMessage } from '$lib/stores/chatStore';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Avatar, AvatarFallback, AvatarImage } from '$lib/components/ui/avatar/index.js';
  import { toast } from '$lib/components/ui/sonner/index.js';

  export let connection = null;
  export let currentUserId = null;
  export let history = [];
  export let onSeen = () => {};
  export let onSelect = () => {};

  let deliveredThrough = 0;
  let pageVisible = true;

  $: if (messagesReady && pageVisible && messages.length && connection?.id === activeConnectionId) {
    onSeen(activeConnectionId, messages.at(-1));
  }

  // Only acknowledge messages actually received by a chat client. No message
  // text or participant identifier travels in the ephemeral broadcast.
  async function fingerprint(id) {
    if (!id || !globalThis.crypto?.subtle) return null;
    const bytes = new TextEncoder().encode('evenai:delivery:' + id);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
  }

  async function acknowledge(message, version) {
    if (!message || message.sender_user_id === currentUserId) return;
    const token = await fingerprint(message.id);
    if (token && version === loadVersion && channel) {
      await channel.send({ type: 'broadcast', event: 'delivered', payload: { token } });
    }
  }

  async function receiveReceipt(token, version, id) {
    if (!token || version !== loadVersion) return;
    const last = messages.findLast(item => item.sender_user_id === currentUserId);
    if (!last || token !== await fingerprint(last.id) || version !== loadVersion) return;
    deliveredThrough = Date.parse(last.created_at);
    try { localStorage.setItem('evenai:delivered:' + currentUserId + ':' + id, String(deliveredThrough)); } catch {}
  }

  const supabase = createSupabaseBrowserClient();
  const timeFormatter = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });
  const dateFormatter = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', year: 'numeric' });

  let prepConnection = null;
  let prepOpen = false;
  let draftMessage = '';
  let loadingMessages = false;
  let sendingMessage = false;
  let loadError = '';
  let messageViewport;
  let activeConnectionId = null;
  let channel = null;
  let loadVersion = 0;
  let messagesReady = false;

  $: messages = connection?.id ? ($chatMessagesStore[connection.id] ?? []) : [];
  $: if (connection?.id && connection.id !== activeConnectionId) void openChat(connection);
  $: if (!connection?.id && activeConnectionId) resetChat();

  onDestroy(() => {
    loadVersion++;
    cleanupRealtime();
  });

  function getInitials(name) {
    return (name ?? 'U').split(' ').map((part) => part[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  }

  function formatTime(value) {
    return value ? timeFormatter.format(new Date(value)) : '';
  }

  function formatDate(value) {
    return value ? dateFormatter.format(new Date(value)) : '';
  }

  async function queueScroll() {
    await tick();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (messageViewport) {
      const latestPosition = messageViewport.scrollHeight - messageViewport.clientHeight;
      messageViewport.scrollTop = Math.max(0, latestPosition);
    }
  }

  function cleanupRealtime() {
    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
    }
  }

  function resetChat() {
    loadVersion += 1;
    cleanupRealtime();
    activeConnectionId = null;
    loadingMessages = false;
    sendingMessage = false;
    loadError = '';
    draftMessage = '';
    messagesReady = false;
  }

  async function openChat(selectedConnection) {
    const currentLoad = ++loadVersion;
    cleanupRealtime();
    prepOpen = false;
    prepConnection = null;
    activeConnectionId = selectedConnection.id;
    deliveredThrough = 0;
    try { deliveredThrough = Number(localStorage.getItem('evenai:delivered:' + currentUserId + ':' + activeConnectionId)) || 0; } catch {}
    loadingMessages = true;
    sendingMessage = false;
    loadError = '';
    draftMessage = '';
    messagesReady = false;

    try {
      const res = await fetch(`/api/messages?connection_id=${selectedConnection.id}`, { credentials: 'include' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || payload.error || 'Could not load messages');
      if (currentLoad !== loadVersion) return;

      setConnectionMessages(selectedConnection.id, payload.messages ?? []);
      channel = supabase
        .channel('connection-chat-' + selectedConnection.id)
        .on('broadcast', { event: 'delivered' }, ({ payload }) => {
          void receiveReceipt(payload?.token, currentLoad, selectedConnection.id);
        })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `connection_id=eq.${selectedConnection.id}` }, async (payload) => {
          if (currentLoad !== loadVersion) return;
          appendConnectionMessage(selectedConnection.id, payload.new);
          void acknowledge(payload.new, currentLoad);
          await queueScroll();
        })
        .subscribe(status => {
          if (status === 'SUBSCRIBED') {
            void acknowledge(payload.messages?.findLast(item => item.sender_user_id !== currentUserId), currentLoad);
          }
        });
      // Reveal the real messages before measuring, then set the scroll position
      // within the same render cycle so the first visible frame is the latest one.
      loadingMessages = false;
      messagesReady = true;
      await queueScroll();
    } catch (err) {
      if (currentLoad === loadVersion) loadError = err instanceof Error ? err.message : 'Could not load messages';
    } finally {
      if (currentLoad === loadVersion) loadingMessages = false;
    }
  }

  async function sendMessage() {
    if (!connection?.id || !draftMessage.trim() || sendingMessage) return;
    const connectionId = connection.id;
    const sendVersion = loadVersion;
    sendingMessage = true;
    loadError = '';
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ connection_id: connectionId, message: draftMessage.trim() })
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || payload.error || 'Could not send message');
      appendConnectionMessage(connectionId, payload.message);
      if (sendVersion !== loadVersion) return;
      draftMessage = '';
      await queueScroll();
    } catch (err) {
      toast.error('Could not send message', { description: err instanceof Error ? err.message : 'Please try again.' });
    } finally {
      if (sendVersion === loadVersion) sendingMessage = false;
    }
  }

  function handleKeydown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }
</script>

<svelte:document onvisibilitychange={() => pageVisible = !document.hidden} />

{#if connection}
  <section class="flex min-h-0 flex-1 flex-col overflow-hidden bg-background lg:h-full lg:flex-none">
    <header class="border-b border-white/8 bg-card px-5 py-4">
      <div class="flex items-center gap-3">
        <Avatar class="size-11 border border-white/10 bg-white/5">
          <AvatarImage src={connection.profile?.avatar_url ?? undefined} alt={connection.profile?.display_name ?? 'Connection'} />
          <AvatarFallback class="bg-primary/10 text-primary">{getInitials(connection.profile?.display_name)}</AvatarFallback>
        </Avatar>
        <div class="min-w-0">
          <h2 class="truncate font-semibold text-white">{connection.profile?.display_name ?? 'Connection'}</h2>
          <p class="text-xs text-emerald-300">Connected</p>
        </div>
      </div>
      {#if history.length}
        <div class="mt-3 flex max-h-24 flex-wrap gap-2 overflow-y-auto">
          {#each history as item (item.id)}
            <div class="flex max-w-full flex-wrap items-center gap-x-3 rounded-lg bg-white/5 px-3 text-xs text-ink-300">
              {#if history.length > 1}
                <button class="min-h-10 wrap-anywhere text-left aria-pressed:text-primary" aria-pressed={item.id === connection.id} onclick={() => onSelect(item)}>{item.event_name}</button>
              {:else}
                <span class="py-2 wrap-anywhere">{item.event_name}</span>
              {/if}
              {#if item.met_at}<span class="inline-flex items-center gap-1 py-2"><CalendarHeart size={13} class="text-teal-300" /> Met {formatDate(item.met_at)}</span>{/if}
              {#if item.status === 'accepted' && item.event_id && item.connection_type !== 'network_card'}
                <button type="button" class="inline-flex min-h-10 items-center gap-1 font-medium text-primary hover:underline"
                  aria-label="Meeting prep for {item.event_name}" aria-haspopup="dialog"
                  onclick={() => { prepConnection = item; prepOpen = true; }}>
                  <Sparkles size={14} /> Meeting prep
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </header>

    <div bind:this={messageViewport} class="message-viewport min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-background px-4 sm:px-6 py-5">
      {#if loadingMessages || (!messagesReady && !loadError)}
        <p class="sr-only" role="status">Loading conversation</p>
        <div class="space-y-4 py-2 animate-pulse motion-reduce:animate-none" aria-hidden="true">
          <div class="flex justify-start"><div class="h-12 w-56 rounded-2xl rounded-bl-md bg-white/8"></div></div>
          <div class="flex justify-end"><div class="h-10 w-44 rounded-2xl rounded-br-md bg-primary/20"></div></div>
          <div class="flex justify-start"><div class="h-16 w-64 rounded-2xl rounded-bl-md bg-white/8"></div></div>
        </div>
      {:else if loadError}
        <div class="rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">{loadError}</div>
      {:else if !messages.length}
        <div class="flex h-full flex-col items-center justify-center text-center text-ink-300">
          <MessageCircle size={28} class="mb-3 text-primary" />
          <p class="font-medium text-white">Start your conversation</p>
          <p class="mt-1 text-sm">Send a message about the event you shared.</p>
        </div>
      {:else}
        {#each messages as message (message.id)}
          <div class={`flex ${message.sender_user_id === currentUserId ? 'justify-end' : 'justify-start'}`}>
            <div class={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${message.sender_user_id === currentUserId ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md border border-white/10 bg-white/8 text-white'}`}>
              <p class="whitespace-pre-wrap [overflow-wrap:anywhere] leading-6">{message.message}</p>
              <p class={`mt-1 text-[10px] ${message.sender_user_id === currentUserId ? 'text-slate-950/60' : 'text-ink-400'}`}>{formatTime(message.created_at)}
                {#if message.sender_user_id === currentUserId}
                  · {Date.parse(message.created_at) <= deliveredThrough ? 'Delivered' : 'Sent'}
                {/if}
              </p>
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <form class="border-t border-white/8 bg-card p-4" onsubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
      <div class="flex gap-2">
        <Input bind:value={draftMessage} aria-label="Message" placeholder="Write a message…" disabled={loadingMessages || sendingMessage} onkeydown={handleKeydown} class="h-11 border-white/10 bg-white/5 text-white placeholder:text-ink-500" />
        <Button aria-label="Send message" type="submit" disabled={loadingMessages || sendingMessage || !draftMessage.trim()} class="h-11 px-4">
          {#if sendingMessage}<LoaderCircle size={16} class="animate-spin" />{:else}<Send size={16} />{/if}
          <span class="hidden sm:inline">Send</span>
        </Button>
      </div>
    </form>
  </section>
{/if}

<style>
  .message-viewport {
    scrollbar-gutter: stable;
    scrollbar-color: rgba(148, 163, 184, 0.45) rgba(255, 255, 255, 0.04);
  }

  .message-viewport::-webkit-scrollbar { width: 8px; }
  .message-viewport::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.04); }
  .message-viewport::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.45); border-radius: 999px; }
  .message-viewport::-webkit-scrollbar-thumb:hover { background: rgba(148, 163, 184, 0.7); }
</style>

{#if prepConnection}
  {#await import('$lib/components/ai-meeting-prep-modal.svelte')}
    <p role="status" class="p-2 text-sm text-ink-300">Opening meeting prep…</p>
  {:then module}
    {#key prepConnection.id}
      <svelte:component this={module.default} bind:open={prepOpen} connection={prepConnection} />
    {/key}
  {:catch}
    <p role="alert" class="p-2 text-sm text-red-300">Couldn’t load meeting prep. Reload and try again.</p>
  {/await}
{/if}

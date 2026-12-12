<script>
  import ModalSurface from '$lib/components/modal-surface.svelte';
  import { endTimeOnSameDay, oneHourAfter } from "$lib/event-datetime";
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import {
    ArrowLeft,
    ArrowRight,
    FolderPlus,
    LoaderCircle,
    Plus,
    CalendarClock,
    MapPin,
    Globe,
    Lock,
    AlertTriangle,
    CheckCircle2,
    Copy,
    Check,
    Calendar,
    Clock,
    X,
    Video,
  } from '@lucide/svelte';
  import { createSupabaseBrowserClient } from '$lib/supabase/client';
  import { clearAllEventStores } from '$lib/stores/eventStore';
  import { clearAllChatStores } from '$lib/stores/chatStore';
  import Sidebar from '$lib/components/sidebar.svelte';
  import PageShell from '$lib/components/page-shell.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import { Input } from '$lib/components/ui/input/index.js';
  import { Label } from '$lib/components/ui/label/index.js';
  import { toast } from '$lib/components/ui/sonner/index.js';

  export let data;

  const supabase = createSupabaseBrowserClient();

  let signingOut = false;
  async function signOut() {
    signingOut = true;
    try {
      await supabase.auth.signOut();
      clearAllEventStores();
      clearAllChatStores();
      await goto('/');
    } catch (e) {
      toast.error('Failed to sign out');
    } finally {
      signingOut = false;
    }
  }

  // Initial defaults
  function getFormattedDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const now = new Date();
  const defaultStartObj = new Date(now.getTime() + 30 * 60 * 1000);
  const defaultEndObj = new Date(defaultStartObj.getTime() + 2 * 60 * 60 * 1000);

  const todayStr = getFormattedDateStr(now);

  // Form State
  let name = '';
  let description = '';
  let slug = '';
  let eventFormat = 'offline';
  let location = '';
  let googleMapUrl = '';
  let eventMeetingUrl = '';
  let logoFile = null;
  let bannerFile = null;
  let logoPreview = '';
  let bannerPreview = '';
  let isPublic = true;
  let allowJoinAfterStart = true;
  let isApprovalRequired = false;
  let isVenueEnabled = false;
  let isNetworkEnabled = false;
  let isAnnouncementsEnabled = true;
  const MAX_ATTENDEES_REGEX = /^[1-9]\d*$/;
  let maxAttendees = '20';
  let isAttendeesRegisterLimited = true;
  $: isMaxAttendeesValid = MAX_ATTENDEES_REGEX.test(maxAttendees) && Number(maxAttendees) >= 4;

  let startDate = getFormattedDateStr(defaultStartObj);
  let startTimeVal = `${String(defaultStartObj.getHours()).padStart(2, '0')}:${String(defaultStartObj.getMinutes()).padStart(2, '0')}`;

  let endDate = getFormattedDateStr(defaultEndObj);
  let endTimeVal = `${String(defaultEndObj.getHours()).padStart(2, '0')}:${String(defaultEndObj.getMinutes()).padStart(2, '0')}`;

  const draftKey = 'evenai:create:v1:' + data.user.id;
  const initial = { name, description, slug, eventFormat, location, googleMapUrl, eventMeetingUrl, isPublic, allowJoinAfterStart, isApprovalRequired, isVenueEnabled, isNetworkEnabled, isAnnouncementsEnabled, maxAttendees, isAttendeesRegisterLimited, startDate, startTimeVal, endDate, endTimeVal };
  let ready = false;
  let draftStatus = '';
  let confirmDiscard = false;

  function restoreFields(values) {
    ({ name, description, slug, eventFormat, location, googleMapUrl, eventMeetingUrl, isPublic, allowJoinAfterStart, isApprovalRequired, isVenueEnabled, isNetworkEnabled, isAnnouncementsEnabled, maxAttendees, isAttendeesRegisterLimited, startDate, startTimeVal, endDate, endTimeVal } = values);
  }

  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey));
      if (saved && Object.keys(initial).every(key => typeof saved[key] === typeof initial[key])
          && ['online', 'offline', 'hybrid'].includes(saved.eventFormat)) {
        restoreFields(saved);
        draftStatus = 'Draft restored on this device';
      }
    } catch {
      draftStatus = 'Draft storage unavailable';
    }
    ready = true;
  });

  $: if (ready) saveDraft({ name, description, slug, eventFormat, location, googleMapUrl, eventMeetingUrl, isPublic, allowJoinAfterStart, isApprovalRequired, isVenueEnabled, isNetworkEnabled, isAnnouncementsEnabled, maxAttendees, isAttendeesRegisterLimited, startDate, startTimeVal, endDate, endTimeVal });

  function saveDraft(values) {
    try {
      const json = JSON.stringify(values);
      if (json === JSON.stringify(initial)) {
        if (draftStatus) localStorage.removeItem(draftKey);
        draftStatus = '';
      } else if (localStorage.getItem(draftKey) !== json) {
        localStorage.setItem(draftKey, json);
        draftStatus = 'Draft saved on this device';
      }
    } catch {
      draftStatus = 'Draft could not be saved';
    }
  }

  function discardDraft() {
    confirmDiscard = false;
    restoreFields(initial);
    createError = null;
    visited = new Set();
    try { localStorage.removeItem(draftKey); draftStatus = ''; }
    catch { draftStatus = 'Draft storage unavailable'; }
  }

  // Keep computed ISO timestamps in sync
  $: startTimeIso = startDate && startTimeVal ? `${startDate}T${startTimeVal}:00` : '';
  $: endTimeIso = endDate && endTimeVal ? `${endDate}T${endTimeVal}:00` : '';

  // Auto-generate event ID/slug from name if user hasn't modified it manually
  $: autoSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);

  $: resolvedSlug = slug.trim() || autoSlug;

  // Quick Date Selectors
  function setStartDateQuick(type) {
    const d = new Date();
    if (type === 'tomorrow') d.setDate(d.getDate() + 1);
    else if (type === 'nextweek') d.setDate(d.getDate() + 7);
    startDate = getFormattedDateStr(d);
    if (!endDate || endDate < startDate) {
      endDate = startDate;
    }
  }

  function setEndDateQuick(type) {
    if (!startDate) setStartDateQuick('today');
    const d = new Date(startDate ? new Date(startDate + "T00:00:00") : new Date());
    if (type === 'sameday') {
      endDate = startDate;
      endTimeVal = endTimeOnSameDay(startTimeVal, endTimeVal);
    } else if (type === 'nextday') {
      d.setDate(d.getDate() + 1);
      endDate = getFormattedDateStr(d);
    }
  }

  function formatTime12h(timeStr) {
    if (!timeStr) return '12:00 PM';
    const [h, m] = timeStr.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h % 12 || 12;
    const displayHStr = String(displayH).padStart(2, '0');
    const displayMStr = String(m || 0).padStart(2, '0');
    return `${displayHStr}:${displayMStr} ${period}`;
  }

  function formatDateHuman(dateStr) {
    if (!dateStr) return 'Select Date';
    const parts = dateStr.split('-').map(Number);
    if (parts.length < 3) return dateStr;
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
    return dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  // --- Theme Calendar Popover Logic ---
  let activeDatePicker = null; // 'start' | 'end' | null
  let viewMonth = new Date().getMonth();
  let viewYear = new Date().getFullYear();

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function openCalendar(target) {
    activeDatePicker = target;
    const targetDateStr = target === 'start' ? startDate : endDate;
    if (targetDateStr && targetDateStr.includes('-')) {
      const parts = targetDateStr.split('-').map(Number);
      viewYear = parts[0];
      viewMonth = parts[1] - 1;
    } else {
      viewMonth = new Date().getMonth();
      viewYear = new Date().getFullYear();
    }
  }

  function getCalendarGrid(year, month) {
    const numDays = new Date(year, month + 1, 0).getDate();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const grid = [];
    for (let i = 0; i < firstDayIndex; i++) {
      grid.push(null);
    }
    for (let d = 1; d <= numDays; d++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      grid.push({ day: d, dateStr: `${year}-${monthStr}-${dayStr}` });
    }
    return grid;
  }

  function prevMonth() {
    if (viewMonth === 0) {
      viewMonth = 11;
      viewYear--;
    } else {
      viewMonth--;
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      viewMonth = 0;
      viewYear++;
    } else {
      viewMonth++;
    }
  }

  function selectCalendarDate(dateStr) {
    if (activeDatePicker === 'start') {
      startDate = dateStr;
      if (!endDate || endDate < startDate) {
        endDate = startDate;
      }
    } else if (activeDatePicker === 'end') {
      endDate = dateStr;
    }
    activeDatePicker = null;
  }

  // --- Theme Clock Time Picker Logic ---
  let activeTimePicker = null; // 'start' | 'end' | null
  let clockHour = 9;
  let clockMinute = 0;
  let clockPeriod = 'AM';

  function openClock(target) {
    activeTimePicker = target;
    const timeVal = target === 'start' ? startTimeVal : endTimeVal;
    if (timeVal) {
      const [h24, m] = timeVal.split(':').map(Number);
      clockPeriod = h24 >= 12 ? 'PM' : 'AM';
      clockHour = h24 % 12 || 12;
      clockMinute = m || 0;
    } else {
      clockHour = 9;
      clockMinute = 0;
      clockPeriod = 'AM';
    }
  }

  function applyClockTime() {
    let h24 = clockHour % 12;
    if (clockPeriod === 'PM') h24 += 12;
    const hStr = String(h24).padStart(2, '0');
    const mStr = String(clockMinute).padStart(2, '0');
    const newTimeVal = `${hStr}:${mStr}`;

    if (activeTimePicker === 'start') {
      startTimeVal = newTimeVal;
      if (startDate === endDate && endTimeVal <= startTimeVal) {
        const next = oneHourAfter(startDate, startTimeVal);
        endDate = next.date;
        endTimeVal = next.time;
      }
    } else if (activeTimePicker === 'end') {
      endTimeVal = newTimeVal;
    }
    activeTimePicker = null;
  }

  // Copy slug link
  let copiedSlug = false;
  async function copySlugUrl() {
    const fullUrl = `${window.location.origin}/event/${resolvedSlug}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      copiedSlug = true;
      toast.success('Event link copied to clipboard');
      setTimeout(() => (copiedSlug = false), 2000);
    } catch {
      toast.error('Failed to copy link');
    }
  }

  // Validation Flags
  $: isStartInPast = Boolean(startDate && startDate < todayStr);
  $: isEndBeforeStart = Boolean(
    (endDate && startDate && endDate < startDate) ||
    (startDate && endDate && startDate === endDate && startTimeVal && endTimeVal && endTimeVal <= startTimeVal)
  );
  $: isTimeInvalid = isStartInPast || isEndBeforeStart;

  let activeStep = 'general';
  let visited = new Set();
  let progressNav;
  $: steps = [
    { id: 'general', label: 'General', complete: Boolean(name.trim() && resolvedSlug) },
    { id: 'schedule', label: 'Date & Time', complete: Boolean(startTimeIso && endTimeIso && !isTimeInvalid) },
    ...(eventFormat !== 'offline' ? [{ id: 'meeting', label: 'Online Meeting', complete: visited.has('meeting') || Boolean(eventMeetingUrl.trim()) }] : []),
    ...(eventFormat !== 'online' ? [{ id: 'venue', label: 'Location & Venue', complete: visited.has('venue') || Boolean(location.trim() || googleMapUrl.trim()) }] : []),
    { id: 'options', label: 'Options', complete: isMaxAttendeesValid }
  ];
  $: activeIndex = Math.max(0, steps.findIndex(step => step.id === activeStep));

  function updateActiveStep() {
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    const top = mobile ? progressNav.offsetHeight + 24 : 36;
    let current = steps[0].id;
    for (const step of steps) {
      const heading = document.getElementById(step.id);
      if (heading && heading.getBoundingClientRect().top <= top) current = step.id;
    }
    if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      current = steps[steps.length - 1].id;
    }
    activeStep = current;
    if (!visited.has(current)) visited = new Set([...visited, current]);
  }

  onMount(() => {
    let frame;
    function scheduleUpdate() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateActiveStep);
    }
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(progressNav.parentElement);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    scheduleUpdate();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  });

  let creatingEvent = false;
  let createError = null;

  function selectImage(event, type) {
    const file = event.currentTarget.files?.[0] ?? null;
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      createError = 'Use a JPG, PNG, or WebP image smaller than 2 MB.';
      return;
    }
    const preview = URL.createObjectURL(file);
    if (type === 'logo') { logoFile = file; logoPreview = preview; } else { bannerFile = file; bannerPreview = preview; }
  }

  async function uploadEventImage(file, type) {
    const formData = new FormData();
    formData.set('file', file);
    formData.set('type', type);
    formData.set('slug', resolvedSlug);
    const res = await fetch('/api/events/images', { method: 'POST', body: formData });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error || 'Could not upload event image.');
    return payload.url;
  }

  async function createEvent() {
    if (!name.trim()) {
      createError = 'Event name is required.';
      return false;
    }
    if (isTimeInvalid) return false;
    if (!isMaxAttendeesValid) {
      createError = 'Max attendees must be a whole number of at least 4.';
      return false;
    }

    creatingEvent = true;
    createError = null;

    try {
      const [eventLogoUrl, eventBannerUrl] = await Promise.all([
        logoFile ? uploadEventImage(logoFile, 'logo') : Promise.resolve(null),
        bannerFile ? uploadEventImage(bannerFile, 'banner') : Promise.resolve(null)
      ]);
      const response = await fetch('/api/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          id: resolvedSlug,
          description: description.trim() || null,
          start_time: startTimeIso ? new Date(startTimeIso).toISOString() : undefined,
          end_time: endTimeIso ? new Date(endTimeIso).toISOString() : undefined,
          event_format: eventFormat,
          location: location.trim() || null,
          google_map_url: googleMapUrl.trim() || null,
          event_meeting_url: eventMeetingUrl.trim() || null,
          event_logo_url: eventLogoUrl,
          event_banner_url: eventBannerUrl,
          is_public: isPublic,
          allow_join_after_start: allowJoinAfterStart,
          is_approval_required: isApprovalRequired,
          is_venue_enabled: isVenueEnabled,
          is_network_enabled: isNetworkEnabled,
          is_announcements_enabled: isAnnouncementsEnabled,
          max_attendees: maxAttendees,
          is_attendees_register_limited: isAttendeesRegisterLimited,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message = payload?.error ?? 'Could not create event.';
        createError = message;
        toast.error(
          response.status === 409
            ? 'ID already exists'
            : 'Event creation failed',
          { description: message }
        );
        return false;
      }

      ready = false;
      try { localStorage.removeItem(draftKey); } catch { /* Creation already succeeded. */ }
      draftStatus = '';
      toast.success('Event created', {
        description: 'Your new event is now available in My Events.',
      });
      await goto('/events');
      return true;
    } catch (err) {
      createError = err instanceof Error ? err.message : 'Could not create event.';
      toast.error('Event creation failed', { description: createError });
      return false;
    } finally {
      creatingEvent = false;
    }
  }
</script>

<svelte:head>
  <title>Create Event | Evenai</title>
  <meta name="description" content="Create a new networking event on Evenai." />
</svelte:head>

<PageShell>
  <Sidebar user={data.user} {signingOut} onSignOut={signOut} />

  <main class="workspace-page space-y-6">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div>
        <h1 class="workspace-title">
          Create event
        </h1>
        {#if draftStatus}
          <div class="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink-400">
            <span role="status">{draftStatus}</span>
            {#if confirmDiscard}
              <button class="min-h-10 text-red-300" onclick={discardDraft}>Discard draft</button>
              <button class="min-h-10 text-white" onclick={() => confirmDiscard = false}>Keep editing</button>
            {:else}
              <button disabled={creatingEvent} class="min-h-10 text-primary" onclick={() => confirmDiscard = true}>Start over</button>
            {/if}
          </div>
        {/if}
      </div>
      <Button
        variant="secondary"
        onclick={() => goto('/events')}
        class="gap-2 shrink-0 border border-white/10 hover:bg-white/10 px-4 py-2 text-sm font-semibold"
      >
        <ArrowLeft size={15} />
        Back
      </Button>
    </div>

    <div class="grid items-start gap-4 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
      <nav bind:this={progressNav} aria-label="Event form progress" class="sticky top-0 z-10 self-start bg-background py-3 lg:top-6 lg:py-0">
        <ol class="hidden lg:block">
          {#each steps as step, index (step.id)}
            {@const current = index === activeIndex}
            <li class="relative pb-2 last:pb-0">
              {#if index < steps.length - 1}<span aria-hidden="true" class="absolute bottom-0 left-4 top-7 w-px bg-white/15"></span>{/if}
              <a href={'#' + step.id} aria-current={current ? 'step' : undefined}
                class="relative flex min-h-11 items-center gap-3 rounded-lg text-sm font-medium hover:text-white focus-visible:outline-primary {current ? 'text-white' : 'text-ink-400'}">
                <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full border {current ? 'border-primary bg-primary font-bold text-black' : step.complete ? 'border-primary/40 bg-card text-primary' : 'border-white/15 bg-card text-ink-400'}">
                  {#if step.complete && !current}<Check size={16} />{:else}{index + 1}{/if}
                </span>
                {step.label}{#if step.complete}<span class="sr-only"> (complete)</span>{/if}
              </a>
            </li>
          {/each}
        </ol>
        <div class="space-y-2 lg:hidden">
          <div class="flex justify-between gap-3 text-sm">
            <span class="text-ink-400">Step {activeIndex + 1} of {steps.length}</span>
            <span class="font-semibold text-white">{steps[activeIndex].label}</span>
          </div>
          <progress aria-label="Current form step" value={activeIndex + 1} max={steps.length} class="step-progress"></progress>
        </div>
      </nav>

    <!-- Create Form Card -->
    <div class="workspace-panel p-4 sm:p-8 space-y-8">

      <div class="border-b border-white/8 pb-4 mb-2 flex items-center gap-3">
        <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30">
          <FolderPlus size={17} class="text-amber-400" />
        </div>
        <div>
          <h2 id="general" tabindex="-1" class="step-heading text-lg font-semibold text-white">General</h2>
          <p class="text-sm text-ink-400">Name, description and event format.</p>
        </div>
      </div>

      <!-- Name -->
      <div class="space-y-2">
        <Label for="event-name" class="text-sm font-medium text-ink-200">Event Name *</Label>
        <Input
          id="event-name" bind:value={name}
          placeholder="HackNight Delhi 2026"
          class="bg-white/5 border-white/10 text-white placeholder:text-ink-500 focus:border-amber-400/50"
        />
      </div>

      <!-- Description -->
      <div class="space-y-2">
        <Label for="event-description" class="text-sm font-medium text-ink-200">Description</Label>
        <textarea
          id="event-description" bind:value={description}
          rows="4"
          placeholder="What is this event about?"
          class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-ink-500 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/20 resize-none"
        ></textarea>
      </div>

      <!-- Slug -->
      <div class="space-y-2">
        <Label for="event-slug" class="text-sm font-medium text-ink-200">Event link</Label>
        <div class="flex items-center gap-2">
          <span class="text-xs text-ink-500 shrink-0">/event/</span>
          <Input
            id="event-slug" bind:value={slug}
            placeholder={autoSlug || 'hacknight-delhi-2026'}
            class="bg-white/5 border-white/10 text-white placeholder:text-ink-500 focus:border-amber-400/50 font-mono flex-1"
          />
          <button
            type="button"
            onclick={copySlugUrl}
            class="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-ink-300 hover:text-white transition-colors shrink-0"
            title="Copy full event link"
          >
            {#if copiedSlug}
              <Check size={14} class="text-emerald-400" />
              <span class="text-emerald-400">Copied</span>
            {:else}
              <Copy size={14} />
              <span>Copy Link</span>
            {/if}
          </button>
        </div>
        <p class="text-xs text-ink-400">This is the shareable part of your event link.</p>
      </div>

      <!-- Event images -->
      {#if false}
<div class="space-y-4 border-t border-white/6 pt-5">
        <div><h3 class="text-sm font-bold text-white">Event images</h3><p class="text-[13px] leading-5 text-ink-400 mt-0.5">Logo is required. Banner is optional.</p></div>
        <div class="grid gap-4 sm:grid-cols-[160px_1fr]">
          <label class="cursor-pointer rounded-xl border border-dashed border-amber-400/30 bg-white/3 p-3 text-center hover:bg-white/5">
            {#if logoPreview}<img src={logoPreview} alt="Event logo preview" class="mx-auto aspect-square w-full rounded-lg object-cover" />{:else}<div class="flex aspect-square items-center justify-center text-xs text-ink-400">Add logo<br />(1:1)</div>{/if}
            <span class="mt-2 block text-xs font-semibold text-amber-300">Event logo *</span><input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onchange={(event) => selectImage(event, 'logo')} />
          </label>
          <label class="cursor-pointer rounded-xl border border-dashed border-cyan-400/25 bg-white/3 p-3 hover:bg-white/5">
            {#if bannerPreview}<img src={bannerPreview} alt="Event banner preview" class="aspect-video w-full rounded-lg object-cover" />{:else}<div class="flex aspect-video items-center justify-center rounded-lg bg-white/4 text-xs text-ink-400">Add optional banner (16:9)</div>{/if}
            <span class="mt-2 block text-xs font-semibold text-cyan-300">Event banner</span><input class="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onchange={(event) => selectImage(event, 'banner')} />
          </label>
        </div>
        <p class="text-[11px] text-ink-500">JPG, PNG, or WebP · maximum 2 MB · logo 512 × 512 · banner 1600 × 900.</p>
      </div>

      {/if}
<!-- Format -->
      <div class="space-y-2">
        <Label class="text-sm font-medium text-ink-200">Event Format</Label>
        <div role="group" aria-label="Event format" class="grid grid-cols-3 gap-2">
          {#each ['online', 'offline', 'hybrid'] as fmt}
            <button
              type="button"
              aria-pressed={eventFormat === fmt}
              onclick={() => (eventFormat = fmt)}
              class="py-2.5 rounded-xl border text-sm font-semibold capitalize transition-all {eventFormat === fmt
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                : 'bg-white/4 border-white/10 text-ink-400 hover:text-white hover:border-white/20'}"
            >
              {fmt}
            </button>
          {/each}
        </div>
      </div>

      <!-- Custom Date & Time Controls -->
      <div class="space-y-4 border-t border-white/6 pt-4">
        <div>
          <h3 id="schedule" tabindex="-1" class="step-heading text-lg font-semibold text-white mb-0.5">Date & Time</h3>
          <p class="text-xs text-ink-500">Times use your local time zone.</p>
        </div>

        <div class="schedule-fields">
          <!-- Start Date & Time -->
          <div class="p-3 sm:p-4 rounded-xl bg-white/3 space-y-3">
            <div class="flex items-center justify-between">
              <Label class="text-sm font-semibold text-primary flex items-center gap-1.5">
                <CalendarClock size={14} /> Start
              </Label>
              <div class="flex gap-1.5 text-[11px]">
                <button type="button" onclick={() => setStartDateQuick('today')} class="min-h-8 px-2 rounded-md bg-white/5 hover:bg-white/10 text-amber-300 transition-colors">Today</button>
                <button type="button" onclick={() => setStartDateQuick('tomorrow')} class="min-h-8 px-2 rounded-md bg-white/5 hover:bg-white/10 text-amber-300 transition-colors">Tomorrow</button>
              </div>
            </div>

            <!-- Custom Date Button -->
            <div>
              <span class="text-xs text-ink-400 block mb-1.5">Start Date</span>
              <button
                type="button"
                onclick={() => openCalendar('start')}
                class="w-full flex items-center justify-between bg-white/5 hover:bg-white/8 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white transition-colors"
              >
                <span class="flex items-center gap-2">
                  <Calendar size={15} class="text-amber-400" />
                  {formatDateHuman(startDate)}
                </span>
                <span class="text-xs text-amber-400 font-medium">Pick Date</span>
              </button>
            </div>

            <!-- Custom Clock Time Button -->
            <div>
              <span class="text-xs text-ink-400 block mb-1.5">Start Time</span>
              <button
                type="button"
                onclick={() => openClock('start')}
                class="w-full flex items-center justify-between bg-white/5 hover:bg-white/8 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white transition-colors"
              >
                <span class="flex items-center gap-2">
                  <Clock size={15} class="text-amber-400" />
                  {formatTime12h(startTimeVal)}
                </span>
                <span class="text-xs text-amber-400 font-medium">Pick Time</span>
              </button>
            </div>
          </div>

          <!-- End Date & Time -->
          <div class="p-3 sm:p-4 rounded-xl bg-white/3 space-y-3">
            <div class="flex items-center justify-between">
              <Label class="text-sm font-semibold text-primary flex items-center gap-1.5">
                <CalendarClock size={14} /> End
              </Label>
              <div class="flex gap-1.5 text-[11px]">
                <button type="button" onclick={() => setEndDateQuick('sameday')} class="min-h-8 px-2 rounded-md bg-white/5 hover:bg-white/10 text-amber-300 transition-colors">Same Day</button>
                <button type="button" onclick={() => setEndDateQuick('nextday')} class="min-h-8 px-2 rounded-md bg-white/5 hover:bg-white/10 text-amber-300 transition-colors">Next Day</button>
              </div>
            </div>

            <!-- Custom Date Button -->
            <div>
              <span class="text-xs text-ink-400 block mb-1.5">End Date</span>
              <button
                type="button"
                onclick={() => openCalendar('end')}
                class="w-full flex items-center justify-between bg-white/5 hover:bg-white/8 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white transition-colors"
              >
                <span class="flex items-center gap-2">
                  <Calendar size={15} class="text-amber-400" />
                  {formatDateHuman(endDate)}
                </span>
                <span class="text-xs text-amber-400 font-medium">Pick Date</span>
              </button>
            </div>

            <!-- Custom Clock Time Button -->
            <div>
              <span class="text-xs text-ink-400 block mb-1.5">End Time</span>
              <button
                type="button"
                onclick={() => openClock('end')}
                class="w-full flex items-center justify-between bg-white/5 hover:bg-white/8 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white transition-colors"
              >
                <span class="flex items-center gap-2">
                  <Clock size={15} class="text-amber-400" />
                  {formatTime12h(endTimeVal)}
                </span>
                <span class="text-xs text-amber-400 font-medium">Pick Time</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Strict Time Validation Alerts -->
        {#if isStartInPast}
          <div class="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5">
            <AlertTriangle size={14} class="shrink-0" />
            Start date cannot be in the past.
          </div>
        {:else if isEndBeforeStart}
          <div class="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5">
            <AlertTriangle size={14} class="shrink-0" />
            End time must be greater than start time.
          </div>
        {/if}
      </div>

      <!-- Meeting Link (online/hybrid only) -->
      {#if eventFormat === 'online' || eventFormat === 'hybrid'}
        <div class="space-y-4 pt-6 border-t border-white/10">
          <div>
            <h3 id="meeting" tabindex="-1" class="step-heading text-lg font-semibold text-white mb-0.5">Online Meeting</h3>
            <p class="text-xs text-ink-500">Virtual meeting details for online and hybrid events.</p>
          </div>
          <div class="space-y-2">
            <Label for="event-meeting-url" class="text-sm font-medium text-ink-200">
              <Video size={12} class="inline mr-1 text-cyan-400" />Meet Link
            </Label>
            <Input
              id="event-meeting-url" bind:value={eventMeetingUrl}
              placeholder="https://meet.google.com/... or https://zoom.us/..."
              class="bg-white/5 border-white/10 text-white placeholder:text-ink-500 focus:border-amber-400/50"
            />
          </div>
        </div>
      {/if}

      <!-- Location & Venue Map (offline/hybrid only) -->
      {#if eventFormat !== 'online'}
        <div class="space-y-4 pt-6 border-t border-white/10">
          <div>
            <h3 id="venue" tabindex="-1" class="step-heading text-lg font-semibold text-white mb-0.5">Location & Venue</h3>
            <p class="text-xs text-ink-500">Venue details for offline and hybrid events.</p>
          </div>
          <div class="space-y-2">
            <Label for="event-location" class="text-sm font-medium text-ink-200">
              <MapPin size={12} class="inline mr-1 text-amber-400" />Address
            </Label>
            <textarea
              id="event-location" bind:value={location}
              rows="3"
              placeholder="123 Main St, City, Country"
              class="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-ink-500 focus:border-amber-400/50 focus:outline-none focus:ring-1 focus:ring-amber-400/20 resize-none"
            ></textarea>
          </div>
          <div class="space-y-2">
            <Label for="event-map-url" class="text-sm font-medium text-ink-200">
              <Globe size={12} class="inline mr-1 text-amber-400" />Google Maps URL
            </Label>
            <Input
              id="event-map-url" bind:value={googleMapUrl}
              placeholder="https://maps.google.com/..."
              class="bg-white/5 border-white/10 text-white placeholder:text-ink-500 focus:border-amber-400/50"
            />
          </div>
        </div>
      {/if}

      <!-- Options -->
      <div class="space-y-4 pt-6 border-t border-white/10">
        <h3 id="options" tabindex="-1" class="step-heading text-lg font-semibold text-white">Options</h3>

        <!-- Discovery visibility -->
        <div class="flex items-center justify-between gap-4 p-4 rounded-xl bg-white/3 border border-white/6">
          <div class="flex items-start gap-3">
            <Globe size={16} class="text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <p class="text-sm font-semibold text-white">Show in discovery</p>
              <p class="text-[13px] leading-5 text-ink-400 mt-0.5">{isPublic ? 'Public — anyone can find this event on the discovery page.' : 'Private — this event will not appear on the discovery page.'}</p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (isPublic = !isPublic)}
            class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {isPublic ? 'bg-primary' : 'bg-white/10'}"
            role="switch"
            aria-checked={isPublic}
            aria-label="Show in discovery"
          >
            <span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {isPublic ? 'translate-x-5' : 'translate-x-0'}"></span>
          </button>
        </div>

        <!-- Registration after start -->
        <div class="flex items-center justify-between gap-4 p-4 rounded-xl bg-white/3 border border-white/6">
          <div class="flex items-start gap-3">
            <Lock size={16} class="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <p class="text-sm font-semibold text-white">Allow joining after the event starts</p>
              <p class="text-[13px] leading-5 text-ink-400 mt-0.5">{allowJoinAfterStart ? 'Attendees can register while the event is live.' : 'Registration closes automatically when the event starts.'}</p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (allowJoinAfterStart = !allowJoinAfterStart)}
            class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {allowJoinAfterStart ? 'bg-primary' : 'bg-white/10'}"
            role="switch"
            aria-checked={allowJoinAfterStart}
            aria-label="Allow joining after the event starts"
          >
            <span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {allowJoinAfterStart ? 'translate-x-5' : 'translate-x-0'}"></span>
          </button>
        </div>

        <div class="space-y-3 rounded-xl bg-white/3 border border-white/6 p-4">
          <div class="flex items-center justify-between gap-4">
            <div>
              <p class="text-sm font-semibold text-white">Attendee registration limit</p>
              <p class="text-[13px] leading-5 text-ink-400 mt-0.5">Stop registration once the maximum number of attendees is reached.</p>
            </div>
            <button type="button" onclick={() => (isAttendeesRegisterLimited = !isAttendeesRegisterLimited)} class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {isAttendeesRegisterLimited ? 'bg-primary' : 'bg-white/10'}" role="switch" aria-checked={isAttendeesRegisterLimited} aria-label="Limit attendee registrations">
              <span class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {isAttendeesRegisterLimited ? 'translate-x-5' : 'translate-x-0'}"></span>
            </button>
          </div>
          <div>
            <Label for="max-attendees" class="text-xs text-ink-300">Max attendees</Label>
            <Input id="max-attendees" type="text" inputmode="numeric" pattern="[1-9][0-9]*" bind:value={maxAttendees} disabled={!isAttendeesRegisterLimited} aria-invalid={!isMaxAttendeesValid} class="mt-1 bg-white/5 border-white/10 text-white disabled:opacity-50" />
            {#if !isMaxAttendeesValid}<p class="mt-1 text-xs text-red-400">Enter a whole number of at least 4.</p>{/if}
          </div>
        </div>

        <!-- Enable Networking -->
        <div class="flex items-center justify-between gap-4 p-4 rounded-xl bg-white/3 border border-white/6">
          <div class="flex items-start gap-3">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-violet-400 mt-0.5 shrink-0"><rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-4h14v4"/><path d="M12 12V8"/></svg>
            <div>
              <p class="text-sm font-semibold text-white">Enable Networking</p>
              <p class="text-[13px] leading-5 text-ink-400 mt-0.5">Show the Network tab with AI matches and connections.</p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (isNetworkEnabled = !isNetworkEnabled)}
            class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {isNetworkEnabled ? 'bg-primary' : 'bg-white/10'}"
            role="switch"
            aria-checked={isNetworkEnabled}
            aria-label="Enable Networking"
          >
            <span
              class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {isNetworkEnabled ? 'translate-x-5' : 'translate-x-0'}"
            ></span>
          </button>
        </div>

        <!-- Enable Venue Map (offline/hybrid only) -->
        {#if eventFormat !== 'online'}
          <div class="flex items-center justify-between gap-4 p-4 rounded-xl bg-white/3 border border-white/6">
            <div class="flex items-start gap-3">
              <MapPin size={16} class="text-cyan-400 mt-0.5 shrink-0" />
              <div>
                <p class="text-sm font-semibold text-white">Enable Venue Map</p>
                <p class="text-[13px] leading-5 text-ink-400 mt-0.5">Show the interactive venue map tab to attendees.</p>
              </div>
            </div>
            <button
              type="button"
              onclick={() => (isVenueEnabled = !isVenueEnabled)}
              class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {isVenueEnabled ? 'bg-primary' : 'bg-white/10'}"
              role="switch"
              aria-checked={isVenueEnabled}
              aria-label="Enable Venue Map"
            >
              <span
                class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {isVenueEnabled ? 'translate-x-5' : 'translate-x-0'}"
              ></span>
            </button>
          </div>
        {/if}

        <!-- Approval Required -->
        <!-- <div class="flex items-center justify-between gap-4 p-4 rounded-xl bg-white/3 border border-white/6">
          <div class="flex items-start gap-3">
            <Lock size={16} class="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <p class="text-sm font-semibold text-white">Approval Required</p>
              <p class="text-[13px] leading-5 text-ink-400 mt-0.5">New attendees must be approved before joining.</p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (isApprovalRequired = !isApprovalRequired)}
            class="relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 {isApprovalRequired ? 'bg-primary' : 'bg-white/10'}"
            role="switch"
            aria-checked={isApprovalRequired}
            aria-label="Approval Required"
          >
            <span
              class="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 {isApprovalRequired ? 'translate-x-5' : 'translate-x-0'}"
            ></span>
          </button>
        </div> -->
      </div>

      <!-- Create error -->
      {#if createError}
        <div role="alert" class="flex items-start gap-2 text-red-400 text-sm bg-red-400/10 border border-red-400/20 rounded-xl px-4 py-3">
          <AlertTriangle size={15} class="shrink-0 mt-0.5" />
          {createError}
        </div>
      {/if}

      <!-- Create Event Submit Button -->
      <Button
        onclick={createEvent}
        disabled={creatingEvent || !name.trim() || isTimeInvalid}
        class="w-full gap-2 h-11 text-sm font-semibold bg-primary hover:bg-primary/90 text-primary-foreground"
      >
        {#if creatingEvent}
          <LoaderCircle size={15} class="animate-spin" />
          Creating Event…
        {:else}
          <Plus size={15} />
          Create event
        {/if}
      </Button>

    </div>

    </div>

    <!-- Theme Calendar Popover Modal -->
    {#if activeDatePicker}
      <ModalSurface labelledBy="activeDatePicker-heading" dismiss={() => (activeDatePicker = null)}>
        <div class="workspace-panel w-full space-y-4 p-4 sm:p-6">
          <div class="flex items-center justify-between">
            <h3 id="activeDatePicker-heading" class="text-sm font-bold text-white uppercase tracking-wider">
              {activeDatePicker === 'start' ? 'Select Start Date' : 'Select End Date'}
            </h3>
            <button type="button" aria-label="Close calendar" onclick={() => (activeDatePicker = null)} class="text-ink-400 hover:text-white">
              <X size={16} />
            </button>
          </div>

          <!-- Month Navigation -->
          <div class="flex items-center justify-between bg-white/5 rounded-xl px-3 py-2">
            <button type="button" aria-label="Previous month" onclick={prevMonth} class="text-ink-400 hover:text-white p-1">
              <ArrowLeft size={16} />
            </button>
            <span class="text-sm font-semibold text-white">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button type="button" aria-label="Next month" onclick={nextMonth} class="text-ink-400 hover:text-white p-1">
              <ArrowRight size={16} />
            </button>
          </div>

          <!-- Days Grid -->
          <div class="grid grid-cols-7 gap-1 text-center">
            {#each ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as dayHead}
              <span class="text-[11px] font-bold text-ink-500 py-1">{dayHead}</span>
            {/each}

            {#each getCalendarGrid(viewYear, viewMonth) as item}
              {#if !item}
                <div></div>
              {:else}
                {@const minAllowed = activeDatePicker === 'start' ? todayStr : (startDate || todayStr)}
                {@const isDisabled = item.dateStr < minAllowed}
                {@const isSelected = item.dateStr === (activeDatePicker === 'start' ? startDate : endDate)}
                <button
                  type="button"
                  disabled={isDisabled}
                  onclick={() => selectCalendarDate(item.dateStr)}
                  class="h-9 w-9 mx-auto rounded-xl text-xs font-semibold flex items-center justify-center transition-all {isSelected
                    ? 'bg-primary text-primary-foreground shadow-lg shadow-amber-500/30'
                    : isDisabled
                    ? 'text-white/20 cursor-not-allowed opacity-30'
                    : 'text-ink-300 hover:bg-white/10 hover:text-white'}"
                >
                  {item.day}
                </button>
              {/if}
            {/each}
          </div>

          <div class="text-[11px] text-ink-500 text-center pt-1 border-t border-white/6">
            Dates prior to {activeDatePicker === 'start' ? 'today' : 'start date'} are blocked.
          </div>
        </div>
      </ModalSurface>
    {/if}

    <!-- Theme Clock Time Picker Popover Modal -->
    {#if activeTimePicker}
      <ModalSurface labelledBy="activeTimePicker-heading" dismiss={() => (activeTimePicker = null)}>
        <div class="workspace-panel w-full space-y-5 p-4 sm:p-6">
          <div class="flex items-center justify-between">
            <h3 id="activeTimePicker-heading" class="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Clock size={16} class="text-amber-400" />
              {activeTimePicker === 'start' ? 'Set Start Time' : 'Set End Time'}
            </h3>
            <button type="button" aria-label="Close clock" onclick={() => (activeTimePicker = null)} class="text-ink-400 hover:text-white">
              <X size={16} />
            </button>
          </div>

          <!-- Clock Display -->
          <div class="flex items-center justify-center gap-3 bg-white/5 rounded-2xl p-4 border border-white/8">
            <div class="text-3xl font-black font-mono text-white tracking-wider">
              {String(clockHour).padStart(2, '0')}:{String(clockMinute).padStart(2, '0')}
            </div>
            <div class="flex flex-col gap-1">
              <button
                type="button"
                onclick={() => (clockPeriod = 'AM')}
                class="px-2.5 py-1 text-xs font-bold rounded-lg transition-all {clockPeriod === 'AM' ? 'bg-primary text-primary-foreground' : 'bg-white/5 text-ink-400 hover:text-white'}"
              >
                AM
              </button>
              <button
                type="button"
                onclick={() => (clockPeriod = 'PM')}
                class="px-2.5 py-1 text-xs font-bold rounded-lg transition-all {clockPeriod === 'PM' ? 'bg-primary text-primary-foreground' : 'bg-white/5 text-ink-400 hover:text-white'}"
              >
                PM
              </button>
            </div>
          </div>

          <!-- Hours Selection Grid -->
          <div class="space-y-1.5">
            <span class="text-[11px] font-bold uppercase tracking-wider text-ink-400">Hour</span>
            <div class="grid grid-cols-6 gap-1.5">
              {#each [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as h}
                <button
                  type="button"
                  onclick={() => (clockHour = h)}
                  class="py-2 rounded-xl text-xs font-semibold transition-all {clockHour === h
                    ? 'bg-amber-500/30 border border-amber-400/50 text-amber-300 font-bold'
                    : 'bg-white/4 border border-white/6 text-ink-300 hover:bg-white/10 hover:text-white'}"
                >
                  {h}
                </button>
              {/each}
            </div>
          </div>

          <!-- Minutes Selection Grid -->
          <div class="space-y-1.5">
            <span class="text-[11px] font-bold uppercase tracking-wider text-ink-400">Minute</span>
            <div class="grid grid-cols-4 gap-2">
              {#each [0, 15, 30, 45] as m}
                <button
                  type="button"
                  onclick={() => (clockMinute = m)}
                  class="py-2 rounded-xl text-xs font-semibold transition-all {clockMinute === m
                    ? 'bg-amber-500/30 border border-amber-400/50 text-amber-300 font-bold'
                    : 'bg-white/4 border border-white/6 text-ink-300 hover:bg-white/10 hover:text-white'}"
                >
                  :{String(m).padStart(2, '0')}
                </button>
              {/each}
            </div>
          </div>

          <!-- Apply Button -->
          <Button onclick={applyClockTime} class="w-full font-semibold">
            Apply Time
          </Button>
        </div>
      </ModalSurface>
    {/if}

  </main>
</PageShell>

<style>
  .step-heading { scroll-margin-top: 5rem; }
  .step-progress { display: block; width: 100%; height: 0.25rem; appearance: none; border: 0; border-radius: 1rem; overflow: hidden; background: var(--muted); color: var(--primary); }
  .step-progress::-webkit-progress-bar { background: var(--muted); }
  .step-progress::-webkit-progress-value { background: var(--primary); }
  .step-progress::-moz-progress-bar { background: var(--primary); }
  @media (min-width: 1024px) { .step-heading { scroll-margin-top: 2rem; } }
</style>

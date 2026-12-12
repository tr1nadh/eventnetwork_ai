import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parse } from 'svelte/compiler';
import { createServer } from 'vite';
import { requireEventReadAccess } from '../src/lib/server/event-access.js';
import { listEventsFromTables } from '../src/lib/server/event-list-fallback.js';

let vite;
let createEvent;
let updateEvent;
let loadEvent;
let listEvents;
let loadEventsPage;
let loadDiscover;
let loadConnectionsPage;
let loadNetworkCardPage;
let loadSettingsPage;
let loadLayout;
let loadSavedMatches;
let handle;
let authClient;
let saveProfile;
let admin;
let generateEmbeddings;
let charge;
let refund;

before(async () => {
  const fixtures = {
    '$env/static/private': 'export const SUPABASE_SERVICE_ROLE_KEY = "test-only"',
    '$lib/supabase/admin': 'export const createSupabaseAdminClient = () => globalThis.appFixtures.admin()',
    '$lib/supabase/server': 'export const createSupabaseServerClient = () => globalThis.appFixtures.authClient()',
    '$lib/embeddings': 'export const generateEmbeddings = (...args) => globalThis.appFixtures.generateEmbeddings(...args)',
    '$lib/server/ai-credits': 'export const checkAiQuota = (...args) => globalThis.appFixtures.charge(...args); export const refundAiCredit = (...args) => globalThis.appFixtures.refund(...args)'
  };
  globalThis.appFixtures = {
    admin: () => admin,
    authClient: () => authClient,
    generateEmbeddings: (...args) => generateEmbeddings(...args),
    charge: (...args) => charge(...args),
    refund: (...args) => refund(...args)
  };
  vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [{
      name: 'app-regression-fixtures',
      resolveId(id, importer) {
        if (id in fixtures) return '\0' + id;
        if (id.startsWith('$lib/')) return this.resolve('/src/lib/' + id.slice(5), importer);
      },
      load(id) { if (id.startsWith('\0')) return fixtures[id.slice(1)]; }
    }]
  });
  createEvent = (await vite.ssrLoadModule('/src/routes/api/events/+server.js')).POST;
  updateEvent = (await vite.ssrLoadModule('/src/routes/api/events/[id]/+server.js')).PUT;
  loadEvent = (await vite.ssrLoadModule('/src/routes/event/[slug]/+page.server.js')).load;
  listEvents = (await vite.ssrLoadModule('/src/lib/server/event-list.js')).listEvents;
  loadEventsPage = (await vite.ssrLoadModule('/src/routes/events/+page.server.js')).load;
  loadDiscover = (await vite.ssrLoadModule('/src/routes/discover/+page.server.js')).load;
  loadConnectionsPage = (await vite.ssrLoadModule('/src/routes/connections/+page.server.js')).load;
  loadSettingsPage = (await vite.ssrLoadModule('/src/routes/settings/+page.server.js')).load;
  loadNetworkCardPage = (await vite.ssrLoadModule('/src/routes/network-card/+page.server.js')).load;
  loadLayout = (await vite.ssrLoadModule('/src/routes/+layout.server.js')).load;
  loadSavedMatches = (await vite.ssrLoadModule('/src/lib/server/network-matches.js')).loadSavedNetworkMatches;
  handle = (await vite.ssrLoadModule('/src/hooks.server.js')).handle;
  saveProfile = (await vite.ssrLoadModule('/src/routes/api/network_profiles/+server.js')).POST;
});

after(async () => {
  await vite?.close();
  delete globalThis.appFixtures;
});

const user = { id: 'organizer' };

test('OAuth completion reloads without repeating the code exchange', async () => {
  const { GET } = await vite.ssrLoadModule('/src/routes/auth/callback/+server.js');
  const { load } = await vite.ssrLoadModule('/src/routes/auth/complete/+page.server.js');
  let exchanges = 0;
  const locals = { user, supabase: { auth: { async exchangeCodeForSession(code) {
    exchanges++;
    assert.equal(code, 'single-use-code');
    return { data: { user } };
  } } } };
  const response = await GET({ url: new URL('http://local/auth/callback?code=single-use-code&next=/network-card'), locals });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /single-use-code/);
  const url = new URL(html.match(/href="([^"]+)"/)[1], 'http://local');
  assert.equal(url.pathname, '/auth/complete');
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(load({ url, locals }), { next: '/network-card', exchangeOk: true });
  }
  assert.equal(exchanges, 1);
  assert.equal(load({ url, locals: {} }).exchangeOk, false);
  url.searchParams.set('failed', '1');
  assert.equal(load({ url, locals }).exchangeOk, false);
});
const demoSlug = 'hacknight-delhi-2026';

test('the expanded desktop sidebar shows the same full account name as the mobile menu', () => {
  const sidebar = readFileSync(new URL('../src/lib/components/sidebar.svelte', import.meta.url), 'utf8');
  const desktopName = sidebar.match(/<p class="user-name"[^>]*>\{(\w+)\}<\/p>/)?.[1];
  const mobileName = sidebar.match(/<p class="truncate text-sm font-semibold text-foreground">\{(\w+)\}<\/p>/)?.[1];
  assert.ok(mobileName, 'The mobile menu should display an account name');
  assert.equal(desktopName, mobileName);
});

test('saved incoming matches display the current account name instead of the saved snapshot', async () => {
  const db = { from(table) {
    return {
      select() { return this; },
      eq(field) {
        if (table === 'matches' && field === 'user_id') return { data: [] };
        if (table === 'matches' && field === 'matched_user_id') {
          return { data: [{ user_id: 'sender', match_details: { requester_profile: {
            display_name: 'Previous name', what_i_do: 'Design'
          } } }] };
        }
        return this;
      },
      maybeSingle() { return { data: null }; },
      in(field, ids) {
        assert.deepEqual([table, field, ids], ['users', 'id', ['sender']]);
        return { data: [{ id: 'sender', name: 'Current name' }] };
      }
    };
  } };
  const [match] = await loadSavedMatches(db, 'event', user);
  assert.equal(match.name, 'Current name');
  assert.equal(match.role, 'Design');
});

test('the app layout reads the current database profile on every load and clears it for guests', async () => {
  let record = { id: user.id, name: 'Database name', email: 'organizer@example.test', avatar_url: null };
  let reads = 0;
  const dependencies = [];
  admin = { from(table) {
    assert.equal(table, 'users');
    return {
      select() { return this; },
      eq(field, value) { assert.deepEqual([field, value], ['id', user.id]); return this; },
      maybeSingle() { reads++; return { data: record }; }
    };
  } };
  const load = authUser => loadLayout({
    locals: { user: authUser },
    depends: key => dependencies.push(key)
  });
  assert.equal((await load(user)).dbUser.name, 'Database name');
  record = { ...record, name: 'Updated in database' };
  assert.equal((await load(user)).dbUser.name, 'Updated in database');
  assert.equal((await load(null)).dbUser, null);
  assert.equal(reads, 2);
  assert.deepEqual(dependencies, ['app:user-profile', 'app:user-profile', 'app:user-profile']);
});

test('the request hook uses verified claims for event listings and live auth for API writes', async () => {
  const userMetadata = { full_name: 'Event Organizer' };
  const calls = [];
  authClient = { auth: {
    async getClaims() {
      calls.push('claims');
      return { data: { claims: { sub: user.id, user_metadata: userMetadata } } };
    },
    async getSession() { calls.push('session'); return { data: { session: {} } }; },
    async getUser() { calls.push('user'); return { data: { user } }; }
  } };
  const request = (id, method = 'GET') => handle({
    event: { request: { method }, route: { id }, locals: {} },
    resolve: event => event.locals.user
  });
  assert.deepEqual((await request('/events')).user_metadata, userMetadata);
  assert.equal(await request('/api/events', 'POST'), user);
  assert.equal(await request('/auth/callback'), null);
  assert.deepEqual(calls, ['claims', 'session', 'user']);
});
test('guest navigation keeps Discover open and redirects protected deep links', async () => {
  authClient = { auth: {
    getClaims: async () => ({ data: null }),
    getSession: async () => ({ data: { session: null } })
  } };
  const visit = (id, path = id) => handle({
    event: { route: { id }, url: new URL(path, 'http://local'), request: { method: 'GET' }, locals: {} },
    resolve: () => 'allowed'
  });
  assert.equal(await visit('/discover'), 'allowed');
  for (const path of ['/events', '/connections', '/network-card', '/settings', '/events/create']) {
    await assert.rejects(visit(path), { status: 303, location: '/discover?next=' + encodeURIComponent(path) });
  }
  const eventPath = '/event/example?from=discover';
  assert.equal(await visit('/event/[slug]', eventPath), 'allowed');
  await assert.rejects(visit('/'), { status: 303, location: '/discover' });
});

function jsonRequest(body) {
  return new Request('https://example.test', { method: 'POST', body: JSON.stringify(body) });
}

test('creating or renaming an event to the reserved demo slug is rejected', async () => {
  admin = { from() {
    return {
      select() { return this; },
      eq() { return this; },
      neq() { return this; },
      insert() { return this; },
      update() { return this; },
      maybeSingle() { return { data: null }; },
      single() { return { data: { created_by: user.id } }; }
    };
  } };
  const body = {
    name: 'Real event', id: demoSlug, slug: demoSlug, max_attendees: 50,
    start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T11:00:00Z'
  };
  await assert.rejects(createEvent({ request: jsonRequest(body), locals: { user } }), { status: 409 });
  await assert.rejects(updateEvent({ request: jsonRequest(body), params: { id: 'event' }, locals: { user } }), { status: 409 });
});

test('stored events take precedence over the demo so legacy organizers can recover them', async () => {
  const event = { id: 'real', name: 'Real event', slug: demoSlug, created_by: user.id, is_public: false };
  admin = { from(table) {
    return {
      select() { return this; },
      eq() { return this; },
      order() { return this; },
      data: [],
      maybeSingle() { return { data: table === 'events' ? event : null }; }
    };
  } };
  const result = await loadEvent({ params: { slug: demoSlug }, locals: { user } });
  assert.equal(result.event.id, 'real');
  assert.equal(result.isOrganizer, true);
});

test('event details can render while the schedule and saved matches are still loading', async () => {
  let finishMatches;
  const pendingMatches = new Promise(resolve => { finishMatches = resolve; });
  admin = { from(table) {
    if (table === 'matches') {
      return { select() { return this; }, eq() { return this; }, then: pendingMatches.then.bind(pendingMatches) };
    }
    if (table === 'event_timeline') {
      return { select() { return this; }, eq() { return this; }, order() { return this; }, then: pendingMatches.then.bind(pendingMatches) };
    }
    return {
      select() { return this; }, eq() { return this; }, order() { return this; }, data: [],
      maybeSingle() {
        return { data: table === 'events' ? { id: 'event', created_by: user.id } : null };
      }
    };
  } };
  const finished = loadEvent({ params: { slug: 'event' }, locals: { user } });
  try {
    const result = await Promise.race([finished, new Promise(resolve => setTimeout(resolve, 50))]);
    assert.equal(result?.event.id, 'event');
    assert.equal(typeof result.suggestedMatches.then, 'function');
    assert.equal(typeof result.timeline.then, 'function');
  } finally {
    finishMatches({ data: [] });
    await finished;
  }
});

test('public event details only fetch meeting links for joined registrations', async () => {
  let status;
  let meetingReads = 0;
  admin = { from(table) {
    let fields;
    return {
      data: [], select(value) { fields = value; return this; }, eq() { return this; }, order() { return this; },
      maybeSingle() {
        if (table === 'events' && fields === 'event_meeting_url') {
          meetingReads++;
          return { data: { event_meeting_url: 'https://meet.example/room' } };
        }
        if (table === 'events') return { data: { id: 'event', is_public: true, created_by: 'host' } };
        return { data: table === 'event_participants' && status ? { status } : null };
      }
    };
  } };
  for (const registration of ['guest', 'unregistered', 'requested', 'waitlisted', 'joined']) {
    status = registration;
    const result = await loadEvent({ params: { slug: 'event' }, locals: { user: status === 'guest' ? null : user } });
    assert.equal(result.event.event_meeting_url, status === 'joined' ? 'https://meet.example/room' : undefined);
    assert.equal(meetingReads, status === 'joined' ? 1 : 0);
  }
});

test('event access preserves public viewing, private hosting, and approved membership', async () => {
  const privateEvent = { id: 'event', created_by: 'host', is_public: false };
  const db = { from() {
    return { select() { return this; }, eq() { return this; },
      maybeSingle() { return { data: { status: 'joined' } }; } };
  } };
  await requireEventReadAccess(null, { ...privateEvent, is_public: true });
  await requireEventReadAccess(null, privateEvent, 'host');
  assert.equal(await requireEventReadAccess(db, privateEvent, 'member'), 'joined');
});

test('Discover queries the full local day across a daylight saving change', async () => {
  let args;
  admin = { rpc: async (name, request) => {
    args = request;
    return { data: { events: [], total: 0 } };
  } };
  const filters = new URLSearchParams('filter=discover&date=2026-11-01&tz=America/New_York');
  await listEvents(user, filters, { includeImages: false });
  assert.equal(args.period_start, '2026-11-01T04:00:00.000Z');
  assert.equal(args.period_end, '2026-11-02T05:00:00.000Z');
  assert.equal(args.viewer_time_zone, 'America/New_York');
});

test('Discover applies the saved timezone on its first request and respects shared URLs', async () => {
  const timeZones = [];
  admin = { rpc: async (_name, args) => {
    timeZones.push(args.viewer_time_zone);
    return { data: { events: [], total: 0 } };
  } };
  const cookies = { get: key => key === 'event-time-zone' ? 'Asia/Kolkata' : undefined };
  for (const query of ['', '?tz=America/New_York']) {
    await loadDiscover({ locals: { user }, cookies, url: new URL('https://example.test/discover' + query) });
  }
  assert.deepEqual(timeZones, ['Asia/Calcutta', 'America/New_York']);
});

test('Discover returns its page data while the event list is still loading', async () => {
  let finish;
  admin = { rpc: () => new Promise(resolve => { finish = resolve; }) };
  const loading = loadDiscover({
    locals: { user }, cookies: { get: () => undefined },
    url: new URL('https://example.test/discover')
  });
  try {
    const shell = await Promise.race([loading, new Promise(resolve => setTimeout(resolve, 75))]);
    assert.equal(shell?.user, user);
    assert.equal(typeof shell.eventList.then, 'function');
  } finally {
    finish({ data: { events: [], total: 0 } });
    await loading;
  }
});

test('legacy Network Card links open Connections', () => {
  const url = new URL('https://example.test/network-card?from=events');
  assert.throws(() => loadNetworkCardPage({ locals: { user }, url }),
    err => err.status === 303 && err.location === '/connections?from=events');
  assert.throws(() => loadNetworkCardPage({ locals: {}, url }),
    err => err.status === 303 && err.location === '/?next=%2Fnetwork-card%3Ffrom%3Devents');
});

test('Settings loads the account without fetching QR profiles', () => {
  let queries = 0;
  admin = { from() { queries++; throw new Error('Unexpected query'); } };
  const result = loadSettingsPage({ locals: { user }, url: new URL('https://example.test/settings') });
  assert.deepEqual(result, { user });
  assert.equal(queries, 0);
});

test('Events and Connections return their page shell while data is still loading', async () => {
  let finishEvents;
  let finishConnections;
  admin = {
    rpc: () => new Promise(resolve => { finishEvents = resolve; }),
    from() {
      return { select() { return this; }, in() { return { data: [] }; } };
    }
  };
  const supabase = {
    from() {
      return {
        select() { return this; }, eq() { return this; }, or() { return this; }, not() { return this; },
        order() { return this; }, range: () => new Promise(resolve => { finishConnections = resolve; })
      };
    }
  };

  const eventsLoading = loadEventsPage({ locals: { user }, url: new URL('https://example.test/events') });
  const connectionsLoading = loadConnectionsPage({ locals: { user, supabase }, url: new URL('https://example.test/connections') });

  try {
    const [eventsShell, connectionsShell] = await Promise.race([
      Promise.all([eventsLoading, connectionsLoading]),
      new Promise(resolve => setTimeout(() => resolve([]), 75))
    ]);
    assert.equal(eventsShell?.user, user);
    assert.equal(typeof eventsShell.eventList.then, 'function');
    assert.equal(connectionsShell?.user, user);
    assert.equal(typeof connectionsShell.connectionList.then, 'function');
  } finally {
    finishEvents?.({ data: { events: [], total: 0 } });
    finishConnections?.({ data: [], count: 0 });
    await Promise.all([eventsLoading, connectionsLoading]);
  }
});

test('the Discover fallback puts an early-morning event on its local calendar day', async () => {
  const event = { id: 'event', start_time: '2026-11-24T19:00:00Z', end_time: '2026-11-24T20:00:00Z' };
  const db = { from(table) {
    return {
      select() { return this; }, order() { return this; }, eq() { return this; },
      in() { return { data: table === 'events' ? [event] : [] }; },
      range() { return table === 'events' ? { data: [event], count: 1 } : { data: [], count: 0 }; }
    };
  } };
  const result = await listEventsFromTables(db, {
    viewer: user.id, list_filter: 'discover', viewer_time_zone: 'Asia/Kolkata', page_number: 1, page_size: 9
  });
  assert.deepEqual(result.eventDates, ['2026-11-25']);
});

test('the Discover fallback fetches full cards and memberships only for the requested page', async () => {
  const catalog = [
    { id: 'first', start_time: '2099-01-01T00:00:00Z' },
    { id: 'second', start_time: '2099-01-02T00:00:00Z' }
  ];
  const lookups = [];
  const db = { from(table) {
    return {
      select(fields) { this.fields = fields; return this; },
      order() { return this; }, eq() { return this; },
      range() {
        if (table === 'events') assert.ok(!this.fields.includes('description'));
        return { data: table === 'events' ? catalog : [], count: table === 'events' ? 2 : 0 };
      },
      in(column, ids) {
        lookups.push([table, ids]);
        return { data: table === 'events' ? [{ ...catalog[1], description: 'Card body' }] : [{ event_id: 'second' }] };
      }
    };
  } };
  const result = await listEventsFromTables(db, {
    viewer: user.id, list_filter: 'discover', viewer_time_zone: 'UTC', page_number: 2, page_size: 1
  });
  assert.equal(result.total, 2);
  assert.deepEqual(result.events.map(({ id, description, joined }) => ({ id, description, joined })), [
    { id: 'second', description: 'Card body', joined: true }
  ]);
  assert.deepEqual(lookups, [['events', ['second']], ['event_participants', ['second']]]);
});

test('one remaining credit pays for both profile embeddings and the saved profile', async () => {
  let remaining = 1;
  charge = async () => remaining-- > 0 ? { allowed: true } : { allowed: false };
  refund = async () => { remaining++; };
  generateEmbeddings = async texts => {
    assert.equal(texts.length, 2);
    return [[1, 0], [0, 1]];
  };
  const response = await postProfile(row => ({ data: [row] }));
  const { profile } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(profile.display_name, 'Database name');
  assert.equal(remaining, 0);
  assert.deepEqual(profile.about_user_embed, [1, 0]);
  assert.deepEqual(profile.looking_for_embed, [0, 1]);
});

test('a storage failure refunds the profile save credit', async () => {
  let remaining = 1;
  charge = async () => remaining-- > 0 ? { allowed: true } : { allowed: false };
  refund = async () => { remaining++; };
  generateEmbeddings = async () => [[1, 0], [0, 1]];
  let balanceDuringWrite;
  const response = await postProfile(() => {
    balanceDuringWrite = remaining;
    return { error: { message: 'fixture storage error' } };
  });
  assert.equal(response.status, 500);
  assert.equal(balanceDuringWrite, 0);
  assert.equal(remaining, 1);
});

function postProfile(write) {
  admin = { from(table) {
    assert.equal(table, 'users');
    return { select() { return this; }, in: () => ({ data: [{ id: user.id, name: 'Database name' }] }) };
  } };
  return saveProfile({
    request: jsonRequest({ event_id: 'event', profile: {
      whatTheyDo: 'Build accessible websites', whoTheyWant: 'Meet other frontend developers',
      expectations: 'I enjoy working on practical projects'
    } }),
    locals: { user, supabase: { from: () => ({ upsert: row => ({ select: () => write(row) }) }) } }
  });
}

function componentFunction(file, names, scope) {
  const source = readFileSync(new URL('../src/lib/components/' + file, import.meta.url), 'utf8');
  const functions = parse(source, { modern: true }).instance.content.body
    .filter(node => node.type === 'FunctionDeclaration' && names.includes(node.id.name))
    .map(node => source.slice(node.start, node.end));
  return runInNewContext(functions.join('\n') + '\n' + names[0], scope);
}

for (const file of ['connection-chat-window.svelte', 'connection-chat-modal.svelte']) {
  test(`${file} stores a completed send in its original conversation`, async () => {
    let respond;
    const saved = [];
    const scope = {
      connection: { id: 'a' }, isAcceptedConnection: true, loadVersion: 1,
      draftMessage: 'First message', sendingMessage: false, loadError: '',
      fetch: () => new Promise(resolve => { respond = resolve; }),
      appendConnectionMessage: (id, message) => saved.push([id, message.id]),
      queueScroll: async () => {}
    };
    const send = componentFunction(file, ['sendMessage'], scope);
    const pending = send();
    scope.connection = { id: 'b' };
    scope.loadVersion++;
    scope.draftMessage = 'Another draft';
    scope.sendingMessage = true;
    respond(Response.json({ message: { id: 'message', connection_id: 'a' } }));
    await pending;
    assert.deepEqual(saved, [['a', 'message']]);
    assert.equal(scope.draftMessage, 'Another draft');
    assert.equal(scope.sendingMessage, true);
  });
}

test('saving zone geometry keeps a keyboard-edited zone within the map', () => {
  const scope = {
    zones: [{ id: 'room', x: 1, y: 1, w: 1, h: 1 }], editingZoneId: 'room',
    editForm: { x: 4, y: 2, w: 6, h: 6 }, gridCols: 6, gridRows: 4, zoneEditor: null
  };
  componentFunction('venue-map.svelte', ['saveZone'], scope)();
  assert.deepEqual({ ...scope.zones[0] }, { id: 'room', x: 4, y: 2, w: 3, h: 3 });
});

test('joining while the event page is open starts exactly one live connection subscription', () => {
  const source = readFileSync(new URL('../src/routes/event/[slug]/+page.svelte', import.meta.url), 'utf8');
  const script = parse(source, { modern: true }).instance.content.body;
  const subscribe = script.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'syncEventConnections');
  const update = script.find(node => node.type === 'LabeledStatement'
    && source.slice(node.start, node.end).includes('syncEventConnections('));
  const activeFilters = new Map();
  const scope = {
    eventMounted: true,
    data: { event: { id: 'event-a' }, user, isParticipant: false },
    subscribedEventId: undefined, subscribedUserId: undefined, connectionScopeVersion: 0,
    realtimeChannel: null, connectionsStore: { set() {} }, connectionsHasMore: false,
    loadingConnections: false, loadingMoreConnections: false, fetchAllConnections() {},
    supabase: {
      channel() {
        return {
          on(event, options) { activeFilters.set(this, options.filter); return this; },
          subscribe() { return this; }
        };
      },
      removeChannel(channel) { activeFilters.delete(channel); }
    }
  };
  const sync = runInNewContext(
    source.slice(subscribe.start, subscribe.end) + '\n() => {' + source.slice(update.body.start, update.body.end) + '}', scope
  );
  sync();
  assert.equal(activeFilters.size, 0);
  scope.data = { ...scope.data, isParticipant: true };
  sync();
  sync();
  assert.deepEqual([...activeFilters.values()], ['event_id=eq.event-a']);
  scope.data = { ...scope.data, event: { id: 'event-b' } };
  sync();
  assert.deepEqual([...activeFilters.values()], ['event_id=eq.event-b']);
});

test('inbox previews fetch one message per accepted connection in a single batch', async () => {
  const rows = ['accepted', 'accepted', 'pending'].map((status, i) => ({
    id: String(i), sender_user_id: 'me', receiver_user_id: 'person' + i, status
  }));
  let batches = 0;
  const supabase = {
    from(table) {
      if (table === 'network_profiles') return { select: () => ({ in: () => ({ data: [] }) }) };
      assert.equal(table, 'connections');
      return {
        select() { return this; },
        or() { return this; },
        range() { return { data: rows, count: rows.length }; },
        in(field, ids) {
          assert.equal(field, 'id');
          assert.deepEqual(ids, ['0', '1']);
          return this;
        },
        eq(key, value) {
          assert.deepEqual([key, value], ['status', 'accepted']);
          return this;
        },
        order() { return this; },
        limit(count, options) {
          batches++;
          assert.equal(count, 1);
          assert.equal(options.referencedTable, 'messages');
          return { data: rows.map(row => ({ id: row.id, messages: [{ message: 'Preview ' + row.id }] })) };
        }
      };
    }
  };
  admin = { from: () => ({ select: () => ({ in: () => ({ data: [] }) }) }) };
  const shell = await loadConnectionsPage({
    locals: { user: { id: 'me' }, supabase }, url: new URL('https://example.test/connections')
  });
  const { connections } = await shell.connectionList;
  assert.equal(batches, 1);
  assert.deepEqual(connections.map(c => c.lastMessage?.message), ['Preview 0', 'Preview 1', undefined]);
});

test('delivery requires an acknowledgement from the receiving chat for the current message', async () => {
  const message = {
    id: 'message-id', sender_user_id: 'sender', message: 'Private content',
    created_at: '2026-12-12T12:00:00Z'
  };
  const file = 'connection-chat-window.svelte';
  const storage = new Map();
  const sender = {
    crypto: globalThis.crypto, TextEncoder, currentUserId: 'sender', loadVersion: 3,
    messages: [message], deliveredThrough: 0,
    localStorage: { setItem: (key, value) => storage.set(key, value) }
  };
  const receive = componentFunction(file, ['receiveReceipt', 'fingerprint'], sender);
  let broadcast;
  const recipient = {
    crypto: globalThis.crypto, TextEncoder, currentUserId: 'recipient', loadVersion: 1,
    channel: { send: async packet => { broadcast = packet; } }
  };
  const acknowledge = componentFunction(file, ['acknowledge', 'fingerprint'], recipient);
  await acknowledge({ ...message, sender_user_id: 'recipient' }, 1);
  assert.equal(broadcast, undefined);
  await acknowledge(message, 1);
  assert.equal(broadcast.event, 'delivered');
  assert.deepEqual(Object.keys(broadcast.payload), ['token']);
  const token = broadcast.payload.token;
  assert.match(token, /^[a-f0-9]{64}$/);
  await receive(token, 2, 'old-chat');
  await receive('unrelated', 3, 'chat');
  assert.equal(sender.deliveredThrough, 0);
  await receive(token, 3, 'chat');
  assert.equal(sender.deliveredThrough, Date.parse(message.created_at));
  assert.equal(storage.get('evenai:delivered:sender:chat'), String(sender.deliveredThrough));
});

test('My QR creates a single identity without an introduction and reuses it', async () => {
  const { POST } = await vite.ssrLoadModule('/src/routes/api/network-cards/share-token/+server.js');
  const { verifyNetworkCardQrToken } = await vite.ssrLoadModule('/src/lib/server/network-card-qr.js');
  assert.equal((await POST({ locals: {} })).status, 401);
  const locals = { user: { id: 'owner' } };
  let card = null;
  let inserts = 0;
  admin = { from(table) {
    if (table === 'users') return { select: () => ({ in: () => ({ data: [{ id: 'owner', name: 'Jane' }] }) }) };
    assert.equal(table, 'network_cards');
    return {
      select() { return this; },
      eq(key, value) { assert.equal(value, key === 'user_id' ? 'owner' : false); return this; },
      maybeSingle() { return { data: card }; },
      insert(row) {
        inserts++;
        assert.equal(row.user_id, 'owner');
        assert.equal(row.what_i_do, '');
        assert.equal(row.about_me, '');
        card = { id: 'card' };
        return this;
      },
      single() { return { data: card }; }
    };
  } };
  for (let i = 0; i < 2; i++) {
    const body = await (await POST({ locals })).json();
    assert.equal(verifyNetworkCardQrToken(body.token).cardId, 'card');
  }
  assert.equal(inserts, 1);
});

test('simultaneous QR scans return the accepted chat id even on an insert conflict', async () => {
  const { POST } = await vite.ssrLoadModule('/src/routes/api/network-cards/scan/+server.js');
  const { createNetworkCardQrToken } = await vite.ssrLoadModule('/src/lib/server/network-card-qr.js');
  let attempts = 0;
  admin = { from(table) {
    return {
      select() { return this; }, eq() { return this; }, or() { return this; },
      in() { return { data: [] }; },
      maybeSingle() {
        if (table === 'network_cards') return { data: { id: 'card', user_id: 'owner' } };
        return { data: attempts++ ? { id: 'chat', status: 'accepted' } : null };
      },
      insert() { return this; },
      single() { return { error: { code: '23505' } }; }
    };
  } };
  const request = { json: async () => createNetworkCardQrToken('card') };
  const response = await POST({ request, locals: { user: { id: 'scanner' } } });
  assert.equal((await response.json()).connection.id, 'chat');
});

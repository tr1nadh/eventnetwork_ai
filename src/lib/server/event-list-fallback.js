import { error } from '@sveltejs/kit';

const cardFields = 'id,name,description,slug,created_by,created_at,updated_at,start_time,end_time,location,google_map_url,event_format,attendees_count,max_attendees,is_attendees_register_limited,event_logo_url,event_banner_url,is_public,allow_join_after_start,is_approval_required,is_venue_enabled,is_network_enabled,is_announcements_enabled';

// PostgREST can cap a response below the requested range. Use its total and
// actual row count so pagination and Discover counts cover the whole result.
async function readRows(query) {
  const rows = [];
  for (;;) {
    const { data, count, error: failure } = await query().range(rows.length, rows.length + 499);
    if (failure) throw error(500, failure.message);
    rows.push(...data);
    if (!data.length || rows.length >= count) return rows;
  }
}

function discoveryPage(events, args) {
  const now = Date.now();
  const groups = { live: [], upcoming: [], completed: [] };
  const formatCounts = { online: 0, offline: 0 };
  const dates = new Set();
  const dateFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: args.viewer_time_zone, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  for (const event of events) {
    const start = Date.parse(event.start_time || event.created_at);
    const end = event.end_time ? Date.parse(event.end_time) : start + 7200000;
    event.status = start > now ? 'upcoming' : end >= now ? 'live' : 'completed';
    groups[event.status].push(event);
    if (event.start_time) {
      const parts = Object.fromEntries(dateFormat.formatToParts(start).map(({ type, value }) => [type, value]));
      dates.add(`${parts.year}-${parts.month}-${parts.day}`);
    }
    if (['online', 'hybrid'].includes(event.event_format)) formatCounts.online++;
    if (!event.event_format || ['offline', 'hybrid'].includes(event.event_format)) formatCounts.offline++;
  }
  for (const group of [groups.live, groups.upcoming]) {
    group.sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
  }
  groups.completed.sort((a, b) =>
    new Date(b.end_time || b.start_time) - new Date(a.end_time || a.start_time));
  const selected = Object.hasOwn(groups, args.status_filter)
    ? groups[args.status_filter] : [...groups.live, ...groups.upcoming, ...groups.completed];
  return {
    events: selected, total: selected.length, eventDates: [...dates].sort(), formatCounts,
    counts: { all: events.length, live: groups.live.length, upcoming: groups.upcoming.length, completed: groups.completed.length },
  };
}

export async function listEventsFromTables(admin, args) {
  const filter = args.list_filter;
  const discover = filter === 'discover';
  const fields = [cardFields];
  if (!discover) fields.push('event_meeting_url');
  if (args.include_venue_map) fields.push('venue_map');
  function eventQuery(joinedOnly = false) {
    const projection = discover ? ['id,created_at,start_time,end_time,event_format'] : ['id,created_at'];
    if (joinedOnly) projection.push('event_participants!inner(user_id,status)');
    let query = admin.from('events').select(projection.join(','), { count: 'exact' }).order('id');
    if (args.search_text) {
      const pattern = JSON.stringify('%' + args.search_text + '%');
      query = query.or(['name', 'description', 'location'].map(key => key + '.ilike.' + pattern).join(','));
    }
    if (joinedOnly) return query.eq('event_participants.user_id', args.viewer).eq('event_participants.status', 'joined');
    if (!discover) return query.eq('created_by', args.viewer);
    query = query.eq('is_public', true);
    if (args.period_start) query = query.gt('end_time', args.period_start);
    if (args.period_end) query = query.lt('start_time', args.period_end);
    if (['online', 'offline'].includes(args.format_filter)) query = query.in('event_format', [args.format_filter, 'hybrid']);
    return query;
  }

  let result;
  if (discover) {
    const events = await readRows(() => eventQuery());
    result = discoveryPage(events, args);
  } else {
    const [hosted, joined] = await Promise.all([
      ['hosting', 'all'].includes(filter) ? readRows(() => eventQuery()) : [],
      ['joined', 'all'].includes(filter) ? readRows(() => eventQuery(true)) : [],
    ]);
    const byId = new Map([...hosted, ...joined].map(row => [row.id, row]));
    const events = [...byId.values()].sort((a, b) =>
      Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id));
    result = { events, total: events.length };
  }
  const offset = (args.page_number - 1) * args.page_size;
  const page = result.events.slice(offset, offset + args.page_size);
  const events = [];
  // Keep PostgREST URLs and response sizes bounded for large page sizes.
  for (let index = 0; index < page.length; index += 100) {
    const batch = page.slice(index, index + 100);
    const ids = batch.map(event => event.id);
    let cardsQuery = admin.from('events').select(fields.join(','));
    if (discover) cardsQuery = cardsQuery.eq('is_public', true);
    const [cards, memberships] = await Promise.all([
      cardsQuery.in('id', ids),
      args.list_filter !== 'hosting' ? admin.from('event_participants').select('event_id')
        .eq('user_id', args.viewer).eq('status', 'joined').in('event_id', ids) : { data: [] },
    ]);
    const failure = cards.error || memberships.error;
    if (failure) throw error(500, failure.message);
    const byId = new Map(cards.data.map(card => [card.id, card]));
    const joined = new Set(memberships.data.map(row => row.event_id));
    for (const entry of batch) {
      const card = byId.get(entry.id);
      if (!card) continue;
      const isJoined = joined.has(entry.id);
      if (discover) events.push({ ...card, status: entry.status, joined: isJoined });
      else if (isJoined || (args.list_filter !== 'joined' && card.created_by === args.viewer)) {
        events.push({ ...card, joined: isJoined });
      }
    }
  }
  return { ...result, events };
}

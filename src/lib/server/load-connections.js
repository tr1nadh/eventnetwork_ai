import { error } from '@sveltejs/kit';
import { createSupabaseAdminClient } from '$lib/supabase/admin';

export async function loadConnections({ url, locals }) {
  const eventId = url.searchParams.get('event_id');
  const filter = url.searchParams.get('filter');
  if (!filter) throw error(400, 'Missing filter');

  const supabase = locals.supabase;
  const admin = createSupabaseAdminClient();
  const user = locals.user;
  if (!user) throw error(401, 'Unauthenticated');

  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = parseInt(url.searchParams.get('limit') || '50');
  const offset = (page - 1) * limit;

  // Base query for connections of the event
  let query = supabase
    .from('connections')
    .select('id, event_id, connection_type, status, met_at, created_at, updated_at, match_id, sender_user_id, receiver_user_id, matches(match_details), events(name, slug)', { count: 'exact' });

  if (eventId) {
    query = query.eq('event_id', eventId);
  }

  const connectionId = url.searchParams.get('connection_id');
  if (connectionId) query = query.eq('id', connectionId);

  // Apply filter
  if (filter === 'all') {
    query = query.or(`sender_user_id.eq.${user.id},receiver_user_id.eq.${user.id}`);
  } else if (filter === 'received') {
    query = query.eq('receiver_user_id', user.id).eq('status', 'pending');
  } else if (filter === 'sent') {
    query = query.eq('sender_user_id', user.id).eq('status', 'pending');
  } else if (filter === 'connected') {
    query = query.eq('status', 'accepted').or(`sender_user_id.eq.${user.id},receiver_user_id.eq.${user.id}`);
  } else if (filter === 'met') {
    query = query.eq('status', 'accepted').not('met_at', 'is', null).or(`sender_user_id.eq.${user.id},receiver_user_id.eq.${user.id}`);
  } else {
    throw error(400, 'Invalid filter');
  }

  // Apply pagination and sort by most recently updated
  query = query.order('updated_at', { ascending: false }).range(offset, offset + limit - 1);

  const { data: dbConns, error: connError, count } = await query;
  if (connError) throw error(500, connError.message);

  // Enrich each connection with match details and other participant's profile
  const otherUserIds = [...new Set((dbConns || []).map(c => c.sender_user_id === user.id ? c.receiver_user_id : c.sender_user_id))];

  let previews = new Map();
  let profilesMap = {};
  let usersMap = {};

  if (otherUserIds.length > 0) {
    let profilesQuery = supabase.from('network_profiles').select('user_id, event_id, display_name, what_i_do, about_me, looking_for').in('user_id', otherUserIds);
    const eventIds = [...new Set(dbConns.map(connection => connection.event_id).filter(Boolean))];
    profilesQuery = eventIds.length ? profilesQuery.in('event_id', eventIds) : Promise.resolve({ data: [] });
    
    const [lastMessages, profilesRes, usersRes] = await Promise.all([
      loadPreviews(supabase, user, dbConns, eventId),
      profilesQuery,
      admin.from('users').select('id, name, avatar_url').in('id', otherUserIds)
    ]);

    previews = lastMessages;
    if (profilesRes.data) {
      for (const p of profilesRes.data) {
        if (!profilesMap[p.user_id]) profilesMap[p.user_id] = {};
        profilesMap[p.user_id][p.event_id] = p;
      }
    }
    if (usersRes.data) {
      for (const u of usersRes.data) usersMap[u.id] = u;
    }
  }

  const enriched = (dbConns || []).map((c) => {
    const matchPercentage = c.matches?.match_details?.score ?? null;
    const explanation = c.matches?.match_details?.summary ?? null;
    const matchDetails = c.matches?.match_details ?? null;

    const otherUserId = c.sender_user_id === user.id ? c.receiver_user_id : c.sender_user_id;
    const profile = profilesMap[otherUserId]?.[c.event_id] || {};
    const otherUser = usersMap[otherUserId];

    return {
      id: c.id,
      event_id: c.event_id,
      event_name: c.connection_type === 'network_card' ? 'Met via QR code' : (c.events?.name ?? 'Unknown Event'),
      event_slug: c.events?.slug ?? '',
      connection_type: c.connection_type ?? 'event',
      status: c.status,
      met_at: c.met_at,
      created_at: c.created_at,
      updated_at: c.updated_at,
      match_id: c.match_id,
      sender_user_id: c.sender_user_id,
      receiver_user_id: c.receiver_user_id,
      ...(!eventId && { lastMessage: c.status === "accepted" ? previews.get(c.id) ?? null : null }),
      matchPercentage,
      explanation,
      matchDetails,
      profile: {
        ...profile,
        display_name: otherUser?.name || profile.display_name || 'Unknown',
        avatar_url: otherUser?.avatar_url ?? null
      }
    };
  });

  const hasMore = count !== null ? (offset + limit < count) : false;

  return { connections: enriched, hasMore, count };
}

async function loadPreviews(supabase, user, dbConns, eventId) {
  // PostgREST applies the embedded limit per connection. Keep the event workspace
  // lightweight and never return previews for pending or rejected requests.
  const previews = new Map();
  const acceptedIds = (dbConns ?? []).filter(row => row.status === 'accepted').map(row => row.id);
  if (!eventId && acceptedIds.length) {
    const { data: rows, error: previewError } = await supabase.from('connections')
      .select('id, messages(id, sender_user_id, message, created_at)')
      .in('id', acceptedIds).eq('status', 'accepted')
      .or(`sender_user_id.eq.${user.id},receiver_user_id.eq.${user.id}`)
      .order('created_at', { referencedTable: 'messages', ascending: false })
      .limit(1, { referencedTable: 'messages' });
    if (previewError) console.warn('Chat previews unavailable', previewError.code);
    for (const row of rows ?? []) previews.set(row.id, row.messages?.[0]);
  }
  return previews;
}

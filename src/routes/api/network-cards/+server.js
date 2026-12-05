import { loadNetworkCards } from '$lib/server/load-network-cards';
import { json } from '@sveltejs/kit';
import { createSupabaseAdminClient } from '$lib/supabase/admin';
import { fallbackAccountName, readAccountNames } from '$lib/server/account-name';

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function cardPayload(body) {
  const what_i_do = clean(body?.what_i_do);
  const about_me = clean(body?.about_me);
  if (!what_i_do || !about_me) return null;
  // Network Cards are reusable identity cards, so they do not ask for an
  // event-specific networking intent. Keep this empty value for older
  // schemas where `network_cards.looking_for` is still NOT NULL.
  return { title: 'My network card', what_i_do, about_me, looking_for: '' };
}

export async function GET({ locals }) {
  try {
    const user = locals.user;
    if (!user) return json({ error: 'Unauthenticated.' }, { status: 401 });
    const data = await loadNetworkCards(user.id);
    return json({ cards: data ?? [] });
  } catch (error) {
    console.error('Failed to load Network Card:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not load Network Card.' }, { status: 500 });
  }
}

export async function POST({ request, locals }) {
  const user = locals.user;
  if (!user) return json({ error: 'Unauthenticated.' }, { status: 401 });
  const payload = cardPayload(await request.json().catch(() => null));
  if (!payload) return json({ error: 'What you do and about you are required.' }, { status: 400 });
  const admin = createSupabaseAdminClient();
  const { data: existing, error: existingError } = await admin
    .from('network_cards')
    .select('id')
    .eq('user_id', user.id)
    .eq('is_archived', false)
    .maybeSingle();
  if (existingError) return json({ error: existingError.message }, { status: 500 });
  if (existing) return json({ error: 'You already have a network card. Edit it instead.' }, { status: 409 });
  const names = await readAccountNames(admin, [user.id]).catch(() => null);
  if (!names) return json({ error: 'Could not load your account name.' }, { status: 500 });
  const displayName = clean(names.get(user.id) ?? fallbackAccountName(user));
  if (!displayName) return json({ error: 'Set your name in Settings first.' }, { status: 400 });
  const { data, error: insertError } = await admin
    .from('network_cards')
    .insert({ ...payload, user_id: user.id, display_name: displayName })
    .select('id, title, display_name, what_i_do, about_me, is_archived, created_at, updated_at')
    .single();
  if (insertError) return json({ error: insertError.message }, { status: 500 });
  return json({ card: data }, { status: 201 });
}

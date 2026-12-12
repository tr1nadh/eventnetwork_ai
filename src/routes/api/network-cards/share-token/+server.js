import { json } from '@sveltejs/kit';
import { createSupabaseAdminClient } from '$lib/supabase/admin';
import { createNetworkCardQrToken } from '$lib/server/network-card-qr';
import { fallbackAccountName, readAccountNames } from '$lib/server/account-name';

export async function POST({ locals }) {
  const user = locals.user;
  if (!user) return json({ error: 'Unauthenticated.' }, { status: 401 });
  const db = createSupabaseAdminClient();
  const activeCard = () => db.from('network_cards').select('id')
    .eq('user_id', user.id).eq('is_archived', false).maybeSingle();
  let card = await activeCard();
  if (!card.error && !card.data) {
    // Keep the existing card foreign key without requiring a public introduction.
    const names = await readAccountNames(db, [user.id]);
    card = await db.from('network_cards').insert({
      user_id: user.id, title: 'My network card',
      display_name: names.get(user.id) || fallbackAccountName(user) || 'Account',
      what_i_do: '', about_me: '', looking_for: ''
    }).select('id').single();
    if (card.error?.code === '23505') card = await activeCard();
  }
  if (card.error || !card.data) return json({ error: 'Could not create your QR code.' }, { status: 500 });
  return json({ ...createNetworkCardQrToken(card.data.id), cardId: card.data.id });
}

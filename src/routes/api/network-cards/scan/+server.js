import { json } from '@sveltejs/kit';
import { createSupabaseAdminClient } from '$lib/supabase/admin';
import { verifyNetworkCardQrToken } from '$lib/server/network-card-qr';
import { readAccountNames } from '$lib/server/account-name';

export async function POST({ request, locals }) {
  const { token } = await request.json().catch(() => ({}));
  const qrData = verifyNetworkCardQrToken(token);
  if (!qrData) return json({ error: 'This QR code has expired or is invalid.' }, { status: 400 });

  const user = locals.user;
  if (!user) return json({ error: 'Unauthenticated.' }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: scannedCard, error: scannedCardError } = await admin
    .from('network_cards')
    .select('id, user_id, display_name')
    .eq('id', qrData.cardId)
    .eq('is_archived', false)
    .maybeSingle();
  if (scannedCardError) return json({ error: scannedCardError.message }, { status: 500 });
  if (!scannedCard) return json({ error: 'This QR code is no longer available.' }, { status: 404 });
  if (user.id === scannedCard.user_id) return json({ error: 'You cannot scan your own QR code.' }, { status: 400 });

  const pairFilter = `and(sender_user_id.eq.${user.id},receiver_user_id.eq.${scannedCard.user_id}),and(sender_user_id.eq.${scannedCard.user_id},receiver_user_id.eq.${user.id})`;
  const findConnection = () => admin.from('connections')
      .select('id, status, met_at')
      .eq('connection_type', 'network_card')
      .or(pairFilter)
      .maybeSingle();
  const [connections, names] = await Promise.all([
    findConnection(),
    readAccountNames(admin, [scannedCard.user_id]).catch(() => null)
  ]);
  const { data: existing, error: existingError } = connections;
  const name = names?.get(scannedCard.user_id) ?? scannedCard.display_name;
  if (existingError) return json({ error: existingError.message }, { status: 500 });
  if (existing) return json({ connection: existing, already_connected: true, name });

  const now = new Date().toISOString();
  const { data: connection, error: insertError } = await admin
    .from('connections')
    .insert({
      sender_user_id: user.id,
      receiver_user_id: scannedCard.user_id,
      receiver_network_card_id: scannedCard.id,
      connection_type: 'network_card',
      status: 'accepted',
      met_at: now,
      updated_at: now
    })
    .select('id, status, met_at')
    .single();

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: concurrent } = await findConnection();
      if (concurrent) return json({ connection: concurrent, already_connected: true, name });
    }
    return json({ error: insertError.message }, { status: 500 });
  }

  return json({ connection, already_connected: false, name }, { status: 201 });
}

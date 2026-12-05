import { loadNetworkCards } from '$lib/server/load-network-cards';
import { redirect } from '@sveltejs/kit';

export async function load({ locals, url }) {
  if (!locals.user) throw redirect(303, '/?next=' + encodeURIComponent(url.pathname + url.search));
  return { user: locals.user, cards: loadNetworkCards(locals.user.id).catch(() => null) };
}

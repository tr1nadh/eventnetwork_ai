import { redirect } from '@sveltejs/kit';

export function load({ locals, url }) {
  if (!locals.user) throw redirect(303, '/?next=' + encodeURIComponent(url.pathname + url.search));
  throw redirect(303, '/connections' + url.search);
}

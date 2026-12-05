import { listEvents } from '$lib/server/event-list';
import { redirect } from '@sveltejs/kit';

export const load = async ({ locals, url, cookies }) => {
  if (!locals.user) {
    throw redirect(303, '/');
  }

  const q = url.searchParams.get('q') || '';
  const format = url.searchParams.get('format') || '';
  const date = url.searchParams.get('date') || '';
  const dateStart = url.searchParams.get('date_start') || '';
  const dateEnd = url.searchParams.get('date_end') || '';
  const status = url.searchParams.get('status') || 'all';
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
  const limit = Math.max(1, parseInt(url.searchParams.get('limit') || '9', 10));

  const params = new URLSearchParams(url.searchParams);
  params.set('filter', 'discover');
  const timeZone = cookies.get('event-time-zone');
  if (!params.has('tz') && timeZone) params.set('tz', timeZone);
  return {
    user: locals.user,
    eventList: listEvents(locals.user, params, { includeImages: false }).catch(() => null),
    status,
    page,
    limit,
    q,
    format,
    date,
    dateStart,
    dateEnd
  };
};

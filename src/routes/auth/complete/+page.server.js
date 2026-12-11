import { sanitizeNext } from '$lib/safe-next';

export function load({ locals, url }) {
  return {
    exchangeOk: Boolean(locals.user) && !url.searchParams.has('failed'),
    next: url.searchParams.has('next') ? sanitizeNext(url.searchParams.get('next')) : null
  };
}

import { createSupabaseServerClient } from '$lib/supabase/server';

export const handle = async ({ event, resolve }) => {
  event.locals.supabase = createSupabaseServerClient(event.cookies);

  // Image reads are session-independent. The OAuth callback exchanges its own code.
  if (event.request.method === 'GET' &&
    ['/api/events/images', '/auth/callback'].includes(event.route.id)) {
    event.locals.user = null;
    return resolve(event);
  }

  const { auth } = event.locals.supabase;
  // Read-only listings can use verified token claims. Other routes keep fresh user checks.
  if (event.request.method === 'GET' && ['/', '/events', '/discover'].includes(event.route.id)) {
    const { data, error } = await auth.getClaims();
    const claims = data?.claims;
    event.locals.user = !error && claims?.sub
      ? { id: claims.sub, email: claims.email, user_metadata: claims.user_metadata }
      : null;
  } else {
    const { data: { session } } = await auth.getSession();
    const { data, error } = session ? await auth.getUser() : {};
    event.locals.user = error ? null : (data?.user ?? null);
  }

  return resolve(event, {
    filterSerializedResponseHeaders(name) {
      return name === 'content-range' || name === 'x-supabase-api-version';
    }
  });
};

import { sanitizeNext } from '$lib/safe-next';
import { syncUserRecord } from '$lib/supabase/sync-user';

export async function GET({ url, locals: { supabase } }) {
  const code = url.searchParams.get('code');
  const destination = new URLSearchParams();
  if (url.searchParams.has('next')) destination.set('next', sanitizeNext(url.searchParams.get('next')));

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.warn('[auth/callback] Code exchange failed:', error.code);
      destination.set('failed', '1');
    } else if (data.user) {
      try {
        await syncUserRecord(data.user);
      } catch (error) {
        console.error('[auth/callback] Profile sync failed:', error);
      }
    }
  } else {
    destination.set('failed', '1');
  }

  // Deliver session cookies on a 200 response, then hydrate on a code-free URL.
  const query = destination.toString().replaceAll('&', '&amp;');
  const target = '/auth/complete' + (query ? '?' + query : '');
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${target}"><title>Completing sign-in</title></head><body><a href="${target}">Continue</a></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } }
  );
}

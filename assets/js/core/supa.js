// Supabase client, loaded on demand so public pages stay light.
import { ROOT } from './ui.js';

const cfg = () => window.FRANCELLA_CONFIG || {};
export const isConfigured = () => Boolean(cfg().supabaseUrl && cfg().supabaseAnonKey);

let clientPromise;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(s);
  });
}

export function getClient() {
  if (!isConfigured()) return Promise.resolve(null);
  clientPromise ||= (async () => {
    if (!window.supabase) await loadScript(`${ROOT}assets/js/vendor/supabase.js`);
    return window.supabase.createClient(cfg().supabaseUrl, cfg().supabaseAnonKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  })();
  return clientPromise;
}

/** Throws a readable error for a Supabase response, otherwise returns data. */
export function must({ data, error }) {
  if (error) throw new Error(error.message || 'Something went wrong');
  return data;
}

export async function currentUser() {
  const sb = await getClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}

export async function getProfile() {
  const sb = await getClient();
  const user = await currentUser();
  if (!sb || !user) return null;
  const { data } = await sb.from('profiles').select('id, full_name, role').eq('id', user.id).maybeSingle();
  return data ? { ...data, email: user.email } : { id: user.id, full_name: '', role: 'student', email: user.email };
}

const urlCache = new Map();
/** Short-lived signed URL for a private file (null if not allowed or missing). */
export async function mediaUrl(path, bucket = 'course-media', expires = 60 * 60 * 3) {
  if (!path) return null;
  const key = `${bucket}/${path}`;
  const hit = urlCache.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const sb = await getClient();
  if (!sb) return null;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, expires);
  if (error || !data?.signedUrl) return null;
  urlCache.set(key, { url: data.signedUrl, until: Date.now() + (expires - 60) * 1000 });
  return data.signedUrl;
}

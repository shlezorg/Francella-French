// Gives an existing account the teacher role (Lochana's own account).
//   npm run make-teacher -- lochana@example.com
// The account must have signed up first. Uses the service role key from .env,
// so run it from your own computer, never in the browser.
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './env.mjs';

const env = loadEnv();
const email = (process.argv[2] || '').trim().toLowerCase();
if (!email || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Usage: npm run make-teacher -- <email>   (needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env)');
  process.exit(1);
}
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let page = 1;
let user;
while (!user) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  user = data.users.find((u) => u.email?.toLowerCase() === email);
  if (data.users.length < 200) break;
  page += 1;
}
if (!user) {
  console.error(`No account for ${email}. Sign up at /app/#/signup first, then run this again.`);
  process.exit(1);
}
const { error } = await sb.from('profiles').update({ role: 'teacher' }).eq('id', user.id);
if (error) throw error;
console.log(`${email} is now the teacher. Sign in at /app/ and you'll be taken to the dashboard.`);

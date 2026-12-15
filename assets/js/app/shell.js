// Shared shell for the signed-in apps (student portal and teacher dashboard):
// hash router, auth guard and the app header.
import { ROOT, html, raw, $, toast } from '../core/ui.js';
import { getClient, getProfile, isConfigured } from '../core/supa.js';

export function notConfigured(main) {
  main.innerHTML = html`
    <div class="auth-wrap"><div class="card stack">
      <h1 style="font-size:var(--fs-xl)">The student portal isn’t connected yet</h1>
      <p class="muted">This copy of the site has no backend configured. The public pages and free lessons still work.</p>
      <p class="small muted">Developer: copy <code>.env.example</code> to <code>.env</code> and run <code>npm run dev</code>, or fill in <code>assets/js/config.js</code> for production. See the README.</p>
      <a class="btn btn-ghost" href="${ROOT}index.html">Back to the website</a>
    </div></div>`;
}

/** Parse location.hash like '#/lesson/abc?x=1' into { parts: ['lesson','abc'], query }. */
export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs) };
}

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function renderAppHeader(el, { profile, nav, current, area }) {
  el.className = 'app-header';
  el.innerHTML = html`
    <div class="container bar">
      <a class="brand" href="${ROOT}index.html" aria-label="Françella website"><img src="${ROOT}assets/img/logo-ink.png" alt="Françella" width="111" height="30"></a>
      <span class="tag">${area}</span>
      <span style="margin-left:auto"></span>
      ${raw(profile ? html`<span class="who hide-sm">${profile.full_name || profile.email}</span>
        <button class="btn btn-ghost btn-sm" type="button" data-signout>Sign out</button>` : html`<a class="btn btn-ghost btn-sm" href="${ROOT}index.html">Website</a>`)}
    </div>
    ${raw(profile && nav.length ? html`<div class="app-subnav"><div class="container"><nav class="app-nav" aria-label="${area}">
      ${raw(nav.map((n) => html`<a href="${n.href}" ${raw(n.id === current ? 'aria-current="page"' : '')}>${n.label}</a>`).join(''))}
    </nav></div></div>` : '')}`;
  el.querySelector('[data-signout]')?.addEventListener('click', async () => {
    const sb = await getClient();
    await sb.auth.signOut();
    sessionStorage.clear();
    location.href = `${ROOT}app/#/login`;
    location.reload();
  });
}

/**
 * Minimal app runtime.
 * routes: { name: async (ctx) => void } where ctx = { sb, profile, parts, query, main, setNav }
 */
export async function startApp({ routes, publicRoutes = [], defaultRoute, header, main, nav, area, guard, loginUrl }) {
  if (!isConfigured()) {
    renderAppHeader(header, { profile: null, nav: [], area });
    return notConfigured(main);
  }
  const sb = await getClient();
  let profile = await getProfile();
  let seq = 0;

  sb.auth.onAuthStateChange(async (event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') profile = await getProfile();
  });

  async function route() {
    const { parts, query } = parseHash();
    const name = parts[0] || defaultRoute;
    profile = profile || (await getProfile());
    if (!publicRoutes.includes(name) && !profile) {
      if (loginUrl) { location.href = loginUrl; return; }
      sessionStorage.setItem('francella:next', location.hash || '');
      return go(`#/login`);
    }
    if (profile && guard) {
      const redirect = guard(profile, name);
      if (redirect) { location.href = redirect; return; }
    }
    const view = routes[name] || routes[defaultRoute];
    const token = ++seq;
    renderAppHeader(header, { profile, nav, current: name, area });
    main.innerHTML = '<div class="container"><div class="skeleton" style="height:8rem"></div></div>';
    // Each view renders into a fresh, detached <main>. It is swapped in only if
    // it is still the latest navigation, so slow views can't overwrite newer
    // ones and listeners from the previous view can't leak.
    const fresh = main.cloneNode(false);
    try {
      await view({ sb, profile, parts, query, main: fresh, refreshProfile: async () => { profile = await getProfile(); return profile; } });
    } catch (err) {
      console.error(err);
      fresh.innerHTML = html`<div class="container"><div class="notice notice-err"><p><strong>Something went wrong.</strong> ${err.message}</p><p><a href="#/">Back to the dashboard</a></p></div></div>`;
      toast(err.message, { error: true });
    }
    if (token !== seq) return;
    main.replaceWith(fresh);
    main = fresh;
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    const h1 = $('h1', main);
    if (h1) document.title = `${h1.textContent.trim()} · Françella`;
  }
  window.addEventListener('hashchange', route);
  await route();
}

export function nextAfterLogin(fallback = '#/') {
  const next = sessionStorage.getItem('francella:next');
  sessionStorage.removeItem('francella:next');
  return next && !next.includes('login') && !next.includes('signup') ? next : fallback;
}

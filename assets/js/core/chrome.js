// Shared header and footer for every public page. Each page has
// <header id="site-header"> and <footer id="site-footer"> placeholders and
// sets data-page on <body> so the current link is marked.
import { ROOT, html, raw, icon } from './ui.js';
import { SITE, SOCIAL, whatsappLink, CREDENTIAL } from './content.js';
import { TRACKS } from './tracks.js';

const NAV = [
  { id: 'courses', label: 'Courses', href: 'courses/' },
  { id: 'preview', label: 'Free lesson', href: 'index.html#free-lesson' },
  { id: 'about', label: 'About Lochana', href: 'about/' },
  { id: 'contact', label: 'Contact', href: 'index.html#contact' },
];

export function renderChrome() {
  const page = document.body.dataset.page || '';
  const header = document.getElementById('site-header');
  if (header) {
    header.className = 'site-header';
    header.innerHTML = html`
      <div class="container bar">
        <a class="brand" href="${ROOT}index.html" aria-label="Françella French Academy, home">
          <img src="${ROOT}assets/img/logo-ink.png" alt="Françella" width="126" height="34">
        </a>
        <nav aria-label="Main">
          <ul class="nav-links">
            ${raw(NAV.map((n) => html`<li><a href="${ROOT}${n.href}" ${raw(n.id === page ? 'aria-current="page"' : '')}>${n.label}</a></li>`).join(''))}
          </ul>
        </nav>
        <div class="header-actions">
          <a class="btn btn-ghost btn-sm" href="${ROOT}app/">Student login</a>
          <a class="btn btn-accent btn-sm hide-sm" href="${ROOT}courses/">Find a class</a>
          <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="mobile-nav">
            <span class="visually-hidden">Menu</span>${raw(icon.menu)}
          </button>
        </div>
      </div>
      <div class="container mobile-nav" id="mobile-nav" hidden>
        <ul>
          ${raw(NAV.map((n) => html`<li><a href="${ROOT}${n.href}">${n.label}</a></li>`).join(''))}
          <li><a href="${ROOT}app/">Student login</a></li>
        </ul>
        <div class="cluster">
          <a class="btn btn-accent" href="${ROOT}courses/">Find a class</a>
          <a class="btn btn-whatsapp" href="${whatsappLink()}" rel="noopener">${raw(icon.whatsapp)} WhatsApp</a>
        </div>
      </div>`;
    const toggle = header.querySelector('.menu-toggle');
    const panel = header.querySelector('#mobile-nav');
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      panel.hidden = open;
      toggle.innerHTML = `<span class="visually-hidden">${open ? 'Menu' : 'Close menu'}</span>${open ? icon.menu : icon.close}`;
    });
    panel.addEventListener('click', (e) => {
      if (e.target.closest('a')) { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
    });
  }

  const footer = document.getElementById('site-footer');
  if (footer) {
    footer.className = 'site-footer on-ink';
    const socials = SOCIAL.filter((s) => s.url);
    footer.innerHTML = html`
      <div class="container">
        <div class="foot-grid">
          <div>
            <a class="brand" href="${ROOT}index.html"><img src="${ROOT}assets/img/logo.png" alt="Françella" width="148" height="40" loading="lazy"></a>
            <p style="margin-top:1rem;max-width:34ch">French lessons with ${SITE.teacher}, from Grade 1 to A/L, IGCSE and CEFR A1–A2.</p>
            <p class="small">${CREDENTIAL.text}</p>
          </div>
          <div>
            <h2>Courses</h2>
            <ul>${raw(TRACKS.map((t) => html`<li><a href="${ROOT}courses/${t.slug}/">${t.title}</a></li>`).join(''))}</ul>
          </div>
          <div>
            <h2>Learn</h2>
            <ul>
              <li><a href="${ROOT}index.html#free-lesson">Free lesson</a></li>
              <li><a href="${ROOT}app/">Student login</a></li>
              <li><a href="${ROOT}app/#/carnet">Le Carnet Françella</a></li>
              <li><a href="${ROOT}about/">About Lochana</a></li>
              <li><a class="admin-link" href="${ROOT}teacher/">Teacher admin</a></li>
            </ul>
          </div>
          <div>
            <h2>Contact</h2>
            <ul>
              <li><a href="${whatsappLink()}" rel="noopener">WhatsApp ${SITE.phoneDisplay}</a></li>
              <li><a href="tel:+${SITE.whatsappNumber}">Call ${SITE.phoneDisplay}</a></li>
              ${raw(SITE.email.approved ? html`<li><a href="mailto:${SITE.email.value}">${SITE.email.value}</a></li>` : '')}
              ${raw(socials.map((s) => html`<li><a href="${s.url}" rel="noopener">${s.name}</a></li>`).join(''))}
            </ul>
          </div>
        </div>
        <div class="legal cluster" style="justify-content:space-between">
          <span>© ${new Date().getFullYear()} ${SITE.name}</span>
          <span>Class times are shown in Sri Lanka time (Asia/Colombo).</span>
        </div>
      </div>`;
  }
}

renderChrome();

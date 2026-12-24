import { routes } from './routes.js';
import { routeTransition, TRANSITION_CONFIG } from './RouteTransition.js';

const header = document.querySelector('.site-header');
const navigation = document.querySelector('#primary-navigation');
const toggle = header.querySelector('.nav-toggle');
const wordmark = header.querySelector('.wordmark');
const page = document.querySelector('#page-content');
const homeContent = Array.from(page.childNodes);
const homeTitle = document.title;
const mobile = window.matchMedia('(max-width: 760px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const base = new URL(wordmark.href);
const routesByPath = new Map(routes.map(route => [route.path, route]));
const homeRoute = routesByPath.get('/');
const navLinks = Array.from(navigation.querySelectorAll('[data-route]'));
let currentRoute;

function resolveRoute(url) {
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const path = `/${url.pathname.slice(base.pathname.length)}`.replace(/\/+$/, '') || '/';
  return routesByPath.get(path);
}

function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  navigation.toggleAttribute('inert', mobile.matches && !open);
}

function menuIsOpen() {
  return toggle.getAttribute('aria-expanded') === 'true';
}

function renderRoute(route) {
  if (route === currentRoute) return false;
  currentRoute = route;
  if (route.path === '/') {
    page.replaceChildren(...homeContent);
    document.title = homeTitle;
  } else {
    const section = document.createElement('section');
    section.className = 'route-page';
    const heading = document.createElement('h1');
    heading.className = 'page-heading';
    heading.textContent = route.heading;
    section.append(heading);
    page.replaceChildren(section);
    document.title = `${route.heading} — Abhi`;
  }

  // A case study can use its parent destination for the active navigation state.
  const activePath = route.navPath ?? route.path;
  for (const link of navLinks) {
    const linkPath = resolveRoute(new URL(link.href))?.path;
    if (linkPath === activePath) {
      link.setAttribute('aria-current', linkPath === route.path ? 'page' : 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  }
  return true;
}

export function navigateWithTransition(destination) {
  const url = new URL(destination, base);
  const route = resolveRoute(url);
  if (!route) return false;

  return routeTransition.navigate(route.path, () => {
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
    const restoreFocus = menuIsOpen();
    const changed = renderRoute(route);
    window.scrollTo(0, 0);
    if (changed) page.focus({ preventScroll: true });
    else if (restoreFocus) toggle.focus();
    setMenu(false);
  }, {
    animate: TRANSITION_CONFIG.enabled && !reducedMotion.matches && !document.hidden && routeTransition.hasRenderer(),
    onError: () => {
      if (window.location.href === url.href) window.location.reload();
      else window.location.assign(url.href);
    }
  });
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[data-route]');
  if (!link || link.target || link.hasAttribute('download') || event.defaultPrevented ||
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const url = new URL(link.href);
  if (!resolveRoute(url)) return;
  event.preventDefault();
  navigateWithTransition(url);
});

window.addEventListener('popstate', () => {
  const route = resolveRoute(new URL(window.location.href)) ?? homeRoute;
  routeTransition.cancel(route.path);
  const changed = renderRoute(route);
  if (changed) page.focus({ preventScroll: true });
  else if (menuIsOpen()) toggle.focus();
  setMenu(false);
});

window.addEventListener('pagehide', () => routeTransition.cancel());
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) routeTransition.finish();
});

toggle.addEventListener('click', () => setMenu(!menuIsOpen()));
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menuIsOpen()) return;
  toggle.focus();
  setMenu(false);
});

mobile.addEventListener('change', () => {
  if (mobile.matches && navigation.contains(document.activeElement)) toggle.focus();
  else if (!mobile.matches && document.activeElement === toggle) wordmark.focus();
  setMenu(false);
});

function updateHeaderBackground() {
  header.classList.toggle('is-scrolled', window.scrollY > 12);
}

window.addEventListener('scroll', updateHeaderBackground, { passive: true });
setMenu(false);
updateHeaderBackground();
const initialRoute = resolveRoute(new URL(window.location.href)) ?? homeRoute;
if (initialRoute === homeRoute) currentRoute = initialRoute;
else renderRoute(initialRoute);
routeTransition.cancel(initialRoute.path);

if (import.meta.env?.DEV) {
  window.portfolioTransition = Object.freeze({
    getState: routeTransition.getState,
    config: TRANSITION_CONFIG
  });
  import('./ApproachPreview.js').then(({ installApproachPreview }) => {
    installApproachPreview({ isHome: () => currentRoute === homeRoute, reducedMotion });
  });
}

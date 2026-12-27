import { routes } from './routes.js';
import { isReturningHome, routeTransition, TRANSITION_CONFIG } from './RouteTransition.js';
import { sampleNavigationScene } from './SceneTransition.js';
import { installScrollNavigation } from './ScrollNavigation.js';

const shell = document.querySelector('.shell');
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
let presentation;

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

function buildRouteShell(route) {
  if (route === homeRoute) return { nodes: homeContent, title: homeTitle };
  const section = document.createElement('section');
  section.className = 'route-page';
  const heading = document.createElement('h1');
  heading.className = 'page-heading';
  heading.textContent = route.heading;
  section.append(heading);
  return { nodes: [section], title: `${route.heading} — Abhi` };
}

function renderRoute(route, prepared) {
  if (route === currentRoute) return false;
  prepared ??= buildRouteShell(route);
  page.replaceChildren(...prepared.nodes);
  document.title = prepared.title;
  currentRoute = route;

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

function showNavigationFrame(state) {
  if (!state.inProgress) {
    if (!presentation) return;
    const { opacity, transform, inert, focus, source, arrivalFocused } = presentation;
    presentation = undefined;
    shell.style.opacity = opacity;
    page.style.transform = transform;
    shell.toggleAttribute('inert', inert);
    if (document.hidden || inert) return;
    if (source !== currentRoute && !arrivalFocused) page.focus({ preventScroll: true });
    else if (source === currentRoute && shell.contains(focus)) focus.focus({ preventScroll: true });
    return;
  }

  presentation ??= {
    opacity: shell.style.opacity,
    transform: page.style.transform,
    inert: shell.hasAttribute('inert'),
    focus: document.activeElement,
    source: currentRoute,
    arrivalFocused: false
  };
  const opacity = state.controls.foregroundOpacity;
  const arriving = state.phase === 'arriving';
  const revealed = arriving && opacity > 0;
  shell.style.opacity = opacity;
  shell.toggleAttribute('inert', presentation.inert || !revealed);
  if (arriving) {
    page.style.transform = `translateY(${(1 - opacity) * TRANSITION_CONFIG.navigation.foregroundOffset}px)`;
  }
  if (revealed && !presentation.inert && !presentation.arrivalFocused) {
    presentation.arrivalFocused = true;
    page.focus({ preventScroll: true });
  }
}

export function navigateWithTransition(destination) {
  const url = new URL(destination, base);
  const route = resolveRoute(url);
  if (!route) return false;

  const fromHome = currentRoute === homeRoute;
  const returningHome = isReturningHome(currentRoute?.path, route.path);
  const routeDelta = routes.indexOf(route) - routes.indexOf(currentRoute);
  const accepted = routeTransition.navigate(route.path, prepared => {
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
    const restoreFocus = menuIsOpen();
    const changed = renderRoute(route, prepared);
    window.scrollTo(0, 0);
    if (!routeTransition.getState().inProgress) {
      if (changed) page.focus({ preventScroll: true });
      else if (restoreFocus) toggle.focus();
    }
    setMenu(false);
  }, {
    animate: TRANSITION_CONFIG.enabled && !reducedMotion.matches && !document.hidden && routeTransition.hasRenderer(),
    routeDistance: Math.abs(routeDelta),
    prepare: signal => route.load ? route.load({ signal }) : buildRouteShell(route),
    fallback: () => buildRouteShell(route),
    sample: (phase, eased, progress, duration) =>
      sampleNavigationScene(phase, eased, progress, fromHome, returningHome, routeDelta < 0, duration),
    onChange: showNavigationFrame,
    onError: () => {
      if (window.location.href === url.href) window.location.reload();
      else window.location.assign(url.href);
    }
  });
  if (accepted && !routeTransition.getState().inProgress) routeTransition.refreshRenderer();
  return accepted;
}

document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]');
  if (!link || (link.target && link.target.toLowerCase() !== '_self') || link.hasAttribute('download') ||
      link.classList.contains('resume-link') || event.defaultPrevented ||
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const url = new URL(link.href);
  const route = resolveRoute(url);
  if (!route || (route === currentRoute && (url.hash || link.getAttribute('href').startsWith('#')))) return;
  event.preventDefault();
  navigateWithTransition(url);
});

window.addEventListener('popstate', () => {
  const route = resolveRoute(new URL(window.location.href)) ?? homeRoute;
  routeTransition.cancel(route.path);
  const changed = renderRoute(route);
  if (changed) routeTransition.refreshRenderer();
  if (changed) page.focus({ preventScroll: true });
  else if (menuIsOpen()) toggle.focus();
  setMenu(false);
});

window.addEventListener('pagehide', () => routeTransition.cancel());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !routeTransition.getState().preview) routeTransition.finish();
});
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) routeTransition.finish();
});

toggle.addEventListener('click', () => setMenu(!menuIsOpen()));
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const transition = routeTransition.getState();
  if (transition.inProgress && !transition.preview) {
    event.preventDefault();
    routeTransition.finish();
    return;
  }
  if (!menuIsOpen()) return;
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

installScrollNavigation({
  isBlocked: () => menuIsOpen() || routeTransition.getState().inProgress,
  step(direction) {
    const neighbor = routes[routes.indexOf(currentRoute) + direction];
    return neighbor ? navigateWithTransition(neighbor.path.slice(1)) : false;
  }
});

if (import.meta.env?.DEV) {
  window.portfolioTransition = Object.freeze({
    getState: routeTransition.getState,
    config: TRANSITION_CONFIG
  });
  import('./ApproachPreview.js').then(({ installApproachPreview }) => {
    installApproachPreview({ reducedMotion });
  });
}

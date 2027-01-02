import { pageRoutes, projectRoutes, routes } from './routes.js';
import { createProjectDetail } from './ProjectDetail.js';
import { createContactPage } from './ContactPage.js';
import { createAboutPage } from './AboutPage.js';
import { SITE_CONTENT } from './SiteContent.js';
import { isReturningHome, routeTransition, TRANSITION_CONFIG } from './RouteTransition.js';
import { sampleNavigationScene } from './SceneTransition.js';
import { installScrollNavigation } from './ScrollNavigation.js';
import { isNebulaToProjects, isProjectsToNebula, PROJECT_FLIGHT } from './ProjectFlight.js';
import { introController } from './IntroController.js';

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
const routesByPath = new Map(pageRoutes.map(route => [route.path, route]));
const homeRoute = routesByPath.get('/');
const projectsRoute = routesByPath.get('/projects');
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
  if (route.path === '/about') return { nodes: [createAboutPage()], title: `${route.heading} — ${SITE_CONTENT.identity.shortName}` };
  if (route.path === '/contact') return { nodes: [createContactPage()], title: `${route.heading} — ${SITE_CONTENT.identity.shortName}` };
  if (route.project) return { nodes: [createProjectDetail(route.project, base)], title: `${route.heading} — ${SITE_CONTENT.identity.shortName}` };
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
  for (const video of page.querySelectorAll('video')) {
    if (!video.paused) video.pause();
  }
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

function openProjectPage(route, url) {
  if (url.href !== window.location.href) window.history.pushState(null, '', url);
  routeTransition.cancel(route.path);
  renderRoute(route);
  window.scrollTo(0, 0);
  page.focus({ preventScroll: true });
  setMenu(false);
  routeTransition.refreshRenderer();
}

export function completeProjectArrival(id) {
  const route = projectRoutes.find(item => item.project.id === id);
  if (!route) return;
  // Commit after the current arrival frame has finished drawing.
  queueMicrotask(() => {
    if (currentRoute === projectsRoute && !routeTransition.getState().inProgress) {
      openProjectPage(route, new URL(route.path.slice(1), base));
    }
  });
}

function showNavigationFrame(state) {
  if (!state.inProgress) {
    if (!presentation) return;
    const { opacity, transform, inert, focus, source, arrivalFocused } = presentation;
    presentation = undefined;
    shell.style.opacity = opacity;
    shell.style.willChange = '';
    page.style.transform = transform;
    page.style.willChange = '';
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
    arrivalFocused: false,
    lastOpacity: '',
    lastTransform: ''
  };
  const opacity = state.controls.foregroundOpacity;
  const opacityStr = String(opacity);
  const arriving = state.phase === 'arriving';
  const revealed = arriving && opacity > 0;
  shell.style.willChange = 'opacity';
  page.style.willChange = 'transform';
  if (opacityStr !== presentation.lastOpacity) {
    presentation.lastOpacity = opacityStr;
    shell.style.opacity = opacityStr;
  }
  shell.toggleAttribute('inert', presentation.inert || !revealed);
  if (arriving) {
    const transformStr = `translate3d(0, ${((1 - opacity) * TRANSITION_CONFIG.navigation.foregroundOffset).toFixed(2)}px, 0)`;
    if (transformStr !== presentation.lastTransform) {
      presentation.lastTransform = transformStr;
      page.style.transform = transformStr;
    }
  }
  if (revealed && !presentation.inert && !presentation.arrivalFocused) {
    presentation.arrivalFocused = true;
    page.focus({ preventScroll: true });
  }
}

export function navigateWithTransition(destination) {
  if (introController.isActive()) introController.skip({ immediate: true });
  const url = new URL(destination, base);
  const route = resolveRoute(url);
  if (!route) return false;
  if (currentRoute?.project && route === projectsRoute && !routeTransition.getState().inProgress) {
    openProjectPage(route, url);
    return true;
  }

  const fromHome = currentRoute === homeRoute;
  const returningHome = isReturningHome(currentRoute?.path, route.path);
  const order = item => routes.indexOf(item?.navPath ? routesByPath.get(item.navPath) : item);
  const routeDelta = order(route) - order(currentRoute);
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
    departureDuration: isNebulaToProjects(currentRoute?.path, route.path)
      ? PROJECT_FLIGHT.nebulaDepartureMs
      : (isProjectsToNebula(currentRoute?.path, route.path) || currentRoute?.project)
        ? PROJECT_FLIGHT.galaxyDepartureMs
        : undefined,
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
  if (menuIsOpen() && !header.contains(event.target)) {
    setMenu(false);
  }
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
  if (currentRoute?.project && !menuIsOpen()) {
    event.preventDefault();
    navigateWithTransition('projects');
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

function hasSelectedExperience() {
  if (shell.classList.contains('is-experience-focused')) return true;
  const focusPhase = shell.querySelector('.constellation-targets')?.dataset.focus;
  return Boolean(focusPhase && focusPhase !== 'overview');
}

installScrollNavigation({
  isEnabled: () => !currentRoute?.project && !hasSelectedExperience(),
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

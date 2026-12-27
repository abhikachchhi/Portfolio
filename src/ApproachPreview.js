import { routeTransition } from './RouteTransition.js';
import { recoverFrom, sampleFlightPreview } from './SceneTransition.js';

export function installApproachPreview({ reducedMotion }) {
  const shell = document.querySelector('.shell');
  const canvas = document.querySelector('.galaxy-canvas');
  const events = new AbortController();
  const listenerOptions = { signal: events.signal };
  let foreground;

  function showFrame(state) {
    if (state.preview) {
      if (!foreground) {
        foreground = { opacity: shell.style.opacity, inert: shell.hasAttribute('inert'), focus: document.activeElement };
        shell.setAttribute('inert', '');
      }
      shell.style.opacity = state.controls.foregroundOpacity;
    } else if (foreground) {
      const { opacity, inert, focus } = foreground;
      foreground = undefined;
      shell.style.opacity = opacity;
      shell.toggleAttribute('inert', inert);
      if (!document.hidden && shell.contains(focus)) focus.focus({ preventScroll: true });
    }
  }

  function reset() {
    if (routeTransition.getState().preview) routeTransition.cancel();
  }

  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat) return;
    if (event.key === 'Escape' && routeTransition.getState().preview) {
      event.preventDefault();
      routeTransition.recoverPreview(recoverFrom);
      return;
    }
    if (event.code !== 'KeyG' || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ||
        reducedMotion.matches || document.hidden) return;

    const fromHome = routeTransition.getState().currentRoute === '/';
    if (routeTransition.preview((phase, eased, progress) => sampleFlightPreview(phase, eased, progress, fromHome), showFrame)) {
      event.preventDefault();
    }
  }, listenerOptions);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset();
  }, listenerOptions);
  canvas?.addEventListener('webglcontextlost', reset, listenerOptions);
  import.meta.hot?.dispose(() => {
    events.abort();
    reset();
  });
}

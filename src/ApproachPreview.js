import { routeTransition, TRANSITION_CONFIG } from './RouteTransition.js';
import { recoverFrom, sampleApproachPreview, sampleHyperspeedPreview } from './SceneTransition.js';

const { durations, lightTunnel } = TRANSITION_CONFIG;

export function installApproachPreview({ isHome, reducedMotion }) {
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
    const coverage = { KeyJ: 360, KeyK: 180, KeyF: 0 }[event.code];
    const hyperspeed = coverage !== undefined;
    const productionPace = event.code === 'KeyH';
    if ((!hyperspeed && !productionPace && event.code !== 'KeyG') || !event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ||
        (!hyperspeed && !isHome()) || reducedMotion.matches || document.hidden) return;

    const previewDuration = productionPace ? durations.travelling : lightTunnel.previewDuration;
    const sample = (phase, progress, eased) => hyperspeed
      ? sampleHyperspeedPreview(phase, progress, eased, coverage)
      : sampleApproachPreview(phase, progress, eased, previewDuration);
    if (routeTransition.preview(sample, showFrame, { productionPace, hyperspeed })) event.preventDefault();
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

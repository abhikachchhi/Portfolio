const WHEEL_THRESHOLD = 48; // CSS pixels
const WHEEL_PAUSE = 200; // Milliseconds of silence between gestures
const SWIPE_THRESHOLD = 58; // CSS pixels

function canScroll(element, direction) {
  if (!element) return false;
  const remaining = element.scrollHeight - element.clientHeight;
  return remaining > 1 && (direction > 0 ? element.scrollTop < remaining - 1 : element.scrollTop > 1);
}

function canScrollWithin(target, direction) {
  const root = document.scrollingElement;
  for (let element = target; element instanceof Element && element !== root; element = element.parentElement) {
    if (canScroll(element, direction) && /^(auto|scroll|overlay)$/.test(getComputedStyle(element).overflowY)) return true;
  }
  return canScroll(root, direction);
}

const usesNativeGesture = target => target.closest?.('input, textarea, select, [contenteditable], [data-native-scroll]');

export function installScrollNavigation({ isEnabled = () => true, isBlocked, step }) {
  let lastWheel = -Infinity;
  let wheelDistance = 0;
  let swipe;

  window.addEventListener('wheel', event => {
    if (!isEnabled() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) || usesNativeGesture(event.target)) return;

    if (event.timeStamp - lastWheel > WHEEL_PAUSE) {
      wheelDistance = 0;
    }
    lastWheel = event.timeStamp;

    const direction = Math.sign(event.deltaY);
    if (canScrollWithin(event.target, direction)) {
      wheelDistance = 0;
      return;
    }
    if (isBlocked()) {
      // Discard deltas during travel. Only fresh input after arrival can start the next step.
      wheelDistance = 0;
      event.preventDefault();
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    if (Math.sign(wheelDistance) !== direction) wheelDistance = 0;
    wheelDistance += event.deltaY * unit;
    if (Math.abs(wheelDistance) >= WHEEL_THRESHOLD) {
      wheelDistance = 0;
      if (step(direction)) event.preventDefault();
    }
  }, { passive: false });

  window.addEventListener('touchstart', event => {
    swipe = undefined;
    if (!isEnabled() || event.touches.length !== 1 || isBlocked() || usesNativeGesture(event.target)) return;
    const [touch] = event.touches;
    swipe = {
      x: touch.clientX,
      y: touch.clientY,
      canScrollDown: canScrollWithin(event.target, 1),
      canScrollUp: canScrollWithin(event.target, -1)
    };
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (!isEnabled() || !swipe || event.touches.length !== 1 || !event.cancelable) return;
    const [touch] = event.touches;
    const y = swipe.y - touch.clientY;
    const x = swipe.x - touch.clientX;
    if (Math.abs(y) < 6 || Math.abs(y) <= Math.abs(x)) return;
    if (y > 0 ? !swipe.canScrollDown : !swipe.canScrollUp) event.preventDefault();
  }, { passive: false });

  window.addEventListener('touchcancel', () => { swipe = undefined; }, { passive: true });

  window.addEventListener('touchend', event => {
    const start = swipe;
    swipe = undefined;
    if (!isEnabled() || !start || event.defaultPrevented || event.touches.length || isBlocked()) return;
    const [touch] = event.changedTouches;
    const y = start.y - touch.clientY;
    const x = start.x - touch.clientX;
    if (Math.abs(y) < SWIPE_THRESHOLD || Math.abs(y) <= Math.abs(x)) return;
    if (y > 0 ? start.canScrollDown : start.canScrollUp) return;
    step(Math.sign(y));
  }, { passive: true });
}

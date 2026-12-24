const resumeLink = document.querySelector('[data-resume-url]');
const resumeUrl = resumeLink?.dataset.resumeUrl.trim();

if (resumeUrl) {
  resumeLink.href = resumeUrl;
  resumeLink.removeAttribute('aria-disabled');
  resumeLink.removeAttribute('role');
  resumeLink.classList.add('target-link');
}

const locationLabel = document.querySelector('.home-location');
const readout = locationLabel.querySelector('.home-location-readout');
const coordinates = locationLabel.dataset.coordinates;
const placeName = locationLabel.querySelector('.home-location-name').textContent.padStart(coordinates.length);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const coordinateHold = 350;
const decodeDuration = 520;
let decodeFrame = 0;

function showPlaceName() {
  cancelAnimationFrame(decodeFrame);
  decodeFrame = 0;
  locationLabel.classList.remove('is-decoding');
  readout.textContent = '';
}

function showCoordinates() {
  locationLabel.classList.add('is-decoding');
  readout.textContent = coordinates;
}

function replayLocation() {
  if (reducedMotion.matches) return;
  cancelAnimationFrame(decodeFrame);
  showCoordinates();
  const startedAt = performance.now();

  function decode(now) {
    const progress = (now - startedAt - coordinateHold) / decodeDuration;
    if (progress >= 1) {
      showPlaceName();
      return;
    }
    const revealed = Math.max(0, Math.floor(progress * placeName.length));
    readout.textContent = placeName.slice(0, revealed) + coordinates.slice(revealed);
    decodeFrame = requestAnimationFrame(decode);
  }

  decodeFrame = requestAnimationFrame(decode);
}

if (!reducedMotion.matches) showCoordinates();
if ('IntersectionObserver' in window) {
  const locationVisibility = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) replayLocation();
    else showPlaceName();
  });
  locationVisibility.observe(locationLabel);
} else {
  replayLocation();
}

locationLabel.addEventListener('pointerenter', event => {
  if (event.pointerType !== 'touch') replayLocation();
});
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) showPlaceName();
});

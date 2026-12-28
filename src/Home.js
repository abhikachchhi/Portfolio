import { SITE_CONTENT } from './SiteContent.js';

const roleEl = document.querySelector('.home-role');
if (roleEl) roleEl.textContent = SITE_CONTENT.home.roleLabel;

const heroHeading = document.querySelector('.home .hero-heading');
if (heroHeading) {
  const period = document.createElement('span');
  period.textContent = '.';
  heroHeading.replaceChildren(document.createTextNode(SITE_CONTENT.home.heading), period);
}

const bioEl = document.querySelector('.home-bio');
if (bioEl) bioEl.textContent = SITE_CONTENT.home.intro;

const primaryCta = document.querySelector('.home-actions .button--primary');
if (primaryCta) primaryCta.textContent = SITE_CONTENT.home.primaryCta.label;

const resumeLink = document.querySelector('[data-resume-url]');
if (resumeLink) resumeLink.textContent = SITE_CONTENT.home.secondaryCta.label;
const resumeUrl = (SITE_CONTENT.links.resumeUrl || resumeLink?.dataset.resumeUrl || '').trim();

if (resumeLink && resumeUrl) {
  resumeLink.href = resumeUrl;
  resumeLink.removeAttribute('aria-disabled');
  resumeLink.removeAttribute('role');
  resumeLink.classList.add('target-link');
}

const socialByLabel = {
  GitHub: SITE_CONTENT.links.github.href,
  Email: SITE_CONTENT.links.email.href,
  LinkedIn: SITE_CONTENT.links.linkedin.href
};
for (const link of document.querySelectorAll('.profile-links a[aria-label]')) {
  const href = socialByLabel[link.getAttribute('aria-label')];
  if (href) link.href = href;
}

const locationLabel = document.querySelector('.home-location');
const locationNameEl = locationLabel.querySelector('.home-location-name');
if (SITE_CONTENT.identity.coordinates) {
  locationLabel.dataset.coordinates = SITE_CONTENT.identity.coordinates;
}
if (SITE_CONTENT.identity.locationUpper) {
  locationNameEl.textContent = SITE_CONTENT.identity.locationUpper;
}
const readout = locationLabel.querySelector('.home-location-readout');
const coordinates = locationLabel.dataset.coordinates;
const placeName = locationNameEl.textContent.padStart(coordinates.length);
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

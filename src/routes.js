const defaultEnvironment = Object.freeze({ blackHole: false });
const homeEnvironment = Object.freeze({ blackHole: true });
const aboutEnvironment = Object.freeze({
  blackHole: false,
  nebula: Object.freeze({
    imageUrl: 'media/Nebula.webp',
    fallbackUrl: 'media/Nebula.jpeg',
    opacity: 0.45,
    brightness: 1,
    scale: 0.4,
    positionX: 0.55,
    positionY: 0.4,
    sourcePositionX: 0.65,
    sourcePositionY: 0.54,
    mobilePositionX: 0.62,
    mobileScale: 1.22,
    parallaxIntensity: 0.15,
    edgeFade: 0.18,
    starBrightness: 0.62,
    starOcclusion: 0.96,
    arrivalFade: 280,
    departureFade: 120
  })
});

export const routes = [
  { path: '/', heading: 'Home', environment: homeEnvironment },
  { path: '/about', heading: 'About', environment: aboutEnvironment },
  { path: '/projects', heading: 'Projects' },
  { path: '/experience', heading: 'Experience' },
  { path: '/contact', heading: 'Contact' }
];

const environments = new Map(routes.map(route => [route.path, route.environment ?? defaultEnvironment]));

export function environmentForRoute(path) {
  return environments.get(path) ?? defaultEnvironment;
}

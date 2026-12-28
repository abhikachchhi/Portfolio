const defaultEnvironment = Object.freeze({ blackHole: false });
const homeEnvironment = Object.freeze({ blackHole: true });
export const routes = [
  { path: '/', heading: 'Home', environment: homeEnvironment },
  { path: '/about', heading: 'About', environment: Object.freeze({ blackHole: false, nebula: true }) },
  { path: '/projects', heading: 'Projects', environment: Object.freeze({ blackHole: false, projectGalaxies: true }) },
  { path: '/experience', heading: 'Experience' },
  { path: '/contact', heading: 'Contact' }
];

const environments = new Map(routes.map(route => [route.path, route.environment ?? defaultEnvironment]));

export function environmentForRoute(path) {
  return environments.get(path) ?? defaultEnvironment;
}

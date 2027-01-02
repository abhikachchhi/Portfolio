/**
 * Centralized project catalog backing both the Projects galaxy overview and
 * each minimal project detail route.
 *
 * Each entry's `id` and `slug` stay paired with its galaxy environment in
 * ProjectGalaxiesConfig.js (`milky-way`, `andromeda`, `antennae`).
 * Leave `repositoryUrl` or `demoUrl` empty to omit the corresponding link.
 */
export const PROJECTS = [
  {
    id: 'milky-way',
    slug: 'milky-way',
    name: 'Orion',
    category: 'Senior Systems Development Capstone',
    coordinates: "17h 45m -29° 00'",
    description: 'A research ethics review system designed to streamline application management, reviewer assignments and administrative workflows at the University of Winnipeg.',
    technologies: ['Next.js', 'Supabase', 'PostgreSQL', 'RBAC'],
    repositoryUrl: 'https://github.com/4901orion/ProjectOrionApp',
    demoUrl: ''
  },
  {
    id: 'andromeda',
    slug: 'andromeda',
    name: 'Personal Portfolio',
    category: 'Personal Project',
    coordinates: "00h 42m +41° 16'",
    description: 'An immersive space-themed portfolio featuring interactive celestial environments, real-time graphics and cinematic navigation.',
    technologies: ['JavaScript', 'WebGL', 'GLSL'],
    repositoryUrl: '',
    demoUrl: ''
  },
  {
    id: 'antennae',
    slug: 'antennae',
    name: 'Ransomware Resilience Simulator',
    category: 'Cybersecurity Capstone (ACS-4921)',
    coordinates: "12h 01m -18° 52'",
    description: 'A controlled educational simulator demonstrating ransomware detection, containment and recovery through layered security controls, without using real malware.',
    technologies: ['Node.js', 'Express.js', 'RBAC', 'Anomaly Detection', 'Honeypots', 'Backup and Recovery'],
    repositoryUrl: '',
    demoUrl: ''
  }
].map(project => ({
  ...project,
  name: project.title ?? project.name ?? project.slug,
  route: `/projects/${project.slug}`
}));

export const projectById = new Map(PROJECTS.map(project => [project.id, project]));

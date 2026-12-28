import { MILKY_WAY_PRESET } from './project-galaxies/milkyway/galaxies/presets/milkyWay.js';
import { ANDROMEDA_PRESET } from './project-galaxies/andromeda-galaxy/galaxies/presets/andromeda.js';
import { ANTENNAE_META } from './project-galaxies/antennae-galaxies/galaxies/presets/antennae.js';

const galaxyStack = ['JavaScript', 'Three.js', 'GLSL'];

// Add case-study copy, links and media here. Optional fields are omitted from the page when empty.
export const PROJECTS = [
  { id: 'milky-way', slug: 'milky-way', name: MILKY_WAY_PRESET.name, technologies: [...galaxyStack] },
  { id: 'andromeda', slug: 'andromeda', name: ANDROMEDA_PRESET.name, technologies: [...galaxyStack] },
  { id: 'antennae', slug: 'antennae', name: ANTENNAE_META.name, technologies: [...galaxyStack] }
].map(project => ({
  ...project,
  name: project.title ?? project.name ?? project.slug,
  route: `/projects/${project.slug}`
}));

export const projectById = new Map(PROJECTS.map(project => [project.id, project]));

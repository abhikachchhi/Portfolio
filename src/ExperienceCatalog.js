/**
 * Centralized Experience catalog linking each milestone to its constellation star.
 * Edit text, dates, roles, locations, skills, or star positions here.
 * Optional fields left empty are omitted automatically from the interface.
 */
export const EXPERIENCES = [
  {
    id: 'exp-1',
    experienceId: 'experience-1',
    organization: 'Home Network Installation',
    role: '',
    dateRange: 'July 6–23, 2025',
    startDate: '',
    endDate: '',
    employmentType: 'Independent Project',
    location: 'Calgary, Canada',
    description: 'Installed and configured a residential network, including Ethernet cabling, network switches, Wi-Fi segmentation and access controls.',
    skills: ['Networking', 'Ethernet', 'Network Configuration'],
    connectedTo: ['exp-2'],
    star: {
      position: { x: 0.24, y: 0.66, z: -0.18 },
      size: 0.96,
      coreBrightness: 0.95,
      glowIntensity: 0.82,
      color: '#B6A6E0',
      flareIntensity: 0.72,
      twinkleSpeed: 0.85,
      twinklePhase: 0.4
    }
  },
  {
    id: 'exp-2',
    experienceId: 'experience-2',
    organization: 'NearID',
    role: 'Security Analyst',
    dateRange: '',
    startDate: 'April 2026',
    endDate: 'Present',
    employmentType: '',
    location: '',
    description: 'Collaborating on website security assessments and product code reviews for an independent technology initiative.',
    skills: ['Application Security', 'Code Review', 'Tailscale'],
    connectedTo: ['exp-1', 'exp-3'],
    star: {
      position: { x: 0.56, y: 0.34, z: 0.22 },
      size: 1.18,
      coreBrightness: 1.12,
      glowIntensity: 1.05,
      color: '#C7B8EE',
      flareIntensity: 1.0,
      twinkleSpeed: 0.68,
      twinklePhase: 2.1
    }
  },
  {
    id: 'exp-3',
    experienceId: 'experience-3',
    organization: 'Orion — University of Winnipeg',
    role: 'Technical Lead',
    dateRange: '',
    startDate: '',
    endDate: '',
    employmentType: 'Senior Systems Development Project',
    location: '',
    description: 'Contributing to the development of a research ethics review system, with a focus on backend architecture, access control and security.',
    skills: ['Backend Development', 'System Architecture', 'Threat Modelling', 'RBAC'],
    connectedTo: ['exp-2'],
    star: {
      position: { x: 0.81, y: 0.60, z: -0.06 },
      size: 1.04,
      coreBrightness: 1.02,
      glowIntensity: 0.90,
      color: '#B6A6E0',
      flareIntensity: 0.84,
      twinkleSpeed: 0.76,
      twinklePhase: 4.3
    }
  }
];

export function formatExperienceDateRange(experience) {
  const explicit = experience?.dateRange?.trim() ?? '';
  if (explicit) return explicit;
  const start = experience?.startDate?.trim() ?? '';
  const end = experience?.endDate?.trim() ?? '';
  if (start && end) return `${start} – ${end}`;
  return start || end || '';
}

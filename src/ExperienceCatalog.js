/**
 * Centralized Experience catalog linking each professional milestone to its
 * constellation star. Replace the placeholder strings below with your real
 * experience details — no history, dates, or qualifications are fabricated.
 *
 * To add another milestone:
 *   1. Append a new entry with a unique `id` and `experienceId`.
 *   2. Set `star.position` ({ x, y, z } normalized in [0..1, 0..1, -1..1]).
 *   3. Link neighboring star IDs in `connectedTo`.
 */
export const EXPERIENCES = [
  {
    id: 'exp-1',
    experienceId: 'experience-1',
    organization: 'Experience 01',
    role: 'Role Title',
    startDate: 'Start',
    endDate: 'End',
    employmentType: '',
    location: '',
    description: '',
    responsibilities: [],
    contributions: [],
    achievements: [],
    skills: [],
    links: [],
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
    organization: 'Experience 02',
    role: 'Role Title',
    startDate: 'Start',
    endDate: 'End',
    employmentType: '',
    location: '',
    description: '',
    responsibilities: [],
    contributions: [],
    achievements: [],
    skills: [],
    links: [],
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
    organization: 'Experience 03',
    role: 'Role Title',
    startDate: 'Start',
    endDate: 'End',
    employmentType: '',
    location: '',
    description: '',
    responsibilities: [],
    contributions: [],
    achievements: [],
    skills: [],
    links: [],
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
  const start = experience?.startDate?.trim() ?? '';
  const end = experience?.endDate?.trim() ?? '';
  if (start && end) return `${start} — ${end}`;
  return start || end || '';
}

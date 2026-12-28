import { SITE_CONTENT } from './SiteContent.js';
import { projectById } from './ProjectCatalog.js';
import './AboutPage.css';

function createElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function resolveRouteHref(route, base) {
  if (!route) return '';
  if (/^https?:\/\//.test(route)) return route;
  const normalized = route.replace(/^\/+/, '');
  return base ? new URL(normalized, base).href : `/${normalized}`;
}

export function createAboutPage(base) {
  const content = SITE_CONTENT.about;
  const section = createElement('section', 'route-page about-page');
  section.setAttribute('aria-labelledby', 'about-heading');

  const column = createElement('div', 'about-column');

  // 1. Introduction
  const introBlock = createElement('div', 'about-intro');
  const heading = createElement('h1', 'page-heading about-heading', content.heading);
  heading.id = 'about-heading';
  introBlock.append(heading);

  const introBody = createElement('div', 'about-prose');
  for (const paragraph of content.introduction) {
    if (!paragraph?.trim()) continue;
    introBody.append(createElement('p', '', paragraph));
  }
  introBlock.append(introBody);
  column.append(introBlock);

  // 2. Technical Interests
  const techItems = content.technicalInterests.items.filter(item => item.title?.trim() || item.description?.trim());
  if (techItems.length) {
    const techSection = createElement('section', 'about-section');
    techSection.setAttribute('aria-labelledby', 'about-interests-heading');

    const techLabel = createElement('h2', 'technical-label about-label', content.technicalInterests.label);
    techLabel.id = 'about-interests-heading';
    techSection.append(techLabel);

    const list = createElement('dl', 'about-interests');
    for (const item of techItems) {
      const entry = createElement('div', 'about-interest');
      entry.append(
        createElement('dt', 'about-interest__title', item.title),
        createElement('dd', 'about-interest__desc text-muted', item.description)
      );
      list.append(entry);
    }
    techSection.append(list);
    column.append(techSection);
  }

  // 3. Education
  const edu = content.education;
  if (edu.institution?.trim()) {
    const eduSection = createElement('section', 'about-section');
    eduSection.setAttribute('aria-labelledby', 'about-education-heading');

    const eduLabel = createElement('h2', 'technical-label about-label', edu.label);
    eduLabel.id = 'about-education-heading';
    eduSection.append(eduLabel);

    const eduBlock = createElement('div', 'about-education');
    eduBlock.append(createElement('h3', 'subheading about-education__school', edu.institution));

    const metaParts = [edu.degree, edu.major, edu.status, edu.location]
      .map(part => part?.trim())
      .filter(Boolean);
    if (metaParts.length) {
      eduBlock.append(createElement('p', 'technical-label about-education__meta text-muted', metaParts.join(' · ')));
    }

    const capstone = edu.capstone;
    if (capstone?.name?.trim()) {
      const capstoneLine = createElement('p', 'about-education__capstone text-muted');
      const matchedProject = capstone.projectId ? projectById.get(capstone.projectId) : null;
      const capstoneRoute = matchedProject?.route || capstone.route?.trim();

      if (capstoneRoute) {
        const link = createElement('a', 'text-link about-capstone-link', capstone.name);
        link.href = resolveRouteHref(capstoneRoute, base);
        link.setAttribute('data-route', '');
        capstoneLine.append(link);
      } else {
        capstoneLine.append(createElement('span', 'about-capstone-name', capstone.name));
      }

      if (capstone.summary?.trim()) {
        capstoneLine.append(document.createTextNode(` — ${capstone.summary}`));
      }
      eduBlock.append(capstoneLine);
    }

    eduSection.append(eduBlock);
    column.append(eduSection);
  }

  // 4. Personal Interests ("Beyond the screen")
  const personal = content.personalInterests;
  const personalParagraphs = (personal.paragraphs ?? []).filter(p => p?.trim());
  const validPhotos = (personal.photos ?? []).filter(photo => photo?.src?.trim());
  if (personalParagraphs.length || validPhotos.length) {
    const personalSection = createElement('section', 'about-section about-personal');
    personalSection.setAttribute('aria-labelledby', 'about-personal-heading');

    const personalHeading = createElement('h2', 'section-heading about-personal__heading', personal.heading);
    personalHeading.id = 'about-personal-heading';
    personalSection.append(personalHeading);

    const prose = createElement('div', 'about-prose');
    for (const paragraph of personalParagraphs) {
      prose.append(createElement('p', '', paragraph));
    }
    personalSection.append(prose);

    if (validPhotos.length) {
      const gallery = createElement('div', 'about-photos');
      for (const photo of validPhotos) {
        const figure = createElement('figure', 'about-photo');
        const img = document.createElement('img');
        img.src = photo.src;
        img.alt = photo.alt ?? '';
        img.loading = 'lazy';
        img.decoding = 'async';
        figure.append(img);
        if (photo.caption?.trim()) {
          figure.append(createElement('figcaption', 'technical-label text-muted', photo.caption));
        }
        gallery.append(figure);
      }
      personalSection.append(gallery);
    }

    column.append(personalSection);
  }

  section.append(column);
  return section;
}

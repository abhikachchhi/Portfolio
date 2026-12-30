import { SITE_CONTENT } from './SiteContent.js';
import './AboutPage.css';

const interestIcons = {
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3"/>',
  music: '<path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17" rx="3" ry="2"/><ellipse cx="17" cy="15" rx="3" ry="2"/>',
  guitar: '<path d="m14 8 5-5 2 2-5 5c1 2 1 4-1 5-1 1-2 0-3 2-1 3-4 5-7 2s-1-6 2-7c2-1 1-2 2-3 1-2 3-2 5-1Z"/><path d="m7 16 1 1m2-4 1 1"/>'
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function detailSection(label) {
  const group = element('section', 'about-detail');
  group.append(element('h2', 'technical-label about-label', label));
  return group;
}

export function createAboutPage() {
  const { heading, introduction, education, technicalInterests, personalInterests } = SITE_CONTENT.about;
  const section = element('section', 'route-page about-page');
  section.setAttribute('aria-labelledby', 'about-heading');

  const title = element('h1', 'page-heading', heading);
  title.id = 'about-heading';

  const details = element('div', 'about-details');
  const school = detailSection(education.label);
  school.append(
    element('p', '', education.institution),
    element('p', 'text-muted', education.status)
  );

  const technical = detailSection(technicalInterests.label);
  const technicalList = element('ul', 'about-list about-list--technical');
  for (const topic of technicalInterests.items) technicalList.append(element('li', '', topic));
  technical.append(technicalList);

  const personal = detailSection(personalInterests.label);
  const personalList = element('ul', 'about-list about-list--personal');
  for (const interest of personalInterests.items) {
    const item = element('li');
    const icon = interestIcons[interest.icon];
    if (icon) {
      const decoration = element('span', 'about-interest-icon');
      decoration.setAttribute('aria-hidden', 'true');
      decoration.innerHTML = `<svg viewBox="0 0 24 24" focusable="false">${icon}</svg>`;
      item.append(decoration);
    }
    item.append(document.createTextNode(interest.title));
    personalList.append(item);
  }
  personal.append(personalList);

  details.append(technical, school, personal);
  section.append(title, element('p', 'about-bio', introduction), details);
  return section;
}

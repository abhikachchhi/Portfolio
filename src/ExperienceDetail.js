import { CONSTELLATION_FOCUS } from './ConstellationConfig.js';
import { formatExperienceDateRange } from './ExperienceCatalog.js';
import './ExperienceDetail.css';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function nonEmptyStrings(value) {
  const items = Array.isArray(value) ? value : [];
  return items.filter(item => typeof item === 'string' && item.trim());
}

export function createExperienceDetail(host, experiences, { onBack, onSelect } = {}) {
  const article = element('article', 'experience-detail');
  article.hidden = true;
  article.style.setProperty('--experience-reveal-duration', `${CONSTELLATION_FOCUS.contentRevealMs}ms`);
  article.style.setProperty('--experience-reveal-shift', `${CONSTELLATION_FOCUS.contentShiftPx}px`);

  const backButton = element('button', 'text-link experience-detail__back', 'Back to Constellation');
  backButton.type = 'button';
  backButton.addEventListener('click', () => onBack?.());

  const content = element('div', 'experience-detail__content');
  const pager = element('nav', 'experience-detail__pager');
  pager.setAttribute('aria-label', 'Experience navigation');

  article.append(backButton, content, pager);
  host.insertBefore(article, host.querySelector(':scope > .site-footer'));

  let currentId = null;

  function renderExperience(exp) {
    const index = experiences.findIndex(item => item.id === exp.id);
    content.replaceChildren();
    article.setAttribute('aria-labelledby', `experience-detail-title-${exp.id}`);

    const metaParts = [
      formatExperienceDateRange(exp),
      exp.employmentType?.trim(),
      exp.location?.trim()
    ].filter(Boolean);
    if (metaParts.length) {
      content.append(element('p', 'technical-label experience-detail__meta', metaParts.join(' · ')));
    }

    const heading = element('h1', 'page-heading experience-detail__org', exp.organization);
    heading.id = `experience-detail-title-${exp.id}`;
    content.append(heading);

    if (exp.role?.trim()) {
      content.append(element('p', 'subheading experience-detail__role', exp.role));
    }

    if (exp.description?.trim()) {
      content.append(element('p', 'experience-detail__description', exp.description));
    }

    const skills = nonEmptyStrings(exp.skills);
    if (skills.length) {
      const list = element('ul', 'experience-detail__skills');
      list.setAttribute('aria-label', 'Skills');
      for (const skill of skills) list.append(element('li', 'technical-label', skill));
      content.append(list);
    }

    pager.replaceChildren();
    if (experiences.length > 1) {
      const prevExp = index > 0 ? experiences[index - 1] : null;
      const nextExp = index >= 0 && index < experiences.length - 1 ? experiences[index + 1] : null;

      if (prevExp) {
        const prevBtn = element('button', 'experience-detail__nav-btn target-link');
        prevBtn.type = 'button';
        prevBtn.setAttribute('aria-label', `Previous experience: ${prevExp.organization}`);
        prevBtn.append(
          element('span', 'technical-label experience-detail__nav-dir', '← Previous'),
          element('span', 'experience-detail__nav-name', prevExp.organization)
        );
        prevBtn.addEventListener('click', () => onSelect?.(prevExp.id));
        pager.append(prevBtn);
      } else {
        pager.append(element('span', 'experience-detail__nav-spacer'));
      }

      if (nextExp) {
        const nextBtn = element('button', 'experience-detail__nav-btn experience-detail__nav-btn--next target-link');
        nextBtn.type = 'button';
        nextBtn.setAttribute('aria-label', `Next experience: ${nextExp.organization}`);
        nextBtn.append(
          element('span', 'technical-label experience-detail__nav-dir', 'Next →'),
          element('span', 'experience-detail__nav-name', nextExp.organization)
        );
        nextBtn.addEventListener('click', () => onSelect?.(nextExp.id));
        pager.append(nextBtn);
      }
    }
  }

  function show(id) {
    const exp = experiences.find(item => item.id === id);
    if (!exp) {
      hide();
      return;
    }
    const changed = currentId !== id || article.hidden;
    currentId = id;
    if (changed) {
      renderExperience(exp);
      article.hidden = false;
      article.classList.remove('is-revealed');
      // Force reflow so reveal animation replays cleanly on Previous/Next transitions
      void article.offsetWidth;
      article.classList.add('is-revealed');
      host.classList.add('is-experience-focused');
      const activeEl = document.activeElement;
      if (!activeEl || activeEl === document.body || !article.contains(activeEl)) {
        backButton.focus({ preventScroll: true });
      }
    }
  }

  function hide() {
    if (article.hidden && !currentId) return;
    currentId = null;
    article.hidden = true;
    article.classList.remove('is-revealed');
    host.classList.remove('is-experience-focused');
  }

  function dispose() {
    hide();
    article.remove();
  }

  return { show, hide, dispose, contains: node => article.contains(node) };
}

import { VOYAGER_CONFIG } from './VoyagerConfig.js';
import { SITE_CONTENT } from './SiteContent.js';
import './ContactPage.css';

const CONTACTS = [
  {
    id: 'email',
    label: SITE_CONTENT.links.email.label,
    value: SITE_CONTENT.links.email.display,
    href: SITE_CONTENT.links.email.href,
    external: false,
    copyable: true,
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>`
  },
  {
    id: 'linkedin',
    label: SITE_CONTENT.links.linkedin.label,
    value: SITE_CONTENT.links.linkedin.display,
    href: SITE_CONTENT.links.linkedin.href,
    external: true,
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="4.5" cy="4.5" r="1.5"/><path d="M3 9h3v12H3zM10 21V9h3v1.7A4 4 0 0 1 21 13v8h-3v-7a2.5 2.5 0 0 0-5 0v7z"/></svg>`
  },
  {
    id: 'github',
    label: SITE_CONTENT.links.github.label,
    value: SITE_CONTENT.links.github.display,
    href: SITE_CONTENT.links.github.href,
    external: true,
    icon: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 19c-4.3 1.3-4.3-2.2-6-2.7m12 5v-3.4a3 3 0 0 0-.8-2.3c2.7-.3 5.6-1.3 5.6-6A4.7 4.7 0 0 0 18.5 6a4.4 4.4 0 0 0-.1-3.3s-1-.3-3.5 1.3a13.4 13.4 0 0 0-6 0C6.4 2.4 5.4 2.7 5.4 2.7A4.4 4.4 0 0 0 5.3 6 4.7 4.7 0 0 0 4 9.5c0 4.7 2.9 5.7 5.6 6a3 3 0 0 0-.8 2.3v3.5"/></svg>`
  }
];

function emitSignal(channel) {
  window.dispatchEvent(new CustomEvent('voyager:signal', { detail: { channel } }));
}

export function createContactPage() {
  const section = document.createElement('section');
  section.className = 'route-page contact-page';
  section.setAttribute('aria-labelledby', 'contact-heading');
  section.style.setProperty('--contact-reveal-duration', `${VOYAGER_CONFIG.transitions.contentRevealMs}ms`);

  const heading = document.createElement('h1');
  heading.id = 'contact-heading';
  heading.className = 'page-heading contact-page__heading';
  heading.textContent = "Let's connect.";

  const intro = document.createElement('p');
  intro.className = 'contact-page__intro text-muted';
  intro.textContent = 'Open to opportunities, collaborations, and interesting conversations.';

  const list = document.createElement('ul');
  list.className = 'contact-list';
  list.setAttribute('aria-label', 'Contact methods');

  for (const contact of CONTACTS) {
    const item = document.createElement('li');
    item.className = 'contact-item';

    const link = document.createElement('a');
    link.className = 'contact-row target-link';
    link.href = contact.href;
    link.dataset.contactId = contact.id;
    if (contact.external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }

    const icon = document.createElement('span');
    icon.className = 'contact-row__icon';
    icon.innerHTML = contact.icon;

    const text = document.createElement('span');
    text.className = 'contact-row__text';

    const name = document.createElement('span');
    name.className = 'contact-row__label';
    name.textContent = contact.label;

    const dest = document.createElement('span');
    dest.className = 'contact-row__value technical-label';
    dest.textContent = contact.value;
    text.append(name, dest);

    const arrow = document.createElement('span');
    arrow.className = 'contact-row__arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';

    link.append(icon, text, arrow);

    link.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') emitSignal(contact.id);
    });
    link.addEventListener('pointerleave', () => emitSignal(null));
    link.addEventListener('focus', () => emitSignal(contact.id));
    link.addEventListener('blur', () => emitSignal(null));

    item.append(link);

    if (contact.copyable) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'contact-copy target-link technical-label';
      copyBtn.setAttribute('aria-label', `Copy email address ${contact.value}`);
      copyBtn.textContent = 'Copy';

      const status = document.createElement('span');
      status.className = 'contact-copy__status';
      status.setAttribute('aria-live', 'polite');

      let resetTimer = 0;
      copyBtn.addEventListener('click', async () => {
        clearTimeout(resetTimer);
        try {
          await navigator.clipboard.writeText(contact.value);
          copyBtn.textContent = 'Copied';
          status.textContent = 'Email address copied';
        } catch {
          copyBtn.textContent = 'Failed';
          status.textContent = 'Could not copy email address';
        }
        emitSignal('email');
        resetTimer = window.setTimeout(() => {
          copyBtn.textContent = 'Copy';
          status.textContent = '';
        }, 1800);
      });

      copyBtn.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch') emitSignal(contact.id);
      });
      copyBtn.addEventListener('pointerleave', () => emitSignal(null));

      item.append(copyBtn, status);
    }

    list.append(item);
  }

  section.append(heading, intro, list);
  return section;
}

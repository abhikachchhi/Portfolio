const sections = [
  ['overview', 'Overview'],
  ['problem', 'Problem'],
  ['contributions', 'Individual contributions'],
  ['architecture', 'Technical architecture'],
  ['challenges', 'Challenges and solutions'],
  ['results', 'Results'],
  ['lessons', 'Lessons learned']
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function webUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    return undefined;
  }
}

function paragraphs(value) {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\n\s*\n/) : [];
  return items.filter(item => typeof item === 'string' && item.trim());
}

function projectLink(text, url) {
  const link = element('a', 'button button--secondary target-link', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function section(title) {
  const node = element('section', 'project-detail__section');
  node.append(element('h2', 'section-heading', title));
  return node;
}

export function createProjectDetail(project, base) {
  const article = element('article', 'route-page project-detail');
  const back = element('a', 'text-link project-detail__back', '← Back to Projects');
  back.href = new URL('projects', base);
  back.dataset.route = '';
  article.append(back);

  const intro = element('header', 'project-detail__intro');
  const h1 = element('h1', 'page-heading', project.title ?? project.name);
  h1.id = `project-title-${project.id}`;
  article.setAttribute('aria-labelledby', h1.id);
  if (project.category?.trim()) intro.append(element('p', 'technical-label project-detail__category', project.category));
  intro.append(h1);
  if (project.description?.trim()) intro.append(element('p', 'project-detail__description', project.description));
  article.append(intro);

  const body = element('div', 'project-detail__body');
  const metadata = [
    ['Status', project.status],
    ['Date', project.date],
    ['Duration', project.duration],
    ['Role', project.role]
  ].filter(([, value]) => value?.trim());
  if (metadata.length) {
    const list = element('dl', 'project-detail__meta');
    for (const [label, value] of metadata) {
      const item = element('div');
      item.append(element('dt', 'technical-label', label), element('dd', null, value));
      list.append(item);
    }
    body.append(list);
  }

  if (project.technologies?.length) {
    const stack = element('ul', 'project-detail__stack');
    stack.setAttribute('aria-label', 'Technologies');
    for (const technology of project.technologies) stack.append(element('li', 'technical-label', technology));
    body.append(stack);
  }

  const links = [
    ['GitHub repository', webUrl(project.repositoryUrl, base)],
    ['Live demo', webUrl(project.demoUrl, base)]
  ].filter(([, url]) => url);
  if (links.length) {
    const actions = element('div', 'project-detail__actions');
    for (const [label, url] of links) actions.append(projectLink(label, url));
    body.append(actions);
  }

  const media = section('Screenshots and demos');
  for (const screenshot of project.screenshots ?? []) {
    const url = webUrl(screenshot.src, base);
    if (!url) continue;
    const figure = element('figure');
    const image = element('img');
    image.src = url;
    image.alt = screenshot.alt ?? '';
    if (screenshot.width && screenshot.height) {
      image.width = screenshot.width;
      image.height = screenshot.height;
    }
    image.loading = 'lazy';
    image.decoding = 'async';
    figure.append(image);
    if (screenshot.caption?.trim()) figure.append(element('figcaption', 'text-muted', screenshot.caption));
    media.append(figure);
  }

  for (const demo of project.videos ?? []) {
    const url = webUrl(demo.src, base);
    const link = webUrl(demo.url, base);
    if (!url) {
      if (link) media.append(projectLink(demo.title || 'Watch demonstration', link));
      continue;
    }
    const figure = element('figure');
    const video = element('video');
    video.src = url;
    video.controls = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.setAttribute('aria-label', demo.title || 'Project demonstration');
    const poster = webUrl(demo.poster, base);
    if (poster) video.poster = poster;
    for (const caption of demo.captions ?? []) {
      const src = webUrl(caption.src, base);
      if (!src) continue;
      const track = element('track');
      track.kind = 'captions';
      track.src = src;
      track.srclang = caption.language || 'en';
      track.label = caption.label || 'English';
      video.append(track);
    }
    figure.append(video);
    if (demo.caption?.trim()) figure.append(element('figcaption', 'text-muted', demo.caption));
    media.append(figure);
  }
  if (media.childElementCount > 1) body.append(media);

  for (const [key, title] of sections) {
    const copy = paragraphs(project[key]);
    if (!copy.length) continue;
    const content = section(title);
    for (const paragraph of copy) content.append(element('p', null, paragraph));
    body.append(content);
  }
  if (body.childElementCount) article.append(body);
  return article;
}

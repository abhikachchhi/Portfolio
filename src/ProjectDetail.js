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

function projectLink(text, url) {
  const link = element('a', 'button button--secondary target-link project-detail__link', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export function createProjectDetail(project, base) {
  const article = element('article', 'route-page project-detail');

  const back = element('a', 'text-link project-detail__back', 'Back to Projects');
  back.href = new URL('projects', base);
  back.dataset.route = '';
  article.append(back);

  const intro = element('header', 'project-detail__intro');
  const titleText = project.title ?? project.name;
  const h1 = element('h1', 'page-heading project-detail__title', titleText);
  h1.id = `project-title-${project.id}`;
  article.setAttribute('aria-labelledby', h1.id);

  if (project.category?.trim()) {
    intro.append(element('p', 'technical-label project-detail__category', project.category));
  }
  intro.append(h1);
  if (project.description?.trim()) {
    intro.append(element('p', 'project-detail__description', project.description));
  }
  article.append(intro);

  const hasStack = Array.isArray(project.technologies) && project.technologies.length > 0;
  const links = [
    ['GitHub', webUrl(project.repositoryUrl, base)],
    ['Live demo', webUrl(project.demoUrl, base)]
  ].filter(([, url]) => url);

  if (hasStack || links.length) {
    const body = element('div', 'project-detail__body');

    if (hasStack) {
      const stack = element('ul', 'project-detail__stack');
      stack.setAttribute('aria-label', 'Technologies');
      for (const technology of project.technologies) {
        if (!technology?.trim()) continue;
        stack.append(element('li', 'technical-label', technology));
      }
      if (stack.childElementCount) body.append(stack);
    }

    if (links.length) {
      const actions = element('div', 'project-detail__actions');
      for (const [label, url] of links) actions.append(projectLink(label, url));
      body.append(actions);
    }

    if (body.childElementCount) article.append(body);
  }

  return article;
}

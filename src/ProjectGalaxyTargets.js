import { Vector3 } from 'three';
import { PROJECT_TARGETING } from './ProjectGalaxiesConfig.js';
import './ProjectGalaxyTargets.css';

export function sampleTargetGeometry(models) {
  const sources = [];
  for (const model of models) {
    model.root.traverse(object => {
      if (!object.isPoints || /dust/.test(object.name)) return;
      const positions = object.geometry.getAttribute('position');
      const alpha = object.geometry.getAttribute('aAlpha');
      const points = [];
      const stride = Math.max(1, Math.floor(positions.count / 54));
      for (let index = 0; index < positions.count; index += stride) {
        if (!alpha || alpha.getX(index) > 0.045) points.push(new Vector3().fromBufferAttribute(positions, index));
      }
      if (points.length) sources.push({ object, points });
    });
  }
  return sources;
}

function convexHull(points) {
  const sorted = points.sort(([x, y], [otherX, otherY]) => x - otherX || y - otherY);
  const cross = ([ax, ay], [bx, by], [cx, cy]) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const walk = vertices => {
    const edge = [];
    for (const vertex of vertices) {
      while (edge.length > 1 && cross(edge.at(-2), edge.at(-1), vertex) <= 0) edge.pop();
      edge.push(vertex);
    }
    edge.pop();
    return edge;
  };
  return [...walk(sorted), ...walk(sorted.reverse())];
}

const projected = new Vector3();

export function projectTargetGeometry(sources, camera, frame) {
  const screenPoints = [];
  for (const { object, points } of sources) {
    for (const point of points) {
      projected.copy(point).applyMatrix4(object.matrixWorld).project(camera);
      if (Math.abs(projected.z) > 1 || !Number.isFinite(projected.x + projected.y)) continue;
      screenPoints.push([
        Math.max(0, Math.min(frame.width, (projected.x + 1) * frame.width / 2)),
        Math.max(0, Math.min(frame.height, (1 - projected.y) * frame.height / 2))
      ]);
    }
  }
  if (screenPoints.length < 3) return null;
  const hull = convexHull(screenPoints);
  if (hull.length < 3) return null;
  const minX = Math.min(...hull.map(([x]) => x));
  const minY = Math.min(...hull.map(([, y]) => y));
  const width = Math.max(...hull.map(([x]) => x)) - minX;
  const height = Math.max(...hull.map(([, y]) => y)) - minY;
  if (width < 1 || height < 1) return null;
  return {
    x: frame.x + minX, y: frame.y + minY, width, height,
    clip: `polygon(${hull.map(([x, y]) =>
      `${((x - minX) / width * 100).toFixed(2)}% ${((y - minY) / height * 100).toFixed(2)}%`).join(', ')})`
  };
}

export function createProjectGalaxyTargets(host, projects, onChange) {
  const document = host.ownerDocument;
  const layer = document.createElement('div');
  layer.className = 'project-targets';
  layer.style.setProperty('--project-target-duration', `${PROJECT_TARGETING.durationMs}ms`);
  layer.style.setProperty('--project-bracket-padding', `${PROJECT_TARGETING.bracketPaddingPx}px`);
  layer.style.setProperty('--project-metadata-shift', `${PROJECT_TARGETING.metadataShiftPx}px`);
  const listeners = new AbortController();
  const events = { signal: listeners.signal };
  const targets = new Map();
  let hovered;
  let focused;
  let selected;
  let active;

  function updateSelection() {
    const next = focused ?? hovered ?? selected;
    const changed = active !== next;
    active = next;
    for (const [id, { button }] of targets) {
      button.toggleAttribute('data-active', id === active);
      button.setAttribute('aria-pressed', String(id === selected));
    }
    if (changed) onChange?.();
  }

  for (const project of projects) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'project-target';
    button.dataset.projectId = project.id;
    button.dataset.projectRoute = project.route;
    const hit = document.createElement('span');
    hit.className = 'project-target__hit';
    hit.setAttribute('aria-hidden', 'true');
    const corners = document.createElement('span');
    corners.className = 'project-target__corners target-link';
    corners.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'project-target__label';
    const title = document.createElement('span');
    title.className = 'project-target__title target-link';
    const name = document.createElement('span');
    name.id = `project-name-${project.id}`;
    name.textContent = project.name;
    const arrow = document.createElement('span');
    arrow.className = 'project-target__arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    const stack = document.createElement('span');
    stack.id = `project-stack-${project.id}`;
    stack.className = 'project-target__stack';
    stack.textContent = project.technologies.join(' · ');
    title.append(name, arrow);
    label.append(title, stack);
    button.append(hit, corners, label);
    button.setAttribute('aria-labelledby', name.id);
    button.setAttribute('aria-describedby', stack.id);
    button.hidden = true;
    layer.append(button);
    targets.set(project.id, { button, hit, label, corners });
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      hovered = project.id;
      updateSelection();
    }, events);
    button.addEventListener('pointerleave', () => {
      if (hovered === project.id) hovered = undefined;
      updateSelection();
    }, events);
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) focused = project.id;
      updateSelection();
    }, events);
    button.addEventListener('blur', () => {
      if (focused === project.id) focused = undefined;
      updateSelection();
    }, events);
    button.addEventListener('click', () => {
      selected = selected === project.id ? undefined : project.id;
      updateSelection();
    }, events);
  }
  layer.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !selected) return;
    selected = undefined;
    updateSelection();
  }, events);
  host.insertBefore(layer, host.querySelector(':scope > .site-footer'));
  updateSelection();

  return {
    active: () => active,
    position(id, bounds, viewportWidth, viewportHeight) {
      const { button, hit, label, corners } = targets.get(id);
      button.hidden = !bounds;
      if (!bounds) return;
      const { x, y, width, height, clip } = bounds;
      for (const box of [hit, corners]) {
        box.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
        box.style.width = `${width.toFixed(2)}px`;
        box.style.height = `${height.toFixed(2)}px`;
      }
      const travel = PROJECT_TARGETING.bracketTravelPx * 2;
      corners.style.setProperty('--project-bracket-scale', `scale(${1 + travel / width}, ${1 + travel / height})`);
      hit.style.clipPath = clip;
      const labelX = Math.max(84, Math.min(viewportWidth - 84, x + width / 2));
      label.style.left = `${labelX.toFixed(2)}px`;
      label.style.top = `${Math.min(viewportHeight - 62, y + height + 8).toFixed(2)}px`;
    },
    dispose() {
      listeners.abort();
      layer.remove();
    }
  };
}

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

export function projectTargetGeometry(sources, camera, frame, needClip = true) {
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
  let minX = hull[0][0];
  let maxX = minX;
  let minY = hull[0][1];
  let maxY = minY;
  for (let i = 1; i < hull.length; i++) {
    const [hx, hy] = hull[i];
    if (hx < minX) minX = hx;
    if (hx > maxX) maxX = hx;
    if (hy < minY) minY = hy;
    if (hy > maxY) maxY = hy;
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (width < 1 || height < 1) return null;
  return {
    x: frame.x + minX, y: frame.y + minY, width, height,
    clip: needClip
      ? `polygon(${hull.map(([x, y]) =>
        `${((x - minX) / width * 100).toFixed(2)}% ${((y - minY) / height * 100).toFixed(2)}%`).join(', ')})`
      : null
  };
}

export function createProjectGalaxyTargets(host, projects, onChange, onSelect, onReturn) {
  const document = host.ownerDocument;
  const window = document.defaultView;
  const layer = document.createElement('div');
  layer.className = 'project-targets';
  layer.dataset.alignment = 'overview';
  layer.style.setProperty('--project-target-duration', `${PROJECT_TARGETING.durationMs}ms`);
  layer.style.setProperty('--project-bracket-padding', `${PROJECT_TARGETING.bracketPaddingPx}px`);
  layer.style.setProperty('--project-metadata-shift', `${PROJECT_TARGETING.metadataShiftPx}px`);
  layer.style.setProperty('--project-label-opacity', '1');
  layer.style.setProperty('--project-bracket-opacity', '1');
  const listeners = new AbortController();
  const events = { signal: listeners.signal };
  const reducedMotion = window?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const targets = new Map();
  const decodeStates = [];
  let decodeFrame = 0;
  let decodeStarted = false;
  let decodeFinished = false;
  let hovered;
  let focused;
  let selected;
  let active;
  let interactionLocked = false;
  let canReturn = false;
  let lastSelectedId = null;
  let lastPhase;
  let lastLabelOpacity;
  let lastBracketOpacity;
  let lastInteractionLocked;
  let lastSnapSelectedId;
  let lastConfirming;

  function finishDecodeItem(item) {
    if (item.done) return;
    item.done = true;
    item.title.classList.remove('is-decoding');
    item.decodedEl.textContent = '';
    item.rawEl.textContent = '';
  }

  function finishAllDecodes() {
    if (decodeFrame) {
      window.cancelAnimationFrame(decodeFrame);
      decodeFrame = 0;
    }
    decodeFinished = true;
    for (const item of decodeStates) finishDecodeItem(item);
  }

  function tickDecode(now) {
    decodeFrame = 0;
    let remaining = false;
    for (const item of decodeStates) {
      if (item.done) continue;
      const elapsed = now - item.startAt;
      if (elapsed < 0) {
        if (item.lastDecodedCount !== 0 || item.lastRawStart !== 0) {
          item.lastDecodedCount = 0;
          item.lastRawStart = 0;
          item.decodedEl.textContent = '';
          item.rawEl.textContent = item.coords;
        }
        remaining = true;
        continue;
      }
      const progress = Math.min(1, elapsed / Math.max(1, PROJECT_TARGETING.coordinateDecodeMs));
      if (progress >= 1) {
        finishDecodeItem(item);
        continue;
      }
      const decodedCount = Math.floor(progress * item.name.length);
      const rawStart = Math.floor(progress * item.coords.length);
      if (decodedCount !== item.lastDecodedCount) {
        item.lastDecodedCount = decodedCount;
        item.decodedEl.textContent = item.name.slice(0, decodedCount);
      }
      if (rawStart !== item.lastRawStart) {
        item.lastRawStart = rawStart;
        item.rawEl.textContent = item.coords.slice(rawStart);
      }
      remaining = true;
    }
    if (remaining && window) {
      decodeFrame = window.requestAnimationFrame(tickDecode);
    } else {
      decodeFinished = true;
    }
  }

  function startDecode() {
    if (decodeStarted || decodeFinished || !decodeStates.length) return;
    decodeStarted = true;
    if (reducedMotion?.matches || interactionLocked || !window) {
      finishAllDecodes();
      return;
    }
    const baseNow = window.performance.now();
    for (let i = 0; i < decodeStates.length; i++) {
      const item = decodeStates[i];
      item.startAt = baseNow + PROJECT_TARGETING.coordinateHoldMs + i * PROJECT_TARGETING.coordinateStaggerMs;
      item.title.classList.add('is-decoding');
      item.decodedEl.textContent = '';
      item.rawEl.textContent = item.coords;
    }
    decodeFrame = window.requestAnimationFrame(tickDecode);
  }

  reducedMotion?.addEventListener?.('change', () => {
    if (reducedMotion.matches) finishAllDecodes();
  }, events);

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
    const stack = document.createElement('span');
    stack.id = `project-stack-${project.id}`;
    stack.className = 'project-target__stack';
    stack.textContent = (project.technologies ?? []).join(' · ');
    title.append(name);
    let decodeItem = null;
    if (project.coordinates) {
      const coordsEl = document.createElement('span');
      coordsEl.className = 'project-target__coords';
      coordsEl.setAttribute('aria-hidden', 'true');
      const decodedEl = document.createElement('span');
      decodedEl.className = 'project-target__decoded';
      const rawEl = document.createElement('span');
      rawEl.className = 'project-target__raw';
      coordsEl.append(decodedEl, rawEl);
      title.append(coordsEl);
      decodeItem = {
        title, decodedEl, rawEl, name: project.name, coords: project.coordinates,
        startAt: 0, done: false, lastDecodedCount: -1, lastRawStart: -1
      };
      decodeStates.push(decodeItem);
    }
    label.append(title);
    if (stack.textContent) {
      label.append(stack);
      button.setAttribute('aria-describedby', stack.id);
    }
    button.append(hit, corners, label);
    button.setAttribute('aria-labelledby', name.id);
    button.hidden = true;
    layer.append(button);
    targets.set(project.id, { button, hit, label, corners });
    button.addEventListener('pointerenter', event => {
      if (interactionLocked || event.pointerType === 'touch') return;
      if (decodeItem) finishDecodeItem(decodeItem);
      hovered = project.id;
      updateSelection();
    }, events);
    button.addEventListener('pointerleave', () => {
      if (interactionLocked) return;
      if (hovered === project.id) hovered = undefined;
      updateSelection();
    }, events);
    button.addEventListener('focus', () => {
      if (interactionLocked) return;
      if (decodeItem) finishDecodeItem(decodeItem);
      if (button.matches(':focus-visible')) focused = project.id;
      updateSelection();
    }, events);
    button.addEventListener('blur', () => {
      if (focused === project.id) focused = undefined;
      updateSelection();
    }, events);
    button.addEventListener('click', () => {
      if (interactionLocked) return;
      selected = project.id;
      lastSelectedId = project.id;
      updateSelection();
      onSelect?.(project.id);
    }, events);
  }

  window?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !canReturn) return;
    event.preventDefault();
    onReturn?.();
  }, events);

  host.insertBefore(layer, host.querySelector(':scope > .site-footer'));
  updateSelection();

  return {
    active: () => active,
    syncAlignment(snapshot) {
      const wasLocked = interactionLocked;
      interactionLocked = snapshot.interactionLocked;
      canReturn = snapshot.phase === 'flight';

      if (snapshot.phase !== lastPhase) {
        lastPhase = snapshot.phase;
        layer.dataset.alignment = snapshot.phase;
      }

      const labelOp = snapshot.labelOpacity.toFixed(4);
      if (labelOp !== lastLabelOpacity) {
        lastLabelOpacity = labelOp;
        layer.style.setProperty('--project-label-opacity', labelOp);
      }

      const bracketOp = snapshot.bracketOpacity.toFixed(4);
      if (bracketOp !== lastBracketOpacity) {
        lastBracketOpacity = bracketOp;
        layer.style.setProperty('--project-bracket-opacity', bracketOp);
      }

      if (snapshot.interactionLocked !== lastInteractionLocked ||
          snapshot.selectedId !== lastSnapSelectedId ||
          snapshot.confirming !== lastConfirming) {
        lastInteractionLocked = snapshot.interactionLocked;
        lastSnapSelectedId = snapshot.selectedId;
        lastConfirming = snapshot.confirming;

        if (snapshot.interactionLocked) {
          finishAllDecodes();
          hovered = undefined;
          focused = undefined;
          selected = snapshot.selectedId;
          if (snapshot.selectedId) lastSelectedId = snapshot.selectedId;
          for (const [id, { button }] of targets) {
            button.tabIndex = -1;
            button.toggleAttribute('data-confirming', snapshot.confirming && id === snapshot.selectedId);
            button.toggleAttribute('data-locked-target', id === snapshot.selectedId);
          }
          updateSelection();
        } else {
          for (const [, { button }] of targets) {
            button.removeAttribute('tabindex');
            button.removeAttribute('data-confirming');
            button.removeAttribute('data-locked-target');
          }
          if (wasLocked) {
            const restoreFocus = (document.activeElement === document.body || document.activeElement?.id === 'page-content') && lastSelectedId;
            selected = undefined;
            updateSelection();
            if (restoreFocus) {
              targets.get(lastSelectedId)?.button.focus({ preventScroll: true });
            }
          }
        }
      }
    },
    position(id, bounds, viewportWidth, viewportHeight, updateClip = true) {
      const entry = targets.get(id);
      const { button, hit, label, corners } = entry;
      button.hidden = !bounds;
      if (!bounds) return;
      startDecode();
      const { x, y, width, height, clip } = bounds;
      const padX = Math.min(112, viewportWidth * 0.28);
      const labelX = Math.max(padX, Math.min(viewportWidth - padX, x + width / 2));
      const labelY = Math.min(viewportHeight - 76, y + height + 8);
      const cached = entry.lastPos;

      if (!cached || Math.abs(x - cached.x) > 0.25 || Math.abs(y - cached.y) > 0.25) {
        const tf = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        hit.style.transform = tf;
        corners.style.transform = tf;
      }
      if (!cached || Math.abs(width - cached.w) > 0.5 || Math.abs(height - cached.h) > 0.5) {
        const wStr = `${width.toFixed(1)}px`;
        const hStr = `${height.toFixed(1)}px`;
        hit.style.width = wStr;
        hit.style.height = hStr;
        corners.style.width = wStr;
        corners.style.height = hStr;
        const travel = PROJECT_TARGETING.bracketTravelPx * 2;
        corners.style.setProperty('--project-bracket-scale', `scale(${(1 + travel / width).toFixed(4)}, ${(1 + travel / height).toFixed(4)})`);
      }
      if (updateClip && clip && clip !== cached?.clip) {
        hit.style.clipPath = clip;
      }
      if (!cached || Math.abs(labelX - cached.lx) > 0.25 || Math.abs(labelY - cached.ly) > 0.25) {
        label.style.transform = `translate3d(${labelX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0) translateX(-50%)`;
      }
      if (!cached) {
        entry.lastPos = { x, y, w: width, h: height, clip: updateClip ? clip : null, lx: labelX, ly: labelY };
      } else {
        if (Math.abs(x - cached.x) > 0.25 || Math.abs(y - cached.y) > 0.25) { cached.x = x; cached.y = y; }
        if (Math.abs(width - cached.w) > 0.5 || Math.abs(height - cached.h) > 0.5) { cached.w = width; cached.h = height; }
        if (updateClip && clip && clip !== cached.clip) cached.clip = clip;
        if (Math.abs(labelX - cached.lx) > 0.25 || Math.abs(labelY - cached.ly) > 0.25) { cached.lx = labelX; cached.ly = labelY; }
      }
    },
    dispose() {
      if (decodeFrame) {
        window?.cancelAnimationFrame(decodeFrame);
        decodeFrame = 0;
      }
      listeners.abort();
      layer.remove();
    }
  };
}

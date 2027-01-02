import { CONSTELLATION_TARGETING } from './ConstellationConfig.js';
import { formatExperienceDateRange } from './ExperienceCatalog.js';
import { createExperienceDetail } from './ExperienceDetail.js';
import './ConstellationTargets.css';

function isPeakStar(star, lines) {
  let hasDownLeft = false;
  let hasDownRight = false;
  for (const line of lines) {
    const other = line.from.id === star.id ? line.to : line.to.id === star.id ? line.from : null;
    if (!other) continue;
    const dx = other.screenX - star.screenX;
    const dy = other.screenY - star.screenY;
    if (dy > 10 && dx < -10) hasDownLeft = true;
    if (dy > 10 && dx > 10) hasDownRight = true;
  }
  return hasDownLeft && hasDownRight;
}

export function createConstellationTargets(host, experiences, onChange, onSelect, onReturn) {
  const document = host.ownerDocument;
  const window = document.defaultView;
  const layer = document.createElement('div');
  layer.className = 'constellation-targets';
  layer.dataset.focus = 'overview';
  layer.style.setProperty('--constellation-hover-duration', `${CONSTELLATION_TARGETING.hoverDurationMs}ms`);
  layer.style.setProperty('--constellation-label-duration', `${CONSTELLATION_TARGETING.labelRevealDurationMs}ms`);
  layer.style.setProperty('--constellation-bracket-size', `${CONSTELLATION_TARGETING.bracketSizePx}px`);
  layer.style.setProperty('--constellation-bracket-padding', `${CONSTELLATION_TARGETING.bracketPaddingPx}px`);
  layer.style.setProperty('--constellation-hit-size', `${CONSTELLATION_TARGETING.touchTargetSizePx}px`);
  layer.style.setProperty('--constellation-label-shift', `${CONSTELLATION_TARGETING.labelShiftPx}px`);
  layer.style.setProperty('--constellation-label-opacity', '1');
  layer.style.setProperty('--constellation-bracket-opacity', '1');
  const bracketScale = 1 + (CONSTELLATION_TARGETING.bracketTravelPx * 2) / Math.max(1, CONSTELLATION_TARGETING.bracketSizePx);
  layer.style.setProperty('--constellation-bracket-scale', `scale(${bracketScale.toFixed(4)})`);

  const listeners = new AbortController();
  const events = { signal: listeners.signal };
  const targets = new Map();
  let hovered;
  let focused;
  let selected;
  let active;
  let interactionLocked = false;
  let canReturn = false;
  let lastSelectedId = null;
  let detailVisible = false;
  let syncingHash = false;
  let lastPhase;
  let lastLabelOpacity;
  let lastBracketOpacity;
  let lastInteractionLocked;
  let lastSnapSelectedId;
  let lastConfirming;

  const detail = createExperienceDetail(host, experiences, {
    onBack: () => onReturn?.(),
    onSelect: id => onSelect?.(id)
  });

  function updateHash(id) {
    if (!window) return;
    const desired = id ? `#${id}` : '';
    if (window.location.hash === desired) return;
    syncingHash = true;
    const url = `${window.location.pathname}${window.location.search}${desired}`;
    window.history.pushState(null, '', url);
    syncingHash = false;
  }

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

  for (const exp of experiences) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'constellation-target';
    button.dataset.starId = exp.id;
    button.dataset.experienceId = exp.experienceId;

    const hit = document.createElement('span');
    hit.className = 'constellation-target__hit';
    hit.setAttribute('aria-hidden', 'true');

    const corners = document.createElement('span');
    corners.className = 'constellation-target__corners target-link';
    corners.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'constellation-target__label';

    const org = document.createElement('span');
    org.id = `constellation-org-${exp.id}`;
    org.className = 'constellation-target__org target-link';
    org.textContent = exp.organization;

    const metaIds = [];
    const roleText = [exp.role, exp.employmentType].filter(Boolean).join(' · ');
    const role = document.createElement('span');
    role.id = `constellation-role-${exp.id}`;
    role.className = 'constellation-target__role';
    if (roleText) {
      role.textContent = roleText;
      metaIds.push(role.id);
    } else {
      role.hidden = true;
    }

    const dateRange = formatExperienceDateRange(exp);
    const dates = document.createElement('span');
    dates.id = `constellation-dates-${exp.id}`;
    dates.className = 'constellation-target__dates';
    if (dateRange) {
      dates.textContent = dateRange;
      metaIds.push(dates.id);
    } else {
      dates.hidden = true;
    }

    label.append(org, dates, role);
    button.append(hit, corners, label);
    button.setAttribute('aria-labelledby', org.id);
    if (metaIds.length) button.setAttribute('aria-describedby', metaIds.join(' '));
    layer.append(button);
    targets.set(exp.id, { button, hit, corners, label });

    button.addEventListener('pointerenter', event => {
      if (interactionLocked || event.pointerType === 'touch') return;
      hovered = exp.id;
      updateSelection();
    }, events);
    button.addEventListener('pointerleave', () => {
      if (interactionLocked) return;
      if (hovered === exp.id) hovered = undefined;
      updateSelection();
    }, events);
    button.addEventListener('focus', () => {
      if (interactionLocked) return;
      if (button.matches(':focus-visible')) focused = exp.id;
      updateSelection();
    }, events);
    button.addEventListener('blur', () => {
      if (focused === exp.id) focused = undefined;
      updateSelection();
    }, events);
    button.addEventListener('click', () => {
      if (interactionLocked) return;
      selected = exp.id;
      lastSelectedId = exp.id;
      updateSelection();
      onSelect?.(exp.id);
    }, events);
  }

  window?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !canReturn) return;
    event.preventDefault();
    onReturn?.();
  }, events);

  window?.addEventListener('popstate', () => {
    if (syncingHash) return;
    const hashId = window.location.hash.replace(/^#/, '');
    const match = experiences.find(exp => exp.id === hashId);
    if (match) onSelect?.(match.id);
    else if (canReturn) onReturn?.();
  }, events);

  host.insertBefore(layer, host.querySelector(':scope > .site-footer'));
  updateSelection();

  return {
    active: () => active,
    syncFocus(snapshot) {
      const wasLocked = interactionLocked;
      interactionLocked = snapshot.interactionLocked;
      canReturn = snapshot.interactionLocked && snapshot.phase !== 'returning';

      if (snapshot.phase !== lastPhase) {
        lastPhase = snapshot.phase;
        layer.dataset.focus = snapshot.phase;
      }

      const labelOp = snapshot.labelOpacity.toFixed(3);
      if (labelOp !== lastLabelOpacity) {
        lastLabelOpacity = labelOp;
        layer.style.setProperty('--constellation-label-opacity', labelOp);
      }

      const bracketOp = snapshot.bracketOpacity.toFixed(3);
      if (bracketOp !== lastBracketOpacity) {
        lastBracketOpacity = bracketOp;
        layer.style.setProperty('--constellation-bracket-opacity', bracketOp);
      }

      if (snapshot.interactionLocked !== lastInteractionLocked ||
          snapshot.selectedId !== lastSnapSelectedId ||
          snapshot.confirming !== lastConfirming) {
        lastInteractionLocked = snapshot.interactionLocked;
        lastSnapSelectedId = snapshot.selectedId;
        lastConfirming = snapshot.confirming;

        if (snapshot.interactionLocked) {
          hovered = undefined;
          focused = undefined;
          selected = snapshot.selectedId;
          if (snapshot.selectedId) lastSelectedId = snapshot.selectedId;
          for (const [id, { button }] of targets) {
            button.tabIndex = -1;
            button.toggleAttribute('data-confirming', snapshot.confirming && id === snapshot.selectedId);
            button.toggleAttribute('data-focused-star', id === snapshot.selectedId);
          }
          updateSelection();
        } else {
          for (const [, { button }] of targets) {
            button.removeAttribute('tabindex');
            button.removeAttribute('data-confirming');
            button.removeAttribute('data-focused-star');
          }
          if (wasLocked) {
            const restoreFocus = lastSelectedId && (detail.contains(document.activeElement) || document.activeElement === document.body);
            selected = undefined;
            updateSelection();
            if (restoreFocus) targets.get(lastSelectedId)?.button.focus({ preventScroll: true });
          }
        }
      }

      if (snapshot.detailVisible && snapshot.selectedId) {
        detail.show(snapshot.selectedId);
        if (!detailVisible || window?.location.hash !== `#${snapshot.selectedId}`) {
          updateHash(snapshot.selectedId);
        }
        detailVisible = true;
      } else {
        if (detailVisible) {
          detail.hide();
          if (snapshot.phase === 'returning' || snapshot.phase === 'overview') updateHash('');
          detailVisible = false;
        }
      }
    },
    position(stars, lines, viewportWidth, viewportHeight) {
      for (const star of stars) {
        const entry = targets.get(star.id);
        if (!entry) continue;
        const x = star.screenX;
        const y = star.screenY;
        const peak = isPeakStar(star, lines);
        const offsetY = peak ? CONSTELLATION_TARGETING.peakLabelOffsetYPx : CONSTELLATION_TARGETING.labelOffsetYPx;
        const padX = Math.min(110, viewportWidth * 0.28);
        const labelX = Math.max(padX, Math.min(viewportWidth - padX, x));
        const bottomClamp = viewportHeight <= 680 ? 84 : 104;
        const labelY = Math.min(viewportHeight - bottomClamp, y + offsetY);

        const cached = entry.lastPos;
        if (!cached || Math.abs(x - cached.x) > 0.15 || Math.abs(y - cached.y) > 0.15) {
          const pos = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          entry.hit.style.transform = pos;
          entry.corners.style.transform = pos;
          if (cached) {
            cached.x = x;
            cached.y = y;
          }
        }
        if (!cached || Math.abs(labelX - cached.lx) > 0.15 || Math.abs(labelY - cached.ly) > 0.15) {
          entry.label.style.transform = `translate3d(${labelX.toFixed(1)}px, ${labelY.toFixed(1)}px, 0) translateX(-50%)`;
          if (cached) {
            cached.lx = labelX;
            cached.ly = labelY;
          }
        }
        if (!cached) entry.lastPos = { x, y, lx: labelX, ly: labelY };
      }
    },
    dispose() {
      detail.dispose();
      listeners.abort();
      layer.remove();
    }
  };
}

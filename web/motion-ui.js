/* ==========================================================================
   Voice Foundry · GPU Choreography, Spring Pill Glider & Interactive FX Engine
   Uses Web Animations API (WAAPI) & CSSOM variables — 100% strict CSP safe,
   60/120fps compositor-driven, and respects prefers-reduced-motion.
   ========================================================================== */
(() => {
  'use strict';

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const isReduced = () => !!reducedMotion?.matches;

  // 1. FLIP Spring-Physics Sliding Pill Glider for Segmented Switchers
  const gliderRects = new WeakMap();

  function syncSegmentedGlider(container, animate = true) {
    if (!container || container.hidden) return;
    if (isReduced() || window.matchMedia('(max-width: 760px)').matches) {
      container.querySelector(':scope > .segmented-glider')?.remove();
      container.classList.remove('has-glider');
      gliderRects.delete(container);
      return;
    }
    const activeBtn = container.querySelector(
      'button[aria-selected="true"], button[aria-current], button.active'
    );
    let glider = container.querySelector(':scope > .segmented-glider');
    if (!activeBtn) {
      if (glider) glider.hidden = true;
      container.classList.remove('has-glider');
      return;
    }

    const hostBox = container.getBoundingClientRect();
    const btnBox = activeBtn.getBoundingClientRect();
    if (!hostBox.width || !btnBox.width) return;

    if (!glider) {
      glider = document.createElement('span');
      glider.className = 'segmented-glider';
      glider.setAttribute('aria-hidden', 'true');
      container.prepend(glider);
    }
    glider.hidden = false;
    container.classList.add('has-glider');

    const nextX = btnBox.left - hostBox.left + container.scrollLeft;
    const nextW = btnBox.width;
    const prev = gliderRects.get(container);

    glider.style.width = `${nextW}px`;
    glider.style.transform = `translate3d(${nextX}px, 0, 0)`;

    if (animate && prev && (Math.abs(prev.x - nextX) > 1 || Math.abs(prev.w - nextW) > 1) && glider.animate) {
      glider.animate(
        [
          { transform: `translate3d(${prev.x}px, 0, 0)`, width: `${prev.w}px` },
          { transform: `translate3d(${nextX}px, 0, 0)`, width: `${nextW}px` }
        ],
        { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
    gliderRects.set(container, { x: nextX, w: nextW });
  }

  function syncAllGliders(animate = true) {
    syncSegmentedGlider(document.getElementById('hub-switcher'), animate);
    syncSegmentedGlider(document.querySelector('.voice-workspace-tabs'), animate);
  }

  // 2. Staggered Cascade Entrance Choreography for Cards & Panels
  function staggerActiveCards(scope = document.querySelector('.page.active')) {
    if (!scope || isReduced()) return;
    const items = [
      ...scope.querySelectorAll(
        ':scope > .studio-grid > .panel, :scope > .studio-grid > .stack > .panel, .voice-card, .result-card, .studio-take-card, .lf-book-row, .job-row'
      )
    ].filter(el => el.offsetParent !== null).slice(0, 14);

    items.forEach((el, index) => {
      if (!el.animate) return;
      el.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.99)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        {
          duration: 320,
          delay: Math.min(index * 28, 220),
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards'
        }
      );
    });
  }

  // 3. Circular Ripple View-Transition on Theme Switch + Live Harmonic Sonic Canvas
  const themePicker = document.getElementById('theme-mode');
  if (themePicker && window.voiceTheme) {
    const origSet = window.voiceTheme.set.bind(window.voiceTheme);
    window.voiceTheme.set = mode => {
      if (isReduced() || !document.startViewTransition) {
        origSet(mode);
        requestAnimationFrame(() => syncAllGliders(false));
        return;
      }
      const rect = themePicker.getBoundingClientRect();
      const cx = rect.width ? rect.left + rect.width / 2 : window.innerWidth - 60;
      const cy = rect.height ? rect.top + rect.height / 2 : 30;
      const maxR = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
      document.documentElement.classList.add('theme-transitioning');
      const vt = document.startViewTransition(() => {
        origSet(mode);
      });
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${maxR}px at ${cx}px ${cy}px)`] },
          { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      vt.finished.finally(() => {
        document.documentElement.classList.remove('theme-transitioning');
        syncAllGliders(false);
      });
    };
  }

  // Live Harmonic Sonic Wave Visualizer inside #voice-preview
  let sonicCanvas = null;
  let sonicPhase = 0;
  function mountSonicWave() {
    const vp = document.getElementById('voice-preview');
    if (!vp) return;
    sonicCanvas = vp.querySelector('.sonic-wave-canvas');
    if (!sonicCanvas) {
      sonicCanvas = document.createElement('canvas');
      sonicCanvas.className = 'sonic-wave-canvas';
      sonicCanvas.width = 136;
      sonicCanvas.height = 56;
      sonicCanvas.setAttribute('aria-hidden', 'true');
      const actions = vp.querySelector('.voice-preview-actions');
      if (actions) vp.insertBefore(sonicCanvas, actions);
      else vp.append(sonicCanvas);
    }
    drawSonicFrame();
  }

  function drawSonicFrame() {
    if (!sonicCanvas || !sonicCanvas.isConnected) return;
    const ctx = sonicCanvas.getContext('2d');
    if (!ctx) return;
    const w = sonicCanvas.width, h = sonicCanvas.height, mid = h / 2;
    ctx.clearRect(0, 0, w, h);
    const active = document.body.classList.contains('audio-playing') || document.body.classList.contains('studio-generating');
    const color = getComputedStyle(document.documentElement).getPropertyValue('--primary-bg').trim() || '#0d6e57';
    const ampBase = active ? 16 : 5.5;
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.globalAlpha = layer === 0 ? 0.85 : 0.35;
      ctx.lineWidth = layer === 0 ? 2.4 : 1.6;
      for (let x = 0; x <= w; x += 3) {
        const norm = x / w;
        const env = Math.sin(norm * Math.PI);
        const y = mid + Math.sin(norm * 10 + sonicPhase * (layer ? -0.8 : 1.2) + layer * 1.3) * ampBase * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function tickSonicLoop() {
    if (!isReduced() && !document.hidden && document.getElementById('page-studio')?.classList.contains('active')) {
      const active = document.body.classList.contains('audio-playing') || document.body.classList.contains('studio-generating');
      sonicPhase += active ? 0.18 : 0.045;
      drawSonicFrame();
    }
    requestAnimationFrame(tickSonicLoop);
  }
  window.addEventListener('studio-voice-updated', mountSonicWave);
  window.addEventListener('voice-theme-change', drawSonicFrame);
  mountSonicWave();
  if (!isReduced()) requestAnimationFrame(tickSonicLoop);

  // 4. Cursor-Tracking Radial Specular Spotlight on Interactive Cards
  let rafPending = false;
  let pointerEvent = null;

  document.addEventListener('pointermove', ev => {
    if (isReduced() || ev.pointerType === 'touch') return;
    pointerEvent = ev;
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      if (!pointerEvent) return;
      const card = pointerEvent.target?.closest?.('.voice-card, .result-card, .studio-take-card');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', `${Math.round(pointerEvent.clientX - rect.left)}px`);
      card.style.setProperty('--spot-y', `${Math.round(pointerEvent.clientY - rect.top)}px`);
    });
  }, { passive: true });

  // 5. Smooth <details> Accordion Choreography via Web Animations API
  document.addEventListener('click', ev => {
    const summary = ev.target.closest?.('summary');
    if (!summary || isReduced()) return;
    const details = summary.parentElement;
    if (!details || details.tagName !== 'DETAILS' || details.classList.contains('card-more-menu') || details.classList.contains('review-more-actions')) return;

    if (!details.open) {
      requestAnimationFrame(() => {
        const contentChildren = [...details.children].filter(c => c !== summary);
        contentChildren.forEach(child => {
          child.animate?.(
            [
              { opacity: 0, transform: 'translateY(-5px)' },
              { opacity: 1, transform: 'translateY(0)' }
            ],
            { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        });
      });
    }
  });

  // 6. Upgrade Global Transport Bar Badge to Live 4-Bar Animated Equalizer & Sync Body State
  function upgradeTransportEqualizer() {
    const badge = document.querySelector('#global-player-bar .gp-badge');
    if (!badge || badge.querySelector('.gp-eq')) return;
    badge.innerHTML = '<span class="gp-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
  }

  function syncAudioBodyState() {
    const anyPlaying = [...document.querySelectorAll('audio')].some(a => !a.paused && !a.ended);
    document.body.classList.toggle('audio-playing', anyPlaying);
  }

  for (const evName of ['play', 'pause', 'ended']) {
    document.addEventListener(evName, () => {
      requestAnimationFrame(syncAudioBodyState);
    }, true);
  }

  function syncGenerationBodyState() {
    if (typeof state === 'undefined') return;
    const hasRunning = (state.jobs || []).some(j => ['queued', 'running'].includes(j.status));
    document.body.classList.toggle('studio-generating', hasRunning);
  }

  // 7. Auto-Close Overflow Popover Menus (.card-more-menu) When Clicking Outside
  document.addEventListener('click', ev => {
    document.querySelectorAll('details.card-more-menu[open], details.review-more-actions[open]').forEach(menu => {
      if (!menu.contains(ev.target)) menu.open = false;
    });
  });

  // Wire into lifecycle events
  window.addEventListener('voice-page-change', () => {
    requestAnimationFrame(() => {
      syncAllGliders(true);
      staggerActiveCards();
    });
  });

  window.addEventListener('voice-context-change', () => {
    requestAnimationFrame(() => {
      syncAllGliders(true);
      const activePane = document.querySelector('#page-voices.active .voice-workspace-pane:not([hidden])');
      if (activePane) staggerActiveCards(activePane);
    });
  });

  window.addEventListener('voice-data-ready', () => {
    syncGenerationBodyState();
    requestAnimationFrame(() => syncAllGliders(false));
  });

  window.addEventListener('resize', () => syncAllGliders(false), { passive: true });

  upgradeTransportEqualizer();
  requestAnimationFrame(() => {
    syncAllGliders(false);
    staggerActiveCards();
  });

  window.voiceMotionUI = { syncAllGliders, staggerActiveCards };
})();

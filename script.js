(function () {
  const root = document.documentElement;
  const toggleBtn = document.getElementById('theme-toggle');
  const toggleLabel = document.getElementById('theme-toggle-label');

  function syncThemeButton(theme) {
    if (!toggleBtn || !toggleLabel) return;
    const isDark = theme === 'dark';
    toggleBtn.setAttribute('aria-pressed', String(isDark));
    toggleBtn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    toggleLabel.textContent = isDark ? 'Light' : 'Dark';
  }

  let redrawMatrix = null;

  function applyTheme(theme, persist) {
    root.setAttribute('data-theme', theme);
    syncThemeButton(theme);
    if (persist) {
      try { localStorage.setItem('theme', theme); } catch (e) {}
    }
    if (redrawMatrix) {
      redrawMatrix();
    }
  }

  const initialTheme = root.getAttribute('data-theme') || 'light';
  syncThemeButton(initialTheme);

  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      const current = root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark', true);
    });
  }

  // Follow system theme changes only when the visitor has not made an explicit choice
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = function (e) {
      let stored = null;
      try { stored = localStorage.getItem('theme'); } catch (err) {}
      if (!stored) {
        applyTheme(e.matches ? 'dark' : 'light', false);
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', onSystemChange);
    }
  }

  // Expandable details (per-item + section-level toggle, shared by Publications & Experience)
  function setDetailState(button, open) {
    const targetId = button.getAttribute('data-details-toggle');
    const panel = targetId ? document.getElementById(targetId) : null;
    if (!panel) return;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Hide details' : 'Details';
  }

  document.querySelectorAll('[data-expand-group]').forEach(function (expandAllBtn) {
    const group = expandAllBtn.getAttribute('data-expand-group');
    const groupButtons = Array.from(
      document.querySelectorAll('[data-details-toggle][data-group="' + group + '"]')
    );

    function syncExpandAllButton() {
      if (groupButtons.length === 0) return;
      const allOpen = groupButtons.every(function (btn) {
        return btn.getAttribute('aria-expanded') === 'true';
      });
      expandAllBtn.setAttribute('aria-pressed', String(allOpen));
      expandAllBtn.textContent = allOpen ? 'Collapse all' : 'Expand all';
    }

    groupButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        const isOpen = button.getAttribute('aria-expanded') === 'true';
        setDetailState(button, !isOpen);
        syncExpandAllButton();
      });
    });

    expandAllBtn.addEventListener('click', function () {
      const allOpen = expandAllBtn.getAttribute('aria-pressed') === 'true';
      groupButtons.forEach(function (button) {
        setDetailState(button, !allOpen);
      });
      syncExpandAllButton();
    });
  });

  // Sort publications (Citations default vs. Date) + show/hide beyond the top 5
  const pubList = document.getElementById('pub-list');
  const showOlderBtn = document.getElementById('pub-show-older');
  const sortButtons = Array.from(document.querySelectorAll('[data-pub-sort]'));

  if (pubList) {
    const visibleLimit = showOlderBtn
      ? Number(showOlderBtn.getAttribute('data-visible-limit')) || 5
      : 5;
    let currentSort = 'citations';
    let isOlderExpanded = false;

    function updateShowOlderLabel(hiddenCount) {
      if (!showOlderBtn) return;
      const labelEl = showOlderBtn.querySelector('.pub-more__label');
      if (!labelEl) return;
      const noun = hiddenCount === 1 ? 'publication' : 'publications';
      if (isOlderExpanded) {
        labelEl.textContent = 'Show fewer publications';
      } else {
        const qualifier = currentSort === 'date' ? 'older' : 'more';
        labelEl.textContent = 'Show ' + hiddenCount + ' ' + qualifier + ' ' + noun;
      }
    }

    function applyPublicationVisibility() {
      const items = Array.from(pubList.querySelectorAll(':scope > li.pub'));
      items.forEach(function (item, idx) {
        const isOverflow = idx >= visibleLimit;
        item.classList.toggle('pub--older', isOverflow);
        item.hidden = isOverflow && !isOlderExpanded;
      });
      const hiddenCount = Math.max(0, items.length - visibleLimit);
      updateShowOlderLabel(hiddenCount);
    }

    function sortPublications(mode) {
      currentSort = mode;
      const items = Array.from(pubList.querySelectorAll(':scope > li.pub'));
      items.sort(function (a, b) {
        const citesA = Number(a.getAttribute('data-citations')) || 0;
        const citesB = Number(b.getAttribute('data-citations')) || 0;
        const dateA = a.getAttribute('data-date') || ((a.getAttribute('data-year') || '0000') + '-00');
        const dateB = b.getAttribute('data-date') || ((b.getAttribute('data-year') || '0000') + '-00');
        const orderA = Number(a.getAttribute('data-order')) || 0;
        const orderB = Number(b.getAttribute('data-order')) || 0;

        if (mode === 'date') {
          if (dateB !== dateA) return dateB > dateA ? 1 : -1;
          return (citesB - citesA) || (orderA - orderB);
        }
        if (citesB !== citesA) return citesB - citesA;
        if (dateB !== dateA) return dateB > dateA ? 1 : -1;
        return orderA - orderB;
      });

      items.forEach(function (item) {
        pubList.appendChild(item);
      });

      sortButtons.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-pub-sort') === mode));
      });

      applyPublicationVisibility();
    }

    sortButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const mode = btn.getAttribute('data-pub-sort');
        if (mode && mode !== currentSort) {
          sortPublications(mode);
        }
      });
    });

    if (showOlderBtn) {
      showOlderBtn.addEventListener('click', function () {
        isOlderExpanded = !isOlderExpanded;
        showOlderBtn.setAttribute('aria-expanded', String(isOlderExpanded));
        applyPublicationVisibility();
      });
    }
  }

  // Expandable Life items (with lazy play/pause for embedded video)
  document.querySelectorAll('[data-life-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      const targetId = button.getAttribute('data-life-toggle');
      const panel = targetId ? document.getElementById(targetId) : null;
      if (!panel) return;

      const isOpen = button.getAttribute('aria-expanded') === 'true';
      const nextOpen = !isOpen;
      panel.hidden = !nextOpen;
      button.setAttribute('aria-expanded', String(nextOpen));

      const video = panel.querySelector('video');
      if (video) {
        if (nextOpen) {
          const playPromise = video.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function () {});
          }
        } else {
          video.pause();
        }
      }
    });
  });

  // Allow clicking the 3D CT video to pause/resume for closer inspection
  document.querySelectorAll('.life-media__video').forEach(function (video) {
    video.addEventListener('click', function () {
      if (video.paused) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(function () {});
        }
      } else {
        video.pause();
      }
    });
  });

  // Inline BibTeX drawers
  document.querySelectorAll('[data-bib-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      const targetId = button.getAttribute('data-bib-toggle');
      const drawer = targetId ? document.getElementById(targetId) : null;
      if (!drawer) return;

      const isOpen = !drawer.hidden;
      drawer.hidden = isOpen;
      button.setAttribute('aria-expanded', String(!isOpen));
    });
  });

  // Copy BibTeX to clipboard
  document.querySelectorAll('[data-copy-target]').forEach(function (button) {
    button.addEventListener('click', function () {
      const targetId = button.getAttribute('data-copy-target');
      const codeEl = targetId ? document.getElementById(targetId) : null;
      if (!codeEl) return;

      const text = codeEl.textContent || '';
      const finish = function (label) {
        button.textContent = label;
        window.setTimeout(function () {
          button.textContent = 'Copy';
        }, 1600);
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { finish('Copied'); },
          function () { finish('Copy failed'); }
        );
      } else {
        const range = document.createRange();
        range.selectNodeContents(codeEl);
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(range);
          try {
            document.execCommand('copy');
            finish('Copied');
          } catch (err) {
            finish('Copy failed');
          }
          sel.removeAllRanges();
        }
      }
    });
  });

  // Minimal theme-aware cmatrix waterfall below portrait (side-by-side on mobile)
  // Easter egg: clicking accelerates it; 5th click bursts across the entire page.
  const matrixCanvas = document.getElementById('cmatrix-canvas');
  if (matrixCanvas && matrixCanvas.getContext) {
    const ctx = matrixCanvas.getContext('2d');
    const glyphs = '010101010101∂∇λΣαβπ∈⊕·';
    const fontSize = 12;
    const colWidth = 11;
    const rowHeight = 14;
    const baseStepMs = 42; // ~24 fps default

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const speedStages = [
      { mult: 1.0, stepMs: baseStepMs, accentChance: 0.34, mutateChance: 0.05 },
      { mult: 1.45, stepMs: 34, accentChance: 0.46, mutateChance: 0.08 },
      { mult: 2.05, stepMs: 26, accentChance: 0.6, mutateChance: 0.12 },
      { mult: 2.9, stepMs: 20, accentChance: 0.76, mutateChance: 0.16 },
      { mult: 3.9, stepMs: 16, accentChance: 0.9, mutateChance: 0.22 },
    ];

    let clickStage = 0;
    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let drops = [];
    let rafId = null;
    let lastTick = 0;
    let isVisible = true;
    let palette = null;

    // Full-page takeover state
    let takeoverCanvas = null;
    let takeoverCtx = null;
    let takeoverExitBtn = null;
    let takeoverRaf = null;
    let takeoverLastTick = 0;
    let takeoverWidth = 0;
    let takeoverHeight = 0;
    let takeoverCols = 0;
    let takeoverRows = 0;
    let takeoverDrops = [];
    let burstParticles = [];
    let takeoverResizeHandler = null;
    let takeoverKeyHandler = null;

    function randomGlyph() {
      return glyphs.charAt(Math.floor(Math.random() * glyphs.length));
    }

    function currentStageConfig() {
      const cfg = speedStages[Math.min(clickStage, speedStages.length - 1)];
      return {
        mult: cfg.mult,
        stepMs: prefersReducedMotion ? Math.max(cfg.stepMs * 2, 48) : cfg.stepMs,
        accentChance: cfg.accentChance,
        mutateChance: cfg.mutateChance,
      };
    }

    function readPalette() {
      const isDark = root.getAttribute('data-theme') === 'dark';
      return isDark
        ? {
            accent: '224, 122, 116',
            ink: '236, 235, 230',
            muted: '158, 155, 146',
            headAlpha: 0.88,
            trailMax: 0.44,
          }
        : {
            accent: '143, 36, 40',
            ink: '22, 22, 20',
            muted: '98, 95, 88',
            headAlpha: 0.84,
            trailMax: 0.42,
          };
    }

    function makeDrop(initialSpread, totalRows, stageCfg) {
      const length = 4 + Math.floor(Math.random() * 5);
      const y = initialSpread
        ? Math.random() * (totalRows + length) - length * 0.5
        : -(Math.random() * Math.max(4, totalRows * 0.8));
      return {
        y: y,
        baseSpeed: 0.65 + Math.random() * 0.65,
        length: length,
        accented: Math.random() < stageCfg.accentChance,
        cells: new Map(),
      };
    }

    function resize() {
      const rect = matrixCanvas.getBoundingClientRect();
      const nextW = Math.floor(rect.width);
      const nextH = Math.floor(rect.height);
      if (nextW <= 0 || nextH <= 0) return;
      if (nextW === width && nextH === height && drops.length > 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      matrixCanvas.width = Math.round(nextW * dpr);
      matrixCanvas.height = Math.round(nextH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      width = nextW;
      height = nextH;
      const nextCols = Math.max(4, Math.floor(width / colWidth));
      rows = Math.max(4, Math.ceil(height / rowHeight));
      const cfg = currentStageConfig();

      if (nextCols !== cols || drops.length === 0) {
        cols = nextCols;
        drops = Array.from({ length: cols }, function () {
          return makeDrop(true, rows, cfg);
        });
      }

      palette = readPalette();
      draw();
      start();
    }

    function draw() {
      if (!palette || width <= 0 || height <= 0) return;
      const cfg = currentStageConfig();
      ctx.clearRect(0, 0, width, height);
      ctx.font = '400 ' + fontSize + 'px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      const xOffset = (width - cols * colWidth) * 0.5 + colWidth * 0.5;

      for (let c = 0; c < cols; c++) {
        const drop = drops[c];
        const headRow = Math.floor(drop.y);
        const x = xOffset + c * colWidth;

        for (let k = 0; k < drop.length; k++) {
          const r = headRow - k;
          if (r < -1 || r > rows) continue;

          if (!drop.cells.has(r) || (k > 0 && Math.random() < cfg.mutateChance)) {
            drop.cells.set(r, randomGlyph());
          }
          const ch = drop.cells.get(r);
          const yPx = r * rowHeight;

          if (k === 0) {
            const rgb = drop.accented ? palette.accent : palette.ink;
            ctx.fillStyle = 'rgba(' + rgb + ', ' + palette.headAlpha + ')';
          } else {
            const t = 1 - k / drop.length;
            const alpha = (0.07 + palette.trailMax * t * t).toFixed(3);
            ctx.fillStyle = 'rgba(' + palette.muted + ', ' + alpha + ')';
          }
          ctx.fillText(ch, x, yPx);
        }
      }
    }

    function step() {
      const cfg = currentStageConfig();
      for (let c = 0; c < cols; c++) {
        const drop = drops[c];
        drop.y += drop.baseSpeed * cfg.mult;
        const tailRow = Math.floor(drop.y) - drop.length;
        if (drop.cells.size > drop.length + 4) {
          drop.cells.forEach(function (_, key) {
            if (key < tailRow) drop.cells.delete(key);
          });
        }
        if (tailRow > rows + 1) {
          drops[c] = makeDrop(false, rows, cfg);
        }
      }
    }

    function loop(ts) {
      if (!isVisible || document.hidden) {
        rafId = null;
        return;
      }
      const cfg = currentStageConfig();
      if (lastTick === 0 || ts - lastTick >= cfg.stepMs) {
        lastTick = ts;
        step();
        draw();
      }
      rafId = window.requestAnimationFrame(loop);
    }

    function start() {
      if (rafId !== null || !isVisible || document.hidden) return;
      lastTick = 0;
      rafId = window.requestAnimationFrame(loop);
    }

    function stop() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    // --- Full-page explosion & takeover ---
    function resizeTakeover() {
      if (!takeoverCanvas || !takeoverCtx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      takeoverCanvas.width = Math.round(nextW * dpr);
      takeoverCanvas.height = Math.round(nextH * dpr);
      takeoverCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      takeoverWidth = nextW;
      takeoverHeight = nextH;
      const fsColW = 16;
      const fsRowH = 18;
      takeoverCols = Math.max(12, Math.floor(nextW / fsColW));
      takeoverRows = Math.max(12, Math.ceil(nextH / fsRowH));

      takeoverDrops = Array.from({ length: takeoverCols }, function () {
        const length = 7 + Math.floor(Math.random() * 10);
        return {
          y: -(Math.random() * takeoverRows * 1.15),
          speed: 0.75 + Math.random() * 1.15,
          length: length,
          accented: Math.random() < 0.42,
          cells: new Map(),
        };
      });
    }

    function drawTakeover() {
      if (!takeoverCtx || !palette) return;
      const fsColW = 16;
      const fsRowH = 18;

      takeoverCtx.clearRect(0, 0, takeoverWidth, takeoverHeight);
      takeoverCtx.font = '500 13px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
      takeoverCtx.textAlign = 'center';
      takeoverCtx.textBaseline = 'top';

      // Draw full-screen matrix rain
      const xOffset = (takeoverWidth - takeoverCols * fsColW) * 0.5 + fsColW * 0.5;
      for (let c = 0; c < takeoverCols; c++) {
        const drop = takeoverDrops[c];
        const headRow = Math.floor(drop.y);
        const x = xOffset + c * fsColW;

        for (let k = 0; k < drop.length; k++) {
          const r = headRow - k;
          if (r < -1 || r > takeoverRows) continue;

          if (!drop.cells.has(r) || (k > 0 && Math.random() < 0.08)) {
            drop.cells.set(r, randomGlyph());
          }
          const ch = drop.cells.get(r);
          const yPx = r * fsRowH;

          if (k === 0) {
            const rgb = drop.accented ? palette.accent : palette.ink;
            takeoverCtx.fillStyle = 'rgba(' + rgb + ', 0.78)';
          } else {
            const t = 1 - k / drop.length;
            const alpha = (0.04 + 0.34 * t * t).toFixed(3);
            takeoverCtx.fillStyle = 'rgba(' + palette.muted + ', ' + alpha + ')';
          }
          takeoverCtx.fillText(ch, x, yPx);
        }
      }

      // Draw radial explosion particles from the waterfall origin
      if (burstParticles.length > 0) {
        takeoverCtx.font = '600 15px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        for (let i = 0; i < burstParticles.length; i++) {
          const p = burstParticles[i];
          const rgb = p.accented ? palette.accent : palette.ink;
          takeoverCtx.fillStyle = 'rgba(' + rgb + ', ' + Math.max(0, p.life).toFixed(3) + ')';
          takeoverCtx.fillText(p.ch, p.x, p.y);
        }
      }
    }

    function stepTakeover() {
      for (let c = 0; c < takeoverCols; c++) {
        const drop = takeoverDrops[c];
        drop.y += drop.speed;
        const tailRow = Math.floor(drop.y) - drop.length;
        if (drop.cells.size > drop.length + 5) {
          drop.cells.forEach(function (_, key) {
            if (key < tailRow) drop.cells.delete(key);
          });
        }
        if (tailRow > takeoverRows + 2) {
          drop.y = -(Math.random() * 10);
          drop.speed = 0.75 + Math.random() * 1.15;
          drop.accented = Math.random() < 0.42;
          drop.cells.clear();
        }
      }

      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const p = burstParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.45;
        p.vx *= 0.985;
        p.life -= p.decay;
        if (p.life <= 0) {
          burstParticles.splice(i, 1);
        }
      }
    }

    function takeoverLoop(ts) {
      if (!takeoverCanvas || document.hidden) {
        takeoverRaf = null;
        return;
      }
      const fsStep = prefersReducedMotion ? 56 : 28;
      if (takeoverLastTick === 0 || ts - takeoverLastTick >= fsStep) {
        takeoverLastTick = ts;
        stepTakeover();
        drawTakeover();
      }
      takeoverRaf = window.requestAnimationFrame(takeoverLoop);
    }

    function stopTakeover() {
      if (takeoverRaf !== null) {
        window.cancelAnimationFrame(takeoverRaf);
        takeoverRaf = null;
      }
      if (takeoverCanvas && takeoverCanvas.parentNode) {
        takeoverCanvas.parentNode.removeChild(takeoverCanvas);
      }
      if (takeoverExitBtn && takeoverExitBtn.parentNode) {
        takeoverExitBtn.parentNode.removeChild(takeoverExitBtn);
      }
      if (takeoverResizeHandler) {
        window.removeEventListener('resize', takeoverResizeHandler);
        takeoverResizeHandler = null;
      }
      if (takeoverKeyHandler) {
        document.removeEventListener('keydown', takeoverKeyHandler);
        takeoverKeyHandler = null;
      }
      takeoverCanvas = null;
      takeoverCtx = null;
      takeoverExitBtn = null;
      burstParticles = [];
      clickStage = 0;

      // Reset small waterfall gently back to calm default cadence
      const cfg = currentStageConfig();
      drops = Array.from({ length: cols }, function () {
        return makeDrop(true, rows, cfg);
      });
      draw();
      start();
    }

    function launchTakeover(originRect) {
      if (takeoverCanvas) return;

      takeoverCanvas = document.createElement('canvas');
      takeoverCanvas.className = 'matrix-takeover';
      takeoverCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(takeoverCanvas);
      takeoverCtx = takeoverCanvas.getContext('2d');

      takeoverExitBtn = document.createElement('button');
      takeoverExitBtn.type = 'button';
      takeoverExitBtn.className = 'matrix-exit';
      takeoverExitBtn.textContent = 'Reset matrix (Esc)';
      takeoverExitBtn.addEventListener('click', stopTakeover);
      document.body.appendChild(takeoverExitBtn);

      resizeTakeover();

      // Seed radial explosion burst from the waterfall's screen center
      const cx = originRect.left + originRect.width * 0.5;
      const cy = originRect.top + originRect.height * 0.5;
      burstParticles = Array.from({ length: 96 }, function () {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 19;
        return {
          x: cx + (Math.random() - 0.5) * originRect.width * 0.5,
          y: cy + (Math.random() - 0.5) * originRect.height * 0.5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3,
          ch: randomGlyph(),
          accented: Math.random() < 0.65,
          life: 1.0,
          decay: 0.022 + Math.random() * 0.024,
        };
      });

      takeoverResizeHandler = resizeTakeover;
      window.addEventListener('resize', takeoverResizeHandler);

      takeoverKeyHandler = function (e) {
        if (e.key === 'Escape') {
          stopTakeover();
        }
      };
      document.addEventListener('keydown', takeoverKeyHandler);

      takeoverLastTick = 0;
      takeoverRaf = window.requestAnimationFrame(takeoverLoop);
    }

    matrixCanvas.addEventListener('click', function () {
      if (takeoverCanvas) {
        stopTakeover();
        return;
      }
      clickStage += 1;
      if (clickStage >= 5) {
        launchTakeover(matrixCanvas.getBoundingClientRect());
        return;
      }
      // Immediately boost existing drops' crimson energy and step once for instant tactile feedback
      const cfg = currentStageConfig();
      for (let c = 0; c < drops.length; c++) {
        if (Math.random() < cfg.accentChance) {
          drops[c].accented = true;
        }
      }
      step();
      draw();
      start();
    });

    redrawMatrix = function () {
      palette = readPalette();
      draw();
      if (takeoverCanvas) {
        drawTakeover();
      }
    };

    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(resize);
      ro.observe(matrixCanvas.parentElement || matrixCanvas);
    } else {
      window.addEventListener('resize', resize);
    }

    if ('IntersectionObserver' in window) {
      const target = matrixCanvas.closest('.intro') || matrixCanvas.parentElement || matrixCanvas;
      const io = new IntersectionObserver(function (entries) {
        isVisible = entries.some(function (entry) { return entry.isIntersecting; });
        if (isVisible) start();
        else stop();
      });
      io.observe(target);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stop();
        if (takeoverRaf !== null) {
          window.cancelAnimationFrame(takeoverRaf);
          takeoverRaf = null;
        }
      } else {
        start();
        if (takeoverCanvas && takeoverRaf === null) {
          takeoverLastTick = 0;
          takeoverRaf = window.requestAnimationFrame(takeoverLoop);
        }
      }
    });

    resize();
    start();
  }
})();

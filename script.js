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
  const matrixCanvas = document.getElementById('cmatrix-canvas');
  if (matrixCanvas && matrixCanvas.getContext) {
    const ctx = matrixCanvas.getContext('2d');
    const glyphs = '010101010101∂∇λΣαβπ∈⊕·';
    const fontSize = 12;
    const colWidth = 11;
    const rowHeight = 14;
    const stepMs = 42; // ~24 fps, brisk fluid waterfall cadence

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Gently slow cadence under reduced motion instead of freezing completely
    const effectiveStepMs = prefersReducedMotion ? 95 : stepMs;

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let drops = [];
    let rafId = null;
    let lastTick = 0;
    let isVisible = true;
    let palette = null;

    function randomGlyph() {
      return glyphs.charAt(Math.floor(Math.random() * glyphs.length));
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

    function makeDrop(initialSpread) {
      const length = 4 + Math.floor(Math.random() * 5);
      const y = initialSpread
        ? Math.random() * (rows + length) - length * 0.5
        : -(Math.random() * Math.max(4, rows * 0.8));
      return {
        y: y,
        speed: 0.65 + Math.random() * 0.65,
        length: length,
        accented: Math.random() < 0.34,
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

      if (nextCols !== cols || drops.length === 0) {
        cols = nextCols;
        drops = Array.from({ length: cols }, function () {
          return makeDrop(true);
        });
      }

      palette = readPalette();
      draw();
      start();
    }

    function draw() {
      if (!palette || width <= 0 || height <= 0) return;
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

          if (!drop.cells.has(r) || (k > 0 && Math.random() < 0.05)) {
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
      for (let c = 0; c < cols; c++) {
        const drop = drops[c];
        drop.y += drop.speed;
        const tailRow = Math.floor(drop.y) - drop.length;
        if (drop.cells.size > drop.length + 4) {
          drop.cells.forEach(function (_, key) {
            if (key < tailRow) drop.cells.delete(key);
          });
        }
        if (tailRow > rows + 1) {
          drops[c] = makeDrop(false);
        }
      }
    }

    function loop(ts) {
      if (!isVisible || document.hidden) {
        rafId = null;
        return;
      }
      if (lastTick === 0 || ts - lastTick >= effectiveStepMs) {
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

    redrawMatrix = function () {
      palette = readPalette();
      draw();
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
      if (document.hidden) stop();
      else start();
    });

    resize();
    start();
  }
})();

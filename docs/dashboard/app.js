/* RANDOM.JO Stage Engine — Editorial Dossier Interactive Controller
 * Zero dependencies · Works identically on file://, Vite dev server, and GitHub Pages.
 */
(function () {
  'use strict';

  const DATA = window.RANDOMJO_DASHBOARD_DATA;
  if (!DATA) return;

  const {
    SHOTS,
    COMPARISONS,
    GATES,
    LANES,
    DEFAULT_ROADMAP,
    CONTROLS,
    ARCHITECTURE_TREE,
    BUDGET
  } = DATA;

  /* ========================================================================
     UTILITIES
     ======================================================================== */

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function cloneData(obj) {
    if (typeof structuredClone === 'function') return structuredClone(obj);
    return JSON.parse(JSON.stringify(obj));
  }

  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function downloadBlob(content, mime, filename) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ========================================================================
     1. MODERN WEB GUIDANCE 2-STATE DARK MODE TOGGLE
     ======================================================================== */

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const themeToggleBtn = document.getElementById('themeToggle');
  const darkMql = window.matchMedia('(prefers-color-scheme: dark)');

  function getStoredScheme() {
    try {
      const val = localStorage.getItem('color-scheme');
      return val === 'light' || val === 'dark' ? val : null;
    } catch (_) {
      return null;
    }
  }

  function getRenderedScheme() {
    const metaVal = colorSchemeMeta ? colorSchemeMeta.content : 'light dark';
    if (metaVal === 'light' || metaVal === 'dark') return metaVal;
    return darkMql.matches ? 'dark' : 'light';
  }

  function applySchemeMeta(value) {
    if (colorSchemeMeta) {
      colorSchemeMeta.content = value === 'light' || value === 'dark' ? value : 'light dark';
    }
    updateThemeButtonAria();
  }

  function updateThemeButtonAria() {
    if (!themeToggleBtn) return;
    const rendered = getRenderedScheme();
    const label = rendered === 'dark'
      ? 'Switch to Paper light theme'
      : 'Switch to Carbon dark theme';
    themeToggleBtn.setAttribute('aria-label', label);
    themeToggleBtn.title = label;
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', function () {
      const rendered = getRenderedScheme();
      const target = rendered === 'dark' ? 'light' : 'dark';
      const osScheme = darkMql.matches ? 'dark' : 'light';

      if (target !== osScheme) {
        try { localStorage.setItem('color-scheme', target); } catch (_) {}
        applySchemeMeta(target);
      } else {
        try { localStorage.removeItem('color-scheme'); } catch (_) {}
        applySchemeMeta('light dark');
      }

      showToast(target === 'dark' ? 'Switched to Studio Carbon' : 'Switched to Archival Paper');
    });
  }

  darkMql.addEventListener('change', function () {
    // Never remove a stored override on OS change; only refresh button aria label.
    updateThemeButtonAria();
  });

  window.addEventListener('storage', function (event) {
    if (event.key === 'color-scheme') {
      applySchemeMeta(getStoredScheme() || 'light dark');
    }
  });

  applySchemeMeta(getStoredScheme() || 'light dark');

  /* ========================================================================
     2. HASH-SYNCED 4-TAB CONTROLLER (WITH ROVING TABINDEX + beforematch)
     ======================================================================== */

  const tablist = document.querySelector('.primary-tabs[role="tablist"]');
  const tabs = Array.from(document.querySelectorAll('.primary-tabs [role="tab"]'));
  const panels = Array.from(document.querySelectorAll('main > [role="tabpanel"]'));
  const validTabIds = tabs.map(function (t) { return t.dataset.tab; });

  function activateTab(tabId, options) {
    const opts = Object.assign({ focus: false, scrollTop: false, updateHash: true }, options);
    if (validTabIds.indexOf(tabId) === -1) tabId = 'overview';

    let selectedTab = null;
    tabs.forEach(function (tab) {
      const isSelected = tab.dataset.tab === tabId;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      if (isSelected) selectedTab = tab;
    });

    panels.forEach(function (panel) {
      const isSelected = panel.dataset.panel === tabId;
      if (isSelected) {
        panel.removeAttribute('hidden');
      } else {
        panel.setAttribute('hidden', 'until-found');
      }
    });

    if (selectedTab) {
      try {
        selectedTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch (_) {}
      if (opts.focus) selectedTab.focus();
    }

    if (opts.updateHash && window.location.hash !== '#' + tabId) {
      try {
        history.replaceState(null, '', '#' + tabId);
      } catch (_) {
        window.location.hash = tabId;
      }
    }

    if (opts.scrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activateTab(tab.dataset.tab, { focus: false, scrollTop: true, updateHash: true });
    });
  });

  if (tablist) {
    tablist.addEventListener('keydown', function (event) {
      const currentIdx = tabs.indexOf(document.activeElement);
      if (currentIdx === -1) return;

      let nextIdx = -1;
      if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = tabs.length - 1;

      if (nextIdx !== -1) {
        event.preventDefault();
        activateTab(tabs[nextIdx].dataset.tab, { focus: true, scrollTop: false, updateHash: true });
      }
    });
  }

  // Find-in-Page beforematch sync for hidden="until-found" panels
  panels.forEach(function (panel) {
    panel.addEventListener('beforematch', function () {
      activateTab(panel.dataset.panel, { focus: false, scrollTop: false, updateHash: true });
    });
  });

  // Jump buttons & brand link
  document.querySelectorAll('[data-jump-tab], [data-nav-tab]').forEach(function (el) {
    el.addEventListener('click', function (event) {
      const target = el.dataset.jumpTab || el.dataset.navTab;
      if (!target) return;
      event.preventDefault();
      activateTab(target, { focus: false, scrollTop: true, updateHash: true });
    });
  });

  function syncFromHash() {
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    if (validTabIds.indexOf(hash) !== -1) {
      activateTab(hash, { focus: false, scrollTop: false, updateHash: false });
    }
  }

  window.addEventListener('hashchange', syncFromHash);
  syncFromHash();

  /* ========================================================================
     3. BEFORE -> AFTER OPTICAL COMPARISON SCRUBBER
     ======================================================================== */

  const comparePresetsEl = document.getElementById('comparePresets');
  const compareStageEl = document.getElementById('compareStage');
  const compareRangeEl = document.getElementById('compareRange');
  const compareBeforeImg = document.getElementById('compareBeforeImg');
  const compareAfterImg = document.getElementById('compareAfterImg');
  const compareBeforeTitle = document.getElementById('compareBeforeTitle');
  const compareBeforeMeta = document.getElementById('compareBeforeMeta');
  const compareAfterTitle = document.getElementById('compareAfterTitle');
  const compareAfterMeta = document.getElementById('compareAfterMeta');
  const compareStampBefore = document.getElementById('compareStampBefore');
  const compareStampAfter = document.getElementById('compareStampAfter');
  const comparePctEl = document.getElementById('comparePct');
  const compareNoteEl = document.getElementById('compareNote');

  let activeComparisonId = COMPARISONS[0] ? COMPARISONS[0].id : '';

  function setComparisonSplit(val) {
    const clamped = Math.max(0, Math.min(100, Number(val) || 0));
    if (compareStageEl) compareStageEl.style.setProperty('--split', clamped + '%');
    if (comparePctEl) comparePctEl.textContent = 'SPLIT ' + clamped + '%';
    if (compareRangeEl && Number(compareRangeEl.value) !== clamped) {
      compareRangeEl.value = String(clamped);
    }
  }

  function applyComparisonPreset(id) {
    const preset = COMPARISONS.find(function (c) { return c.id === id; }) || COMPARISONS[0];
    if (!preset) return;
    activeComparisonId = preset.id;

    if (compareBeforeImg) {
      compareBeforeImg.src = preset.before.src;
      compareBeforeImg.alt = preset.before.alt;
    }
    if (compareAfterImg) {
      compareAfterImg.src = preset.after.src;
      compareAfterImg.alt = preset.after.alt;
    }
    if (compareBeforeTitle) compareBeforeTitle.textContent = preset.before.title;
    if (compareBeforeMeta) compareBeforeMeta.textContent = preset.before.meta;
    if (compareAfterTitle) compareAfterTitle.textContent = preset.after.title;
    if (compareAfterMeta) compareAfterMeta.textContent = preset.after.meta;
    if (compareStampBefore) compareStampBefore.textContent = preset.before.stamp || 'BEFORE';
    if (compareStampAfter) compareStampAfter.textContent = preset.after.stamp || 'AFTER';
    if (compareNoteEl) compareNoteEl.textContent = preset.note;

    if (comparePresetsEl) {
      comparePresetsEl.querySelectorAll('.preset-btn').forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.preset === preset.id));
      });
    }

    setComparisonSplit(50);
  }

  if (comparePresetsEl) {
    COMPARISONS.forEach(function (preset) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn';
      btn.dataset.preset = preset.id;
      btn.setAttribute('aria-pressed', String(preset.id === activeComparisonId));
      btn.textContent = preset.label;
      btn.addEventListener('click', function () {
        applyComparisonPreset(preset.id);
      });
      comparePresetsEl.appendChild(btn);
    });
  }

  if (compareRangeEl) {
    compareRangeEl.addEventListener('input', function (event) {
      setComparisonSplit(event.target.value);
    });
  }

  applyComparisonPreset(activeComparisonId);

  /* ========================================================================
     4. GATE CHRONICLE TABLE RENDERER
     ======================================================================== */

  const gateTableBody = document.getElementById('gateTableBody');
  if (gateTableBody) {
    GATES.forEach(function (row) {
      const tr = document.createElement('tr');

      const thPhase = document.createElement('th');
      thPhase.scope = 'row';
      thPhase.textContent = row.phase;

      const tdMilestone = document.createElement('td');
      tdMilestone.textContent = row.milestone;

      const tdStatus = document.createElement('td');
      const statusMark = document.createElement('span');
      statusMark.className = 'status-mark is-' + row.statusKind;
      statusMark.textContent = row.status;
      tdStatus.appendChild(statusMark);

      const tdScore = document.createElement('td');
      tdScore.className = 'gate-score';
      tdScore.textContent = row.score;

      const tdTelemetry = document.createElement('td');
      tdTelemetry.className = 'gate-telemetry';
      tdTelemetry.textContent = row.telemetry;

      const tdHighlights = document.createElement('td');
      tdHighlights.className = 'gate-highlights';
      tdHighlights.textContent = row.highlights;

      tr.append(thPhase, tdMilestone, tdStatus, tdScore, tdTelemetry, tdHighlights);
      gateTableBody.appendChild(tr);
    });
  }

  /* ========================================================================
     5. VISUAL ARCHIVE & CINEMA LIGHTBOX (<dialog closedby="any">)
     ======================================================================== */

  const galleryGrid = document.getElementById('galleryGrid');
  const lightbox = document.getElementById('lightbox');
  const lbFig = document.getElementById('lbFig');
  const lbPhase = document.getElementById('lbPhase');
  const lbTitle = document.getElementById('lbTitle');
  const lbImg = document.getElementById('lbImg');
  const lbDesc = document.getElementById('lbDesc');
  const lbMeta = document.getElementById('lbMeta');
  const lbRawLink = document.getElementById('lbRawLink');

  let currentFilter = 'all';
  let currentMode = 'editorial';
  let lightboxPool = SHOTS.map(function (_, i) { return i; });
  let activeLightboxPos = 0;

  function renderLightboxShot() {
    const shotIdx = lightboxPool[activeLightboxPos];
    const shot = SHOTS[shotIdx];
    if (!shot) return;

    if (lbFig) lbFig.textContent = 'FIG. ' + shot.fig + ' / ' + pad2(SHOTS.length);
    if (lbPhase) lbPhase.textContent = shot.phase;
    if (lbTitle) lbTitle.textContent = shot.title;
    if (lbImg) {
      lbImg.src = shot.src;
      lbImg.alt = shot.title;
    }
    if (lbDesc) lbDesc.textContent = shot.desc;
    if (lbMeta) lbMeta.textContent = shot.score + ' · ' + shot.meta;
    if (lbRawLink) lbRawLink.href = shot.src;
  }

  function openLightbox(globalIndex, useAllShots) {
    if (!lightbox) return;
    if (useAllShots) {
      lightboxPool = SHOTS.map(function (_, i) { return i; });
    } else {
      lightboxPool = [];
      SHOTS.forEach(function (shot, idx) {
        if (currentFilter === 'all' || shot.cat === currentFilter) {
          lightboxPool.push(idx);
        }
      });
    }

    const pos = lightboxPool.indexOf(globalIndex);
    activeLightboxPos = pos >= 0 ? pos : 0;
    renderLightboxShot();
    lightbox.showModal();
  }

  function stepLightbox(delta) {
    if (!lightboxPool.length) return;
    activeLightboxPos = (activeLightboxPos + delta + lightboxPool.length) % lightboxPool.length;
    renderLightboxShot();
  }

  const lbPrevBtn = document.getElementById('lbPrev');
  const lbNextBtn = document.getElementById('lbNext');
  if (lbPrevBtn) lbPrevBtn.addEventListener('click', function () { stepLightbox(-1); });
  if (lbNextBtn) lbNextBtn.addEventListener('click', function () { stepLightbox(1); });

  if (lightbox) {
    lightbox.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepLightbox(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepLightbox(1);
      }
    });

    // Mandatory fallback for browsers without <dialog closedby="any"> support (e.g. Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      lightbox.addEventListener('click', function (event) {
        if (event.target !== lightbox) return;
        const rect = lightbox.getBoundingClientRect();
        const isDialogContent = (
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width
        );
        if (isDialogContent) return;
        lightbox.close();
      });
    }
  }

  // Hero featured plate opens exact shot (FIG. 17: 08_aaa_stage_left_side.png) in lightbox
  const heroShotIdx = SHOTS.findIndex(function (s) {
    return s.src === './screenshots/08_aaa_stage_left_side.png';
  });
  ['heroLightboxTrigger', 'heroInspectLink'].forEach(function (id) {
    const el = document.getElementById(id);
    if (el && heroShotIdx >= 0) {
      el.addEventListener('click', function () {
        openLightbox(heroShotIdx, true);
      });
    }
  });

  function renderGallery() {
    if (!galleryGrid) return;
    galleryGrid.className = 'gallery-grid mode-' + currentMode;
    galleryGrid.innerHTML = '';

    SHOTS.forEach(function (shot, idx) {
      const matches = currentFilter === 'all' || shot.cat === currentFilter;
      const card = document.createElement('article');
      card.className = 'shot-card' + (shot.featured && currentFilter === 'all' ? ' is-featured' : '');
      card.hidden = !matches;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', 'Inspect Fig. ' + shot.fig + ': ' + shot.title);

      const frame = document.createElement('div');
      frame.className = 'shot-frame';

      const img = document.createElement('img');
      img.src = shot.src;
      img.alt = shot.title;
      img.width = 1280;
      img.height = 720;
      img.loading = 'lazy';
      img.decoding = 'async';
      frame.appendChild(img);

      const caption = document.createElement('div');
      caption.className = 'shot-caption';

      const topline = document.createElement('div');
      topline.className = 'shot-topline';

      const figSpan = document.createElement('span');
      figSpan.textContent = 'FIG. ' + shot.fig + ' · ' + shot.phase;

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'shot-score-label';
      scoreSpan.textContent = shot.score;

      topline.append(figSpan, scoreSpan);

      const titleEl = document.createElement('h3');
      titleEl.className = 'shot-title';
      titleEl.textContent = shot.title;

      const descEl = document.createElement('p');
      descEl.className = 'shot-desc';
      descEl.textContent = shot.desc;

      const foot = document.createElement('div');
      foot.className = 'shot-foot';

      const metaSpan = document.createElement('span');
      metaSpan.textContent = shot.meta;

      const inspectSpan = document.createElement('span');
      inspectSpan.className = 'shot-inspect';
      inspectSpan.textContent = 'Inspect ↗';

      foot.append(metaSpan, inspectSpan);
      caption.append(topline, titleEl, descEl, foot);
      card.append(frame, caption);

      const open = function () { openLightbox(idx, false); };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      });

      galleryGrid.appendChild(card);
    });
  }

  document.querySelectorAll('#archiveFilters .filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentFilter = btn.dataset.filter || 'all';
      document.querySelectorAll('#archiveFilters .filter-btn').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderGallery();
    });
  });

  document.querySelectorAll('.mode-toggle .mode-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentMode = btn.dataset.mode || 'editorial';
      document.querySelectorAll('.mode-toggle .mode-btn').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      renderGallery();
    });
  });

  renderGallery();

  /* ========================================================================
     6. CO-DEV ROADMAP (LOCALSTORAGE v2 + v1 AUTO-MIGRATION + LANE MOVE)
     ======================================================================== */

  const STORAGE_KEY_V3 = 'randomjo_stage_roadmap_v3';
  const STORAGE_KEY_V2 = 'randomjo_stage_roadmap_v2';
  const STORAGE_KEY_V1 = 'randomjo_stage_roadmap_v1';
  const LANE_IDS = LANES.map(function (l) { return l.id; });

  function loadRoadmap() {
    try {
      const rawV3 = localStorage.getItem(STORAGE_KEY_V3);
      if (rawV3) {
        const parsed = JSON.parse(rawV3);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
      // Fresh Creator-First + Toneplay defaults, preserving any user-added custom tasks from v2/v1
      const fresh = cloneData(DEFAULT_ROADMAP);
      const legacyRaw = localStorage.getItem(STORAGE_KEY_V2) || localStorage.getItem(STORAGE_KEY_V1);
      if (legacyRaw) {
        const parsedLegacy = JSON.parse(legacyRaw);
        if (Array.isArray(parsedLegacy)) {
          parsedLegacy.forEach(function (item) {
            if (item && typeof item.id === 'string' && item.id.indexOf('custom-') === 0) {
              fresh.push(item);
            }
          });
        }
      }
      localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(fresh));
      return fresh;
    } catch (_) {}
    return cloneData(DEFAULT_ROADMAP);
  }

  let roadmapItems = loadRoadmap();

  function saveRoadmap() {
    try {
      localStorage.setItem(STORAGE_KEY_V3, JSON.stringify(roadmapItems));
    } catch (_) {}
  }

  const roadmapGrid = document.getElementById('roadmapGrid');
  const roadmapReadout = document.getElementById('roadmapReadout');
  const roadmapFill = document.getElementById('roadmapFill');

  function updateRoadmapStats() {
    const total = roadmapItems.length;
    const doneCount = roadmapItems.filter(function (item) { return item.done; }).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;

    if (roadmapReadout) {
      roadmapReadout.textContent = pad2(doneCount) + ' / ' + pad2(total) + ' DONE · ' + pct + '%';
    }
    if (roadmapFill) {
      roadmapFill.style.width = pct + '%';
    }
  }

  function moveItemLane(item, delta) {
    const currentIdx = LANE_IDS.indexOf(item.lane);
    if (currentIdx === -1) return;
    const targetIdx = currentIdx + delta;
    if (targetIdx < 0 || targetIdx >= LANE_IDS.length) return;

    const prevLane = item.lane;
    const nextLane = LANE_IDS[targetIdx];
    item.lane = nextLane;

    // Auto-sync done state when entering or leaving the Completed lane
    if (nextLane === 'done') {
      item.done = true;
    } else if (prevLane === 'done') {
      item.done = false;
    }

    saveRoadmap();
    renderRoadmap();
    const targetLaneObj = LANES[targetIdx];
    showToast('Moved to ' + targetLaneObj.index + ' ' + targetLaneObj.title);
  }

  function renderRoadmap() {
    if (!roadmapGrid) return;
    roadmapGrid.innerHTML = '';
    updateRoadmapStats();

    LANES.forEach(function (lane, laneIdx) {
      const items = roadmapItems.filter(function (it) { return it.lane === lane.id; });

      const col = document.createElement('section');
      col.className = 'lane';
      col.dataset.accent = lane.accent;
      col.setAttribute('aria-label', lane.title + ' Lane');

      const head = document.createElement('div');
      head.className = 'lane-head';

      const title = document.createElement('h3');
      title.className = 'lane-title';

      const idxSpan = document.createElement('span');
      idxSpan.className = 'lane-index';
      idxSpan.textContent = lane.index;

      title.append(idxSpan, document.createTextNode(lane.title));

      const count = document.createElement('span');
      count.className = 'lane-count';
      count.textContent = pad2(items.length);

      head.append(title, count);
      col.appendChild(head);

      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'rm-empty';
        empty.textContent = 'NO ITEMS IN LANE';
        col.appendChild(empty);
      }

      items.forEach(function (item) {
        const card = document.createElement('article');
        card.className = 'rm-card' + (item.done ? ' is-done' : '');

        const top = document.createElement('div');
        top.className = 'rm-top';

        const check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'rm-check';
        check.checked = Boolean(item.done);
        check.setAttribute('aria-label', 'Mark complete: ' + item.title);
        check.addEventListener('change', function (event) {
          item.done = event.target.checked;
          saveRoadmap();
          renderRoadmap();
        });

        const content = document.createElement('div');
        content.className = 'rm-content';

        const itemTitle = document.createElement('p');
        itemTitle.className = 'rm-title';
        itemTitle.textContent = item.title;

        const itemNote = document.createElement('p');
        itemNote.className = 'rm-note';
        itemNote.textContent = item.note || '';

        content.append(itemTitle, itemNote);
        top.append(check, content);

        const util = document.createElement('div');
        util.className = 'rm-util';

        const owner = document.createElement('span');
        owner.className = 'rm-owner';
        owner.textContent = item.owner || 'Co-Dev';

        const actions = document.createElement('div');
        actions.className = 'rm-actions';

        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'rm-icon-btn';
        prevBtn.textContent = '←';
        prevBtn.disabled = laneIdx === 0;
        prevBtn.title = laneIdx > 0 ? 'Move to ' + LANES[laneIdx - 1].title : 'First lane';
        prevBtn.setAttribute('aria-label', 'Move item to previous lane');
        prevBtn.addEventListener('click', function () { moveItemLane(item, -1); });

        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'rm-icon-btn';
        nextBtn.textContent = '→';
        nextBtn.disabled = laneIdx === LANES.length - 1;
        nextBtn.title = laneIdx < LANES.length - 1 ? 'Move to ' + LANES[laneIdx + 1].title : 'Last lane';
        nextBtn.setAttribute('aria-label', 'Move item to next lane');
        nextBtn.addEventListener('click', function () { moveItemLane(item, 1); });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'rm-icon-btn is-del';
        delBtn.textContent = '×';
        delBtn.title = 'Remove task';
        delBtn.setAttribute('aria-label', 'Remove task: ' + item.title);
        delBtn.addEventListener('click', function () {
          roadmapItems = roadmapItems.filter(function (x) { return x.id !== item.id; });
          saveRoadmap();
          renderRoadmap();
          showToast('Removed roadmap task');
        });

        actions.append(prevBtn, nextBtn, delBtn);
        util.append(owner, actions);

        card.append(top, util);
        col.appendChild(card);
      });

      roadmapGrid.appendChild(col);
    });
  }

  const addIdeaForm = document.getElementById('addIdeaForm');
  if (addIdeaForm) {
    addIdeaForm.addEventListener('submit', function (event) {
      event.preventDefault();
      const titleInput = document.getElementById('ideaTitle');
      const noteInput = document.getElementById('ideaNote');
      const laneInput = document.getElementById('ideaLane');
      const ownerInput = document.getElementById('ideaOwner');

      const title = titleInput ? titleInput.value.trim() : '';
      if (!title) return;

      const lane = laneInput ? laneInput.value : 'github';
      roadmapItems.push({
        id: 'custom-' + Date.now(),
        lane: lane,
        done: lane === 'done',
        title: title,
        note: (noteInput && noteInput.value.trim()) || 'Added via editorial dossier',
        owner: (ownerInput && ownerInput.value.trim()) || 'RANDOM.JO'
      });

      saveRoadmap();
      renderRoadmap();
      if (titleInput) titleInput.value = '';
      if (noteInput) noteInput.value = '';
      showToast('Added task to roadmap');
    });
  }

  function buildRoadmapMarkdown() {
    const lines = ['# RANDOM.JO — Stage Engine Collaborative Roadmap', ''];
    LANES.forEach(function (lane) {
      lines.push('## ' + lane.index + ' ' + lane.title);
      roadmapItems
        .filter(function (i) { return i.lane === lane.id; })
        .forEach(function (item) {
          const box = item.done ? 'x' : ' ';
          const ownerTag = item.owner ? ' [' + item.owner + ']' : '';
          lines.push('- [' + box + '] **' + item.title + '**' + ownerTag + (item.note ? ' — ' + item.note : ''));
        });
      lines.push('');
    });
    return lines.join('\n');
  }

  const copyRoadmapBtn = document.getElementById('copyRoadmapBtn');
  if (copyRoadmapBtn) {
    copyRoadmapBtn.addEventListener('click', function () {
      const md = buildRoadmapMarkdown();
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(md).then(function () {
          showToast('Copied Roadmap Markdown to clipboard');
        }).catch(function () {
          downloadBlob(md, 'text/markdown;charset=utf-8', 'RANDOM_JO_ROADMAP.md');
          showToast('Downloaded RANDOM_JO_ROADMAP.md');
        });
      } else {
        downloadBlob(md, 'text/markdown;charset=utf-8', 'RANDOM_JO_ROADMAP.md');
        showToast('Downloaded RANDOM_JO_ROADMAP.md');
      }
    });
  }

  const exportJsonBtn = document.getElementById('exportJsonBtn');
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener('click', function () {
      downloadBlob(JSON.stringify(roadmapItems, null, 2), 'application/json;charset=utf-8', 'randomjo-roadmap.json');
      showToast('Exported randomjo-roadmap.json');
    });
  }

  const resetRoadmapBtn = document.getElementById('resetRoadmapBtn');
  if (resetRoadmapBtn) {
    resetRoadmapBtn.addEventListener('click', function () {
      roadmapItems = cloneData(DEFAULT_ROADMAP);
      saveRoadmap();
      renderRoadmap();
      showToast('Roadmap reset to defaults');
    });
  }

  renderRoadmap();

  /* ========================================================================
     7. STAGE SPECS & DUAL-BUCKET COST LEDGER RENDERERS
     ======================================================================== */

  const budgetGrid = document.getElementById('budgetGrid');
  if (budgetGrid && BUDGET && Array.isArray(BUDGET.buckets)) {
    BUDGET.buckets.forEach(function (bucket) {
      const card = document.createElement('article');
      card.className = 'bucket-card';

      const head = document.createElement('div');
      head.className = 'bucket-head';

      const left = document.createElement('div');
      const kicker = document.createElement('div');
      kicker.className = 'bucket-kicker';
      kicker.textContent = bucket.index;

      const name = document.createElement('h3');
      name.className = 'bucket-name';
      name.textContent = bucket.name;

      left.append(kicker, name);

      const spent = document.createElement('div');
      spent.className = 'bucket-spent';
      spent.textContent = bucket.spent;

      head.append(left, spent);

      const scope = document.createElement('p');
      scope.className = 'bucket-scope';
      scope.textContent = bucket.scope;

      const foot = document.createElement('div');
      foot.className = 'bucket-foot';
      foot.textContent = bucket.remaining + ' — ' + bucket.note;

      card.append(head, scope, foot);
      budgetGrid.appendChild(card);
    });
  }

  const controlsList = document.getElementById('controlsList');
  if (controlsList) {
    CONTROLS.forEach(function (ctrl) {
      const row = document.createElement('div');
      row.className = 'control-row' + (ctrl.emphasis ? ' is-emphasis' : '');

      const kbd = document.createElement('kbd');
      kbd.textContent = ctrl.key;

      const action = document.createElement('span');
      action.className = 'control-action';
      action.textContent = ctrl.action;

      row.append(kbd, action);
      controlsList.appendChild(row);
    });
  }

  const archTreeEl = document.getElementById('architectureTree');
  if (archTreeEl) {
    archTreeEl.textContent = ARCHITECTURE_TREE;
  }
})();

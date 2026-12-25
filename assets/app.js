(() => {
  "use strict";

  const LABELS = {
    coloring: {
      cel: "クリアセル塗り",
      semi_painterly: "セミ厚塗り",
      painterly: "重厚・厚塗り",
      watercolor: "透明水彩・淡彩",
      flat_graphic: "フラット・グラフィック",
      glossy: "艶塗り・ハイライト強",
    },
    lineart: {
      fine: "極細・繊細線",
      sharp: "くっきりアニメ線",
      bold: "太線・メリハリ",
      colored: "色トレス・柔らか線",
      lineless: "線少なめ・線なし",
    },
    tone: {
      airy_pastel: "透明感・パステル",
      vivid_pop: "ビビッド・ポップ",
      cinematic: "光影・シネマティック",
      retro: "レトロ・懐古",
      dark_moody: "ダーク・重厚",
    },
    queueMode: {
      single: "Single",
      overlay: "Overlay",
      blend: "Blend",
    },
  };

  const state = {
    manifest: null,
    view: "overview", // "overview" | "tiles"
    overviewMode: "all",
    q: "",
    session: "all",
    master: "all",
    mode: "all",
    coloring: "all",
    lineart: "all",
    tone: "all",
    sort: "session_order",
    group: "flat", // "flat" | "session" | "artist"
    cols: 4,
    minimalCaptions: false,
    pinMaster: false,
    filterShelfOpen: false,
    filteredItems: [],
    compareIds: [],
    lightboxIndex: -1,
    lightboxShowMaster: false,
    compareIncludeMasterCol: true,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    navOverview: $("nav-overview"),
    navTiles: $("nav-tiles"),
    navTilesCount: $("nav-tiles-count"),
    themeToggle: $("theme-toggle"),
    statusBanner: $("status-banner"),
    viewOverview: $("view-overview"),
    viewTiles: $("view-tiles"),
    heroOpenTiles: $("hero-open-tiles"),
    kpiStrip: $("kpi-strip"),
    demoNotice: $("demo-notice"),
    overviewMastersSection: $("overview-masters-section"),
    masterStrip: $("master-strip"),
    overviewModePills: $("overview-mode-pills"),
    sessionGrid: $("session-grid"),
    overviewArtists: $("overview-artists"),
    overviewFacets: $("overview-facets"),

    searchInput: $("search-input"),
    searchClear: $("search-clear"),
    sessionSelect: $("session-select"),
    sortSelect: $("sort-select"),
    groupSegmented: $("group-segmented"),
    masterPinToggle: $("master-pin-toggle"),
    filterToggle: $("filter-toggle"),
    filterBadge: $("filter-badge"),
    filterShelf: $("filter-shelf"),
    filterMode: $("filter-mode"),
    filterMasterGroup: $("filter-master-group"),
    filterMaster: $("filter-master"),
    filterColoring: $("filter-coloring"),
    filterLineart: $("filter-lineart"),
    filterTone: $("filter-tone"),
    resetFilters: $("reset-filters"),
    colsSegmented: $("cols-segmented"),
    captionToggle: $("caption-toggle"),
    resultsSummary: $("results-summary"),
    activeChips: $("active-chips"),
    masterRail: $("master-rail"),
    masterRailClose: $("master-rail-close"),
    masterRailImg: $("master-rail-img"),
    masterRailTitle: $("master-rail-title"),
    masterRailMeta: $("master-rail-meta"),
    tilesStage: $("tiles-stage"),
    tilesEmpty: $("tiles-empty"),
    emptyResetBtn: $("empty-reset-btn"),

    compareDock: $("compare-dock"),
    compareDockThumbs: $("compare-dock-thumbs"),
    compareDockCount: $("compare-dock-count"),
    compareOpenBtn: $("compare-open-btn"),
    compareClearBtn: $("compare-clear-btn"),

    lightboxModal: $("lightbox-modal"),
    lbClose: $("lb-close"),
    lbPrev: $("lb-prev"),
    lbNext: $("lb-next"),
    lbImg: $("lb-img"),
    lbBaselineBadge: $("lb-baseline-badge"),
    lbCounter: $("lb-counter"),
    lbBaselineBtn: $("lb-baseline-btn"),
    lbCompareBtn: $("lb-compare-btn"),
    lbBadges: $("lb-badges"),
    lbTitle: $("lb-title"),
    lbSession: $("lb-session"),
    lbBlendBox: $("lb-blend-box"),
    lbBlendContent: $("lb-blend-content"),
    lbArtistsBox: $("lb-artists-box"),
    lbArtistsList: $("lb-artists-list"),
    lbStyleBox: $("lb-style-box"),
    lbStyleAttrs: $("lb-style-attrs"),
    lbSpecs: $("lb-specs"),
    lbPromptNote: $("lb-prompt-note"),
    lbPrompt: $("lb-prompt"),
    lbCopyRecipe: $("lb-copy-recipe"),
    lbCopyPrompt: $("lb-copy-prompt"),

    compareModal: $("compare-modal"),
    cmpClose: $("cmp-close"),
    cmpMasterColWrap: $("cmp-master-col-wrap"),
    cmpMasterColToggle: $("cmp-master-col-toggle"),
    compareColumns: $("compare-columns"),
    toast: $("toast"),
  };

  /* -------------------- Utilities -------------------- */
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2000);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label}をコピーしました`);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(`${label}をコピーしました`);
    }
  }

  function itemByUid(uid) {
    return state.manifest?.items.find((it) => it.uid === uid) || null;
  }

  function masterById(id) {
    return state.manifest?.masters?.find((m) => m.id === id) || null;
  }

  function modeBadgeHtml(mode) {
    const label = LABELS.queueMode[mode] || mode;
    return `<span class="badge badge-${esc(mode)}">${esc(label)}</span>`;
  }

  function blendBarHtml(axes) {
    if (!Array.isArray(axes) || axes.length === 0) return "";
    const segs = axes
      .map(
        (ax, i) =>
          `<span class="blend-seg-${i % 3}" style="width:${Math.max(2, ax.percent)}%"></span>`
      )
      .join("");
    const legend = axes
      .map(
        (ax, i) =>
          `<span><i class="blend-dot blend-seg-${i % 3}"></i>${esc(ax.tag)} ${ax.percent}%</span>`
      )
      .join("");
    return `<div class="blend-bar-wrap"><div class="blend-bar">${segs}</div><div class="blend-legend">${legend}</div></div>`;
  }

  function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function formatWeightedBlendTags(axes) {
    return axes
      .filter((a) => a && a.tag && Number(a.percent) > 0)
      .map((a) => {
        const pct = Number(a.percent);
        if (axes.length === 1 || pct >= 100) return a.tag;
        const escapedTag = String(a.tag).replace(/([()])/g, "\\$1");
        const weight = (pct / 100).toFixed(2);
        return `(${escapedTag}:${weight})`;
      })
      .join(", ");
  }

  function resolveDisplayPrompt(item) {
    const raw = String(item?.resolvedPrompt || "").trim();
    const axes = Array.isArray(item?.blendAxes)
      ? item.blendAxes.filter((a) => a && a.tag && Number(a.percent) > 0)
      : [];
    if (!raw || axes.length === 0) return raw;

    const weighted = formatWeightedBlendTags(axes);
    if (!weighted) return raw;
    if (raw.includes(weighted)) return raw;

    // 1. Replace comma-separated artistTag span if present (e.g. "@a, @b")
    const rawArtistCsv = axes.map((a) => a.tag).join(", ");
    const csvRe = new RegExp(escapeRegex(rawArtistCsv), "i");
    if (axes.length >= 2 && csvRe.test(raw)) {
      return raw.replace(csvRe, weighted);
    }

    // 2. Replace Axis 1 placeholder tag (ANPivot stores blendAxes[0].prompt in resolvedPrompt)
    const firstTagRe = new RegExp(escapeRegex(axes[0].tag), "i");
    if (firstTagRe.test(raw)) {
      return raw.replace(firstTagRe, weighted);
    }

    // 3. Fallback: insert right after subject ("solo," or "1girl,")
    const subjectRe = /(\b(?:solo|1girl|1boy)\s*,)/i;
    if (subjectRe.test(raw)) {
      return raw.replace(subjectRe, `$1 ${weighted},`);
    }
    return `${weighted}, ${raw}`;
  }

  function primaryTitleForItem(item) {
    if (item.kind === "anchor_only") {
      return item.pivotAnchorTag ? `${item.pivotAnchorTag} (単体)` : item.label;
    }
    if (item.blendAxes && item.blendAxes.length > 0) {
      return item.blendAxes.map((a) => `${a.tag} ${a.percent}%`).join(" + ");
    }
    if (item.pivotAnchorTag && item.artistTag) {
      return `${item.pivotAnchorTag} + ${item.artistTag}`;
    }
    if (item.pivotAnchorTag && !item.artistTag && item.label) {
      return `${item.pivotAnchorTag} + ${item.label}`;
    }
    return item.artistTag || item.label || item.primaryArtist;
  }

  function activeMasterForCurrentView() {
    const masters = state.manifest?.masters || [];
    if (masters.length === 0) return null;

    if (state.master !== "all") {
      return masterById(state.master);
    }
    if (state.session !== "all") {
      const s = state.manifest.sessions.find((x) => x.id === state.session);
      if (s && s.masterId) return masterById(s.masterId);
    }
    // Check if all currently filtered items share the same masterId
    const linkedIds = new Set(state.filteredItems.map((it) => it.masterId).filter(Boolean));
    if (linkedIds.size === 1) {
      return masterById(Array.from(linkedIds)[0]);
    }
    if (masters.length === 1) return masters[0];
    return null;
  }

  /* -------------------- Theme -------------------- */
  function initTheme() {
    const saved = localStorage.getItem("anpivot_tiles_theme_v2");
    const theme = saved === "light" || saved === "dark" ? saved : "light";
    document.documentElement.setAttribute("data-theme", theme);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("anpivot_tiles_theme_v2", next);
  }

  /* -------------------- Hash Routing -------------------- */
  function readHash() {
    const raw = (location.hash || "#overview").slice(1);
    const [route, queryStr] = raw.split("?");
    state.view = route === "tiles" ? "tiles" : "overview";
    const params = new URLSearchParams(queryStr || "");

    if (state.view === "tiles") {
      state.q = params.get("q") || "";
      state.session = params.get("session") || "all";
      state.master = params.get("master") || "all";
      state.mode = params.get("mode") || "all";
      state.coloring = params.get("coloring") || "all";
      state.lineart = params.get("lineart") || "all";
      state.tone = params.get("tone") || "all";
      state.sort = params.get("sort") || "session_order";
      state.group = params.get("group") || "flat";
      state.pinMaster = params.get("pinMaster") === "1";
    }
  }

  function writeHash(replace = false) {
    let hash = "#overview";
    if (state.view === "tiles") {
      const p = new URLSearchParams();
      if (state.q) p.set("q", state.q);
      if (state.session !== "all") p.set("session", state.session);
      if (state.master !== "all") p.set("master", state.master);
      if (state.mode !== "all") p.set("mode", state.mode);
      if (state.coloring !== "all") p.set("coloring", state.coloring);
      if (state.lineart !== "all") p.set("lineart", state.lineart);
      if (state.tone !== "all") p.set("tone", state.tone);
      if (state.sort !== "session_order") p.set("sort", state.sort);
      if (state.group !== "flat") p.set("group", state.group);
      if (state.pinMaster) p.set("pinMaster", "1");
      const qs = p.toString();
      hash = qs ? `#tiles?${qs}` : "#tiles";
    }
    if (location.hash !== hash) {
      if (replace) {
        history.replaceState(null, "", hash);
      } else {
        location.hash = hash;
      }
    }
  }

  function navigateToTiles(overrides = {}) {
    state.view = "tiles";
    state.q = overrides.q ?? "";
    state.session = overrides.session ?? "all";
    state.master = overrides.master ?? "all";
    state.mode = overrides.mode ?? "all";
    state.coloring = overrides.coloring ?? "all";
    state.lineart = overrides.lineart ?? "all";
    state.tone = overrides.tone ?? "all";
    state.sort = overrides.sort ?? "session_order";
    state.group = overrides.group ?? "flat";
    state.pinMaster = overrides.pinMaster ?? false;
    writeHash(false);
    syncControlsFromState();
    renderView();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* -------------------- Data Loading -------------------- */
  async function loadManifest() {
    if (location.protocol !== "file:") {
      try {
        const res = await fetch(`./manifest.json?v=${Date.now()}`, { cache: "no-store" });
        if (res.ok) {
          return await res.json();
        }
      } catch {
        // Fallback to manifest.js
      }
    }
    if (window.__ANPIVOT_MANIFEST__) {
      return window.__ANPIVOT_MANIFEST__;
    }
    throw new Error("manifest.json を読み込めませんでした。python scripts/build_manifest.py を実行してください。");
  }

  /* -------------------- Populate Controls -------------------- */
  function populateFilterOptions() {
    const m = state.manifest;
    if (!m) return;

    const sessionOpts = [`<option value="all">All Sessions (${m.sessions.length})</option>`];
    for (const s of m.sessions) {
      sessionOpts.push(
        `<option value="${esc(s.id)}">${esc(s.title)} (${s.itemCount})</option>`
      );
    }
    els.sessionSelect.innerHTML = sessionOpts.join("");

    const masters = m.masters || [];
    els.filterMasterGroup.classList.toggle("hidden", masters.length === 0);
    const masterOpts = [`<option value="all">Master: すべて</option>`];
    for (const ms of masters) {
      masterOpts.push(
        `<option value="${esc(ms.id)}">${esc(ms.title)} (${ms.tileCount})</option>`
      );
    }
    els.filterMaster.innerHTML = masterOpts.join("");

    const buildStyleOpts = (field, defaultLabel) => {
      const counts = new Map();
      for (const it of m.items) {
        if (it[field]) counts.set(it[field], (counts.get(it[field]) || 0) + 1);
      }
      const opts = [`<option value="all">${defaultLabel}: すべて</option>`];
      for (const [key, label] of Object.entries(LABELS[field])) {
        const c = counts.get(key) || 0;
        if (c > 0) {
          opts.push(`<option value="${esc(key)}">${esc(label)} (${c})</option>`);
        }
      }
      return opts.join("");
    };

    els.filterColoring.innerHTML = buildStyleOpts("coloring", "塗り");
    els.filterLineart.innerHTML = buildStyleOpts("lineart", "線画");
    els.filterTone.innerHTML = buildStyleOpts("tone", "雰囲気");
  }

  function syncControlsFromState() {
    els.searchInput.value = state.q;
    els.searchClear.classList.toggle("hidden", !state.q);
    els.sessionSelect.value = state.session;
    els.sortSelect.value = state.sort;
    els.filterMaster.value = state.master;
    els.filterColoring.value = state.coloring;
    els.filterLineart.value = state.lineart;
    els.filterTone.value = state.tone;

    els.groupSegmented.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.group === state.group);
    });
    els.colsSegmented.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.cols) === state.cols);
    });
    els.filterMode.querySelectorAll(".pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.val === state.mode);
    });

    els.tilesStage.dataset.cols = String(state.cols);
    els.tilesStage.classList.toggle("minimal-captions", state.minimalCaptions);
    els.captionToggle.setAttribute("aria-pressed", String(state.minimalCaptions));

    const activeFilterCount =
      (state.mode !== "all" ? 1 : 0) +
      (state.master !== "all" ? 1 : 0) +
      (state.coloring !== "all" ? 1 : 0) +
      (state.lineart !== "all" ? 1 : 0) +
      (state.tone !== "all" ? 1 : 0);

    els.filterBadge.textContent = String(activeFilterCount);
    els.filterBadge.classList.toggle("hidden", activeFilterCount === 0);
    els.filterToggle.classList.toggle("active", state.filterShelfOpen || activeFilterCount > 0);
    els.filterShelf.classList.toggle("hidden", !state.filterShelfOpen);
  }

  /* -------------------- Render Overview -------------------- */
  function renderOverview() {
    const m = state.manifest;
    if (!m) return;

    const st = m.stats;
    els.kpiStrip.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Sessions</div>
        <div class="kpi-value">${st.sessionCount}</div>
        <div class="kpi-sub">ピボット検証セット</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tiles</div>
        <div class="kpi-value">${st.itemCount}</div>
        <div class="kpi-sub">比較可能タイル数</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Artists</div>
        <div class="kpi-value">${st.artistCount}</div>
        <div class="kpi-sub">ユニーク @artist タグ</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Masters</div>
        <div class="kpi-value">${st.masterCount ?? 0}</div>
        <div class="kpi-sub">画風なし基準画像</div>
      </div>
    `;

    const hasDemo = m.sessions.some((s) => s.isDemo);
    els.demoNotice.classList.toggle("hidden", !hasDemo);

    // Master references section
    const masters = m.masters || [];
    els.overviewMastersSection.classList.toggle("hidden", masters.length === 0);
    if (masters.length > 0) {
      els.masterStrip.innerHTML = masters
        .map(
          (ms) => `
            <button type="button" class="master-card" data-master-id="${esc(ms.id)}">
              <img class="master-card-thumb" src="./${esc(ms.image)}" alt="${esc(ms.title)}" loading="lazy" />
              <div class="master-card-body">
                <span class="badge badge-base" style="align-self:flex-start">MASTER</span>
                <div class="master-card-title">${esc(ms.title)}</div>
                <div class="master-card-meta">
                  ${ms.seed ? `seed:${esc(ms.seed)} · ` : ""}${ms.tileCount} tiles linked
                </div>
              </div>
            </button>
          `
        )
        .join("");
    }

    // Sessions grid
    const visibleSessions =
      state.overviewMode === "all"
        ? m.sessions
        : m.sessions.filter((s) => s.queueMode === state.overviewMode);

    els.sessionGrid.innerHTML = visibleSessions
      .map((s) => {
        const thumbs = s.coverImages
          .slice(0, 4)
          .map((img) => `<img src="./${esc(img)}" alt="" loading="lazy" />`)
          .join("");

        const artistsPreview = s.artists
          .slice(0, 4)
          .map((t) => `<span class="mini-tag">${esc(t)}</span>`)
          .join("");
        const moreArtists =
          s.artists.length > 4
            ? `<span class="mini-tag">+${s.artists.length - 4}</span>`
            : "";

        return `
          <button type="button" class="session-card" data-session-id="${esc(s.id)}" data-has-master="${s.masterId ? "1" : "0"}">
            <div class="session-mosaic">${thumbs}</div>
            <div class="session-body">
              <div class="session-top-meta">
                <div class="badge-row" style="margin:0">
                  ${modeBadgeHtml(s.queueMode)}
                  ${s.masterId ? `<span class="badge badge-base">MASTER</span>` : ""}
                </div>
                <span class="mono" style="font-size:11px;color:var(--text-dim)">${s.itemCount} ${s.itemCount === 1 ? "tile" : "tiles"}</span>
              </div>
              <h3 class="session-title">${esc(s.title)}</h3>
              <div class="session-meta-line">
                ${s.seed ? `<span>seed:${esc(s.seed)}</span>` : ""}
                <span>${s.width}×${s.height}</span>
              </div>
              <div class="session-artists-preview">${artistsPreview}${moreArtists}</div>
            </div>
          </button>
        `;
      })
      .join("");

    // Artist tag cloud
    els.overviewArtists.innerHTML = m.artists
      .slice(0, 32)
      .map(
        (a) => `
          <button type="button" class="artist-chip" data-artist-tag="${esc(a.tag)}" title="${esc(a.displayName)}">
            <img class="artist-chip-thumb" src="./${esc(a.sampleImage)}" alt="" loading="lazy" />
            <span class="artist-chip-tag">${esc(a.tag)}</span>
            <span class="artist-chip-count">${a.count}</span>
          </button>
        `
      )
      .join("");

    // Style facets
    const facetDefs = [
      { key: "coloring", title: "Coloring / 塗り" },
      { key: "lineart", title: "Lineart / 線画" },
      { key: "tone", title: "Tone / 雰囲気" },
    ];
    els.overviewFacets.innerHTML = facetDefs
      .map((f) => {
        const counts = new Map();
        for (const it of m.items) {
          if (it[f.key]) counts.set(it[f.key], (counts.get(it[f.key]) || 0) + 1);
        }
        const pills = Object.entries(LABELS[f.key])
          .filter(([k]) => counts.get(k) > 0)
          .map(
            ([k, lbl]) =>
              `<button type="button" class="pill" data-facet-key="${esc(f.key)}" data-facet-val="${esc(k)}">${esc(lbl)} <span class="mono" style="opacity:.65">${counts.get(k)}</span></button>`
          )
          .join("");
        if (!pills) return "";
        return `
          <div>
            <div class="facet-group-label">${esc(f.title)}</div>
            <div class="facet-pills">${pills}</div>
          </div>
        `;
      })
      .join("");
  }

  /* -------------------- Filter & Sort Tiles -------------------- */
  function computeFilteredItems() {
    const items = state.manifest?.items || [];
    const tokens = state.q
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const out = items.filter((it) => {
      if (state.session !== "all" && it.sessionId !== state.session) return false;
      if (state.master !== "all" && it.masterId !== state.master) return false;
      if (state.mode !== "all" && it.queueMode !== state.mode) return false;
      if (state.coloring !== "all" && it.coloring !== state.coloring) return false;
      if (state.lineart !== "all" && it.lineart !== state.lineart) return false;
      if (state.tone !== "all" && it.tone !== state.tone) return false;

      if (tokens.length > 0) {
        const haystack = [
          it.artistTag,
          it.primaryArtist,
          ...(it.artistTags || []),
          it.pivotAnchorTag,
          it.label,
          it.catalogDisplayName,
          it.sessionTitle,
          it.sessionId,
          String(it.seed ?? ""),
          it.resolvedPrompt,
        ]
          .join(" ")
          .toLowerCase();
        for (const tok of tokens) {
          if (!haystack.includes(tok)) return false;
        }
      }

      return true;
    });

    out.sort((a, b) => {
      switch (state.sort) {
        case "artist_asc": {
          const ka = (a.primaryArtist || "~~~").toLowerCase();
          const kb = (b.primaryArtist || "~~~").toLowerCase();
          if (ka !== kb) return ka.localeCompare(kb);
          return b.sessionId.localeCompare(a.sessionId) || a.order - b.order;
        }
        case "seed_asc": {
          const sa = Number(a.seed || 0);
          const sb = Number(b.seed || 0);
          if (sa !== sb) return sa - sb;
          return a.order - b.order;
        }
        case "session_order":
        default: {
          if (a.sessionId !== b.sessionId) return b.sessionId.localeCompare(a.sessionId);
          return a.order - b.order;
        }
      }
    });

    state.filteredItems = out;
    return out;
  }

  function renderMasterRail() {
    const activeMaster = activeMasterForCurrentView();
    const canPin = Boolean(activeMaster);
    els.masterPinToggle.classList.toggle("hidden", !canPin);
    const showRail = canPin && state.pinMaster;
    els.masterPinToggle.classList.toggle("active", showRail);
    els.masterPinToggle.setAttribute("aria-pressed", String(showRail));
    els.masterRail.classList.toggle("hidden", !showRail);

    if (showRail && activeMaster) {
      els.masterRailImg.src = `./${activeMaster.image}`;
      els.masterRailImg.alt = activeMaster.title;
      els.masterRailTitle.textContent = activeMaster.title;
      els.masterRailMeta.textContent = activeMaster.seed
        ? `画風なし基準 · seed:${activeMaster.seed}`
        : "画風なし基準画像";
    }
  }

  function renderActiveChips() {
    const chips = [];
    if (state.q) chips.push({ key: "q", label: `検索: ${state.q}` });
    if (state.session !== "all") {
      const s = state.manifest.sessions.find((x) => x.id === state.session);
      chips.push({ key: "session", label: `Session: ${s ? s.title : state.session}` });
    }
    if (state.master !== "all") {
      const ms = masterById(state.master);
      chips.push({ key: "master", label: `Master: ${ms ? ms.title : state.master}` });
    }
    if (state.mode !== "all") chips.push({ key: "mode", label: `Mode: ${LABELS.queueMode[state.mode]}` });
    if (state.coloring !== "all") chips.push({ key: "coloring", label: LABELS.coloring[state.coloring] });
    if (state.lineart !== "all") chips.push({ key: "lineart", label: LABELS.lineart[state.lineart] });
    if (state.tone !== "all") chips.push({ key: "tone", label: LABELS.tone[state.tone] });

    els.activeChips.innerHTML = chips
      .map(
        (c) =>
          `<button type="button" class="active-chip" data-clear-key="${esc(c.key)}">${esc(c.label)} ×</button>`
      )
      .join("");
  }

  function tileCardHtml(item, globalIndex) {
    const isSelected = state.compareIds.includes(item.uid);
    const title = primaryTitleForItem(item);

    const stylePills = [
      item.coloring ? `<span class="attr-pill">${esc(LABELS.coloring[item.coloring] || item.coloring)}</span>` : "",
      item.tone ? `<span class="attr-pill">${esc(LABELS.tone[item.tone] || item.tone)}</span>` : "",
    ]
      .filter(Boolean)
      .join("");

    const subText =
      item.catalogDisplayName && item.catalogDisplayName !== title
        ? `${item.catalogDisplayName} · ${item.sessionTitle}`
        : item.label !== title
        ? `${item.label} · ${item.sessionTitle}`
        : item.sessionTitle;

    return `
      <article class="tile-card ${isSelected ? "is-selected" : ""}" data-uid="${esc(item.uid)}" data-idx="${globalIndex}">
        <div class="tile-media" data-open-idx="${globalIndex}">
          <img src="./${esc(item.image)}" alt="${esc(title)}" loading="lazy" decoding="async" />
          <div class="tile-overlay-top">
            <div class="tile-badges-left"></div>
            <button type="button" class="tile-pin-btn ${isSelected ? "selected" : ""}" data-pin-uid="${esc(item.uid)}">
              ${isSelected ? "✓ 比較中" : "+ 比較"}
            </button>
          </div>
        </div>
        <div class="tile-footer">
          <div class="tile-primary-row">
            <span class="tile-artist" title="${esc(title)}">${esc(title)}</span>
            ${item.seed ? `<span class="tile-seed">#${String(item.seed).slice(-4)}</span>` : ""}
          </div>
          ${item.blendAxes && item.blendAxes.length ? blendBarHtml(item.blendAxes) : ""}
          <div class="tile-sub" title="${esc(subText)}">${esc(subText)}</div>
          ${stylePills ? `<div class="tile-meta-tags">${stylePills}</div>` : ""}
        </div>
      </article>
    `;
  }

  function renderTiles() {
    const items = computeFilteredItems();
    const total = state.manifest?.items.length || 0;

    els.resultsSummary.textContent = `${items.length} / ${total} tiles`;
    renderActiveChips();
    renderMasterRail();

    if (items.length === 0) {
      els.tilesStage.innerHTML = "";
      els.tilesEmpty.classList.remove("hidden");
      return;
    }
    els.tilesEmpty.classList.add("hidden");

    const indexByUid = new Map(items.map((it, idx) => [it.uid, idx]));

    if (state.group === "flat") {
      els.tilesStage.innerHTML = `<div class="tiles-grid">${items
        .map((it, idx) => tileCardHtml(it, idx))
        .join("")}</div>`;
      return;
    }

    const groups = new Map();
    for (const it of items) {
      const key =
        state.group === "session"
          ? it.sessionId
          : it.primaryArtist || "Other";
      if (!groups.has(key)) {
        groups.set(key, {
          title: state.group === "session" ? it.sessionTitle : key,
          badge: state.group === "session" ? modeBadgeHtml(it.queueMode) : "",
          items: [],
        });
      }
      groups.get(key).items.push(it);
    }

    els.tilesStage.innerHTML = Array.from(groups.values())
      .map(
        (g) => `
          <div class="group-block">
            <div class="group-header">
              <h3 class="group-title">${g.badge}<span>${esc(g.title)}</span></h3>
              <span class="group-count">${g.items.length} ${g.items.length === 1 ? "tile" : "tiles"}</span>
            </div>
            <div class="tiles-grid">
              ${g.items.map((it) => tileCardHtml(it, indexByUid.get(it.uid))).join("")}
            </div>
          </div>
        `
      )
      .join("");
  }

  /* -------------------- Compare Dock & Modal -------------------- */
  function toggleCompare(uid) {
    const idx = state.compareIds.indexOf(uid);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 4) {
        showToast("比較は最大4枚まで選択できます");
        return;
      }
      state.compareIds.push(uid);
    }
    renderCompareDock();
    if (state.view === "tiles") {
      els.tilesStage.querySelectorAll(".tile-card").forEach((card) => {
        const selected = state.compareIds.includes(card.dataset.uid);
        card.classList.toggle("is-selected", selected);
        const btn = card.querySelector(".tile-pin-btn");
        if (btn) {
          btn.classList.toggle("selected", selected);
          btn.textContent = selected ? "✓ 比較中" : "+ 比較";
        }
      });
    }
    if (state.lightboxIndex >= 0) {
      updateLightboxCompareBtn();
    }
  }

  function renderCompareDock() {
    const selectedItems = state.compareIds.map(itemByUid).filter(Boolean);
    if (selectedItems.length === 0) {
      els.compareDock.classList.add("hidden");
      return;
    }
    els.compareDock.classList.remove("hidden");
    els.compareDockCount.textContent = `${selectedItems.length} / 4 選択中`;
    const canCompareWithMaster = selectedItems.length === 1 && Boolean(selectedItems[0].masterImage);
    els.compareOpenBtn.disabled = selectedItems.length < 2 && !canCompareWithMaster;
    els.compareOpenBtn.textContent =
      canCompareWithMaster
        ? "Masterと比較"
        : selectedItems.length < 2
        ? "あと1枚選択"
        : `${selectedItems.length}枚を比較する`;

    els.compareDockThumbs.innerHTML = selectedItems
      .map(
        (it) => `
          <div class="dock-thumb" title="${esc(primaryTitleForItem(it))}">
            <img src="./${esc(it.image)}" alt="" />
            <button type="button" class="dock-thumb-rm" data-dock-rm="${esc(it.uid)}" aria-label="比較から外す">×</button>
          </div>
        `
      )
      .join("");
  }

  function renderCompareModal() {
    const items = state.compareIds.map(itemByUid).filter(Boolean);
    if (items.length === 0) {
      closeCompareModal();
      return;
    }

    // Find linked master for comparison lead column
    const masterIds = Array.from(new Set(items.map((it) => it.masterId).filter(Boolean)));
    const leadMaster = masterIds.length >= 1 ? masterById(masterIds[0]) : null;
    els.cmpMasterColWrap.classList.toggle("hidden", !leadMaster);

    const tokenSets = items.map(
      (it) =>
        new Set(
          resolveDisplayPrompt(it)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        )
    );
    const commonTokens = new Set();
    if (tokenSets.length > 1) {
      for (const tok of tokenSets[0]) {
        if (tokenSets.every((set) => set.has(tok))) {
          commonTokens.add(tok);
        }
      }
    }

    const colsHtml = [];

    if (leadMaster && state.compareIncludeMasterCol) {
      colsHtml.push(`
        <div class="compare-col">
          <div class="compare-col-media">
            <img src="./${esc(leadMaster.image)}" alt="${esc(leadMaster.title)}" />
            <div class="lb-baseline-badge">MASTER</div>
          </div>
          <div class="compare-col-body">
            <div class="badge-row" style="margin:0">
              <span class="badge badge-base">MASTER (画風なし)</span>
            </div>
            <div class="compare-col-artist">${esc(leadMaster.title)}</div>
            <div class="compare-kv">
              ${leadMaster.seed ? `<div><strong>Seed</strong><span class="mono">${esc(leadMaster.seed)}</span></div>` : ""}
              <div><strong>Role</strong>比較用ベース画像</div>
            </div>
            ${leadMaster.basePrompt ? `<div class="prompt-box" style="max-height:130px">${esc(leadMaster.basePrompt)}</div>` : ""}
          </div>
        </div>
      `);
    }

    for (const it of items) {
      const diffPromptHtml = resolveDisplayPrompt(it)
        .split(",")
        .map((raw) => raw.trim())
        .filter(Boolean)
        .map((tok) =>
          commonTokens.size > 0 && !commonTokens.has(tok)
            ? `<span class="diff-token-added">${esc(tok)}</span>`
            : esc(tok)
        )
        .join(", ");

      colsHtml.push(`
        <div class="compare-col">
          <div class="compare-col-media">
            <img src="./${esc(it.image)}" alt="${esc(primaryTitleForItem(it))}" />
            <button type="button" class="compare-col-rm" data-cmp-rm="${esc(it.uid)}" title="この列を外す">×</button>
          </div>
          <div class="compare-col-body">
            <div class="badge-row" style="margin:0">
              ${modeBadgeHtml(it.queueMode)}
            </div>
            <div class="compare-col-artist">${esc(primaryTitleForItem(it))}</div>
            ${it.blendAxes && it.blendAxes.length ? blendBarHtml(it.blendAxes) : ""}
            <div class="compare-kv">
              <div><strong>Session</strong>${esc(it.sessionTitle)}</div>
              <div><strong>Seed</strong><span class="mono">${esc(it.seed ?? "-")}</span> · ${it.width}×${it.height}</div>
              ${
                it.coloring || it.lineart || it.tone
                  ? `<div><strong>Style</strong>${esc(
                      [
                        LABELS.coloring[it.coloring],
                        LABELS.lineart[it.lineart],
                        LABELS.tone[it.tone],
                      ]
                        .filter(Boolean)
                        .join(" / ")
                    )}</div>`
                  : ""
              }
            </div>
            <div class="prompt-box" style="max-height:130px">${diffPromptHtml}</div>
          </div>
        </div>
      `);
    }

    els.compareColumns.innerHTML = colsHtml.join("");
  }

  function openCompareModal() {
    const items = state.compareIds.map(itemByUid).filter(Boolean);
    const canCompareWithMaster = items.length === 1 && Boolean(items[0].masterImage);
    if (items.length < 2 && !canCompareWithMaster) {
      showToast("比較するには2枚以上選択してください");
      return;
    }
    state.compareIncludeMasterCol = true;
    els.cmpMasterColToggle.checked = true;
    renderCompareModal();
    els.compareModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeCompareModal() {
    els.compareModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  /* -------------------- Lightbox Modal -------------------- */
  function updateLightboxCompareBtn() {
    const it = state.filteredItems[state.lightboxIndex];
    if (!it) return;
    const selected = state.compareIds.includes(it.uid);
    els.lbCompareBtn.classList.toggle("active", selected);
    els.lbCompareBtn.textContent = selected ? "✓ 比較に追加済 [C]" : "+ 比較に追加 [C]";
  }

  function renderLightbox() {
    const list = state.filteredItems;
    const it = list[state.lightboxIndex];
    if (!it) return;

    const hasMaster = Boolean(it.masterImage);
    const showingMaster = hasMaster && state.lightboxShowMaster;
    els.lbImg.src = `./${showingMaster ? it.masterImage : it.image}`;
    els.lbImg.alt = showingMaster ? (it.masterTitle || "Master baseline") : primaryTitleForItem(it);
    els.lbBaselineBadge.classList.toggle("hidden", !showingMaster);
    els.lbBaselineBtn.classList.toggle("hidden", !hasMaster);
    els.lbBaselineBtn.classList.toggle("active", showingMaster);
    els.lbCounter.textContent = `${state.lightboxIndex + 1} / ${list.length}`;

    els.lbBadges.innerHTML = [
      modeBadgeHtml(it.queueMode),
      hasMaster ? `<span class="badge badge-base">MASTER LINKED</span>` : "",
    ]
      .filter(Boolean)
      .join("");

    els.lbTitle.textContent = primaryTitleForItem(it);
    els.lbSession.textContent = it.sessionTitle;

    if (it.blendAxes && it.blendAxes.length) {
      els.lbBlendBox.classList.remove("hidden");
      els.lbBlendContent.innerHTML = blendBarHtml(it.blendAxes);
    } else {
      els.lbBlendBox.classList.add("hidden");
    }

    if (it.artistTags && it.artistTags.length) {
      els.lbArtistsBox.classList.remove("hidden");
      els.lbArtistsList.innerHTML = it.artistTags
        .map(
          (t) =>
            `<button type="button" class="clickable-tag" data-jump-artist="${esc(t)}">${esc(t)}</button>`
        )
        .join("");
    } else {
      els.lbArtistsBox.classList.add("hidden");
    }

    const attrs = [
      it.coloring ? LABELS.coloring[it.coloring] : "",
      it.lineart ? LABELS.lineart[it.lineart] : "",
      it.tone ? LABELS.tone[it.tone] : "",
    ].filter(Boolean);
    if (attrs.length) {
      els.lbStyleBox.classList.remove("hidden");
      els.lbStyleAttrs.innerHTML = attrs
        .map((a) => `<span class="attr-pill">${esc(a)}</span>`)
        .join("");
    } else {
      els.lbStyleBox.classList.add("hidden");
    }

    els.lbSpecs.innerHTML = `
      <div><dt>Seed</dt><dd>${esc(it.seed ?? "-")}</dd></div>
      <div><dt>Size</dt><dd>${it.width} × ${it.height}</dd></div>
      <div><dt>Steps / CFG</dt><dd>${esc(it.steps ?? "-")} / ${esc(it.cfg ?? "-")}</dd></div>
      <div><dt>Master</dt><dd>${esc(it.masterTitle || "-")}</dd></div>
    `;

    const isMultiBlend = Array.isArray(it.blendAxes) && it.blendAxes.length >= 2;
    if (isMultiBlend) {
      els.lbPromptNote.textContent =
        "※ 真ブレンド（Conditioning比率合成）出力のため、各軸の比率を重み表記 (@tag:0.xx) として反映しています。";
      els.lbPromptNote.classList.remove("hidden");
    } else {
      els.lbPromptNote.classList.add("hidden");
    }

    els.lbPrompt.textContent = resolveDisplayPrompt(it);
    updateLightboxCompareBtn();
  }

  function openLightbox(idx) {
    if (idx < 0 || idx >= state.filteredItems.length) return;
    state.lightboxIndex = idx;
    state.lightboxShowMaster = false;
    renderLightbox();
    els.lightboxModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    state.lightboxIndex = -1;
    state.lightboxShowMaster = false;
    els.lightboxModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  function stepLightbox(delta) {
    const n = state.filteredItems.length;
    if (n === 0) return;
    state.lightboxIndex = (state.lightboxIndex + delta + n) % n;
    state.lightboxShowMaster = false;
    renderLightbox();
  }

  /* -------------------- View Rendering -------------------- */
  function renderView() {
    const isOverview = state.view === "overview";
    els.navOverview.classList.toggle("active", isOverview);
    els.navOverview.setAttribute("aria-selected", String(isOverview));
    els.navTiles.classList.toggle("active", !isOverview);
    els.navTiles.setAttribute("aria-selected", String(!isOverview));

    els.viewOverview.classList.toggle("hidden", !isOverview);
    els.viewTiles.classList.toggle("hidden", isOverview);

    if (isOverview) {
      renderOverview();
    } else {
      renderTiles();
    }
  }

  function resetAllFilters() {
    state.q = "";
    state.session = "all";
    state.master = "all";
    state.mode = "all";
    state.coloring = "all";
    state.lineart = "all";
    state.tone = "all";
    writeHash(true);
    syncControlsFromState();
    renderTiles();
  }

  /* -------------------- Events -------------------- */
  function bindEvents() {
    els.themeToggle.addEventListener("click", toggleTheme);

    els.navOverview.addEventListener("click", () => {
      state.view = "overview";
      writeHash(false);
      renderView();
      window.scrollTo({ top: 0, behavior: "instant" });
    });

    els.navTiles.addEventListener("click", () => {
      state.view = "tiles";
      writeHash(false);
      syncControlsFromState();
      renderView();
      window.scrollTo({ top: 0, behavior: "instant" });
    });

    els.heroOpenTiles.addEventListener("click", () => navigateToTiles());

    els.overviewModePills.addEventListener("click", (e) => {
      const btn = e.target.closest(".pill");
      if (!btn) return;
      state.overviewMode = btn.dataset.mode;
      els.overviewModePills
        .querySelectorAll(".pill")
        .forEach((p) => p.classList.toggle("active", p === btn));
      renderOverview();
    });

    // Overview master card -> open Tiles filtered by master with Master rail pinned
    els.masterStrip.addEventListener("click", (e) => {
      const card = e.target.closest(".master-card");
      if (!card) return;
      navigateToTiles({ master: card.dataset.masterId, pinMaster: true });
    });

    // Overview session card -> open Tiles for session (auto-pin master if linked)
    els.sessionGrid.addEventListener("click", (e) => {
      const card = e.target.closest(".session-card");
      if (!card) return;
      navigateToTiles({
        session: card.dataset.sessionId,
        sort: "session_order",
        group: "flat",
        pinMaster: card.dataset.hasMaster === "1",
      });
    });

    els.overviewArtists.addEventListener("click", (e) => {
      const chip = e.target.closest(".artist-chip");
      if (!chip) return;
      navigateToTiles({ q: chip.dataset.artistTag, sort: "artist_asc", group: "session" });
    });

    els.overviewFacets.addEventListener("click", (e) => {
      const pill = e.target.closest(".pill");
      if (!pill) return;
      const overrides = {};
      overrides[pill.dataset.facetKey] = pill.dataset.facetVal;
      navigateToTiles(overrides);
    });

    // Tiles controls
    let searchTimer = null;
    els.searchInput.addEventListener("input", () => {
      state.q = els.searchInput.value;
      els.searchClear.classList.toggle("hidden", !state.q);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        writeHash(true);
        renderTiles();
      }, 120);
    });

    els.searchClear.addEventListener("click", () => {
      state.q = "";
      els.searchInput.value = "";
      els.searchClear.classList.add("hidden");
      writeHash(true);
      renderTiles();
      els.searchInput.focus();
    });

    els.sessionSelect.addEventListener("change", () => {
      state.session = els.sessionSelect.value;
      writeHash(true);
      renderTiles();
    });

    els.sortSelect.addEventListener("change", () => {
      state.sort = els.sortSelect.value;
      writeHash(true);
      renderTiles();
    });

    els.groupSegmented.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.group = btn.dataset.group;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.masterPinToggle.addEventListener("click", () => {
      state.pinMaster = !state.pinMaster;
      writeHash(true);
      renderMasterRail();
    });

    els.masterRailClose.addEventListener("click", () => {
      state.pinMaster = false;
      writeHash(true);
      renderMasterRail();
    });

    els.colsSegmented.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.cols = Number(btn.dataset.cols);
      syncControlsFromState();
    });

    els.captionToggle.addEventListener("click", () => {
      state.minimalCaptions = !state.minimalCaptions;
      syncControlsFromState();
    });

    els.filterToggle.addEventListener("click", () => {
      state.filterShelfOpen = !state.filterShelfOpen;
      els.filterToggle.setAttribute("aria-expanded", String(state.filterShelfOpen));
      syncControlsFromState();
    });

    els.filterMode.addEventListener("click", (e) => {
      const p = e.target.closest(".pill");
      if (!p) return;
      state.mode = p.dataset.val;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.filterMaster.addEventListener("change", () => {
      state.master = els.filterMaster.value;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.filterColoring.addEventListener("change", () => {
      state.coloring = els.filterColoring.value;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.filterLineart.addEventListener("change", () => {
      state.lineart = els.filterLineart.value;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.filterTone.addEventListener("change", () => {
      state.tone = els.filterTone.value;
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.resetFilters.addEventListener("click", resetAllFilters);
    els.emptyResetBtn.addEventListener("click", resetAllFilters);

    els.activeChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".active-chip");
      if (!chip) return;
      const key = chip.dataset.clearKey;
      if (key === "q") state.q = "";
      else state[key] = "all";
      writeHash(true);
      syncControlsFromState();
      renderTiles();
    });

    els.tilesStage.addEventListener("click", (e) => {
      const pinBtn = e.target.closest("[data-pin-uid]");
      if (pinBtn) {
        e.stopPropagation();
        toggleCompare(pinBtn.dataset.pinUid);
        return;
      }
      const media = e.target.closest("[data-open-idx]");
      if (media) {
        openLightbox(Number(media.dataset.openIdx));
      }
    });

    // Compare dock
    els.compareDockThumbs.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-dock-rm]");
      if (!btn) return;
      toggleCompare(btn.dataset.dockRm);
    });

    els.compareOpenBtn.addEventListener("click", openCompareModal);
    els.compareClearBtn.addEventListener("click", () => {
      state.compareIds = [];
      renderCompareDock();
      if (state.view === "tiles") renderTiles();
    });

    // Lightbox events
    els.lbClose.addEventListener("click", closeLightbox);
    els.lightboxModal.addEventListener("click", (e) => {
      if (e.target === els.lightboxModal) closeLightbox();
    });
    els.lbPrev.addEventListener("click", () => stepLightbox(-1));
    els.lbNext.addEventListener("click", () => stepLightbox(1));
    els.lbBaselineBtn.addEventListener("click", () => {
      state.lightboxShowMaster = !state.lightboxShowMaster;
      renderLightbox();
    });
    els.lbCompareBtn.addEventListener("click", () => {
      const it = state.filteredItems[state.lightboxIndex];
      if (it) toggleCompare(it.uid);
    });
    els.lbArtistsList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-jump-artist]");
      if (!btn) return;
      closeLightbox();
      navigateToTiles({ q: btn.dataset.jumpArtist, sort: "artist_asc", group: "session" });
    });
    els.lbCopyRecipe.addEventListener("click", () => {
      const it = state.filteredItems[state.lightboxIndex];
      if (!it) return;
      const recipe =
        it.blendAxes && it.blendAxes.length
          ? formatWeightedBlendTags(it.blendAxes)
          : [it.pivotAnchorTag, it.artistTag].filter(Boolean).join(", ");
      copyText(recipe || it.label, "タグレシピ");
    });
    els.lbCopyPrompt.addEventListener("click", () => {
      const it = state.filteredItems[state.lightboxIndex];
      if (it) copyText(resolveDisplayPrompt(it), "プロンプト全文");
    });

    // Compare modal events
    els.cmpClose.addEventListener("click", closeCompareModal);
    els.compareModal.addEventListener("click", (e) => {
      if (e.target === els.compareModal) closeCompareModal();
    });
    els.cmpMasterColToggle.addEventListener("change", () => {
      state.compareIncludeMasterCol = els.cmpMasterColToggle.checked;
      renderCompareModal();
    });
    els.compareColumns.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmp-rm]");
      if (!btn) return;
      toggleCompare(btn.dataset.cmpRm);
      renderCompareModal();
    });

    window.addEventListener("keydown", (e) => {
      if (!els.compareModal.classList.contains("hidden")) {
        if (e.key === "Escape") closeCompareModal();
        return;
      }
      if (!els.lightboxModal.classList.contains("hidden")) {
        if (e.key === "Escape") closeLightbox();
        else if (e.key === "ArrowLeft") stepLightbox(-1);
        else if (e.key === "ArrowRight") stepLightbox(1);
        else if (e.key.toLowerCase() === "b") {
          const it = state.filteredItems[state.lightboxIndex];
          if (it && it.masterImage) {
            state.lightboxShowMaster = !state.lightboxShowMaster;
            renderLightbox();
          }
        } else if (e.key.toLowerCase() === "c") {
          const it = state.filteredItems[state.lightboxIndex];
          if (it) toggleCompare(it.uid);
        }
      }
    });

    window.addEventListener("hashchange", () => {
      readHash();
      syncControlsFromState();
      renderView();
    });
  }

  /* -------------------- Init -------------------- */
  async function init() {
    initTheme();
    bindEvents();

    try {
      state.manifest = await loadManifest();
      els.navTilesCount.textContent = String(state.manifest.stats?.itemCount || 0);
      populateFilterOptions();
      readHash();
      syncControlsFromState();
      renderView();
    } catch (err) {
      els.statusBanner.textContent = err instanceof Error ? err.message : String(err);
      els.statusBanner.classList.remove("hidden");
    }
  }

  init();
})();

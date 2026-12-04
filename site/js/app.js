/* Valchiusella Trail — static front end (Leaflet + Chart.js, no build step). */
(() => {
  "use strict";

  // activity colours (tags, chips); trail is a deep cut of the logo orange so white text passes AA
  const ACT_COLOR = { trail: "#c2391a", bike: "#6f4bd8" };
  // Trail running sub-categories: each has its own colour (tags, chips, map lines)
  const STYLE_COLOR = { runnable: "#f5b800", alpine: "#f76707", vertical: "#e03131" };
  const NO_ACT_COLOR = "#3c5257";
  const INK = "#013c4b"; // keep in sync with --ink (VMH logo petrol)
  // below this zoom the overview hides water points and start pins, so the routes stay readable
  const DETAIL_ZOOM = 13;
  const NOW_MONTH = new Date().getMonth() + 1;
  const MOBILE = () => window.matchMedia("(max-width: 820px)").matches;
  // phones/tablets: no hover, so no tooltips and a wider tap tolerance
  // Some Android phones report "hover: hover", so also go by the pointer type
  // and, per event, by what actually touched the screen (lastPointer).
  const TOUCH = window.matchMedia("(hover: none), (pointer: coarse)").matches;
  let lastPointer = TOUCH ? "touch" : "mouse";
  document.addEventListener("pointerdown", (e) => { lastPointer = e.pointerType || "mouse"; }, true);
  const byMouse = () => lastPointer === "mouse";

  const ICON = {
    dist: '<svg viewBox="0 0 24 24"><path d="M4 18c3 0 4-12 8-12s5 12 8 12"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M4 19 10 9l4 5 6-9"/><path d="M15 5h5v5"/></svg>',
    peak: '<svg viewBox="0 0 24 24"><path d="M3 20 10 7l4 6 2-3 5 10Z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-5-5m5 5 5-5M5 20h14"/></svg>',
    drop: '<svg viewBox="0 0 24 24"><path d="M12 2C9 7 5 10.5 5 15a7 7 0 0 0 14 0c0-4.5-4-8-7-13Z"/></svg>',
    flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4h11l-2 4 2 4H8v9Z"/></svg>',
    snow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#2b7fc4" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>',
    hub: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"><path d="M3 19 9.5 8l3.5 5 2.5-3L21 19Z"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M9 14l6 4M15 14l-6 4"/></svg>',
    flake: '<svg viewBox="0 0 24 24"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>',
    nav: '<svg viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8-8-2Z"/></svg>',
    ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  };

  const state = {
    cfg: null,
    trails: [],
    lang: "it",
    selected: null,
    filters: { q: "", dmin: null, dmax: null, gmin: null, gmax: null, act: new Set(), style: new Set(), season: false },
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const t = (key) => I18N[state.lang][key];
  const loc = (obj) => (obj && (obj[state.lang] || obj.it || obj.en)) || "";
  const colorOf = (trail) => STYLE_COLOR[(trail.style || [])[0]] || ACT_COLOR[trail.activity[0]] || NO_ACT_COLOR;
  const fmt = (n, d = 0) => (n == null ? "–" : Number(n).toLocaleString(state.lang === "it" ? "it-IT" : "en-GB", { maximumFractionDigits: d, minimumFractionDigits: d }));

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  };

  // ------------------------------------------------------------ map
  let map, layerControl, cursorMarker, poiLayer, waterLayer, chart;
  const trailLayers = new Map(); // slug -> { casing, line, hit, start }

  function fitPadding() {
    if (MOBILE()) {
      return { paddingTopLeft: [24, 80], paddingBottomRight: [24, sheetHeight() + 24] };
    }
    return { paddingTopLeft: [$("#panel").offsetWidth + 50, 90], paddingBottomRight: [50, 40] };
  }

  function baseLayers() {
    const L_ = I18N[state.lang].layers;
    const layers = {};
    layers[L_.topo] = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
      maxZoom: 17,
      attribution: 'Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM | Style © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    });
    const key = state.cfg.map && state.cfg.map.thunderforest_key;
    if (key) {
      layers[L_.outdoors] = L.tileLayer(`https://{s}.tile.thunderforest.com/outdoors/{z}/{x}/{y}.png?apikey=${encodeURIComponent(key)}`, {
        maxZoom: 22,
        attribution: 'Maps © <a href="https://www.thunderforest.com">Thunderforest</a>, Data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      });
    }
    layers[L_.osm] = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    layers[L_.sat] = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
    });
    return layers;
  }

  let currentBase = 0;
  function setupLayerControl() {
    const layers = baseLayers();
    const names = Object.keys(layers);
    map.eachLayer((l) => { if (l instanceof L.TileLayer) map.removeLayer(l); });
    if (layerControl) layerControl.remove();
    layers[names[Math.min(currentBase, names.length - 1)]].addTo(map);
    layerControl = L.control.layers(layers, null, { position: "topright" }).addTo(map);
    map.off("baselayerchange").on("baselayerchange", (e) => { currentBase = names.indexOf(e.name); });
  }

  function initMap() {
    const m = state.cfg.map || {};
    map = L.map("map", { zoomControl: false }).setView(m.center || [45.515, 7.72], m.zoom || 12);
    L.control.zoom({ position: "topright" }).addTo(map);
    L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
    setupLayerControl();

    const hub = state.cfg.hub;
    if (hub && hub.lat != null) {
      const icon = L.divIcon({ className: "", html: `<div class="hub-pin"><img src="img/logo-vmh.png" alt=""></div>`, iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -22] });
      L.marker([hub.lat, hub.lon], { icon, zIndexOffset: 1000, title: hub.name })
        .addTo(map)
        .bindPopup(() => `<div class="hub-pop"><strong>${esc(hub.name)}</strong><p>${esc(t("hubText"))}</p>` +
          `<a href="${esc(directionsURL(hub.lat, hub.lon))}" target="_blank" rel="noopener">${esc(t("directions"))} →</a>` +
          (hub.url ? ` · <a href="${esc(hub.url)}" target="_blank" rel="noopener">${esc(t("hubSite"))}</a>` : "") + "</div>");
    }

    for (const tr of state.trails) {
      const color = colorOf(tr);
      const casing = L.polyline(tr.line, { color: INK, weight: 8, opacity: 0.55, interactive: false, lineJoin: "round" });
      const line = L.polyline(tr.line, { color, weight: 5, opacity: 1, interactive: false, lineJoin: "round" });
      // hit line: hover feedback on desktop only. Clicks/taps are resolved by
      // onMapClick(), which finds every route under the finger.
      const hit = L.polyline(tr.line, { color: "#000", weight: 20, opacity: 0, interactive: !TOUCH });
      const start = L.marker(tr.start, {
        icon: L.divIcon({ className: "", html: `<div class="start-pin" style="--c:${color}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
        interactive: false,
      });
      if (!TOUCH) {
        hit.on("mouseover", () => { if (byMouse()) hoverTrail(tr.slug, true); });
        hit.on("mouseout", () => { hoverTrail(tr.slug, false); hideCursor(); });
        hit.on("mousemove", (e) => { if (state.selected === tr.slug) syncChartToLatLng(e.latlng); });
        hit.bindTooltip(() => loc(tr.title), { sticky: true, className: "trail-tip" });
      }
      trailLayers.set(tr.slug, { casing, line, hit, start });
    }
    map.on("click", onMapClick);

    // all water points (water.yaml): always on the overview map
    waterLayer = L.layerGroup().addTo(map);
    for (const w of state.cfg.water || []) waterMarker(w).addTo(waterLayer);

    poiLayer = L.layerGroup().addTo(map);
    map.on("zoomend", updateOverviewDetail);
    cursorMarker = L.marker([0, 0], {
      icon: L.divIcon({ className: "", html: '<div class="cursor-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
      interactive: false, zIndexOffset: 2000,
    });
  }

  const directionsURL = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

  // Overview readability: water points and start pins only from DETAIL_ZOOM up
  // (on a route page its own water points live in poiLayer and always show).
  function updateOverviewDetail() {
    const close = map.getZoom() >= DETAIL_ZOOM;
    const wantWater = !state.selected && close;
    if (wantWater && !map.hasLayer(waterLayer)) waterLayer.addTo(map);
    if (!wantWater && map.hasLayer(waterLayer)) map.removeLayer(waterLayer);
    for (const [slug, lay] of trailLayers) {
      const shown = map.hasLayer(lay.line);
      const want = shown && (state.selected ? state.selected === slug : close);
      if (want && !map.hasLayer(lay.start)) lay.start.addTo(map);
      if (!want && map.hasLayer(lay.start)) map.removeLayer(lay.start);
    }
  }

  // Frame the overview on the trail routes: the 80–330 km gravel loops would
  // otherwise set the zoom and squash every trail route into the Hub.
  function overviewBounds(list) {
    const foot = list.filter((x) => !x.activity.includes("bike"));
    const use = foot.length ? foot : list;
    return L.latLngBounds(use.flatMap((x) => x.bounds));
  }

  // ------------------------------------------------------------ tap/click on a route
  // Distance (px) from point p to segment a-b.
  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    let k = len ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len : 0;
    k = Math.max(0, Math.min(1, k));
    return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
  }

  function trailsNear(latlng, tolPx) {
    const p = map.latLngToContainerPoint(latlng);
    const out = [];
    for (const [slug, lay] of trailLayers) {
      if (!map.hasLayer(lay.line)) continue;
      const tr = state.trails.find((x) => x.slug === slug);
      const pts = tr.line.map((ll) => map.latLngToContainerPoint(ll));
      let best = Infinity;
      for (let i = 1; i < pts.length && best > 0; i++) best = Math.min(best, segDist(p, pts[i - 1], pts[i]));
      if (best <= tolPx) out.push({ tr, d: best });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  function onMapClick(e) {
    const near = trailsNear(e.latlng, byMouse() ? 12 : 24);
    if (!near.length) return;
    // one route clearly closest to the finger: open it; ask only when lines really overlap
    if (near.length === 1 || near[1].d - near[0].d > 6) { openTrail(near[0].tr.slug); return; }
    const hits = near.filter((x) => x.d - near[0].d <= 6).map((x) => x.tr);
    // overlapping routes (e.g. everything leaving the Hub): let the user pick
    const box = document.createElement("div");
    box.className = "pick";
    box.innerHTML = `<p>${esc(t("pickTrail"))}</p>` + hits.map((tr) =>
      `<button type="button" data-slug="${esc(tr.slug)}" style="--c:${colorOf(tr)}"><i></i><span>${esc(loc(tr.title))}</span><small>${fmt(tr.distance_km, 1)} km</small></button>`).join("");
    const popup = L.popup({ maxWidth: 280, autoPanPaddingBottomRight: [10, MOBILE() ? sheetHeight() + 10 : 10] })
      .setLatLng(e.latlng).setContent(box).openOn(map);
    $$("button", box).forEach((b) => b.addEventListener("click", () => { map.closePopup(popup); openTrail(b.dataset.slug); }));
  }

  function openTrail(slug) {
    if (state.selected === slug) { if (MOBILE() && sheet !== "full") setSheet("half"); return; }
    go(slug);
  }

  function hoverTrail(slug, on) {
    const lay = trailLayers.get(slug);
    if (!lay) return;
    if (!state.selected) {
      lay.line.setStyle({ weight: on ? 7 : 5 });
      lay.casing.setStyle({ weight: on ? 11 : 8 });
      // never re-stack the hit line here: moving the element under the pointer
      // fires mouseover again (endless loop) and can swallow the click
      if (on) { lay.casing.bringToFront(); lay.line.bringToFront(); }
    }
    const card = $(`.card[data-slug="${CSS.escape(slug)}"]`);
    if (card) card.classList.toggle("hl", on);
  }

  function showOnMap(visibleSlugs) {
    for (const [slug, lay] of trailLayers) {
      const show = visibleSlugs.has(slug);
      for (const l of [lay.casing, lay.line, lay.hit]) {
        if (show && !map.hasLayer(l)) l.addTo(map);
        if (!show && map.hasLayer(l)) map.removeLayer(l);
      }
    }
    updateOverviewDetail();
  }

  function styleForSelection() {
    for (const [slug, lay] of trailLayers) {
      const tr = state.trails.find((x) => x.slug === slug);
      const sel = state.selected;
      const isSel = sel === slug;
      const dim = sel && !isSel;
      lay.line.setStyle({ color: dim ? "#8a9799" : colorOf(tr), weight: isSel ? 7 : 5, opacity: dim ? 0.55 : 1 });
      lay.casing.setStyle({ weight: isSel ? 12 : 8, opacity: dim ? 0.15 : 0.55 });
      if (isSel) { lay.casing.bringToFront(); lay.line.bringToFront(); lay.hit.bringToFront(); }
    }
  }

  // ------------------------------------------------------------ filters
  function matches(tr) {
    const f = state.filters;
    if (f.q) {
      const hay = [tr.title.it, tr.title.en, tr.description.it, tr.description.en].join(" ").toLowerCase();
      if (!hay.includes(f.q)) return false;
    }
    if (f.dmin != null && tr.distance_km < f.dmin) return false;
    if (f.dmax != null && tr.distance_km > f.dmax) return false;
    if (f.gmin != null && (tr.ele_gain ?? 0) < f.gmin) return false;
    if (f.gmax != null && (tr.ele_gain ?? 0) > f.gmax) return false;
    if (f.act.size) {
      const bikeOk = f.act.has("bike") && tr.activity.includes("bike");
      const trailOk = f.act.has("trail") && tr.activity.includes("trail") &&
        (!f.style.size || tr.style.some((s) => f.style.has(s)));
      if (!bikeOk && !trailOk) return false;
    }
    if (f.season && tr.season.length && !tr.season.includes(NOW_MONTH)) return false;
    return true;
  }

  function syncQuickChips() {
    const f = state.filters;
    const on = { season: f.season, trail: f.act.has("trail"), bike: f.act.has("bike") };
    $$("#quick button").forEach((b) => b.classList.toggle("on", !!on[b.dataset.q]));
    $("#styles").hidden = !f.act.has("trail");
    $$("#styles button").forEach((b) => b.classList.toggle("on", f.style.has(b.dataset.s)));
    const adv = (f.dmin != null) + (f.dmax != null) + (f.gmin != null) + (f.gmax != null);
    const badge = $("#filter-badge");
    badge.hidden = !adv;
    badge.textContent = adv;
  }

  function bindFilters() {
    const f = state.filters;
    $("#f-search").addEventListener("input", (e) => {
      f.q = e.target.value.trim().toLowerCase();
      if (state.selected) go(null);
      renderList();
    });

    $$("#quick button").forEach((b) => {
      if (ACT_COLOR[b.dataset.q]) b.style.setProperty("--c", ACT_COLOR[b.dataset.q]);
      b.addEventListener("click", () => {
        const q = b.dataset.q;
        if (q === "season") f.season = !f.season;
        else if (f.act.has(q)) { f.act.delete(q); if (q === "trail") f.style.clear(); }
        else f.act.add(q);
        renderList();
      });
    });
    $$("#styles button").forEach((b) => b.style.setProperty("--c", STYLE_COLOR[b.dataset.s]));
    $$("#styles button").forEach((b) => b.addEventListener("click", () => {
      const s = b.dataset.s;
      f.style.has(s) ? f.style.delete(s) : f.style.add(s);
      renderList();
    }));

    $("#filter-toggle").addEventListener("click", (e) => {
      const form = $("#filters");
      form.hidden = !form.hidden;
      e.currentTarget.setAttribute("aria-expanded", String(!form.hidden));
    });

    const num = (v) => (v === "" ? null : Math.max(0, Number(v)));
    $("#f-dmin").addEventListener("input", (e) => { f.dmin = num(e.target.value); renderList(); });
    $("#f-dmax").addEventListener("input", (e) => { f.dmax = num(e.target.value); renderList(); });
    $("#f-gmin").addEventListener("input", (e) => { f.gmin = num(e.target.value); renderList(); });
    $("#f-gmax").addEventListener("input", (e) => { f.gmax = num(e.target.value); renderList(); });
    $("#filters").addEventListener("reset", () => {
      Object.assign(f, { dmin: null, dmax: null, gmin: null, gmax: null, season: false });
      f.act.clear(); f.style.clear();
      setTimeout(renderList, 0);
    });
    $("#filters").addEventListener("submit", (e) => e.preventDefault());

    // hide style chips no trail uses
    const usedStyles = new Set(state.trails.flatMap((x) => x.style));
    $$("#styles button").forEach((b) => { b.hidden = !usedStyles.has(b.dataset.s); });
  }

  // ------------------------------------------------------------ rendering
  function sparkline(tr) {
    const pts = tr.profile.filter((p) => p[1] != null);
    if (pts.length < 2) return '<svg class="spark"></svg>';
    const W = 92, H = 64, pad = 6;
    const maxD = pts[pts.length - 1][0];
    const ys = pts.map((p) => p[1]);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const span = Math.max(hi - lo, 150); // flat routes stay flat-looking
    const step = Math.max(1, Math.floor(pts.length / 46));
    const coords = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) =>
      [(p[0] / maxD) * W, H - pad - ((p[1] - lo) / span) * (H - pad * 2.4)]);
    const d = coords.map((c, i) => `${i ? "L" : "M"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join("");
    const c = colorOf(tr);
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <path d="${d}L${W},${H}L0,${H}Z" fill="${c}" fill-opacity=".22"/>
      <path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  function tagsHTML(tr) {
    const b = [];
    for (const a of tr.activity) b.push(`<span class="tag act" style="--c:${ACT_COLOR[a] || NO_ACT_COLOR}">${esc(t(a))}</span>`);
    for (const s of tr.style) b.push(`<span class="tag style" style="--c:${STYLE_COLOR[s] || ACT_COLOR.trail}">${esc(t(s))}</span>`);
    b.push(`<span class="tag">${esc(t(tr.type))}</span>`);
    if (tr.from_hub) b.push(`<span class="tag hub">${esc(t("startsHub"))}</span>`);
    return `<div class="tags">${b.join("")}</div>`;
  }

  function renderList() {
    syncQuickChips();
    const visible = state.trails.filter(matches);
    $("#count").textContent = t("count")(visible.length);
    $("#cards").innerHTML = visible.length
      ? visible.map((tr) => `
        <li class="card" data-slug="${esc(tr.slug)}" style="--c:${colorOf(tr)}" tabindex="0">
          ${sparkline(tr)}
          <div>
            <h3>${esc(loc(tr.title))}</h3>
            <div class="meta">
              <span>${ICON.dist}${fmt(tr.distance_km, 1)} km</span>
              <span>${ICON.up}${fmt(tr.ele_gain)} m</span>
              <span>${ICON.peak}${fmt(tr.ele_max)} m</span>
            </div>
            ${tagsHTML(tr)}
          </div>
        </li>`).join("")
      : `<li class="empty">${esc(t("none"))}</li>`;

    $$(".card").forEach((c) => {
      const slug = c.dataset.slug;
      c.addEventListener("click", () => go(slug));
      c.addEventListener("keydown", (e) => { if (e.key === "Enter") go(slug); });
      c.addEventListener("mouseenter", () => { if (byMouse()) hoverTrail(slug, true); });
      c.addEventListener("mouseleave", () => hoverTrail(slug, false));
    });

    if (!state.selected) showOnMap(new Set(visible.map((x) => x.slug)));
    updatePill();
  }

  function monthsHTML(season) {
    const all = !season.length;
    return `<div class="months">${t("months").map((m, i) =>
      `<span class="${all || season.includes(i + 1) ? "ok" : ""} ${i + 1 === NOW_MONTH ? "now" : ""}" title="${esc(t("monthsLong")[i])}">${m}</span>`).join("")}</div>`;
  }

  // "mag–nov" style ranges from a list of months (handles wrap-around, e.g. nov–mar)
  function monthRanges(months) {
    const set = new Set(months);
    const names = t("monthsShort");
    if (set.size >= 12) return `${names[0]}–${names[11]}`;
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const prev = m === 1 ? 12 : m - 1;
      if (!set.has(m) || (set.has(prev) && set.size < 12)) continue;
      let end = m, n = 0;
      while (n < 11 && set.has(end === 12 ? 1 : end + 1) && (end === 12 ? 1 : end + 1) !== m) { end = end === 12 ? 1 : end + 1; n++; }
      out.push(end === m ? names[m - 1] : `${names[m - 1]}–${names[end - 1]}`);
    }
    return out.join(", ");
  }

  // Can I go today? Shown right under the title, where the decision is made.
  function statusHTML(tr) {
    const when = t("inMonth")(t("monthsLong")[NOW_MONTH - 1]);
    const out = [];
    if (tr.season.length && !tr.season.includes(NOW_MONTH)) {
      out.push(`<div class="status" role="note">${ICON.cal}<span><strong>${esc(t("offSeason")(when))}</strong> ${esc(t("bestMonths")(monthRanges(tr.season)))}</span></div>`);
    }
    if (snowNow(tr)) {
      out.push(`<div class="status snow" role="note">${ICON.flake}<span><strong>${esc(t("snowNow")(when))}</strong> ${esc(loc(tr.snow))}</span></div>`);
    }
    return out.join("");
  }
  // snow note goes to the top in its months (snow_months in the YAML), Nov–Apr if unset
  const snowNow = (tr) => !!loc(tr.snow) &&
    ((tr.snow_months && tr.snow_months.length) ? tr.snow_months : [11, 12, 1, 2, 3, 4]).includes(NOW_MONTH);

  function hubCardHTML(tr) {
    const hub = state.cfg.hub;
    if (!hub || hub.lat == null) return "";
    return `
      <section class="hubcard">
        <div class="hc-head">
          <img src="img/logo-vmh.png" alt="" width="52" height="52">
          <div>
            <h3>${esc(hub.name)}</h3>
            ${tr.from_hub ? `<p class="hc-start">${esc(t("hubStartsHere"))}</p>` : ""}
          </div>
        </div>
        <p class="hc-text">${esc(t("hubText"))}</p>
        <div class="hc-actions">
          <a href="${esc(directionsURL(hub.lat, hub.lon))}" target="_blank" rel="noopener">${ICON.nav}${esc(t("directions"))}</a>
          ${hub.url ? `<a class="ghost" href="${esc(hub.url)}" target="_blank" rel="noopener">${ICON.ext}${esc(t("hubSite"))}</a>` : ""}
        </div>
      </section>`;
  }

  function renderDetail(tr) {
    const water = tr.pois.filter((p) => p.kind === "water");
    const other = tr.pois.filter((p) => p.kind !== "water");
    const poiList = (arr, kind) => `<ul class="pois">${arr.map((p) =>
      `<li><button data-lat="${p.lat}" data-lon="${p.lon}"><span class="dot ${kind}">${kind === "water" ? ICON.drop : ICON.flag}</span><span class="pname">${esc(p.name || "—")}${loc(p.note) ? `<small>${esc(loc(p.note))}</small>` : ""}</span>${p.km != null ? `<span class="pkm">km ${fmt(p.km, 1)}</span>` : ""}</button></li>`).join("")}</ul>`;
    const snow = loc(tr.snow);
    const desc = loc(tr.description);
    const warning = loc(tr.warning);

    $("#detail-view").innerHTML = `
      <div class="hero">
        <button class="back" id="back">${ICON.back}${esc(t("back"))}</button>
        <h2>${esc(loc(tr.title))}</h2>
        ${tagsHTML(tr)}
        ${statusHTML(tr)}
      </div>
      <div class="bigstats">
        <div><small>${esc(t("dist"))}</small><b>${fmt(tr.distance_km, 1)}<span>km</span></b></div>
        <div><small>${esc(t("gain"))}</small><b>${fmt(tr.ele_gain)}<span>m</span></b></div>
        <div><small>${esc(t("max"))}</small><b>${fmt(tr.ele_max)}<span>m</span></b></div>
      </div>
      ${warning ? `<div class="warning" role="note">${ICON.warn}<span><strong>${esc(t("warning"))}:</strong> ${esc(warning)}</span></div>` : ""}
      <section class="block">
        <h3>${esc(t("profile"))}</h3>
        <div class="chart-box"><canvas id="profile"></canvas></div>
        <div class="subline">
          <span>${esc(t("loss"))} ${fmt(tr.ele_loss)} m</span>
          <span>${esc(t("min"))} ${fmt(tr.ele_min)} m</span>
        </div>
      </section>
      ${desc ? `<section class="block"><p>${esc(desc)}</p></section>` : ""}
      <section class="block">
        <h3>${esc(t("season"))}</h3>
        ${monthsHTML(tr.season)}
        ${snow && !snowNow(tr) ? `<div class="snow">${ICON.snow}<span><strong>${esc(t("snow"))}:</strong> ${esc(snow)}</span></div>` : ""}
      </section>
      <section class="block">
        <h3>${esc(t("water"))}</h3>
        ${water.length ? poiList(water, "water") : `<p class="muted">${esc(t("noWater"))}</p>`}
      </section>
      ${other.length ? `<section class="block"><h3>${esc(t("poi"))}</h3>${poiList(other, "poi")}</section>` : ""}
      <div class="dl-bar">
        <a class="download" href="${esc(tr.gpx)}" download="${esc(tr.slug)}.gpx">${ICON.dl}${esc(t("download"))}</a>
      </div>
      ${hubCardHTML(tr)}`;

    $("#back").addEventListener("click", () => go(null));
    $$("#detail-view .pois button").forEach((b) => b.addEventListener("click", () => {
      if (MOBILE()) setSheet("half");
      map.setView([+b.dataset.lat, +b.dataset.lon], Math.max(map.getZoom(), 15));
    }));

    drawChart(tr);
    drawPois(tr);
  }

  function poiPopup(p) {
    const water = p.kind === "water";
    const note = loc(p.note);
    return `<strong>${esc(p.name || t(water ? "water" : "poi"))}</strong>` +
      (p.km != null ? `<br><span class="muted">km ${fmt(p.km, 1)}</span>` : "") +
      (note ? `<br>${esc(note)}` : "");
  }

  function waterMarker(p) {
    return L.marker([p.lat, p.lon], {
      icon: L.divIcon({ className: "", html: `<div class="water-pin">${ICON.drop}</div>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13] }),
      title: p.name,
    }).bindPopup(() => poiPopup(p));
  }

  function drawPois(tr) {
    poiLayer.clearLayers();
    for (const p of tr.pois) {
      if (p.kind === "water") { waterMarker(p).addTo(poiLayer); continue; }
      L.marker([p.lat, p.lon], {
        icon: L.divIcon({ className: "", html: '<div class="poi-pin"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }),
        title: p.name,
      }).bindPopup(() => poiPopup(p)).addTo(poiLayer);
    }
  }

  // ------------------------------------------------------------ elevation chart <-> map
  function drawChart(tr) {
    if (chart) { chart.destroy(); chart = null; }
    const pts = tr.profile.filter((p) => p[1] != null);
    if (!pts.length || !window.Chart) { $(".chart-box").innerHTML = '<p class="muted">–</p>'; return; }

    Chart.defaults.font.family = "Barlow, system-ui, sans-serif";
    const canvas = $("#profile");
    const ctx = canvas.getContext("2d");
    const color = colorOf(tr);
    const grad = ctx.createLinearGradient(0, 0, 0, 180);
    grad.addColorStop(0, color + "70");
    grad.addColorStop(1, color + "08");

    chart = new Chart(ctx, {
      type: "line",
      data: { datasets: [{ data: pts.map((p) => ({ x: p[0], y: p[1] })), borderColor: color, backgroundColor: grad, fill: true, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 6, pointHoverBackgroundColor: "#fff", pointHoverBorderColor: INK, pointHoverBorderWidth: 3, tension: 0.2 }] },
      options: {
        animation: false, responsive: true, maintainAspectRatio: false, parsing: false,
        interaction: { mode: "index", intersect: false, axis: "x" },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false, backgroundColor: INK, padding: 8, cornerRadius: 8,
            titleFont: { family: "Barlow Condensed, sans-serif", weight: "700", size: 14 }, bodyFont: { family: "Barlow, sans-serif" },
            callbacks: {
              title: (items) => `${fmt(items[0].parsed.x, 2)} km`,
              label: (item) => `${fmt(item.parsed.y)} m`,
            },
          },
        },
        scales: {
          x: { type: "linear", min: 0, max: pts[pts.length - 1][0], border: { display: false }, ticks: { color: "#6d7f82", callback: (v) => `${fmt(v, 0)} km`, maxTicksLimit: 6, font: { size: 11 } }, grid: { display: false } },
          y: { border: { display: false }, ticks: { color: "#6d7f82", callback: (v) => `${fmt(v)}`, maxTicksLimit: 4, font: { size: 11 } }, grid: { color: "#efebe4" } },
        },
        onHover: (_evt, items) => {
          if (items.length) showCursor(pts[items[0].index]);
        },
      },
    });
    chart.$pts = pts;
    canvas.addEventListener("mouseleave", hideCursor);
    canvas.addEventListener("touchend", () => setTimeout(hideCursor, 1500));
  }

  function showCursor(p) {
    cursorMarker.setLatLng([p[2], p[3]]);
    if (!map.hasLayer(cursorMarker)) cursorMarker.addTo(map);
  }
  function hideCursor() {
    if (map.hasLayer(cursorMarker)) map.removeLayer(cursorMarker);
    if (chart) { chart.setActiveElements([]); chart.tooltip.setActiveElements([], { x: 0, y: 0 }); chart.update("none"); }
  }

  function syncChartToLatLng(latlng) {
    if (!chart) return;
    const pts = chart.$pts;
    const k = Math.cos((latlng.lat * Math.PI) / 180);
    let best = 0, bestD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dy = pts[i][2] - latlng.lat, dx = (pts[i][3] - latlng.lng) * k;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    const el = chart.getDatasetMeta(0).data[best];
    chart.setActiveElements([{ datasetIndex: 0, index: best }]);
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index: best }], { x: el.x, y: el.y });
    chart.update("none");
    showCursor(pts[best]);
  }

  // ------------------------------------------------------------ welcome
  // Shown on the first visit; the choice is remembered and applied as the
  // activity filter (still toggleable from the chips). Logo click reopens it.
  function showWelcome(on) {
    $("#welcome").hidden = !on;
    document.body.classList.toggle("welcome-open", on);
    if (on) {
      for (const a of Object.keys(ACT_COLOR)) {
        const n = state.trails.filter((x) => x.activity.includes(a)).length;
        const el = $(`#welcome [data-count="${a}"]`);
        if (el) el.textContent = t("count")(n);
      }
    }
  }

  function applyMode(mode) {
    const f = state.filters;
    f.act.clear(); f.style.clear();
    if (ACT_COLOR[mode]) f.act.add(mode);
    renderList();
    const vis = state.trails.filter(matches);
    if (vis.length) map.fitBounds(overviewBounds(vis), fitPadding());
  }

  function chooseMode(mode) {
    store.set("mode", mode);
    showWelcome(false);
    if (state.selected) go(null);
    applyMode(mode);
  }

  function bindWelcome() {
    $$("#welcome [data-mode]").forEach((b) => b.addEventListener("click", () => chooseMode(b.dataset.mode)));
    $(".brand").addEventListener("click", (e) => { e.preventDefault(); showWelcome(true); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("#welcome").hidden && store.get("mode")) showWelcome(false);
    });
  }

  // ------------------------------------------------------------ mobile sheet
  // Three positions: "min" (fully hidden, a pill brings it back), "half", "full".
  let sheet = "half";

  function sheetHeight(s = sheet) {
    if (!MOBILE()) return $("#panel").offsetHeight;
    if (s === "min") return 70;
    if (s === "full") return window.innerHeight - 70;
    return window.innerHeight * 0.46;
  }

  function setSheet(s) {
    sheet = s;
    const panel = $("#panel");
    panel.classList.toggle("full", s === "full");
    panel.classList.toggle("min", s === "min");
    document.body.dataset.sheet = s;
    $("#grip").setAttribute("aria-expanded", String(s === "full"));
    updatePill();
  }

  function updatePill() {
    const pill = $("#sheet-pill");
    pill.hidden = !(MOBILE() && sheet === "min");
    const tr = state.selected && state.trails.find((x) => x.slug === state.selected);
    $("#sheet-pill-text").textContent = tr ? loc(tr.title) : t("count")(state.trails.filter(matches).length);
  }

  // Drag the bar (or the header, when the sheet is scrolled to the top) to
  // resize; release snaps to the nearest position, biased by fling direction.
  function bindSheetDrag() {
    const panel = $("#panel");
    let start = null, lastY = 0, lastT = 0, vel = 0, dragging = false;

    panel.addEventListener("touchstart", (e) => {
      if (!MOBILE() || e.touches.length !== 1) return;
      const onBar = e.target.closest(".sheet-bar");
      const onHead = e.target.closest(".sheet-head, .hero") && panel.scrollTop <= 0;
      if (!onBar && !onHead) return;
      start = { y: e.touches[0].clientY, h: panel.getBoundingClientRect().height };
      lastY = start.y; lastT = e.timeStamp; vel = 0; dragging = false;
    }, { passive: true });

    panel.addEventListener("touchmove", (e) => {
      if (!start) return;
      const y = e.touches[0].clientY;
      const dy = y - start.y;
      if (!dragging) {
        if (Math.abs(dy) < 8) return;
        dragging = true;
        panel.classList.add("dragging");
      }
      e.preventDefault();
      vel = (y - lastY) / Math.max(1, e.timeStamp - lastT);
      lastY = y; lastT = e.timeStamp;
      const h = Math.max(0, Math.min(sheetHeight("full"), start.h - dy));
      panel.style.height = `${h}px`;
    }, { passive: false });

    const end = () => {
      if (!start) return;
      const wasDragging = dragging;
      const h = panel.getBoundingClientRect().height;
      start = null; dragging = false;
      if (!wasDragging) return;
      panel.dataset.justDragged = "1";
      setTimeout(() => { delete panel.dataset.justDragged; }, 350);
      panel.classList.remove("dragging");
      panel.style.height = "";
      const stops = [["min", 0], ["half", sheetHeight("half")], ["full", sheetHeight("full")]];
      // project the fling ~220 ms ahead, capped so a flick moves one stop at most
      const target = h - Math.max(-140, Math.min(140, vel * 220));
      let best = stops[0];
      for (const st of stops) if (Math.abs(st[1] - target) < Math.abs(best[1] - target)) best = st;
      setSheet(best[0]);
    };
    panel.addEventListener("touchend", end);
    panel.addEventListener("touchcancel", end);

    // a drag that ends on the grip must not also count as a tap
    $("#grip").addEventListener("click", () => {
      if (panel.dataset.justDragged) return;
      setSheet(sheet === "half" ? "full" : "half");
    });
    $("#sheet-hide").addEventListener("click", () => setSheet("min"));
    $("#sheet-pill").addEventListener("click", () => setSheet("half"));
    $("#f-search").addEventListener("focus", () => { if (MOBILE()) setSheet("full"); });
    window.addEventListener("resize", updatePill);
  }

  // ------------------------------------------------------------ routing
  function go(slug) { location.hash = slug ? `#/trail/${encodeURIComponent(slug)}` : "#/"; }

  function route() {
    const m = location.hash.match(/^#\/trail\/(.+)$/);
    const slug = m ? decodeURIComponent(m[1]) : null;
    const tr = slug && state.trails.find((x) => x.slug === slug);

    hideCursor();
    if (tr) {
      state.selected = tr.slug;
      $("#list-view").hidden = true;
      $("#detail-view").hidden = false;
      showOnMap(new Set(state.trails.map((x) => x.slug)));
      styleForSelection();
      renderDetail(tr);
      $("#panel").scrollTop = 0;
      if (MOBILE()) setSheet("half");
      map.fitBounds(tr.bounds, fitPadding());
      document.title = `${loc(tr.title)} · ${state.cfg.site.title}`;
    } else {
      state.selected = null;
      if (chart) { chart.destroy(); chart = null; }
      poiLayer.clearLayers();
      $("#detail-view").hidden = true;
      $("#list-view").hidden = false;
      styleForSelection();
      renderList();
      document.title = state.cfg.site.title;
      if (slug) $("#cards").insertAdjacentHTML("afterbegin", `<li class="empty">${esc(t("notFound"))}</li>`);
    }
    updatePill();
  }

  // ------------------------------------------------------------ language
  function applyLang(lang) {
    state.lang = I18N[lang] ? lang : "it";
    store.set("lang", state.lang);
    document.documentElement.lang = state.lang;
    $$(".lang button").forEach((b) => b.classList.toggle("on", b.dataset.lang === state.lang));
    $$("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$("[data-i18n-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $$("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    $("#site-subtitle").textContent = loc(state.cfg.site.subtitle);
    if (map) { setupLayerControl(); route(); }
  }

  function initialLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (q && I18N[q]) return q;
    const saved = store.get("lang");
    if (saved && I18N[saved]) return saved;
    return (navigator.language || "it").toLowerCase().startsWith("it") ? "it" : "en";
  }

  // ------------------------------------------------------------ boot
  async function boot() {
    const [cfg, trails] = await Promise.all([
      fetch("data/config.json").then((r) => r.json()),
      fetch("data/trails.json").then((r) => r.json()),
    ]);
    state.cfg = cfg;
    state.trails = trails;
    $("#site-title").textContent = cfg.site.title;

    applyLang(initialLang());
    initMap();
    bindFilters();
    $$(".lang button").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));
    bindSheetDrag();
    setSheet("half");
    bindWelcome();
    window.addEventListener("hashchange", route);
    route();
    if (!state.selected && trails.length) {
      const mode = store.get("mode");
      if (mode) applyMode(mode);
      else {
        map.fitBounds(overviewBounds(trails), fitPadding());
        showWelcome(true);
      }
    }
  }

  boot().catch((err) => {
    console.error(err);
    document.getElementById("cards").innerHTML =
      `<li class="empty">Errore nel caricamento dei dati. Hai eseguito <code>uv run scripts/build.py</code>?</li>`;
  });
})();

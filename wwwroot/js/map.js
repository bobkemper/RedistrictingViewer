(() => {
    // ============================================================
    // CONFIG
    // ============================================================
    const qs = new URLSearchParams(window.location.search);
    const STATE = (qs.get("state") || "FL").toUpperCase();

    const BASEMAP_URL =
        "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
    const BASEMAP_OPTS = {
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
        maxZoom: 18
    };

    // Precinct styling (background)
    const PRECINCT_STYLE = {
        color: "#111827",
        weight: 0.8,
        opacity: 0.8,
        fill: true,
        fillColor: "#94a3b8",
        fillOpacity: 0.06
    };

    // ============================================================
    // DOM SETUP (UI + containers)
    // ============================================================
    const wrap = document.getElementById("mapWrap");
    const elSlider = document.getElementById("mapSlider");
    const elLeft = document.getElementById("mapLeft");
    const elRight = document.getElementById("mapRight");

    // Keep your baseline inline sizing (works fine)
    wrap.style.position = "absolute";
    wrap.style.inset = "0";

    [elSlider, elLeft, elRight].forEach((el) => {
        el.style.position = "absolute";
        el.style.top = "0";
        el.style.bottom = "0";
    });

    // Simple toolbar (mode toggle + selectors)
    const toolbar = document.createElement("div");
    toolbar.style.position = "absolute";
    toolbar.style.zIndex = 9999;
    toolbar.style.top = "10px";
    toolbar.style.left = "10px";
    toolbar.style.background = "rgba(255,255,255,.95)";
    toolbar.style.borderRadius = "10px";
    toolbar.style.boxShadow = "0 2px 12px rgba(0,0,0,.15)";
    toolbar.style.padding = "10px";
    toolbar.style.minWidth = "340px";
    toolbar.style.fontFamily =
        "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif";

    toolbar.innerHTML = `
    <div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
      <button id="btnModeSlider" style="padding:6px 10px; border-radius:8px; border:1px solid #ccc; background:#0f172a; color:white; cursor:pointer;">Slider</button>
      <button id="btnModeSplit" style="padding:6px 10px; border-radius:8px; border:1px solid #ccc; background:white; cursor:pointer;">Split</button>
      <div style="margin-left:auto; font-size:12px; color:#334155;">${STATE}</div>
    </div>

    <div style="display:grid; grid-template-columns:1fr; gap:6px;">
      <label style="font-size:12px; color:#334155;">Precinct year (background)</label>
      <select id="precinctSelect" style="padding:6px; border-radius:8px; border:1px solid #cbd5e1;"></select>

      <label style="font-size:12px; color:#334155;">Left (Congress plan)</label>
      <select id="leftSelect" style="padding:6px; border-radius:8px; border:1px solid #cbd5e1;"></select>

      <label style="font-size:12px; color:#334155;">Right (Congress plan)</label>
      <select id="rightSelect" style="padding:6px; border-radius:8px; border:1px solid #cbd5e1;"></select>

      <div id="status" style="font-size:12px; color:#334155; margin-top:6px;"></div>
    </div>
  `;
    document.body.appendChild(toolbar);

    const btnModeSlider = document.getElementById("btnModeSlider");
    const btnModeSplit = document.getElementById("btnModeSplit");
    const precinctSelect = document.getElementById("precinctSelect");
    const leftSelect = document.getElementById("leftSelect");
    const rightSelect = document.getElementById("rightSelect");
    const statusEl = document.getElementById("status");

    const setStatus = (msg) => (statusEl.textContent = msg);

    // ============================================================
    // STATE
    // ============================================================
    let mode = "slider"; // "slider" | "split"

    // Slider mode objects
    let mapSlider = null;
    let sliderLeftLayer = null;
    let sliderRightLayer = null;
    let sliderPrecinctLayer = null;
    let sideBySideCtrl = null;

    // Split mode objects
    let mapA = null; // left map
    let mapB = null; // right map
    let splitLeftLayer = null;
    let splitRightLayer = null;
    let splitPrecinctA = null;
    let splitPrecinctB = null;

    // For manual sync fallback
    let syncing = false;

    // cache precinct geojson so we don’t fetch twice
    let precinctGeoCache = null;
    let precinctUrlCache = null;

    // ============================================================
    // HELPERS
    // ============================================================
    function setModeUI(nextMode) {
        mode = nextMode;
        if (mode === "slider") {
            btnModeSlider.style.background = "#0f172a";
            btnModeSlider.style.color = "white";
            btnModeSplit.style.background = "white";
            btnModeSplit.style.color = "black";
        } else {
            btnModeSplit.style.background = "#0f172a";
            btnModeSplit.style.color = "white";
            btnModeSlider.style.background = "white";
            btnModeSlider.style.color = "black";
        }
    }

    function showSliderLayout() {
        elSlider.style.display = "block";
        elSlider.style.left = "0";
        elSlider.style.right = "0";
        elSlider.style.width = "100%";

        elLeft.style.display = "none";
        elRight.style.display = "none";
    }

    function showSplitLayout() {
        elSlider.style.display = "none";

        elLeft.style.display = "block";
        elRight.style.display = "block";

        elLeft.style.left = "0";
        elLeft.style.width = "50%";

        elRight.style.left = "50%";
        elRight.style.width = "50%";
        elRight.style.right = "0";
    }

    async function fetchJson(url) {
        const res = await fetch(url, { cache: "no-cache" });
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return await res.json();
    }

    async function fetchPlansFromApi() {
        // expects [{ label, relativeUrl }]
        return await fetchJson(`/api/maps/plans?state=${encodeURIComponent(STATE)}`);
    }

    async function fetchPrecinctsFromApi() {
        // expects [{ label, electionYear, relativeUrl }]
        return await fetchJson(`/api/maps/precincts?state=${encodeURIComponent(STATE)}`);
    }

    async function getPrecinctGeo(url) {
        if (precinctGeoCache && precinctUrlCache === url) return precinctGeoCache;
        const geo = await fetchJson(url);
        precinctGeoCache = geo;
        precinctUrlCache = url;
        return geo;
    }

    function selectedUrls() {
        return { leftUrl: leftSelect.value, rightUrl: rightSelect.value };
    }

    // ============================================================
    // CLEANUP / DISPOSE
    // ============================================================
    function disposeSlider() {
        if (sideBySideCtrl && mapSlider) {
            mapSlider.removeControl(sideBySideCtrl);
            sideBySideCtrl = null;
        }
        if (mapSlider) {
            if (sliderLeftLayer) mapSlider.removeLayer(sliderLeftLayer);
            if (sliderRightLayer) mapSlider.removeLayer(sliderRightLayer);
            if (sliderPrecinctLayer) mapSlider.removeLayer(sliderPrecinctLayer);
            sliderLeftLayer = null;
            sliderRightLayer = null;
            sliderPrecinctLayer = null;

            mapSlider.remove();
            mapSlider = null;
        }
    }

    function disposeSplit() {
        if (mapA) {
            [splitLeftLayer, splitPrecinctA].forEach(l => { if (l) mapA.removeLayer(l); });
            splitLeftLayer = null;
            splitPrecinctA = null;
            mapA.remove();
            mapA = null;
        }
        if (mapB) {
            [splitRightLayer, splitPrecinctB].forEach(l => { if (l) mapB.removeLayer(l); });
            splitRightLayer = null;
            splitPrecinctB = null;
            mapB.remove();
            mapB = null;
        }
    }

    // ============================================================
    // FEATURE INTERACTION (hover)
    // ============================================================
    function bindHoverInfo(mapInstance, feature, layer, whichSide) {
        layer.on({
            mouseover: () => {
                const p = feature.properties || {};
                setStatus(`${whichSide}: ${p.DISTRICT || "District"} | Congress: ${p.CONGRESS || "?"}`);
                layer.setStyle({ weight: 4 });
            },
            mouseout: () => {
                setStatus("");
                layer.setStyle({ weight: 1 });
            }
        });
    }

    // ============================================================
    // PRECINCT LAYER (background)
    // ============================================================

    function clamp(x, min, max) {
        return Math.max(min, Math.min(max, x));
    }

    // margin in [-1..+1], +Dem / -Rep
    function precinctFillColor(margin) {
        const m = clamp(margin, -1, 1);
        const intensity = 0.10 + 0.80 * Math.abs(m); // 0.10..0.90

        // blue for Dem, red for Rep, strength by |margin|
        return m >= 0
            ? `rgba(31, 119, 180, ${intensity.toFixed(3)})`
            : `rgba(214, 39, 40, ${intensity.toFixed(3)})`;
    }

    function precinctStyleFn(feature) {
        const p = feature.properties || {};
        const dem = Number(p.DEM ?? 0);
        const rep = Number(p.REP ?? 0);
        const total2 = dem + rep;
        const margin = total2 > 0 ? (dem - rep) / total2 : 0;

        return {
            color: "#111827",
            weight: 0.7,
            opacity: 0.55,
            fill: true,
            fillOpacity: 0.90,
            fillColor: precinctFillColor(margin)
        };
    }
    async function buildPrecinctLayer(map) {
        const precinctUrl = precinctSelect.value;
        if (!precinctUrl) return null;

        const precinctGeo = await getPrecinctGeo(precinctUrl);

        // Put precincts in their own pane below plans (slider uses left/right panes above)
        if (!map.getPane("precincts")) {
            map.createPane("precincts");
            map.getPane("precincts").style.zIndex = 300;
        }

        return L.geoJSON(precinctGeo, {
            pane: "precincts",
            style: precinctStyleFn,
            interactive: false,
            renderer: L.canvas()
        });
    }

    // ============================================================
    // SLIDER MODE
    // ============================================================
    async function initOrUpdateSlider() {
        showSliderLayout();

        if (!mapSlider) {
            mapSlider = L.map("mapSlider").setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapSlider);

            mapSlider.createPane("left");
            mapSlider.createPane("right");
            mapSlider.getPane("left").style.zIndex = 400;
            mapSlider.getPane("right").style.zIndex = 401;
        }

        // Clear old layers/control
        if (sideBySideCtrl) {
            mapSlider.removeControl(sideBySideCtrl);
            sideBySideCtrl = null;
        }
        if (sliderLeftLayer) mapSlider.removeLayer(sliderLeftLayer);
        if (sliderRightLayer) mapSlider.removeLayer(sliderRightLayer);
        if (sliderPrecinctLayer) mapSlider.removeLayer(sliderPrecinctLayer);

        sliderLeftLayer = null;
        sliderRightLayer = null;
        sliderPrecinctLayer = null;

        // Add precinct background first
        sliderPrecinctLayer = await buildPrecinctLayer(mapSlider);
        if (sliderPrecinctLayer) sliderPrecinctLayer.addTo(mapSlider);

        const { leftUrl, rightUrl } = selectedUrls();
        setStatus(`Loading (slider)…`);

        const [leftGeo, rightGeo] = await Promise.all([
            fetchJson(leftUrl),
            fetchJson(rightUrl)
        ]);

        sliderLeftLayer = L.geoJSON(leftGeo, {
            pane: "left",
            style: { color: "#1f77b4", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapSlider, feature, layer, "Left")
        });

        sliderRightLayer = L.geoJSON(rightGeo, {
            pane: "right",
            style: { color: "#d62728", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapSlider, feature, layer, "Right")
        });

        sliderLeftLayer.getContainer = () => mapSlider.getPane("left");
        sliderRightLayer.getContainer = () => mapSlider.getPane("right");

        sliderLeftLayer.addTo(mapSlider);
        sliderRightLayer.addTo(mapSlider);

        sideBySideCtrl = L.control.sideBySide(sliderLeftLayer, sliderRightLayer, { padding: 0 });
        sideBySideCtrl.addTo(mapSlider);

        const b = sliderLeftLayer.getBounds();
        if (b && b.isValid && b.isValid()) mapSlider.fitBounds(b, { padding: [10, 10] });

        setTimeout(() => mapSlider.invalidateSize(), 0);
        setStatus(`Slider mode`);
    }

    // ============================================================
    // SPLIT MODE
    // ============================================================
    function setupSync(a, b) {
        if (typeof a.sync === "function" && typeof b.sync === "function") {
            a.sync(b);
            b.sync(a);
            return;
        }

        const syncView = (src, dst) => {
            if (syncing) return;
            syncing = true;
            dst.setView(src.getCenter(), src.getZoom(), { animate: false });
            syncing = false;
        };

        a.off("moveend zoomend");
        b.off("moveend zoomend");
        a.on("moveend zoomend", () => syncView(a, b));
        b.on("moveend zoomend", () => syncView(b, a));
    }

    async function initOrUpdateSplit() {
        showSplitLayout();

        if (!mapA) {
            mapA = L.map("mapLeft", { zoomControl: true }).setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapA);
        }
        if (!mapB) {
            mapB = L.map("mapRight", { zoomControl: true }).setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapB);
        }

        setupSync(mapA, mapB);

        // Clear old overlays
        if (splitLeftLayer) mapA.removeLayer(splitLeftLayer);
        if (splitRightLayer) mapB.removeLayer(splitRightLayer);
        if (splitPrecinctA) mapA.removeLayer(splitPrecinctA);
        if (splitPrecinctB) mapB.removeLayer(splitPrecinctB);

        splitLeftLayer = null;
        splitRightLayer = null;
        splitPrecinctA = null;
        splitPrecinctB = null;

        // Add precinct backgrounds
        splitPrecinctA = await buildPrecinctLayer(mapA);
        splitPrecinctB = await buildPrecinctLayer(mapB);
        if (splitPrecinctA) splitPrecinctA.addTo(mapA);
        if (splitPrecinctB) splitPrecinctB.addTo(mapB);

        const { leftUrl, rightUrl } = selectedUrls();
        setStatus(`Loading (split)…`);

        const [leftGeo, rightGeo] = await Promise.all([
            fetchJson(leftUrl),
            fetchJson(rightUrl)
        ]);

        splitLeftLayer = L.geoJSON(leftGeo, {
            style: { color: "#1f77b4", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapA, feature, layer, "Left")
        }).addTo(mapA);

        splitRightLayer = L.geoJSON(rightGeo, {
            style: { color: "#d62728", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapB, feature, layer, "Right")
        }).addTo(mapB);

        const b = splitLeftLayer.getBounds();
        if (b && b.isValid && b.isValid()) {
            mapA.fitBounds(b, { padding: [10, 10] });
            mapB.fitBounds(b, { padding: [10, 10] });
        }

        // IMPORTANT: delayed invalidate helps hidden/resized containers paint correctly [1](https://www.mikegravel.org/is-azure-maps-free/)[2](https://stackoverflow.com/questions/76628015/how-to-add-polygon-layers-with-the-coordinates-in-azure-maps)
        setTimeout(() => {
            mapA.invalidateSize();
            mapB.invalidateSize();
        }, 350);

        setStatus(`Split mode`);
    }

    // ============================================================
    // MODE SWITCH + UPDATE
    // ============================================================
    async function applyMode() {
        try {
            if (mode === "slider") {
                disposeSplit();
                await initOrUpdateSlider();
            } else {
                disposeSlider();
                await initOrUpdateSplit();
            }
        } catch (err) {
            console.error(err);
            setStatus(`Error: ${err.message}`);
        }
    }

    // ============================================================
    // INIT (API dropdowns instead of index.json)
    // ============================================================
    async function init() {
        setModeUI("slider");
        showSliderLayout();
        setStatus("Loading catalogs…");

        // 1) precinct catalog
        const precinctRows = await fetchPrecinctsFromApi();
        precinctSelect.innerHTML = "";
        precinctRows
            .filter(r => !!(r.relativeUrl || r.RelativeUrl))
            .sort((a, b) => (b.electionYear || b.ElectionYear || 0) - (a.electionYear || a.ElectionYear || 0))
            .forEach(r => {
                const opt = document.createElement("option");
                const url = r.relativeUrl || r.RelativeUrl;
                const year = r.electionYear || r.ElectionYear || "";
                const label = r.label || r.Label || "Precincts";
                opt.value = url;
                opt.textContent = year ? `${year} — ${label}` : label;
                precinctSelect.appendChild(opt);
            });

        // 2) plan catalog
        const planRows = await fetchPlansFromApi();
        leftSelect.innerHTML = "";
        rightSelect.innerHTML = "";
        planRows
            .filter(r => !!(r.relativeUrl || r.RelativeUrl))
            .forEach(r => {
                const url = r.relativeUrl || r.RelativeUrl;
                const label = r.label || r.Label || url;

                const optL = document.createElement("option");
                optL.value = url;
                optL.textContent = label;
                leftSelect.appendChild(optL);

                const optR = document.createElement("option");
                optR.value = url;
                optR.textContent = label;
                rightSelect.appendChild(optR);
            });

        leftSelect.selectedIndex = 0;
        rightSelect.selectedIndex = Math.min(1, planRows.length - 1);

        // hook changes
        precinctSelect.addEventListener("change", applyMode);
        leftSelect.addEventListener("change", applyMode);
        rightSelect.addEventListener("change", applyMode);

        btnModeSlider.addEventListener("click", async () => {
            setModeUI("slider");
            await applyMode();
        });

        btnModeSplit.addEventListener("click", async () => {
            setModeUI("split");
            await applyMode();
        });

        await applyMode();
    }

    init().catch((err) => {
        console.error(err);
        setStatus(`Startup error: ${err.message}`);
    });
})();
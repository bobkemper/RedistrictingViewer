(() => {
    // ============================================================
    // CONFIG
    // ============================================================
    const STATE = "FL";
    const META_URL = `/data/${STATE}/index.json`;

    const BASEMAP_URL =
        "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
    const BASEMAP_OPTS = {
        attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
        maxZoom: 18
    };

    // ============================================================
    // DOM SETUP (UI + containers)
    // ============================================================
    const wrap = document.getElementById("mapWrap");
    const elSlider = document.getElementById("mapSlider");
    const elLeft = document.getElementById("mapLeft");
    const elRight = document.getElementById("mapRight");

    // Basic inline sizing if you haven't added CSS yet
    // (You can replace with your own CSS.)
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
    toolbar.style.minWidth = "320px";
    toolbar.style.fontFamily =
        "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif";

    toolbar.innerHTML = `
    <div style="display:flex; gap:8px; align-items:center; margin-bottom:10px;">
      <button id="btnModeSlider" style="padding:6px 10px; border-radius:8px; border:1px solid #ccc; background:#0f172a; color:white; cursor:pointer;">Slider</button>
      <button id="btnModeSplit" style="padding:6px 10px; border-radius:8px; border:1px solid #ccc; background:white; cursor:pointer;">Split</button>
      <div style="margin-left:auto; font-size:12px; color:#334155;">Florida</div>
    </div>

    <div style="display:grid; grid-template-columns:1fr; gap:6px;">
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
    const leftSelect = document.getElementById("leftSelect");
    const rightSelect = document.getElementById("rightSelect");
    const statusEl = document.getElementById("status");

    const setStatus = (msg) => (statusEl.textContent = msg);

    // ============================================================
    // STATE
    // ============================================================
    let meta = null;
    let mode = "slider"; // "slider" | "split"

    // Slider mode objects
    let mapSlider = null;
    let sliderLeftLayer = null;
    let sliderRightLayer = null;
    let sideBySideCtrl = null;

    // Split mode objects
    let mapA = null; // left map
    let mapB = null; // right map
    let splitLeftLayer = null;
    let splitRightLayer = null;

    // For manual sync fallback
    let syncing = false;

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
        // show slider container full width
        elSlider.style.display = "block";
        elSlider.style.left = "0";
        elSlider.style.right = "0";
        elSlider.style.width = "100%";

        // hide split containers
        elLeft.style.display = "none";
        elRight.style.display = "none";
    }

    function showSplitLayout() {
        // hide slider container
        elSlider.style.display = "none";

        // show split containers 50/50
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

    function selectedFiles() {
        return { leftFile: leftSelect.value, rightFile: rightSelect.value };
    }

    function labelForFile(file) {
        return meta?.maps?.find((m) => m.file === file)?.label ?? file;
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
            sliderLeftLayer = null;
            sliderRightLayer = null;

            mapSlider.remove(); // destroys the Leaflet map instance
            mapSlider = null;
        }
    }

    function disposeSplit() {
        if (mapA) {
            if (splitLeftLayer) mapA.removeLayer(splitLeftLayer);
            splitLeftLayer = null;
            mapA.remove();
            mapA = null;
        }
        if (mapB) {
            if (splitRightLayer) mapB.removeLayer(splitRightLayer);
            splitRightLayer = null;
            mapB.remove();
            mapB = null;
        }
    }

    // ============================================================
    // FEATURE INTERACTION (hover popup content)
    // ============================================================
    function bindHoverInfo(mapInstance, feature, layer, whichSide) {
        layer.on({
            mouseover: () => {
                const p = feature.properties || {};
                setStatus(
                    `${whichSide}: ${p.DISTRICT || "District"} | Congress: ${p.CONGRESS || "?"}`
                );
                layer.setStyle({ weight: 4 });
            },
            mouseout: () => {
                setStatus("");
                layer.setStyle({ weight: 1 });
            }
        });
    }

    // ============================================================
    // SLIDER MODE INITIALIZATION
    // Uses leaflet-side-by-side control (with vector-pane trick)
    // ============================================================
    async function initOrUpdateSlider() {
        showSliderLayout();

        // Create map if needed
        if (!mapSlider) {
            mapSlider = L.map("mapSlider").setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapSlider);

            // Create panes for vector clipping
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
        sliderLeftLayer = null;
        sliderRightLayer = null;

        const { leftFile, rightFile } = selectedFiles();
        setStatus(`Loading (slider)… ${labelForFile(leftFile)} vs ${labelForFile(rightFile)}`);

        // Load both GeoJSONs
        const [leftGeo, rightGeo] = await Promise.all([
            fetchJson(`/data/${STATE}/${leftFile}`),
            fetchJson(`/data/${STATE}/${rightFile}`)
        ]);

        // Add GeoJSON layers into different panes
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

        // Key trick: give the plugin a "container" for vector layers
        // so it can clip the pane element.
        sliderLeftLayer.getContainer = () => mapSlider.getPane("left");
        sliderRightLayer.getContainer = () => mapSlider.getPane("right");

        sliderLeftLayer.addTo(mapSlider);
        sliderRightLayer.addTo(mapSlider);

        // Add side-by-side slider control (intended API) [1](https://www.cliffordvickrey.com/district/)
        sideBySideCtrl = L.control.sideBySide(sliderLeftLayer, sliderRightLayer, { padding: 0 });
        sideBySideCtrl.addTo(mapSlider);

        // Fit to bounds
        const b = sliderLeftLayer.getBounds();
        if (b && b.isValid && b.isValid()) mapSlider.fitBounds(b, { padding: [10, 10] });

        // Ensure correct rendering after show/hide
        setTimeout(() => mapSlider.invalidateSize(), 0);
        setStatus(`Slider mode: ${labelForFile(leftFile)} | ${labelForFile(rightFile)}`);
    }

    // ============================================================
    // SPLIT MODE INITIALIZATION
    // Two maps side-by-side, synced pan/zoom
    // ============================================================
    function setupSync(a, b) {
        // If Leaflet.Sync plugin is present, use it. [2](https://docs.maptiler.com/sdk-js/examples/geojson-polygon/)[3](https://developers.arcgis.com/net/maps-2d/tutorials/add-a-point-line-and-polygon/)
        if (typeof a.sync === "function" && typeof b.sync === "function") {
            a.sync(b);
            b.sync(a);
            return;
        }

        // Manual sync fallback (no extra plugin)
        const syncView = (src, dst) => {
            if (syncing) return;
            syncing = true;
            const center = src.getCenter();
            const zoom = src.getZoom();
            dst.setView(center, zoom, { animate: false });
            syncing = false;
        };

        a.on("moveend zoomend", () => syncView(a, b));
        b.on("moveend zoomend", () => syncView(b, a));
    }

    async function initOrUpdateSplit() {
        showSplitLayout();

        // Create maps if needed
        if (!mapA) {
            mapA = L.map("mapLeft", { zoomControl: true }).setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapA);
        }
        if (!mapB) {
            mapB = L.map("mapRight", { zoomControl: true }).setView([27.8, -81.6], 6);
            L.tileLayer(BASEMAP_URL, BASEMAP_OPTS).addTo(mapB);
        }

        // Sync them (plugin or manual)
        setupSync(mapA, mapB);

        // Clear old overlays
        if (splitLeftLayer) mapA.removeLayer(splitLeftLayer);
        if (splitRightLayer) mapB.removeLayer(splitRightLayer);
        splitLeftLayer = null;
        splitRightLayer = null;

        const { leftFile, rightFile } = selectedFiles();
        setStatus(`Loading (split)… ${labelForFile(leftFile)} vs ${labelForFile(rightFile)}`);

        // Load both GeoJSONs
        const [leftGeo, rightGeo] = await Promise.all([
            fetchJson(`/data/${STATE}/${leftFile}`),
            fetchJson(`/data/${STATE}/${rightFile}`)
        ]);

        // Add overlays
        splitLeftLayer = L.geoJSON(leftGeo, {
            style: { color: "#1f77b4", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapA, feature, layer, "Left")
        }).addTo(mapA);

        splitRightLayer = L.geoJSON(rightGeo, {
            style: { color: "#d62728", weight: 1, fillOpacity: 0.0 },
            onEachFeature: (feature, layer) => bindHoverInfo(mapB, feature, layer, "Right")
        }).addTo(mapB);

        // Fit both to same bounds (use left plan bounds)
        const b = splitLeftLayer.getBounds();
        if (b && b.isValid && b.isValid()) {
            mapA.fitBounds(b, { padding: [10, 10] });
            mapB.fitBounds(b, { padding: [10, 10] });
        }

        // Ensure correct rendering after show/hide
        setTimeout(() => {
            mapA.invalidateSize();
            mapB.invalidateSize();
        }, 0);

        setStatus(`Split mode: ${labelForFile(leftFile)} | ${labelForFile(rightFile)}`);
    }

    // ============================================================
    // MODE SWITCH + UPDATE
    // ============================================================
    async function applyMode() {
        try {
            if (!meta) return;

            if (mode === "slider") {
                // dispose split to avoid two sets of map instances consuming resources
                disposeSplit();
                await initOrUpdateSlider();
            } else {
                // dispose slider map/control
                disposeSlider();
                await initOrUpdateSplit();
            }
        } catch (err) {
            console.error(err);
            setStatus(`Error: ${err.message}`);
        }
    }

    // ============================================================
    // INIT (load index.json, populate dropdowns, wire events)
    // ============================================================
    async function init() {
        setModeUI("slider");
        showSliderLayout();
        setStatus("Loading Florida map list…");

        meta = await fetchJson(META_URL);

        // Populate selectors
        leftSelect.innerHTML = "";
        rightSelect.innerHTML = "";

        meta.maps.forEach((m) => {
            const optL = document.createElement("option");
            optL.value = m.file;
            optL.textContent = m.label;
            leftSelect.appendChild(optL);

            const optR = document.createElement("option");
            optR.value = m.file;
            optR.textContent = m.label;
            rightSelect.appendChild(optR);
        });

        leftSelect.selectedIndex = 0;
        rightSelect.selectedIndex = Math.min(1, meta.maps.length - 1);

        // Hook selector changes
        leftSelect.addEventListener("change", applyMode);
        rightSelect.addEventListener("change", applyMode);

        // Hook mode buttons
        btnModeSlider.addEventListener("click", async () => {
            setModeUI("slider");
            await applyMode();
        });

        btnModeSplit.addEventListener("click", async () => {
            setModeUI("split");
            await applyMode();
        });

        // First render
        await applyMode();
    }

    init().catch((err) => {
        console.error(err);
        setStatus(`Startup error: ${err.message}`);
    });
})();
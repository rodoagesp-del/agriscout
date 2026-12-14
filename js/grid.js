// =========================================================
// GRID - Malla de árboles (3 Puntos + Irregular por Líneas Reales)
// =========================================================

let gridDraft = { origin: null, colEnd: null, rowEnd: null };
let gridDraftMarkers = L.featureGroup();
let selectedTreeId = null;
let treeChartInstance = null;

// Estado temporal para Malla Irregular
let irrDraft = {
    editingDraftId: null,
    axis: 'col', // 'col' (1,2,3...) o 'row' (A,B,C...)
    cols: [],    // [{ label: '1', coords: [[lat,lng],...], points: [{lat,lng,status}], layer: L.polyline, pointLayers: [] }]
    rows: [],    // [{ label: 'A', coords: [[lat,lng],...], points: [{lat,lng,status}], layer: L.polyline, pointLayers: [] }]
    isTracing: false,
    activePoints: [],
    activeTreePoints: [],
    activeTreeMarkers: [],
    activePolyline: null,
    autoTrack: false
};
let irrDraftLayer = L.featureGroup();

// Convierte índice numérico a letras tipo Excel (0 -> A, 25 -> Z, 26 -> AA)
function indexToLetters(idx) {
    let letters = '';
    let n = idx + 1;
    while (n > 0) {
        let rem = (n - 1) % 26;
        letters = String.fromCharCode(65 + rem) + letters;
        n = Math.floor((n - 1) / 26);
    }
    return letters;
}

// Distancia aproximada en metros entre dos coordenadas GPS
function getDistanceMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// --- SELECTOR DE MODO Y APERTURA DEL PANEL ---
function startDrawingGrid() {
    document.getElementById('startGridBtn').classList.add('hidden');
    document.getElementById('gridControls').classList.remove('hidden');
    document.getElementById('gridControls').classList.add('flex');
    gridDraft = { origin: null, colEnd: null, rowEnd: null };
    if (map && !map.hasLayer(gridDraftMarkers)) map.addLayer(gridDraftMarkers);
    if (map && !map.hasLayer(irrDraftLayer)) map.addLayer(irrDraftLayer);
    gridDraftMarkers.clearLayers();
    resetIrregularDraft();
    switchGridMode('irregular'); // Abre por defecto en Líneas Reales (puedes cambiar a '3pt')
    updateGridDraftUI();
    centerMapOnUser();
}

function switchGridMode(mode) {
    const p3 = document.getElementById('gridMode3PtPanel');
    const pIrr = document.getElementById('gridModeIrregularPanel');
    const b3 = document.getElementById('btnMode3Pt');
    const bIrr = document.getElementById('btnModeIrregular');

    if (mode === '3pt') {
        p3.classList.remove('hidden'); p3.classList.add('flex');
        pIrr.classList.add('hidden'); pIrr.classList.remove('flex');
        b3.className = 'flex-1 py-1.5 px-2 rounded text-xs font-bold bg-indigo-600 text-white shadow';
        bIrr.className = 'flex-1 py-1.5 px-2 rounded text-xs font-bold text-indigo-800 hover:bg-indigo-200';
        showToast("Modo 3 Puntos: párate en A1 y marca el Origen");
    } else {
        pIrr.classList.remove('hidden'); pIrr.classList.add('flex');
        p3.classList.add('hidden'); p3.classList.remove('flex');
        bIrr.className = 'flex-1 py-1.5 px-2 rounded text-xs font-bold bg-indigo-600 text-white shadow';
        b3.className = 'flex-1 py-1.5 px-2 rounded text-xs font-bold text-indigo-800 hover:bg-indigo-200';
        if (currentLocation) onGpsUpdateForGrid(currentLocation);
        showToast("Modo Irregular: traza tus columnas y filas reales");
    }
}

function cancelDrawingGrid() {
    document.getElementById('startGridBtn').classList.remove('hidden');
    document.getElementById('gridControls').classList.add('hidden');
    document.getElementById('gridControls').classList.remove('flex');
    document.getElementById('newGridName').value = '';
    document.getElementById('newGridRows').value = '';
    document.getElementById('newGridCols').value = '';
    gridDraft = { origin: null, colEnd: null, rowEnd: null };
    gridDraftMarkers.clearLayers();
    resetIrregularDraft();
}

// =========================================================
// MODO 1: MALLA RÁPIDA (3 PUNTOS)
// =========================================================
function setGridPoint(type) {
    if (!currentLocation) return showToast("Esperando señal GPS...");
    const pt = [currentLocation.lat, currentLocation.lng];
    gridDraft[type] = pt;

    gridDraftMarkers.clearLayers();
    if (gridDraft.origin) {
        L.circleMarker(gridDraft.origin, { color: '#fff', fillColor: '#2563eb', radius: 7, fillOpacity: 1, weight: 2 })
            .addTo(gridDraftMarkers).bindPopup("Origen (A1)");
    }
    if (gridDraft.colEnd) {
        L.circleMarker(gridDraft.colEnd, { color: '#fff', fillColor: '#f59e0b', radius: 7, fillOpacity: 1, weight: 2 })
            .addTo(gridDraftMarkers).bindPopup("Fin Fila A (Números)");
        if (gridDraft.origin) L.polyline([gridDraft.origin, gridDraft.colEnd], { color: '#f59e0b', dashArray: '5,5' }).addTo(gridDraftMarkers);
    }
    if (gridDraft.rowEnd) {
        L.circleMarker(gridDraft.rowEnd, { color: '#fff', fillColor: '#9333ea', radius: 7, fillOpacity: 1, weight: 2 })
            .addTo(gridDraftMarkers).bindPopup("Fin Columna 1 (Letras)");
        if (gridDraft.origin) L.polyline([gridDraft.origin, gridDraft.rowEnd], { color: '#9333ea', dashArray: '5,5' }).addTo(gridDraftMarkers);
    }

    updateGridDraftUI();
    centerMapOnUser();
}

function updateGridDraftUI() {
    const status = document.getElementById('gridPointsStatus');
    if (!status) return;
    status.innerHTML = `
        <span class="${gridDraft.origin ? 'text-emerald-600 font-bold' : 'text-slate-400'}">1. Origen A1 ${gridDraft.origin ? '✓' : '○'}</span> | 
        <span class="${gridDraft.colEnd ? 'text-emerald-600 font-bold' : 'text-slate-400'}">2. Eje Números ${gridDraft.colEnd ? '✓' : '○'}</span> | 
        <span class="${gridDraft.rowEnd ? 'text-emerald-600 font-bold' : 'text-slate-400'}">3. Eje Letras ${gridDraft.rowEnd ? '✓' : '○'}</span>
    `;
}

function saveGrid() {
    const name = document.getElementById('newGridName').value.trim();
    const rows = parseInt(document.getElementById('newGridRows').value);
    const cols = parseInt(document.getElementById('newGridCols').value);

    if (!name) return showToast("Falta nombre de la malla");
    if (!gridDraft.origin || !gridDraft.colEnd || !gridDraft.rowEnd) return showToast("Marca los 3 puntos GPS primero");
    if (!rows || rows < 1 || !cols || cols < 1) return showToast("Ingresa cantidad válida de filas y columnas");

    const gridId = 'grid_' + Date.now();
    const oLat = gridDraft.origin[0], oLng = gridDraft.origin[1];
    const dColLat = cols > 1 ? (gridDraft.colEnd[0] - oLat) / (cols - 1) : 0;
    const dColLng = cols > 1 ? (gridDraft.colEnd[1] - oLng) / (cols - 1) : 0;
    const dRowLat = rows > 1 ? (gridDraft.rowEnd[0] - oLat) / (rows - 1) : 0;
    const dRowLng = rows > 1 ? (gridDraft.rowEnd[1] - oLng) / (rows - 1) : 0;

    const centerLat = oLat + dRowLat * ((rows - 1) / 2) + dColLat * ((cols - 1) / 2);
    const centerLng = oLng + dRowLng * ((rows - 1) / 2) + dColLng * ((cols - 1) / 2);
    const centerZone = appData.zones.find(z => isPointInPolygon([centerLat, centerLng], z.polygon));

    const newGrid = {
        id: gridId,
        type: '3pt',
        name: name,
        rows: rows,
        cols: cols,
        origin: gridDraft.origin,
        colEnd: gridDraft.colEnd,
        rowEnd: gridDraft.rowEnd,
        zoneId: centerZone ? centerZone.id : 'unknown'
    };

    appData.grids.push(newGrid);

    for (let r = 0; r < rows; r++) {
        const rowLetter = indexToLetters(r);
        for (let c = 0; c < cols; c++) {
            const lat = oLat + (r * dRowLat) + (c * dColLat);
            const lng = oLng + (r * dRowLng) + (c * dColLng);
            const code = `${rowLetter}${c + 1}`;
            const detectedZone = appData.zones.find(z => isPointInPolygon([lat, lng], z.polygon));

            appData.trees.push({
                id: `tree_${gridId}_${code}`,
                gridId: gridId,
                code: code,
                rowIdx: r,
                colIdx: c,
                lat: lat,
                lng: lng,
                status: 'pending',
                zoneId: detectedZone ? detectedZone.id : newGrid.zoneId,
                treeTypeId: null,
                isReference: false
            });
        }
    }

    saveData();
    cancelDrawingGrid();
    renderGridsOnMap();
    showToast(`✅ Malla "${name}" creada (${rows * cols} intersecciones)`);
}

// =========================================================
// MODO 2: MALLA IRREGULAR (POLILÍNEAS REALES + TURF.JS)
// =========================================================
function resetIrregularDraft() {
    irrDraft = {
        editingDraftId: null,
        axis: 'col',
        cols: [],
        rows: [],
        isTracing: false,
        activePoints: [],
        activeTreePoints: [],
        activeTreeMarkers: [],
        activePolyline: null,
        autoTrack: false
    };
    irrDraftLayer.clearLayers();
    const chk = document.getElementById('chkAutoTrack');
    if (chk) chk.checked = false;
    const activeBox = document.getElementById('irrActiveLineControls');
    if (activeBox) activeBox.classList.add('hidden');
    const startBtn = document.getElementById('btnStartIrrLine');
    if (startBtn) startBtn.classList.remove('hidden');
    setIrregularAxis('col');
    renderIrregularLinesList();
}

function setIrregularAxis(axis) {
    if (irrDraft.isTracing) return showToast("Finaliza o descarta la línea actual primero");
    irrDraft.axis = axis;
    const bCol = document.getElementById('btnAxisCol');
    const bRow = document.getElementById('btnAxisRow');
    const lblInput = document.getElementById('irrLineLabel');

    if (axis === 'col') {
        if (bCol) bCol.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-amber-500 text-white shadow';
        if (bRow) bRow.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-white text-purple-800 border border-purple-300';
        if (lblInput) lblInput.value = String(irrDraft.cols.length + 1);
    } else {
        if (bRow) bRow.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-purple-600 text-white shadow';
        if (bCol) bCol.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-white text-amber-700 border border-amber-300';
        if (lblInput) lblInput.value = indexToLetters(irrDraft.rows.length);
    }
}

// Se ejecuta automáticamente desde map.js en cada lectura del GPS
function onGpsUpdateForGrid(loc) {
    const badge = document.getElementById('irrGpsAccuracyBadge');
    if (badge && loc) {
        const acc = Math.round(loc.acc);
        if (acc <= 3) {
            badge.className = 'text-xs text-center p-1.5 rounded bg-emerald-100 text-emerald-800 font-bold border border-emerald-300';
            badge.innerHTML = `<i class="fa-solid fa-check-circle mr-1"></i> Precisión GPS Óptima: ±${acc}m`;
        } else {
            badge.className = 'text-xs text-center p-1.5 rounded bg-amber-100 text-amber-900 font-bold border border-amber-300';
            badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation mr-1"></i> Precisión GPS: ±${acc}m (>3m). Usa "Promediar (3s)" o ajusta vértices.`;
        }
    }

    // Modo Auto-track: agrega vértice automáticamente cada X metros
    if (irrDraft.isTracing && irrDraft.autoTrack && loc) {
        const minMeters = parseFloat(document.getElementById('autoTrackDist')?.value) || 5;
        if (irrDraft.activePoints.length === 0) {
            pushVertexToActiveLine([loc.lat, loc.lng]);
        } else {
            const lastPt = irrDraft.activePoints[irrDraft.activePoints.length - 1];
            const dist = getDistanceMeters(lastPt[0], lastPt[1], loc.lat, loc.lng);
            if (dist >= minMeters && loc.acc <= 12) {
                pushVertexToActiveLine([loc.lat, loc.lng]);
            }
        }
    }
}

function toggleAutoTrack(enabled) {
    irrDraft.autoTrack = enabled;
    showToast(enabled ? "Auto-track activado: camina por la hilera" : "Auto-track desactivado");
}

function startIrregularLine() {
    const label = document.getElementById('irrLineLabel').value.trim().toUpperCase();
    if (!label) return showToast("Ingresa una etiqueta para la línea");

    irrDraft.isTracing = true;
    irrDraft.activePoints = [];
    irrDraft.activeTreePoints = [];
    irrDraft.activeTreeMarkers = [];
    if (irrDraft.activePolyline) irrDraftLayer.removeLayer(irrDraft.activePolyline);
    irrDraft.activePolyline = null;

    document.getElementById('btnStartIrrLine').classList.add('hidden');
    document.getElementById('irrActiveLineControls').classList.remove('hidden');
    document.getElementById('irrActiveLineControls').classList.add('flex');
    document.getElementById('irrActiveLineInfo').textContent = `Trazando ${irrDraft.axis === 'col' ? 'Columna' : 'Fila'} ${label} (0 vértices)`;

    centerMapOnUser();
    showToast(`Iniciando ${irrDraft.axis === 'col' ? 'Columna' : 'Fila'} ${label}`);
}

function pushVertexToActiveLine(pt) {
    irrDraft.activePoints.push(pt);
    const color = irrDraft.axis === 'col' ? '#f59e0b' : '#9333ea';

    if (irrDraft.activePolyline) irrDraftLayer.removeLayer(irrDraft.activePolyline);
    irrDraft.activePolyline = L.polyline(irrDraft.activePoints, { color: color, weight: 4 }).addTo(irrDraftLayer);

    const label = document.getElementById('irrLineLabel').value.trim().toUpperCase();
    document.getElementById('irrActiveLineInfo').textContent =
        `Trazando ${irrDraft.axis === 'col' ? 'Columna' : 'Fila'} ${label} (${irrDraft.activePoints.length} vértices)`;
    centerMapOnUser();
}

function addIrregularVertex() {
    if (!currentLocation) return showToast("Esperando señal GPS...");
    pushVertexToActiveLine([currentLocation.lat, currentLocation.lng]);
    showToast(`Vértice ${irrDraft.activePoints.length} marcado (±${Math.round(currentLocation.acc)}m)`);
}

function addIrregularPoint(status) {
    if (!currentLocation) return showToast("Esperando señal GPS...");
    const pt = { lat: currentLocation.lat, lng: currentLocation.lng, status: status };
    irrDraft.activeTreePoints.push(pt);

    // También agrega el punto como vértice para que la línea pase exactamente por el árbol/hueco
    pushVertexToActiveLine([pt.lat, pt.lng]);

    const marker = L.circleMarker([pt.lat, pt.lng], {
        color: '#ffffff',
        fillColor: status === 'active' ? '#10b981' : '#64748b',
        radius: status === 'active' ? 6 : 5,
        fillOpacity: status === 'active' ? 1 : 0.7,
        weight: 2
    }).addTo(irrDraftLayer);

    irrDraft.activeTreeMarkers.push(marker);

    const treesCount = irrDraft.activeTreePoints.filter(p => p.status === 'active').length;
    const holesCount = irrDraft.activeTreePoints.filter(p => p.status === 'empty').length;
    const label = document.getElementById('irrLineLabel').value.trim().toUpperCase();
    document.getElementById('irrActiveLineInfo').textContent =
        `${irrDraft.axis === 'col' ? 'Col' : 'Fila'} ${label}: ${treesCount}🌳 / ${holesCount}⭕`;

    showToast(status === 'active' ? `🌳 Árbol #${irrDraft.activeTreePoints.length} marcado` : `⭕ Hueco #${irrDraft.activeTreePoints.length} marcado`);
}

function captureAveragedVertex() {
    if (!currentLocation) return showToast("Esperando señal GPS...");
    const btn = document.getElementById('btnAvgVertex');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> Promediando...';

    const samples = [];
    const interval = setInterval(() => {
        if (currentLocation) samples.push([currentLocation.lat, currentLocation.lng]);
    }, 500);

    setTimeout(() => {
        clearInterval(interval);
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-crosshairs mr-1"></i> Promediar (3s)';

        if (samples.length === 0) return showToast("Sin lecturas GPS");
        const avgLat = samples.reduce((s, p) => s + p[0], 0) / samples.length;
        const avgLng = samples.reduce((s, p) => s + p[1], 0) / samples.length;
        pushVertexToActiveLine([avgLat, avgLng]);
        showToast(`✅ Vértice promediado (${samples.length} lecturas)`);
    }, 3000);
}

function cancelIrregularLine() {
    if (irrDraft.activePolyline) irrDraftLayer.removeLayer(irrDraft.activePolyline);
    irrDraft.activePolyline = null;
    irrDraft.activePoints = [];
    irrDraft.activeTreeMarkers.forEach(m => irrDraftLayer.removeLayer(m));
    irrDraft.activeTreeMarkers = [];
    irrDraft.activeTreePoints = [];
    irrDraft.isTracing = false;
    irrDraft.autoTrack = false;
    const chk = document.getElementById('chkAutoTrack');
    if (chk) chk.checked = false;

    document.getElementById('irrActiveLineControls').classList.add('hidden');
    document.getElementById('irrActiveLineControls').classList.remove('flex');
    document.getElementById('btnStartIrrLine').classList.remove('hidden');
}

function finishIrregularLine() {
    if (irrDraft.activePoints.length < 2) return showToast("Marca al menos 2 vértices para formar una línea");

    const label = document.getElementById('irrLineLabel').value.trim().toUpperCase();
    const color = irrDraft.axis === 'col' ? '#f59e0b' : '#9333ea';

    if (irrDraft.activePolyline) irrDraftLayer.removeLayer(irrDraft.activePolyline);
    const savedLayer = L.polyline(irrDraft.activePoints, { color: color, weight: 3, opacity: 0.9 })
        .addTo(irrDraftLayer)
        .bindTooltip(`${irrDraft.axis === 'col' ? 'Col' : 'Fila'} ${label}`, { sticky: true });

    const lineObj = {
        label: label,
        coords: [...irrDraft.activePoints],
        points: [...irrDraft.activeTreePoints],
        layer: savedLayer,
        pointLayers: [...irrDraft.activeTreeMarkers]
    };

    if (irrDraft.axis === 'col') irrDraft.cols.push(lineObj);
    else irrDraft.rows.push(lineObj);

    irrDraft.activePolyline = null;
    irrDraft.activePoints = [];
    irrDraft.activeTreePoints = [];
    irrDraft.activeTreeMarkers = [];
    irrDraft.isTracing = false;
    irrDraft.autoTrack = false;
    const chk = document.getElementById('chkAutoTrack');
    if (chk) chk.checked = false;

    document.getElementById('irrActiveLineControls').classList.add('hidden');
    document.getElementById('irrActiveLineControls').classList.remove('flex');
    document.getElementById('btnStartIrrLine').classList.remove('hidden');

    // Auto-incrementar siguiente etiqueta
    setIrregularAxis(irrDraft.axis);
    renderIrregularLinesList();
    autoSaveIrregularDraft();
    showToast(`✅ Línea ${label} guardada (autoguardado)`);
}

function renderIrregularLinesList() {
    const list = document.getElementById('irrLinesList');
    if (!list) return;

    if (irrDraft.cols.length === 0 && irrDraft.rows.length === 0) {
        list.innerHTML = '<li class="text-slate-400 italic py-1">Aún no hay líneas trazadas.</li>';
        return;
    }

    let html = '';
    irrDraft.cols.forEach((c, idx) => {
        const ptsBadge = (c.points && c.points.length > 0) ? ` • ${c.points.length}🌳/⭕` : '';
        html += `
        <li class="py-1.5 flex justify-between items-center">
            <span class="font-bold text-amber-700"><i class="fa-solid fa-grip-lines-vertical mr-1"></i> Columna ${c.label} <span class="text-slate-400 font-normal">(${c.coords.length} pts${ptsBadge})</span></span>
            <div class="flex gap-1">
                <button onclick="toggleEditIrrLine('col', ${idx}, this)" class="text-blue-600 px-1.5 py-0.5 rounded hover:bg-blue-50" title="Ajustar vértices en mapa"><i class="fa-solid fa-pen-to-square"></i></button>
                <button onclick="deleteIrrLine('col', ${idx})" class="text-red-500 px-1.5 py-0.5 rounded hover:bg-red-50" title="Eliminar línea"><i class="fa-solid fa-trash"></i></button>
            </div>
        </li>`;
    });
    irrDraft.rows.forEach((r, idx) => {
        const ptsBadge = (r.points && r.points.length > 0) ? ` • ${r.points.length}🌳/⭕` : '';
        html += `
        <li class="py-1.5 flex justify-between items-center">
            <span class="font-bold text-purple-700"><i class="fa-solid fa-grip-lines mr-1"></i> Fila ${r.label} <span class="text-slate-400 font-normal">(${r.coords.length} pts${ptsBadge})</span></span>
            <div class="flex gap-1">
                <button onclick="toggleEditIrrLine('row', ${idx}, this)" class="text-blue-600 px-1.5 py-0.5 rounded hover:bg-blue-50" title="Ajustar vértices en mapa"><i class="fa-solid fa-pen-to-square"></i></button>
                <button onclick="deleteIrrLine('row', ${idx})" class="text-red-500 px-1.5 py-0.5 rounded hover:bg-red-50" title="Eliminar línea"><i class="fa-solid fa-trash"></i></button>
            </div>
        </li>`;
    });

    list.innerHTML = html;
}

// Permite arrastrar vértices visualmente sobre el mapa satelital con Leaflet Geoman
function toggleEditIrrLine(axis, idx, btn) {
    const arr = axis === 'col' ? irrDraft.cols : irrDraft.rows;
    const item = arr[idx];
    if (!item || !item.layer) return;

    if (item.layer.pm.enabled()) {
        item.layer.pm.disable();
        item.coords = item.layer.getLatLngs().map(ll => [ll.lat, ll.lng]);
        btn.className = 'text-blue-600 px-1.5 py-0.5 rounded hover:bg-blue-50';
        btn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
        renderIrregularLinesList();
        autoSaveIrregularDraft();
        showToast(`✅ Vértices de ${item.label} actualizados`);
    } else {
        item.layer.pm.enable();
        btn.className = 'text-emerald-600 px-1.5 py-0.5 rounded bg-emerald-50';
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i>';
        showToast("Arrastra los puntos blancos sobre el satélite y pulsa guardar");
    }
}

function deleteIrrLine(axis, idx) {
    const arr = axis === 'col' ? irrDraft.cols : irrDraft.rows;
    const item = arr[idx];
    if (item && item.layer) {
        if (item.layer.pm && item.layer.pm.enabled()) item.layer.pm.disable();
        irrDraftLayer.removeLayer(item.layer);
    }
    if (item && item.pointLayers) {
        item.pointLayers.forEach(m => irrDraftLayer.removeLayer(m));
    }
    arr.splice(idx, 1);
    setIrregularAxis(irrDraft.axis);
    renderIrregularLinesList();
    autoSaveIrregularDraft();
}

// Motor matemático de intersecciones con Turf.js
function saveIrregularGrid() {
    if (typeof turf === 'undefined') return showToast("Error: Turf.js no está cargado");
    const name = document.getElementById('newGridName').value.trim();
    if (!name) return showToast("Falta nombre de la malla");

    const hasCols = irrDraft.cols.length > 0;
    const hasRows = irrDraft.rows.length > 0;

    if (!hasCols && !hasRows) {
        return showToast("Traza al menos una línea primero");
    }

    // Si solo trazaste un eje (solo Columnas o solo Filas), usar el generador inteligente del eje opuesto
    if (!hasCols || !hasRows) {
        return saveSmartSingleAxisGrid(name, hasCols ? 'col' : 'row');
    }

    // Cerrar cualquier edición Geoman abierta y capturar coordenadas finales
    [...irrDraft.cols, ...irrDraft.rows].forEach(item => {
        if (item.layer && item.layer.pm && item.layer.pm.enabled()) {
            item.layer.pm.disable();
            item.coords = item.layer.getLatLngs().map(ll => [ll.lat, ll.lng]);
        }
    });

    const gridId = 'grid_' + Date.now();
    const generatedTrees = [];
    const zoneVotes = {};

    irrDraft.rows.forEach((row, rIdx) => {
        const lineRow = turf.lineString(row.coords.map(p => [p[1], p[0]])); // Turf usa [lng, lat]

        irrDraft.cols.forEach((col, cIdx) => {
            const lineCol = turf.lineString(col.coords.map(p => [p[1], p[0]]));
            const cruces = turf.lineIntersect(lineCol, lineRow);

            if (cruces.features.length > 0) {
                const [lng, lat] = cruces.features[0].geometry.coordinates;
                const code = `${row.label}${col.label}`; // Ej: J22, A133
                const detectedZone = appData.zones.find(z => isPointInPolygon([lat, lng], z.polygon));
                const zId = detectedZone ? detectedZone.id : 'unknown';

                if (zId !== 'unknown') zoneVotes[zId] = (zoneVotes[zId] || 0) + 1;

                generatedTrees.push({
                    id: `tree_${gridId}_${code}`,
                    gridId: gridId,
                    code: code,
                    rowIdx: rIdx,
                    colIdx: cIdx,
                    lat: lat,
                    lng: lng,
                    status: 'pending',
                    zoneId: zId,
                    treeTypeId: null,
                    isReference: false
                });
            }
        });
    });

    if (generatedTrees.length === 0) {
        return showToast("⚠️ No se detectaron cruces entre las filas y columnas trazadas");
    }

    // Asignar a la malla el sector predominante donde cayeron los árboles
    let mainZoneId = 'unknown', maxVotes = 0;
    for (const [zId, count] of Object.entries(zoneVotes)) {
        if (count > maxVotes) { maxVotes = count; mainZoneId = zId; }
    }

    // Guardar polilíneas originales dentro del JSON para respaldo y edición futura
    const newGrid = {
        id: gridId,
        type: 'irregular',
        name: name,
        rows: irrDraft.rows.length,
        cols: irrDraft.cols.length,
        zoneId: mainZoneId,
        rowsLines: irrDraft.rows.map(r => ({ label: r.label, coords: r.coords })),
        colsLines: irrDraft.cols.map(c => ({ label: c.label, coords: c.coords }))
    };

    appData.grids.push(newGrid);
    appData.trees.push(...generatedTrees);

    // Si provenía de un borrador guardado, eliminarlo de la lista de inconclusas
    if (irrDraft.editingDraftId && appData.gridDrafts) {
        appData.gridDrafts = appData.gridDrafts.filter(d => d.id !== irrDraft.editingDraftId);
    }

    saveData();
    cancelDrawingGrid();
    renderGridsOnMap();
    showToast(`✅ Malla irregular "${name}" creada (${generatedTrees.length} intersecciones)`);
}

// =========================================================
// GENERADOR INTELIGENTE DE EJE OPUESTO
// =========================================================
function saveSmartSingleAxisGrid(name, primaryAxis) {
    const primaryLines = primaryAxis === 'col' ? irrDraft.cols : irrDraft.rows;

    // Verificar que al menos una línea tenga árboles/huecos marcados
    const totalMarked = primaryLines.reduce((sum, l) => sum + (l.points ? l.points.length : 0), 0);
    if (totalMarked === 0) {
        return showToast("⚠️ Para generar el eje opuesto automáticamente, marca los árboles/huecos con los botones '+ Árbol' / '+ Hueco' al caminar, o traza el otro eje.");
    }

    // Cerrar edición Geoman abierta
    primaryLines.forEach(item => {
        if (item.layer && item.layer.pm && item.layer.pm.enabled()) {
            item.layer.pm.disable();
            item.coords = item.layer.getLatLngs().map(ll => [ll.lat, ll.lng]);
        }
    });

    const gridId = 'grid_' + Date.now();
    const generatedTrees = [];
    const zoneVotes = {};

    // Detección inteligente de dirección (soporta zig-zag y recorridos mixtos)
    const refLine = primaryLines.find(l => (l.points && l.points.length >= 2) || (l.coords && l.coords.length >= 2));
    let refDx = 0, refDy = 0;
    if (refLine) {
        const refPts = (refLine.points && refLine.points.length >= 2)
            ? refLine.points.map(p => [p.lat, p.lng])
            : refLine.coords;
        refDy = refPts[refPts.length - 1][0] - refPts[0][0];
        refDx = refPts[refPts.length - 1][1] - refPts[0][1];
    }

    // Alinear orientación geográfica
    const processedLines = primaryLines.map(l => {
        let pts = [...(l.points || [])];
        let coords = [...(l.coords || [])];

        const checkPts = pts.length >= 2 ? pts.map(p => [p.lat, p.lng]) : coords;
        if (checkPts.length >= 2 && (refDx !== 0 || refDy !== 0)) {
            const dy = checkPts[checkPts.length - 1][0] - checkPts[0][0];
            const dx = checkPts[checkPts.length - 1][1] - checkPts[0][1];
            const dotProduct = (refDx * dx) + (refDy * dy);

            // Si el producto punto es negativo, se caminó en sentido opuesto (zig-zag):
            // se reordena la secuencia sin alterar ninguna coordenada GPS
            if (dotProduct < 0) {
                pts.reverse();
                coords.reverse();
            }
        }

        return {
            label: l.label,
            coords: coords,
            points: pts
        };
    });

    const maxOppCount = Math.max(...processedLines.map(l => l.points.length));
    const oppositeLines = [];

    for (let oppIdx = 0; oppIdx < maxOppCount; oppIdx++) {
        const oppLabel = primaryAxis === 'col' ? indexToLetters(oppIdx) : String(oppIdx + 1);
        const oppCoords = [];

        processedLines.forEach((pLine, pIdx) => {
            const pt = pLine.points[oppIdx];
            if (!pt) return;

            oppCoords.push([pt.lat, pt.lng]);

            const rIdx = primaryAxis === 'col' ? oppIdx : pIdx;
            const cIdx = primaryAxis === 'col' ? pIdx : oppIdx;
            const rowLabel = primaryAxis === 'col' ? oppLabel : pLine.label;
            const colLabel = primaryAxis === 'col' ? pLine.label : oppLabel;
            const code = `${rowLabel}${colLabel}`;

            const detectedZone = appData.zones.find(z => isPointInPolygon([pt.lat, pt.lng], z.polygon));
            const zId = detectedZone ? detectedZone.id : 'unknown';
            if (zId !== 'unknown') zoneVotes[zId] = (zoneVotes[zId] || 0) + 1;

            generatedTrees.push({
                id: `tree_${gridId}_${code}`,
                gridId: gridId,
                code: code,
                rowIdx: rIdx,
                colIdx: cIdx,
                lat: pt.lat,
                lng: pt.lng,
                status: pt.status === 'empty' ? 'empty' : 'active',
                zoneId: zId,
                treeTypeId: null,
                isReference: false
            });
        });

        if (oppCoords.length > 0) {
            oppositeLines.push({ label: oppLabel, coords: oppCoords });
        }
    }

    let mainZoneId = 'unknown', maxVotes = 0;
    for (const [zId, count] of Object.entries(zoneVotes)) {
        if (count > maxVotes) { maxVotes = count; mainZoneId = zId; }
    }

    const colsLines = primaryAxis === 'col'
        ? processedLines.map(l => ({ label: l.label, coords: l.coords }))
        : oppositeLines;
    const rowsLines = primaryAxis === 'row'
        ? processedLines.map(l => ({ label: l.label, coords: l.coords }))
        : oppositeLines;

    appData.grids.push({
        id: gridId,
        type: 'irregular',
        name: name,
        rows: rowsLines.length,
        cols: colsLines.length,
        zoneId: mainZoneId,
        rowsLines: rowsLines,
        colsLines: colsLines
    });
    appData.trees.push(...generatedTrees);

    if (irrDraft.editingDraftId && appData.gridDrafts) {
        appData.gridDrafts = appData.gridDrafts.filter(d => d.id !== irrDraft.editingDraftId);
    }

    saveData();
    cancelDrawingGrid();
    renderGridsOnMap();
    showToast(`✅ Malla inteligente "${name}" generada (${generatedTrees.length} puntos)`);
}

// =========================================================
// BORRADORES DE MALLAS INCONCLUSAS (GUARDAR Y CONTINUAR)
// =========================================================
function autoSaveIrregularDraft() {
    if (irrDraft.cols.length === 0 && irrDraft.rows.length === 0) return;

    const nameInput = document.getElementById('newGridName');
    const typedName = nameInput ? nameInput.value.trim() : '';
    const draftName = typedName || `Malla en progreso (${new Date().toLocaleDateString()})`;

    if (!appData.gridDrafts) appData.gridDrafts = [];
    if (!irrDraft.editingDraftId) {
        irrDraft.editingDraftId = 'draft_' + Date.now();
    }

    const draftObj = {
        id: irrDraft.editingDraftId,
        name: draftName,
        updatedAt: new Date().toISOString(),
        cols: irrDraft.cols.map(c => ({ label: c.label, coords: c.coords, points: c.points || [] })),
        rows: irrDraft.rows.map(r => ({ label: r.label, coords: r.coords, points: r.points || [] }))
    };

    const existingIdx = appData.gridDrafts.findIndex(d => d.id === draftObj.id);
    if (existingIdx > -1) appData.gridDrafts[existingIdx] = draftObj;
    else appData.gridDrafts.push(draftObj);

    saveData();
    renderGridDraftsList();
}

function saveIrregularDraft() {
    if (irrDraft.isTracing) {
        return showToast("⚠️ Primero finaliza o descarta la línea que estás trazando");
    }
    const name = document.getElementById('newGridName').value.trim();
    if (!name) return showToast("Ponle un nombre a la malla para guardar el progreso");
    if (irrDraft.cols.length === 0 && irrDraft.rows.length === 0) {
        return showToast("Traza al menos 1 fila o columna antes de guardar progreso");
    }

    // Cerrar cualquier edición Geoman abierta y capturar coordenadas actualizadas
    [...irrDraft.cols, ...irrDraft.rows].forEach(item => {
        if (item.layer && item.layer.pm && item.layer.pm.enabled()) {
            item.layer.pm.disable();
            item.coords = item.layer.getLatLngs().map(ll => [ll.lat, ll.lng]);
        }
    });

    if (!appData.gridDrafts) appData.gridDrafts = [];

    const draftObj = {
        id: irrDraft.editingDraftId || ('draft_' + Date.now()),
        name: name,
        updatedAt: new Date().toISOString(),
        cols: irrDraft.cols.map(c => ({ label: c.label, coords: c.coords, points: c.points || [] })),
        rows: irrDraft.rows.map(r => ({ label: r.label, coords: r.coords, points: r.points || [] }))
    };

    const existingIdx = appData.gridDrafts.findIndex(d => d.id === draftObj.id);
    if (existingIdx > -1) appData.gridDrafts[existingIdx] = draftObj;
    else appData.gridDrafts.push(draftObj);

    saveData();
    cancelDrawingGrid();
    renderGridDraftsList();
    showToast(`💾 Progreso de "${name}" guardado (${draftObj.cols.length} cols, ${draftObj.rows.length} filas)`);
}

function renderGridDraftsList() {
    const card = document.getElementById('gridDraftsCard');
    const listEl = document.getElementById('gridDraftsList');
    if (!card || !listEl) return;

    const drafts = appData.gridDrafts || [];
    if (drafts.length === 0) {
        card.classList.add('hidden');
        listEl.innerHTML = '';
        return;
    }

    card.classList.remove('hidden');
    listEl.innerHTML = drafts.map(d => {
        const dateStr = new Date(d.updatedAt).toLocaleDateString();
        return `
        <li class="py-2.5 flex justify-between items-center">
            <div class="flex flex-col">
                <span class="font-bold text-amber-900 text-sm">${d.name}</span>
                <span class="text-xs text-amber-700">${d.cols.length} columnas | ${d.rows.length} filas • Guardado: ${dateStr}</span>
            </div>
            <div class="flex gap-1.5">
                <button onclick="resumeGridDraft('${d.id}')" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1.5 rounded text-xs font-bold shadow transition">
                    <i class="fa-solid fa-play mr-1"></i> Continuar
                </button>
                <button onclick="deleteGridDraft('${d.id}')" class="text-red-500 hover:bg-red-50 p-1.5 rounded transition" title="Eliminar borrador">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        </li>`;
    }).join('');
}

function resumeGridDraft(draftId) {
    const draft = (appData.gridDrafts || []).find(d => d.id === draftId);
    if (!draft) return;

    // Abrir el panel en modo irregular limpio
    startDrawingGrid();
    irrDraft.editingDraftId = draft.id;
    document.getElementById('newGridName').value = draft.name;

    // Reconstruir las polilíneas guardadas sobre el mapa (solo en la capa temporal de edición)
    (draft.cols || []).forEach(c => {
        const layer = L.polyline(c.coords, { color: '#f59e0b', weight: 3, opacity: 0.9 })
            .addTo(irrDraftLayer).bindTooltip(`Col ${c.label}`, { sticky: true });
        const pointLayers = (c.points || []).map(pt =>
            L.circleMarker([pt.lat, pt.lng], {
                color: '#ffffff', fillColor: pt.status === 'active' ? '#10b981' : '#64748b',
                radius: pt.status === 'active' ? 6 : 5, fillOpacity: 0.9, weight: 2
            }).addTo(irrDraftLayer)
        );
        irrDraft.cols.push({ label: c.label, coords: c.coords, points: c.points || [], layer, pointLayers });
    });

    (draft.rows || []).forEach(r => {
        const layer = L.polyline(r.coords, { color: '#9333ea', weight: 3, opacity: 0.9 })
            .addTo(irrDraftLayer).bindTooltip(`Fila ${r.label}`, { sticky: true });
        const pointLayers = (r.points || []).map(pt =>
            L.circleMarker([pt.lat, pt.lng], {
                color: '#ffffff', fillColor: pt.status === 'active' ? '#10b981' : '#64748b',
                radius: pt.status === 'active' ? 6 : 5, fillOpacity: 0.9, weight: 2
            }).addTo(irrDraftLayer)
        );
        irrDraft.rows.push({ label: r.label, coords: r.coords, points: r.points || [], layer, pointLayers });
    });

    setIrregularAxis(irrDraft.cols.length >= irrDraft.rows.length ? 'row' : 'col');
    renderIrregularLinesList();

    if (irrDraftLayer.getLayers().length > 0 && map) {
        map.fitBounds(irrDraftLayer.getBounds(), { padding: [30, 30] });
    }
    showToast(`📂 Retomando "${draft.name}". Puedes seguir trazando líneas.`);
}

function deleteGridDraft(draftId) {
    if (confirm("¿Eliminar este progreso guardado? Se perderán las líneas trazadas en este borrador.")) {
        appData.gridDrafts = (appData.gridDrafts || []).filter(d => d.id !== draftId);
        saveData();
        renderGridDraftsList();
        showToast("Borrador eliminado");
    }
}

function deleteGrid(gridId) {
    if (confirm("¿Eliminar esta malla y todas sus intersecciones? Las evaluaciones históricas NO se borrarán, solo quedarán desvinculadas.")) {
        appData.grids = appData.grids.filter(g => g.id !== gridId);
        const removedTreeIds = new Set(appData.trees.filter(t => t.gridId === gridId).map(t => t.id));
        appData.trees = appData.trees.filter(t => t.gridId !== gridId);
        appData.evaluations.forEach(ev => {
            if (ev.treeId && removedTreeIds.has(ev.treeId)) ev.treeId = null;
        });
        saveData();
        renderZonesOnMap(); // Refrescar puntos rojos de evaluaciones libres
        renderGridsOnMap();
        showToast("Malla eliminada");
    }
}

// =========================================================
// RENDERIZADO EN EL MAPA (3 PUNTOS + IRREGULARES)
// =========================================================
function renderGridsOnMap() {
    if (!map) return;
    if (!map.hasLayer(gridLayer)) map.addLayer(gridLayer);
    gridLayer.clearLayers();

    const listEl = document.getElementById('gridsList');
    if (listEl) listEl.innerHTML = '';
    renderGridDraftsList();

    if (!appData.grids) return;

    appData.grids.forEach(grid => {
        const gridTrees = appData.trees.filter(t => t.gridId === grid.id);

        if (grid.type === 'irregular') {
            // Función auxiliar para desplazar la etiqueta hacia afuera del primer punto
            const getOutsideLatLng = (coords, offsetMeters) => {
                if (!coords || coords.length === 0) return null;
                if (coords.length < 2) return coords[0];
                const dLat = coords[0][0] - coords[1][0];
                const dLng = coords[0][1] - coords[1][1];
                const len = Math.hypot(dLat, dLng) || 1;
                const degOffset = offsetMeters / 111320;
                return [coords[0][0] + (dLat / len) * degOffset, coords[0][1] + (dLng / len) * degOffset];
            };

            // Dibujar polilíneas reales y etiquetas de FILAS pegadas al borde (1.1m)
            (grid.rowsLines || []).forEach(r => {
                L.polyline(r.coords, { color: '#e9d5ff', weight: 1.5, opacity: 0.65, dashArray: '4,4' }).addTo(gridLayer);
                const pos = getOutsideLatLng(r.coords, 1.1);
                if (pos) {
                    L.marker(pos, {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-row">${r.label}</div>`, iconSize: [18, 14], iconAnchor: [9, 7] })
                    }).addTo(gridLayer);
                }
            });

            // Dibujar polilíneas reales y etiquetas de COLUMNAS pegadas al borde (1.1m)
            (grid.colsLines || []).forEach(c => {
                L.polyline(c.coords, { color: '#fde68a', weight: 1.2, opacity: 0.55, dashArray: '4,4' }).addTo(gridLayer);
                const pos = getOutsideLatLng(c.coords, 1.1);
                if (pos) {
                    L.marker(pos, {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-col">${c.label}</div>`, iconSize: [20, 14], iconAnchor: [10, 7] })
                    }).addTo(gridLayer);
                }
            });
        } else {
            // Dibujar líneas rectas (malla 3 puntos) y sus etiquetas discretas
            for (let r = 0; r < grid.rows; r++) {
                const rowPts = gridTrees.filter(t => t.rowIdx === r).sort((a, b) => a.colIdx - b.colIdx).map(t => [t.lat, t.lng]);
                if (rowPts.length > 1) {
                    L.polyline(rowPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
                }
                if (rowPts.length > 0) {
                    L.marker(rowPts[0], {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-row">${indexToLetters(r)}</div>`, iconSize: [20, 16], iconAnchor: [18, 8] })
                    }).addTo(gridLayer);
                }
            }
            for (let c = 0; c < grid.cols; c++) {
                const colPts = gridTrees.filter(t => t.colIdx === c).sort((a, b) => a.rowIdx - b.rowIdx).map(t => [t.lat, t.lng]);
                if (colPts.length > 1) {
                    L.polyline(colPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
                }
                if (colPts.length > 0) {
                    L.marker(colPts[0], {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-col">${c + 1}</div>`, iconSize: [22, 16], iconAnchor: [11, 18] })
                    }).addTo(gridLayer);
                }
            }
        }

        // Etiqueta discreta con el nombre de la malla en la parte superior central
        if (gridTrees.length > 0) {
            const maxLat = Math.max(...gridTrees.map(t => t.lat));
            const avgLng = gridTrees.reduce((s, t) => s + t.lng, 0) / gridTrees.length;
            L.marker([maxLat, avgLng], {
                interactive: false,
                icon: L.divIcon({
                    className: '',
                    html: `<div class="grid-name-label">${grid.name}</div>`,
                    iconSize: [120, 20],
                    iconAnchor: [60, 24]
                })
            }).addTo(gridLayer);
        }

        // Dibujar cada intersección (árbol)
        gridTrees.forEach(tree => {
            const isRef = tree.isReference && tree.status !== 'empty';
            let fillColor = '#f59e0b';
            let borderColor = '#ffffff';
            let radius = 5;
            let weight = 1.5;
            let fillOpacity = 0.9;

            if (isRef) {
                fillColor = '#ff007f';   // Fucsia neón muy llamativo
                borderColor = '#fef08a'; // Borde amarillo brillante
                radius = 8;
                weight = 2.5;
                fillOpacity = 1;
            } else if (tree.status === 'active') {
                fillColor = '#10b981';
                radius = 6;
            } else if (tree.status === 'empty') {
                fillColor = '#64748b';
                radius = 4;
                fillOpacity = 0.5;
            }

            const marker = L.circleMarker([tree.lat, tree.lng], {
                color: borderColor,
                fillColor: fillColor,
                radius: radius,
                fillOpacity: fillOpacity,
                weight: weight
            }).addTo(gridLayer);

            if (isRef) marker.bringToFront();

            marker.bindTooltip(isRef ? `⭐ ${tree.code}` : tree.code, { direction: 'top', offset: [0, -5] });
            marker.on('click', () => openTreeModal(tree.id));
        });

        // Listar malla en el panel inferior
        if (listEl) {
            const activeCount = gridTrees.filter(t => t.status === 'active').length;
            const emptyCount = gridTrees.filter(t => t.status === 'empty').length;
            const refCount = gridTrees.filter(t => t.isReference && t.status !== 'empty').length;
            const zoneName = appData.zones.find(z => z.id === grid.zoneId)?.name || 'Sin campo asignado';
            const modeTag = grid.type === 'irregular' ? 'Líneas Reales' : `${grid.rows}x${grid.cols}`;

            listEl.innerHTML += `
            <li class="py-3 flex justify-between items-center border-b last:border-0">
                <div class="flex flex-col">
                    <span class="font-bold text-slate-700">${grid.name} <span class="text-xs font-normal text-indigo-600">(${modeTag} | ${gridTrees.length} pts)</span></span>
                    <span class="text-xs text-slate-500">Campo: ${zoneName} | Activos: ${activeCount} | Vacíos: ${emptyCount} | ⭐ Ref: ${refCount}</span>
                </div>
                <div class="flex gap-2">
                    <button onclick="autoLinkPastEvaluations('${grid.id}')" class="text-indigo-600 hover:bg-indigo-50 p-2 rounded transition" title="Auto-vincular evaluaciones cercanas (5m)"><i class="fa-solid fa-link"></i></button>
                    <button onclick="deleteGrid('${grid.id}')" class="text-red-500 hover:bg-red-50 p-2 rounded transition" title="Eliminar malla"><i class="fa-solid fa-trash"></i></button>
                </div>
            </li>`;
        }
    });
}

// =========================================================
// MODAL DE ÁRBOL INDIVIDUAL
// =========================================================
function openTreeModal(treeId) {
    const tree = appData.trees.find(t => t.id === treeId);
    if (!tree) return;
    selectedTreeId = treeId;

    const modal = document.getElementById('treeModal');
    const grid = appData.grids.find(g => g.id === tree.gridId);
    document.getElementById('treeModalTitle').textContent = `Árbol ${tree.code} (${grid ? grid.name : ''})`;
    document.getElementById('treeModalCoords').textContent = `Lat: ${tree.lat.toFixed(6)}, Lng: ${tree.lng.toFixed(6)}`;

    const statusBadge = document.getElementById('treeModalStatus');
    if (tree.status === 'active') {
        statusBadge.className = 'text-xs font-bold px-2 py-1 rounded bg-emerald-100 text-emerald-800';
        statusBadge.textContent = '🌳 Árbol Confirmado';
    } else if (tree.status === 'empty') {
        statusBadge.className = 'text-xs font-bold px-2 py-1 rounded bg-slate-200 text-slate-700';
        statusBadge.textContent = '⭕ Intersección Vacía (Sin árbol)';
    } else {
        statusBadge.className = 'text-xs font-bold px-2 py-1 rounded bg-amber-100 text-amber-800';
        statusBadge.textContent = '⏳ Pendiente de Confirmar';
    }

    const zoneSel = document.getElementById('treeModalZone');
    zoneSel.innerHTML = '<option value="unknown">-- Sin campo asignado --</option>';
    appData.zones.forEach(z => {
        zoneSel.innerHTML += `<option value="${z.id}" ${tree.zoneId === z.id ? 'selected' : ''}>${z.name}</option>`;
    });

    const ttSel = document.getElementById('treeModalType');
    ttSel.innerHTML = '<option value="">-- Sin variedad --</option>';
    (appData.treeTypes || []).forEach(tt => {
        ttSel.innerHTML += `<option value="${tt.id}" ${tree.treeTypeId === tt.id ? 'selected' : ''}>${tt.name}</option>`;
    });

    updateTreeRefButton(tree);
    renderTreeHistory(tree);
    renderUnlinkedEvaluations(tree);
    updateTreeChartCategorySelect();
    switchTreeModalTab('info');

    modal.classList.remove('hidden');
}

function closeTreeModal() {
    document.getElementById('treeModal').classList.add('hidden');
    if (treeChartInstance) {
        treeChartInstance.destroy();
        treeChartInstance = null;
    }
    selectedTreeId = null;
}

function setTreeStatus(newStatus) {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;
    tree.status = newStatus;
    saveData();
    renderZonesOnMap();
    renderGridsOnMap();
    openTreeModal(tree.id);
    showToast(newStatus === 'active' ? `✅ Árbol ${tree.code} activo` : `⭕ Árbol ${tree.code} marcado como vacío`);
}

// =========================================================
// ÁRBOLES REFERENCIALES ⭐
// =========================================================
function updateTreeRefButton(tree) {
    const btn = document.getElementById('btnToggleTreeRef');
    if (!btn) return;
    if (tree.isReference) {
        btn.className = 'w-full py-2 px-3 rounded-lg font-bold text-xs mb-3 border-2 border-pink-600 bg-pink-600 text-white shadow flex items-center justify-center gap-2 transition';
        btn.innerHTML = '<i class="fa-solid fa-star text-yellow-300"></i> Árbol Referencial (Clic para desmarcar)';
    } else {
        btn.className = 'w-full py-2 px-3 rounded-lg font-bold text-xs mb-3 border-2 border-pink-300 bg-pink-50 text-pink-700 hover:bg-pink-100 flex items-center justify-center gap-2 transition';
        btn.innerHTML = '<i class="fa-regular fa-star"></i> Marcar como Árbol Referencial';
    }
}

function toggleTreeReference() {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;
    if (tree.status === 'empty') return showToast("No puedes marcar una intersección vacía como referencial");

    tree.isReference = !tree.isReference;
    saveData();
    renderGridsOnMap();
    updateTreeRefButton(tree);
    showToast(tree.isReference ? `⭐ Árbol ${tree.code} marcado como referencial` : `Marca referencial quitada de ${tree.code}`);
}

// =========================================================
// VINCULACIÓN Y GESTIÓN DE ÁRBOLES
// =========================================================
function updateTreeMeta() {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;
    tree.zoneId = document.getElementById('treeModalZone').value;
    const ttVal = document.getElementById('treeModalType').value;
    tree.treeTypeId = ttVal !== '' ? ttVal : null;
    saveData();
    renderGridsOnMap();
    showToast("Datos del árbol actualizados");
}

function evaluateSelectedTree() {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;
    if (tree.status === 'empty') return showToast("Primero crea/activa el árbol en esta intersección");
    if (tree.status === 'pending') {
        tree.status = 'active';
        saveData();
        renderGridsOnMap();
    }
    closeTreeModal();

    const evalBtn = document.querySelectorAll('.nav-btn')[2];
    switchTab('eval', evalBtn);
    startEvaluation(tree.id);
}

function renderTreeHistory(tree) {
    const container = document.getElementById('treeModalHistory');
    const history = appData.evaluations
        .filter(ev => ev.treeId === tree.id)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    if (history.length === 0) {
        container.innerHTML = '<p class="text-xs text-slate-400 italic">Este árbol aún no tiene evaluaciones vinculadas.</p>';
        return;
    }

    container.innerHTML = history.map(ev => {
        const dateStr = new Date(ev.timestamp).toLocaleString();
        let summary = [];
        appData.categories.forEach(cat => {
            cat.items.forEach(it => {
                if (ev.data[it.id] && ev.data[it.id].presence) {
                    summary.push(`<b>${it.name}:</b> ${ev.data[it.id].severity || 'Sí'}`);
                }
            });
        });

        return `
        <div class="p-2 bg-slate-50 border rounded text-xs mb-2">
            <div class="flex justify-between items-center mb-1">
                <span class="font-bold text-emerald-800">${dateStr}</span>
                <button onclick="unlinkEvaluation('${ev.id}')" class="text-red-500 hover:underline text-[11px]">Desvincular</button>
            </div>
            <div class="text-slate-600">${summary.length > 0 ? summary.join(' | ') : 'Sin incidencias registradas'}</div>
        </div>`;
    }).join('');
}

function renderUnlinkedEvaluations(tree) {
    const sel = document.getElementById('treeLinkEvalSelect');
    const unlinked = appData.evaluations
        .filter(ev => !ev.treeId)
        .map(ev => ({
            ev,
            dist: (ev.lat && ev.lng) ? getDistanceMeters(tree.lat, tree.lng, ev.lat, ev.lng) : 99999
        }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 30);

    sel.innerHTML = '<option value="">-- Seleccionar evaluación pasada --</option>';
    unlinked.forEach(({ ev, dist }) => {
        const dStr = new Date(ev.timestamp).toLocaleDateString();
        const distTxt = dist < 99999 ? `${Math.round(dist)}m` : 'sin GPS';
        sel.innerHTML += `<option value="${ev.id}">${dStr} (${distTxt} de ${tree.code})</option>`;
    });
}

function linkPastEvaluation() {
    const evalId = document.getElementById('treeLinkEvalSelect').value;
    if (!evalId || !selectedTreeId) return;
    const ev = appData.evaluations.find(e => e.id === evalId);
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (ev && tree) {
        ev.treeId = tree.id;
        if (tree.zoneId && tree.zoneId !== 'unknown') ev.zoneId = tree.zoneId;
        if (tree.status === 'pending') tree.status = 'active';
        saveData();
        renderZonesOnMap();
        renderGridsOnMap();
        openTreeModal(tree.id);
        showToast("✅ Evaluación vinculada al árbol " + tree.code);
    }
}

function unlinkEvaluation(evalId) {
    const ev = appData.evaluations.find(e => e.id === evalId);
    if (ev) {
        ev.treeId = null;
        saveData();
        renderZonesOnMap();
        renderGridsOnMap();
        openTreeModal(selectedTreeId);
        showToast("Evaluación desvinculada");
    }
}

function autoLinkPastEvaluations(gridId) {
    const maxDist = parseFloat(prompt("Radio máximo en metros para vincular evaluaciones pasadas a los árboles de esta malla:", "5"));
    if (isNaN(maxDist) || maxDist <= 0) return;

    const gridTrees = appData.trees.filter(t => t.gridId === gridId && t.status !== 'empty');
    let linkedCount = 0;

    appData.evaluations.forEach(ev => {
        if (ev.treeId || !ev.lat || !ev.lng) return;
        let closestTree = null;
        let minDist = maxDist;

        gridTrees.forEach(t => {
            const d = getDistanceMeters(ev.lat, ev.lng, t.lat, t.lng);
            if (d <= minDist) {
                minDist = d;
                closestTree = t;
            }
        });

        if (closestTree) {
            ev.treeId = closestTree.id;
            if (closestTree.status === 'pending') closestTree.status = 'active';
            linkedCount++;
        }
    });

    saveData();
    renderZonesOnMap();
    renderGridsOnMap();
    showToast(`✅ Se vincularon ${linkedCount} evaluaciones pasadas`);
}

// =========================================================
// EXPORTACIÓN DE MAPA EN ALTÍSIMA RESOLUCIÓN (BANNERS HD)
// =========================================================
function latLngToWorldPx(lat, lng, zoom) {
    const scale = 256 * Math.pow(2, zoom);
    const x = ((lng + 180) / 360) * scale;
    const sinLat = Math.sin(lat * Math.PI / 180);
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return { x, y };
}

function loadTileImage(url) {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

async function exportZoneBanner(targetZoneId = 'all') {
    const zonesToExport = targetZoneId === 'all'
        ? appData.zones
        : appData.zones.filter(z => z.id === targetZoneId);

    const gridsToExport = targetZoneId === 'all'
        ? appData.grids
        : appData.grids.filter(g => g.zoneId === targetZoneId || appData.trees.some(t => t.gridId === g.id && t.zoneId === targetZoneId));

    let allPts = [];
    zonesToExport.forEach(z => (z.polygon || []).forEach(p => allPts.push(p)));
    gridsToExport.forEach(g => {
        appData.trees.filter(t => t.gridId === g.id).forEach(t => allPts.push([t.lat, t.lng]));
    });

    if (allPts.length === 0) return showToast("No hay zonas ni mallas para exportar");

    showToast("Generando plano Ultra-HD para banner... Espere unos segundos.");

    const minLat = Math.min(...allPts.map(p => p[0]));
    const maxLat = Math.max(...allPts.map(p => p[0]));
    const minLng = Math.min(...allPts.map(p => p[1]));
    const maxLng = Math.max(...allPts.map(p => p[1]));

    // 1. Elegir el zoom satelital más alto (19) sin exceder límites de memoria
    const MAX_CANVAS_SIDE = 4400;
    let zoom = 19;
    while (zoom > 14) {
        const nwTest = latLngToWorldPx(maxLat, minLng, zoom);
        const seTest = latLngToWorldPx(minLat, maxLng, zoom);
        if ((seTest.x - nwTest.x) <= MAX_CANVAS_SIDE && (seTest.y - nwTest.y) <= MAX_CANVAS_SIDE) break;
        zoom--;
    }

    const nw = latLngToWorldPx(maxLat, minLng, zoom);
    const se = latLngToWorldPx(minLat, maxLng, zoom);
    const rawW = Math.max(100, se.x - nw.x);
    const rawH = Math.max(100, se.y - nw.y);

    // Margen generoso alrededor (14%) para que las etiquetas externas nunca se corten
    const padX = Math.max(90, Math.round(rawW * 0.14));
    const padY = Math.max(90, Math.round(rawH * 0.14));

    const minX = nw.x - padX;
    const maxX = se.x + padX;
    const minY = nw.y - padY;
    const maxY = se.y + padY;

    const mapW = maxX - minX;
    const mapH = maxY - minY;

    // Escalar para lograr altísima resolución (~20-25 px/metro, tope 4400px) sin franjas vacías
    const longestSide = Math.max(mapW, mapH);
    const scaleFactor = Math.min(4.5, MAX_CANVAS_SIDE / longestSide);

    const canvasW = Math.round(mapW * scaleFactor);
    const headerH = Math.max(110, Math.round(canvasW * 0.032));
    const canvasH = Math.round(mapH * scaleFactor) + headerH;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // 2. Descargar y dibujar mosaicos satelitales de Esri (World Imagery)
    const tileMinX = Math.floor(minX / 256);
    const tileMaxX = Math.floor(maxX / 256);
    const tileMinY = Math.floor(minY / 256);
    const tileMaxY = Math.floor(maxY / 256);

    const tilePromises = [];
    for (let tx = tileMinX; tx <= tileMaxX; tx++) {
        for (let ty = tileMinY; ty <= tileMaxY; ty++) {
            const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`;
            tilePromises.push(loadTileImage(url).then(img => ({ img, tx, ty })));
        }
    }
    const tiles = await Promise.all(tilePromises);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, headerH, canvasW, canvasH - headerH);
    ctx.clip();

    tiles.forEach(({ img, tx, ty }) => {
        if (!img) return;
        const dx = (tx * 256 - minX) * scaleFactor;
        const dy = headerH + (ty * 256 - minY) * scaleFactor;
        const dSize = 256 * scaleFactor + 0.6;
        ctx.drawImage(img, dx, dy, dSize, dSize);
    });

    const toCanvas = (lat, lng) => {
        const p = latLngToWorldPx(lat, lng, zoom);
        return {
            x: (p.x - minX) * scaleFactor,
            y: headerH + (p.y - minY) * scaleFactor
        };
    };

    // Registro de cajas ocupadas para evitar superposición de etiquetas
    const placedBoxes = [];
    const collides = (x, y, w, h) => {
        const margin = 4;
        return placedBoxes.some(b =>
            !(x + w / 2 + margin < b.x - b.w / 2 ||
              x - w / 2 - margin > b.x + b.w / 2 ||
              y + h / 2 + margin < b.y - b.h / 2 ||
              y - h / 2 - margin > b.y + b.h / 2)
        );
    };

    // 3. Dibujar Polígonos de Zonas (relleno muy sutil para ver caminos reales)
    zonesToExport.forEach(z => {
        if (!z.polygon || z.polygon.length < 3) return;
        ctx.beginPath();
        z.polygon.forEach((pt, idx) => {
            const c = toCanvas(pt[0], pt[1]);
            if (idx === 0) ctx.moveTo(c.x, c.y);
            else ctx.lineTo(c.x, c.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
        ctx.fill();
        ctx.lineWidth = Math.max(3, canvasW * 0.0014);
        ctx.strokeStyle = '#10b981';
        ctx.stroke();

        // Marca de agua discreta con el nombre de la zona (no tapa árboles)
        const avgLat = z.polygon.reduce((s, p) => s + p[0], 0) / z.polygon.length;
        const avgLng = z.polygon.reduce((s, p) => s + p[1], 0) / z.polygon.length;
        const center = toCanvas(avgLat, avgLng);
        drawBannerLabel(ctx, z.name.toUpperCase(), center.x, center.y, 'rgba(6, 95, 70, 0.55)', 'rgba(255,255,255,0.85)', Math.max(20, Math.round(canvasW * 0.009)));
    });

    // 4. Dibujar Mallas, Líneas, Árboles y Etiquetas Externas Anti-Colisión
    gridsToExport.forEach(grid => {
        const gridTrees = appData.trees.filter(t => t.gridId === grid.id);
        if (gridTrees.length === 0) return;

        // Calcular radio proporcional al espacio real para que los puntos nunca se peguen
        const baseFont = Math.max(14, Math.round(canvasW * 0.0055));
        const activeRad = Math.max(7, Math.min(14, Math.round(canvasW * 0.0032)));
        const emptyRad = Math.max(5, Math.round(activeRad * 0.65));
        const refRad = Math.round(activeRad * 1.45);

        // Registrar cada árbol como caja prohibida para que ninguna etiqueta lo tape
        gridTrees.forEach(t => {
            const p = toCanvas(t.lat, t.lng);
            placedBoxes.push({ x: p.x, y: p.y, w: activeRad * 2.4, h: activeRad * 2.4 });
        });

        // Calcular vector perpendicular de referencia de la primera fila (útil para columnas de 1 solo punto)
        let defaultColDir = { dx: 0, dy: -1 };
        const firstRow = (grid.rowsLines && grid.rowsLines[0] && grid.rowsLines[0].coords.length >= 2) ? grid.rowsLines[0].coords : null;
        if (firstRow) {
            const pA = toCanvas(firstRow[0][0], firstRow[0][1]);
            const pB = toCanvas(firstRow[firstRow.length - 1][0], firstRow[firstRow.length - 1][1]);
            const vx = pB.x - pA.x, vy = pB.y - pA.y;
            const len = Math.hypot(vx, vy) || 1;
            // Perpendicular hacia arriba/afuera
            let nx = vy / len, ny = -vx / len;
            if (ny > 0) { nx = -nx; ny = -ny; }
            defaultColDir = { dx: nx, dy: ny };
        }

        const drawGridLineAndExternalLabel = (coords, lineColor, label, labelColor, fallbackDir) => {
            if (!coords || coords.length === 0) return;

            if (coords.length >= 2) {
                ctx.beginPath();
                coords.forEach((pt, i) => {
                    const c = toCanvas(pt[0], pt[1]);
                    if (i === 0) ctx.moveTo(c.x, c.y);
                    else ctx.lineTo(c.x, c.y);
                });
                ctx.strokeStyle = lineColor;
                ctx.lineWidth = Math.max(1.5, canvasW * 0.00055);
                ctx.setLineDash([8, 6]);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Calcular dirección hacia afuera desde el inicio de la línea
            const p0 = toCanvas(coords[0][0], coords[0][1]);
            let dx = fallbackDir.dx, dy = fallbackDir.dy;
            if (coords.length >= 2) {
                const p1 = toCanvas(coords[1][0], coords[1][1]);
                const vx = p0.x - p1.x, vy = p0.y - p1.y;
                const len = Math.hypot(vx, vy);
                if (len > 1) { dx = vx / len; dy = vy / len; }
            }

            // Medir etiqueta y buscar la primera distancia libre sin tapar árboles ni otros números
            ctx.font = `bold ${baseFont}px Inter, Arial, sans-serif`;
            const w = ctx.measureText(label).width + 14;
            const h = baseFont + 10;

            let dist = activeRad + Math.max(24, h * 1.1);
            let lx = p0.x + dx * dist;
            let ly = p0.y + dy * dist;

            for (let step = 0; step < 12; step++) {
                if (!collides(lx, ly, w, h)) break;
                dist += h + 6;
                lx = p0.x + dx * dist;
                ly = p0.y + dy * dist;
            }

            // Dibujar fina línea guía conectando la etiqueta externa con su punto de inicio
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(lx, ly);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.lineWidth = 1.2;
            ctx.stroke();

            drawBannerLabel(ctx, label, lx, ly, 'rgba(15, 23, 42, 0.88)', labelColor, baseFont);
            placedBoxes.push({ x: lx, y: ly, w, h });
        };

        // Dibujar líneas y etiquetas
        if (grid.type === 'irregular') {
            (grid.rowsLines || []).forEach(r => drawGridLineAndExternalLabel(r.coords, 'rgba(233,213,255,0.85)', r.label, '#e9d5ff', { dx: -1, dy: 0 }));
            (grid.colsLines || []).forEach(c => drawGridLineAndExternalLabel(c.coords, 'rgba(253,230,138,0.65)', c.label, '#fde68a', defaultColDir));
        } else {
            for (let r = 0; r < grid.rows; r++) {
                const pts = gridTrees.filter(t => t.rowIdx === r).sort((a, b) => a.colIdx - b.colIdx).map(t => [t.lat, t.lng]);
                drawGridLineAndExternalLabel(pts, 'rgba(255,255,255,0.65)', indexToLetters(r), '#e9d5ff', { dx: -1, dy: 0 });
            }
            for (let c = 0; c < grid.cols; c++) {
                const pts = gridTrees.filter(t => t.colIdx === c).sort((a, b) => a.rowIdx - b.rowIdx).map(t => [t.lat, t.lng]);
                drawGridLineAndExternalLabel(pts, 'rgba(255,255,255,0.65)', String(c + 1), '#fde68a', defaultColDir);
            }
        }

        // Dibujar puntos de árboles encima de las líneas
        gridTrees.forEach(tree => {
            const p = toCanvas(tree.lat, tree.lng);
            const isRef = tree.isReference && tree.status !== 'empty';
            ctx.beginPath();
            const rad = isRef ? refRad : (tree.status === 'active' ? activeRad : (tree.status === 'empty' ? emptyRad : Math.round(activeRad * 0.85)));
            ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
            ctx.fillStyle = isRef ? '#ff007f' : (tree.status === 'active' ? '#10b981' : (tree.status === 'empty' ? '#64748b' : '#f59e0b'));
            ctx.fill();
            ctx.lineWidth = isRef ? 3.5 : 1.8;
            ctx.strokeStyle = isRef ? '#fef08a' : '#ffffff';
            ctx.stroke();
        });

        // Nombre de la malla bien arriba, fuera de las etiquetas
        const maxLatG = Math.max(...gridTrees.map(t => t.lat));
        const avgLngG = gridTrees.reduce((s, t) => s + t.lng, 0) / gridTrees.length;
        const pos = toCanvas(maxLatG, avgLngG);
        drawBannerLabel(ctx, grid.name.toUpperCase(), pos.x, Math.max(headerH + 35, pos.y - 95), '#312e81', '#ffffff', Math.max(20, Math.round(canvasW * 0.008)));
    });

    ctx.restore();

    // 5. Cabecera superior proporcional al ancho real del banner
    const titleName = targetZoneId === 'all' ? 'MAPA GENERAL DE SECTORES Y MALLAS' : `SECTOR: ${(zonesToExport[0]?.name || '').toUpperCase()}`;
    const titleSize = Math.max(28, Math.round(canvasW * 0.013));
    const subSize = Math.max(16, Math.round(canvasW * 0.0075));

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${titleSize}px Inter, Arial, sans-serif`;
    ctx.fillText(`AGRISCOUT  |  ${titleName}`, 36, Math.round(headerH * 0.45));

    ctx.fillStyle = '#94a3b8';
    ctx.font = `bold ${subSize}px Inter, Arial, sans-serif`;
    ctx.fillText(`Generado: ${new Date().toLocaleDateString()}   •   Fucsia: Referencial   •   Verde: Confirmado   •   Amarillo: Pendiente   •   Gris: Vacío`, 36, Math.round(headerH * 0.80));

    // 6. Descargar PNG en máxima calidad
    const safeName = (targetZoneId === 'all' ? 'Todas_las_Zonas' : (zonesToExport[0]?.name || 'Zona')).replace(/\s+/g, '_');
    const link = document.createElement('a');
    link.download = `AgriScout_${safeName}_HD.png`;
    link.href = canvas.toDataURL('image/png', 1.0);
    link.click();
    showToast("✅ Mapa Ultra-HD exportado sin superposiciones");
}

function drawBannerLabel(ctx, text, x, y, bgColor, textColor, fontSize) {
    ctx.font = `bold ${fontSize}px Inter, Arial, sans-serif`;
    const metrics = ctx.measureText(text);
    const padX = 7, padY = 4;
    const w = metrics.width + padX * 2;
    const h = fontSize + padY * 2;

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 5);
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
}

// =========================================================
// FUNCIONES PARA MODAL DE ÁRBOL: PESTAÑAS Y GRÁFICA
// =========================================================
function switchTreeModalTab(tab) {
    const info = document.getElementById('treeTabInfo');
    const chart = document.getElementById('treeTabChart');
    const btnInfo = document.getElementById('btnTreeTabInfo');
    const btnChart = document.getElementById('btnTreeTabChart');

    if (tab === 'info') {
        info.classList.remove('hidden');
        chart.classList.add('hidden');
        btnInfo.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-indigo-600 text-white shadow';
        btnChart.className = 'flex-1 py-1.5 rounded text-xs font-bold text-slate-600 hover:bg-slate-200';
    } else {
        info.classList.add('hidden');
        chart.classList.remove('hidden');
        btnInfo.className = 'flex-1 py-1.5 rounded text-xs font-bold text-slate-600 hover:bg-slate-200';
        btnChart.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-indigo-600 text-white shadow';
        updateTreeChartCategorySelect();
    }
}

function updateTreeChartCategorySelect() {
    const sel = document.getElementById('treeChartCategorySelect');
    if (!sel) return;
    sel.innerHTML = '';
    appData.categories.forEach(cat => {
        sel.innerHTML += `<option value="${cat.id}">${cat.name}</option>`;
    });
    updateTreeChartItemSelect();
}

function updateTreeChartItemSelect() {
    const catId = document.getElementById('treeChartCategorySelect')?.value;
    const itemSel = document.getElementById('treeChartItemSelect');
    if (!itemSel) return;
    itemSel.innerHTML = '';
    const cat = appData.categories.find(c => c.id === catId);
    if (cat) {
        cat.items.forEach(it => {
            itemSel.innerHTML += `<option value="${it.id}">${it.name}</option>`;
        });
    }
    generateTreeEvolutionChart();
}

function generateTreeEvolutionChart() {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;

    const catId = document.getElementById('treeChartCategorySelect')?.value;
    const itemId = document.getElementById('treeChartItemSelect')?.value;
    const dateStart = document.getElementById('treeChartDateStart')?.value;
    const dateEnd = document.getElementById('treeChartDateEnd')?.value;

    const cat = appData.categories.find(c => c.id === catId);
    const item = cat?.items.find(i => i.id === itemId);

    const canvasWrapper = document.getElementById('treeChartCanvasWrapper');
    const noDataMsg = document.getElementById('treeChartNoDataMsg');
    const titleEl = document.getElementById('treeChartTitle');
    const subtitleEl = document.getElementById('treeChartSubtitle');
    const summaryEl = document.getElementById('treeChartEvolutionSummary');

    if (!item) {
        canvasWrapper.classList.add('hidden');
        noDataMsg.classList.remove('hidden');
        noDataMsg.textContent = 'Selecciona una categoría y viñeta.';
        return;
    }

    const evals = appData.evaluations
        .filter(ev => ev.treeId === tree.id)
        .filter(ev => {
            if (dateStart && new Date(ev.timestamp) < new Date(dateStart)) return false;
            if (dateEnd && new Date(ev.timestamp) > new Date(dateEnd + 'T23:59:59')) return false;
            return true;
        })
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    const labels = [];
    const values = [];

    evals.forEach(ev => {
        const d = ev.data[itemId];
        const dateStr = new Date(ev.timestamp).toLocaleDateString();
        labels.push(dateStr);
        if (d && d.presence) {
            const sev = d.severity ? parseFloat(d.severity) : 1;
            values.push(isNaN(sev) ? 1 : sev);
        } else {
            values.push(0);
        }
    });

    if (treeChartInstance) {
        treeChartInstance.destroy();
        treeChartInstance = null;
    }

    if (labels.length === 0) {
        canvasWrapper.classList.add('hidden');
        noDataMsg.classList.remove('hidden');
        noDataMsg.textContent = 'No hay evaluaciones registradas para este árbol en el rango seleccionado.';
        summaryEl.classList.add('hidden');
        titleEl.textContent = 'Evolución del Árbol';
        subtitleEl.textContent = '';
        return;
    }

    canvasWrapper.classList.remove('hidden');
    noDataMsg.classList.add('hidden');
    titleEl.textContent = `Evolución: ${item.name}`;
    subtitleEl.textContent = `Árbol ${tree.code}`;

    const ctx = document.getElementById('treeEvolutionChart').getContext('2d');
    treeChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: item.name,
                data: values,
                borderColor: '#7c3aed',
                backgroundColor: 'rgba(124, 58, 237, 0.1)',
                fill: true,
                tension: 0.3,
                pointRadius: 4,
                pointBackgroundColor: '#7c3aed'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => {
                            const v = ctx.parsed.y;
                            return v === 0 ? 'Sin presencia' : `Severidad: ${v}`;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { stepSize: 1 }
                }
            }
        }
    });

    // Resumen
    const maxVal = Math.max(...values);
    const avgVal = values.reduce((s, v) => s + v, 0) / values.length;
    const lastVal = values[values.length - 1];

    summaryEl.classList.remove('hidden');
    summaryEl.innerHTML = `
        <div class="grid grid-cols-3 gap-2 text-center text-xs">
            <div class="bg-purple-50 p-2 rounded border border-purple-200">
                <span class="block font-bold text-purple-800">Máximo</span>
                <span class="text-purple-900">${maxVal}</span>
            </div>
            <div class="bg-purple-50 p-2 rounded border border-purple-200">
                <span class="block font-bold text-purple-800">Promedio</span>
                <span class="text-purple-900">${avgVal.toFixed(2)}</span>
            </div>
            <div class="bg-purple-50 p-2 rounded border border-purple-200">
                <span class="block font-bold text-purple-800">Último</span>
                <span class="text-purple-900">${lastVal}</span>
            </div>
        </div>`;
}

function clearTreeChartDates() {
    document.getElementById('treeChartDateStart').value = '';
    document.getElementById('treeChartDateEnd').value = '';
    generateTreeEvolutionChart();
}
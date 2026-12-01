// =========================================================
// GRID - Malla de árboles (3 Puntos + Irregular por Líneas Reales)
// =========================================================

let gridDraft = { origin: null, colEnd: null, rowEnd: null };
let gridDraftMarkers = L.featureGroup();
let selectedTreeId = null;

// Estado temporal para Malla Irregular
let irrDraft = {
    axis: 'col', // 'col' (1,2,3...) o 'row' (A,B,C...)
    cols: [],    // [{ label: '1', coords: [[lat,lng],...], layer: L.polyline }]
    rows: [],    // [{ label: 'A', coords: [[lat,lng],...], layer: L.polyline }]
    isTracing: false,
    activePoints: [],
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
                treeTypeId: null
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
        axis: 'col',
        cols: [],
        rows: [],
        isTracing: false,
        activePoints: [],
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
        layer: savedLayer
    };

    if (irrDraft.axis === 'col') irrDraft.cols.push(lineObj);
    else irrDraft.rows.push(lineObj);

    irrDraft.activePolyline = null;
    irrDraft.activePoints = [];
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
    showToast(`✅ Línea ${label} guardada`);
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
        html += `
        <li class="py-1.5 flex justify-between items-center">
            <span class="font-bold text-amber-700"><i class="fa-solid fa-grip-lines-vertical mr-1"></i> Columna ${c.label} <span class="text-slate-400 font-normal">(${c.coords.length} pts)</span></span>
            <div class="flex gap-1">
                <button onclick="toggleEditIrrLine('col', ${idx}, this)" class="text-blue-600 px-1.5 py-0.5 rounded hover:bg-blue-50" title="Ajustar vértices en mapa"><i class="fa-solid fa-pen-to-square"></i></button>
                <button onclick="deleteIrrLine('col', ${idx})" class="text-red-500 px-1.5 py-0.5 rounded hover:bg-red-50" title="Eliminar línea"><i class="fa-solid fa-trash"></i></button>
            </div>
        </li>`;
    });
    irrDraft.rows.forEach((r, idx) => {
        html += `
        <li class="py-1.5 flex justify-between items-center">
            <span class="font-bold text-purple-700"><i class="fa-solid fa-grip-lines mr-1"></i> Fila ${r.label} <span class="text-slate-400 font-normal">(${r.coords.length} pts)</span></span>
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
    arr.splice(idx, 1);
    setIrregularAxis(irrDraft.axis);
    renderIrregularLinesList();
}

// Motor matemático de intersecciones con Turf.js
function saveIrregularGrid() {
    if (typeof turf === 'undefined') return showToast("Error: Turf.js no está cargado");
    const name = document.getElementById('newGridName').value.trim();
    if (!name) return showToast("Falta nombre de la malla");
    if (irrDraft.cols.length === 0 || irrDraft.rows.length === 0) {
        return showToast("Necesitas al menos 1 Columna y 1 Fila trazadas");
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
                    treeTypeId: null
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

    saveData();
    cancelDrawingGrid();
    renderGridsOnMap();
    showToast(`✅ Malla irregular "${name}" creada (${generatedTrees.length} intersecciones)`);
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

    if (!appData.grids) return;

    appData.grids.forEach(grid => {
        const gridTrees = appData.trees.filter(t => t.gridId === grid.id);

        if (grid.type === 'irregular') {
            // Dibujar polilíneas reales guardadas
            (grid.rowsLines || []).forEach(r => {
                L.polyline(r.coords, { color: '#e9d5ff', weight: 1.5, opacity: 0.65, dashArray: '4,4' }).addTo(gridLayer);
            });
            (grid.colsLines || []).forEach(c => {
                L.polyline(c.coords, { color: '#fde68a', weight: 1.5, opacity: 0.65, dashArray: '4,4' }).addTo(gridLayer);
            });
        } else {
            // Dibujar líneas rectas (malla 3 puntos)
            for (let r = 0; r < grid.rows; r++) {
                const rowPts = gridTrees.filter(t => t.rowIdx === r).sort((a, b) => a.colIdx - b.colIdx).map(t => [t.lat, t.lng]);
                if (rowPts.length > 1) {
                    L.polyline(rowPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
                }
            }
            for (let c = 0; c < grid.cols; c++) {
                const colPts = gridTrees.filter(t => t.colIdx === c).sort((a, b) => a.rowIdx - b.rowIdx).map(t => [t.lat, t.lng]);
                if (colPts.length > 1) {
                    L.polyline(colPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
                }
            }
        }

        // Dibujar cada intersección (árbol)
        gridTrees.forEach(tree => {
            let fillColor = '#f59e0b';
            let radius = 5;
            let fillOpacity = 0.9;

            if (tree.status === 'active') {
                fillColor = '#10b981';
                radius = 6;
            } else if (tree.status === 'empty') {
                fillColor = '#64748b';
                radius = 4;
                fillOpacity = 0.5;
            }

            const marker = L.circleMarker([tree.lat, tree.lng], {
                color: '#ffffff',
                fillColor: fillColor,
                radius: radius,
                fillOpacity: fillOpacity,
                weight: 1.5
            }).addTo(gridLayer);

            marker.bindTooltip(tree.code, { direction: 'top', offset: [0, -5] });
            marker.on('click', () => openTreeModal(tree.id));
        });

        // Listar malla en el panel inferior
        if (listEl) {
            const activeCount = gridTrees.filter(t => t.status === 'active').length;
            const emptyCount = gridTrees.filter(t => t.status === 'empty').length;
            const zoneName = appData.zones.find(z => z.id === grid.zoneId)?.name || 'Sin campo asignado';
            const modeTag = grid.type === 'irregular' ? 'Líneas Reales' : `${grid.rows}x${grid.cols}`;

            listEl.innerHTML += `
            <li class="py-3 flex justify-between items-center border-b last:border-0">
                <div class="flex flex-col">
                    <span class="font-bold text-slate-700">${grid.name} <span class="text-xs font-normal text-indigo-600">(${modeTag} | ${gridTrees.length} pts)</span></span>
                    <span class="text-xs text-slate-500">Campo: ${zoneName} | Activos: ${activeCount} | Vacíos: ${emptyCount}</span>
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
// MODAL DE ÁRBOL INDIVIDUAL (SIN CAMBIOS DE LÓGICA)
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

    renderTreeHistory(tree);
    renderUnlinkedEvaluations(tree);

    modal.classList.remove('hidden');
}

function closeTreeModal() {
    document.getElementById('treeModal').classList.add('hidden');
    selectedTreeId = null;
}

function setTreeStatus(newStatus) {
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;
    tree.status = newStatus;
    saveData();
    renderGridsOnMap();
    openTreeModal(tree.id);
    showToast(newStatus === 'active' ? `✅ Árbol ${tree.code} activo` : `⭕ Árbol ${tree.code} marcado como vacío`);
}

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
    renderGridsOnMap();
    showToast(`✅ Se vincularon ${linkedCount} evaluaciones pasadas`);
}
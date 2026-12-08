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
        cols: irrDraft.cols.map(c => ({ label: c.label, coords: c.coords })),
        rows: irrDraft.rows.map(r => ({ label: r.label, coords: r.coords }))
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
        cols: irrDraft.cols.map(c => ({ label: c.label, coords: c.coords })),
        rows: irrDraft.rows.map(r => ({ label: r.label, coords: r.coords }))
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
            .addTo(irrDraftLayer)
            .bindTooltip(`Col ${c.label}`, { sticky: true });
        irrDraft.cols.push({ label: c.label, coords: c.coords, layer });
    });

    (draft.rows || []).forEach(r => {
        const layer = L.polyline(r.coords, { color: '#9333ea', weight: 3, opacity: 0.9 })
            .addTo(irrDraftLayer)
            .bindTooltip(`Fila ${r.label}`, { sticky: true });
        irrDraft.rows.push({ label: r.label, coords: r.coords, layer });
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
            // Dibujar polilíneas reales y sus etiquetas en el inicio de cada línea
            (grid.rowsLines || []).forEach(r => {
                L.polyline(r.coords, { color: '#e9d5ff', weight: 1.5, opacity: 0.65, dashArray: '4,4' }).addTo(gridLayer);
                if (r.coords && r.coords.length > 0) {
                    L.marker(r.coords[0], {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-row">${r.label}</div>`, iconSize: [20, 16], iconAnchor: [10, 8] })
                    }).addTo(gridLayer);
                }
            });
            (grid.colsLines || []).forEach(c => {
                L.polyline(c.coords, { color: '#fde68a', weight: 1.5, opacity: 0.65, dashArray: '4,4' }).addTo(gridLayer);
                if (c.coords && c.coords.length > 0) {
                    L.marker(c.coords[0], {
                        interactive: false,
                        icon: L.divIcon({ className: '', html: `<div class="grid-axis-label grid-axis-col">${c.label}</div>`, iconSize: [22, 16], iconAnchor: [11, 8] })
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

    // Recolectar todas las coordenadas para calcular el encuadre exacto
    let allPts = [];
    zonesToExport.forEach(z => (z.polygon || []).forEach(p => allPts.push(p)));
    gridsToExport.forEach(g => {
        appData.trees.filter(t => t.gridId === g.id).forEach(t => allPts.push([t.lat, t.lng]));
    });

    if (allPts.length === 0) return showToast("No hay zonas ni mallas para exportar");

    showToast("Generando mapa HD para banner... Esto puede tomar unos segundos.");

    const minLat = Math.min(...allPts.map(p => p[0]));
    const maxLat = Math.max(...allPts.map(p => p[0]));
    const minLng = Math.min(...allPts.map(p => p[1]));
    const maxLng = Math.max(...allPts.map(p => p[1]));

    // Elegir el zoom satelital más alto posible (19) que quepa en ~3600px de ancho
    const TARGET_WIDTH = 3600;
    let zoom = 19;
    while (zoom > 13) {
        const nw = latLngToWorldPx(maxLat, minLng, zoom);
        const se = latLngToWorldPx(minLat, maxLng, zoom);
        if ((se.x - nw.x) <= TARGET_WIDTH * 1.15) break;
        zoom--;
    }

    const nw = latLngToWorldPx(maxLat, minLng, zoom);
    const se = latLngToWorldPx(minLat, maxLng, zoom);
    const padPx = Math.max(120, Math.round((se.x - nw.x) * 0.08));

    const minX = nw.x - padPx;
    const maxX = se.x + padPx;
    const minY = nw.y - padPx;
    const maxY = se.y + padPx;

    const mapW = Math.max(1200, Math.round(maxX - minX));
    const mapH = Math.max(800, Math.round(maxY - minY));
    const scaleFactor = mapW > TARGET_WIDTH ? TARGET_WIDTH / mapW : 1;

    const canvasW = Math.round(mapW * scaleFactor);
    const headerH = 110;
    const canvasH = Math.round(mapH * scaleFactor) + headerH;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');

    // Fondo y cabecera de impresión
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // 1. Descargar y dibujar mosaicos satelitales de Esri (World Imagery)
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
        const dSize = 256 * scaleFactor + 0.5;
        ctx.drawImage(img, dx, dy, dSize, dSize);
    });

    const toCanvas = (lat, lng) => {
        const p = latLngToWorldPx(lat, lng, zoom);
        return {
            x: (p.x - minX) * scaleFactor,
            y: headerH + (p.y - minY) * scaleFactor
        };
    };

    // 2. Dibujar Polígonos de Zonas
    zonesToExport.forEach(z => {
        if (!z.polygon || z.polygon.length < 3) return;
        ctx.beginPath();
        z.polygon.forEach((pt, idx) => {
            const c = toCanvas(pt[0], pt[1]);
            if (idx === 0) ctx.moveTo(c.x, c.y);
            else ctx.lineTo(c.x, c.y);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
        ctx.fill();
        ctx.lineWidth = Math.max(4, canvasW * 0.0018);
        ctx.strokeStyle = '#10b981';
        ctx.stroke();

        // Nombre de la zona
        const avgLat = z.polygon.reduce((s, p) => s + p[0], 0) / z.polygon.length;
        const avgLng = z.polygon.reduce((s, p) => s + p[1], 0) / z.polygon.length;
        const center = toCanvas(avgLat, avgLng);
        drawBannerLabel(ctx, z.name.toUpperCase(), center.x, center.y, '#065f46', '#ffffff', 26);
    });

    // 3. Dibujar Mallas, Líneas, Letras de Filas, Números de Columnas y Árboles
    gridsToExport.forEach(grid => {
        const gridTrees = appData.trees.filter(t => t.gridId === grid.id);

        const drawLine = (coords, color, label, labelColor) => {
            if (!coords || coords.length < 2) return;
            ctx.beginPath();
            coords.forEach((pt, i) => {
                const c = toCanvas(pt[0], pt[1]);
                if (i === 0) ctx.moveTo(c.x, c.y);
                else ctx.lineTo(c.x, c.y);
            });
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(2, canvasW * 0.0008);
            ctx.setLineDash([8, 6]);
            ctx.stroke();
            ctx.setLineDash([]);

            const start = toCanvas(coords[0][0], coords[0][1]);
            drawBannerLabel(ctx, label, start.x, start.y, 'rgba(15,23,42,0.85)', labelColor, 18);
        };

        if (grid.type === 'irregular') {
            (grid.rowsLines || []).forEach(r => drawLine(r.coords, 'rgba(233,213,255,0.8)', r.label, '#e9d5ff'));
            (grid.colsLines || []).forEach(c => drawLine(c.coords, 'rgba(253,230,138,0.8)', c.label, '#fde68a'));
        } else {
            for (let r = 0; r < grid.rows; r++) {
                const pts = gridTrees.filter(t => t.rowIdx === r).sort((a, b) => a.colIdx - b.colIdx).map(t => [t.lat, t.lng]);
                drawLine(pts, 'rgba(255,255,255,0.65)', indexToLetters(r), '#e9d5ff');
            }
            for (let c = 0; c < grid.cols; c++) {
                const pts = gridTrees.filter(t => t.colIdx === c).sort((a, b) => a.rowIdx - b.rowIdx).map(t => [t.lat, t.lng]);
                drawLine(pts, 'rgba(255,255,255,0.65)', String(c + 1), '#fde68a');
            }
        }

        // Puntos de árboles (con marcado de referenciales)
        gridTrees.forEach(tree => {
            const p = toCanvas(tree.lat, tree.lng);
            const isRef = tree.isReference && tree.status !== 'empty';
            ctx.beginPath();
            const rad = isRef ? 13 : (tree.status === 'active' ? 9 : (tree.status === 'empty' ? 5 : 7));
            ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
            ctx.fillStyle = isRef ? '#ff007f' : (tree.status === 'active' ? '#10b981' : (tree.status === 'empty' ? '#64748b' : '#f59e0b'));
            ctx.fill();
            ctx.lineWidth = isRef ? 4 : 2;
            ctx.strokeStyle = isRef ? '#fef08a' : '#ffffff';
            ctx.stroke();
        });

        // Nombre de la malla
        if (gridTrees.length > 0) {
            const maxLatG = Math.max(...gridTrees.map(t => t.lat));
            const avgLngG = gridTrees.reduce((s, t) => s + t.lng, 0) / gridTrees.length;
            const pos = toCanvas(maxLatG, avgLngG);
            drawBannerLabel(ctx, grid.name.toUpperCase(), pos.x, pos.y - 26, '#312e81', '#ffffff', 22);
        }
    });

    ctx.restore();

    // 4. Cabecera superior con título, fecha y leyenda (incluye referenciales)
    const titleName = targetZoneId === 'all' ? 'MAPA GENERAL DE SECTORES Y MALLAS' : `SECTOR: ${(zonesToExport[0]?.name || '').toUpperCase()}`;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px Inter, Arial, sans-serif';
    ctx.fillText(`AGRISCOUT  |  ${titleName}`, 36, 52);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px Inter, Arial, sans-serif';
    ctx.fillText(`Generado: ${new Date().toLocaleDateString()}   •   Fucsia: Referencial   •   Verde: Confirmado   •   Amarillo: Pendiente   •   Gris: Vacío`, 36, 88);

    // 5. Descargar PNG en máxima calidad
    const safeName = (targetZoneId === 'all' ? 'Todas_las_Zonas' : (zonesToExport[0]?.name || 'Zona')).replace(/\s+/g, '_');
    const link = document.createElement('a');
    link.download = `AgriScout_Banner_HD_${safeName}_${new Date().toISOString().split('T')[0]}.png`;
    link.href = canvas.toDataURL('image/png', 1.0);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast("✅ Banner HD descargado correctamente");
}

function drawBannerLabel(ctx, text, x, y, bgColor, textColor, fontSize = 18) {
    ctx.font = `bold ${fontSize}px Inter, Arial, sans-serif`;
    const metrics = ctx.measureText(text);
    const padX = 8, padY = 4;
    const w = metrics.width + padX * 2;
    const h = fontSize + padY * 2;

    ctx.fillStyle = bgColor;
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - w / 2, y - h / 2, w, h);

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
}

// =========================================================
// REPORTE DE EVOLUCIÓN INDIVIDUAL POR ÁRBOL (HOJA DE VIDA)
// =========================================================
function switchTreeModalTab(tab) {
    const tabInfo = document.getElementById('treeTabInfo');
    const tabChart = document.getElementById('treeTabChart');
    const btnInfo = document.getElementById('btnTreeTabInfo');
    const btnChart = document.getElementById('btnTreeTabChart');

    if (tab === 'chart') {
        tabInfo.classList.add('hidden');
        tabChart.classList.remove('hidden');
        btnChart.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-purple-600 text-white shadow';
        btnInfo.className = 'flex-1 py-1.5 rounded text-xs font-bold text-slate-600 hover:bg-slate-200';
        generateTreeEvolutionChart();
    } else {
        tabChart.classList.add('hidden');
        tabInfo.classList.remove('hidden');
        btnInfo.className = 'flex-1 py-1.5 rounded text-xs font-bold bg-indigo-600 text-white shadow';
        btnChart.className = 'flex-1 py-1.5 rounded text-xs font-bold text-slate-600 hover:bg-slate-200';
    }
}

function updateTreeChartCategorySelect() {
    const catSelect = document.getElementById('treeChartCategorySelect');
    if (!catSelect) return;
    catSelect.innerHTML = '';
    appData.categories.forEach(cat => {
        if (cat.items && cat.items.length > 0) {
            catSelect.innerHTML += `<option value="${cat.id}">${cat.name}</option>`;
        }
    });
    updateTreeChartItemSelect();
}

function updateTreeChartItemSelect() {
    const catId = document.getElementById('treeChartCategorySelect')?.value;
    const itemSelect = document.getElementById('treeChartItemSelect');
    if (!itemSelect) return;
    itemSelect.innerHTML = '';

    const cat = appData.categories.find(c => c.id === catId);
    if (cat && cat.items) {
        cat.items.forEach(item => {
            const labelType = item.type === 'cuantitativa' ? '(Valor Numérico)' : '(Nivel 0-4)';
            itemSelect.innerHTML += `<option value="${item.id}">${item.name} ${labelType}</option>`;
        });
    }

    const tabChart = document.getElementById('treeTabChart');
    if (tabChart && !tabChart.classList.contains('hidden')) {
        generateTreeEvolutionChart();
    }
}

function clearTreeChartDates() {
    const startEl = document.getElementById('treeChartDateStart');
    const endEl = document.getElementById('treeChartDateEnd');
    if (startEl) startEl.value = '';
    if (endEl) endEl.value = '';
    generateTreeEvolutionChart();
}

function generateTreeEvolutionChart() {
    if (!selectedTreeId) return;
    const tree = appData.trees.find(t => t.id === selectedTreeId);
    if (!tree) return;

    const catId = document.getElementById('treeChartCategorySelect')?.value;
    const itemId = document.getElementById('treeChartItemSelect')?.value;
    if (!catId || !itemId) return;

    const cat = appData.categories.find(c => c.id === catId);
    const item = cat?.items.find(i => i.id === itemId);
    if (!item) return;

    const isQuant = item.type === 'cuantitativa';
    const dateStart = document.getElementById('treeChartDateStart')?.value;
    const dateEnd = document.getElementById('treeChartDateEnd')?.value;

    // Filtrar evaluaciones pertenecientes únicamente a este árbol
    let evals = appData.evaluations.filter(ev => ev.treeId === tree.id);
    if (dateStart) {
        const dStart = new Date(dateStart + 'T00:00:00');
        evals = evals.filter(e => new Date(e.timestamp) >= dStart);
    }
    if (dateEnd) {
        const dEnd = new Date(dateEnd + 'T23:59:59');
        evals = evals.filter(e => new Date(e.timestamp) <= dEnd);
    }

    evals.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    const noDataEl = document.getElementById('treeChartNoDataMsg');
    const canvasWrapper = document.getElementById('treeChartCanvasWrapper');
    const summaryEl = document.getElementById('treeChartEvolutionSummary');

    document.getElementById('treeChartTitle').textContent = `${tree.code} — ${item.name}`;
    document.getElementById('treeChartSubtitle').textContent = isQuant
        ? 'Evolución de Valor Numérico'
        : 'Evolución de Intensidad (0 = Ausencia, 1 a 4 = Nivel)';

    if (evals.length === 0) {
        noDataEl.classList.remove('hidden');
        canvasWrapper.classList.add('hidden');
        summaryEl.classList.add('hidden');
        if (treeChartInstance) { treeChartInstance.destroy(); treeChartInstance = null; }
        return;
    }

    noDataEl.classList.add('hidden');
    canvasWrapper.classList.remove('hidden');

    // Construir serie cronológica con número de semana y fecha exacta
    const points = evals.map(ev => {
        const d = new Date(ev.timestamp);
        const [, weekNum] = typeof getWeekNumber === 'function' ? getWeekNumber(d) : [d.getFullYear(), ''];
        const dateStr = d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
        const label = weekNum ? `Sem ${weekNum}\n(${dateStr})` : dateStr;

        let val = 0;
        if (ev.data && ev.data[itemId] && ev.data[itemId].presence) {
            const parsed = parseFloat(ev.data[itemId].severity);
            val = !isNaN(parsed) ? parsed : (isQuant ? 0 : 1);
        }
        return { label, value: val, sortKey: d.getTime() };
    });

    const labels = points.map(p => p.label);
    const dataPoints = points.map(p => p.value);

    // Cálculo de límites 3 Sigma (últimos 3 meses / 90 días)
    let limits = null;
    if (dataPoints.length >= 2) {
        const latestTime = points[points.length - 1].sortKey;
        const cutoffTime = latestTime - (90 * 24 * 60 * 60 * 1000);
        const recent = points.filter(p => p.sortKey >= cutoffTime).map(p => p.value);
        const basePoints = recent.length >= 2 ? recent : dataPoints;

        const mean = basePoints.reduce((acc, v) => acc + v, 0) / basePoints.length;
        const variance = basePoints.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / basePoints.length;
        const stdDev = Math.sqrt(variance);

        const upperLimit = isQuant ? (mean + 3 * stdDev) : Math.min(4, mean + 3 * stdDev);
        const lowerLimit = Math.max(0, mean - 3 * stdDev);

        limits = { mean, stdDev, upperLimit, lowerLimit, countUsed: basePoints.length };
    }

    if (treeChartInstance) treeChartInstance.destroy();
    const ctx = document.getElementById('treeEvolutionChart').getContext('2d');

    const datasets = [{
        label: isQuant ? 'Valor Registrado' : 'Nivel de Severidad',
        data: dataPoints,
        borderColor: '#7e22ce',
        backgroundColor: 'rgba(126, 34, 206, 0.12)',
        borderWidth: 2.5,
        pointBackgroundColor: '#ffffff',
        pointBorderColor: '#7e22ce',
        pointBorderWidth: 2,
        pointRadius: 5,
        pointHoverRadius: 7,
        fill: true,
        tension: 0.25
    }];

    if (limits) {
        datasets.push({
            label: `LSC (+3σ): ${limits.upperLimit.toFixed(1)}`,
            data: new Array(dataPoints.length).fill(parseFloat(limits.upperLimit.toFixed(2))),
            borderColor: '#ef4444',
            borderWidth: 1.5,
            borderDash: [5, 5],
            pointRadius: 0,
            fill: false
        });
        datasets.push({
            label: `LIC (-3σ): ${limits.lowerLimit.toFixed(1)}`,
            data: new Array(dataPoints.length).fill(parseFloat(limits.lowerLimit.toFixed(2))),
            borderColor: '#f59e0b',
            borderWidth: 1.5,
            borderDash: [5, 5],
            pointRadius: 0,
            fill: false
        });
    }

    treeChartInstance = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'bottom',
                    labels: { boxWidth: 12, font: { size: 10, weight: 'bold' } }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            if (context.datasetIndex === 0 && context.parsed.y !== null) {
                                const v = context.parsed.y;
                                if (!isQuant) {
                                    if (v === 0) return 'Ausencia (0)';
                                    const desc = item.labels && item.labels[v] ? ` - ${item.labels[v]}` : '';
                                    return `Nivel ${v}${desc}`;
                                }
                                return `Valor: ${v}`;
                            }
                            return context.dataset.label || '';
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: isQuant ? undefined : 4,
                    ticks: isQuant ? {} : { stepSize: 1 },
                    grid: { color: '#f1f5f9' }
                },
                x: {
                    ticks: { font: { size: 10 }, maxRotation: 45, minRotation: 45 },
                    grid: { display: false }
                }
            }
        }
    });

    renderTreeChartEvolutionSummary(dataPoints, points, isQuant, limits);
}

function renderTreeChartEvolutionSummary(dataPoints, points, isQuant, limits) {
    const container = document.getElementById('treeChartEvolutionSummary');
    if (!container) return;

    container.classList.remove('hidden');

    if (dataPoints.length < 2 || !limits) {
        container.innerHTML = `
            <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-center text-[11px] font-bold text-slate-500">
                <i class="fa-solid fa-circle-info mr-1"></i>
                Se necesitan al menos 2 evaluaciones en este árbol para calcular la tendencia y límites (3σ).
            </div>`;
        return;
    }

    const currentVal = dataPoints[dataPoints.length - 1];
    const prevVal = dataPoints[dataPoints.length - 2];
    const diff = currentVal - prevVal;

    let pctText = '0.0%';
    if (prevVal === 0) pctText = currentVal > 0 ? '+100%' : '0.0%';
    else pctText = (diff > 0 ? '+' : '') + ((diff / prevVal) * 100).toFixed(1) + '%';

    const { mean, upperLimit, lowerLimit, countUsed } = limits;

    let historyBadge = '';
    if (currentVal > upperLimit) {
        historyBadge = `<div class="mt-2 p-1.5 rounded bg-white/75 border border-current text-[11px] font-bold text-center"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Supera límite superior LSC (${upperLimit.toFixed(1)})</div>`;
    } else if (currentVal < lowerLimit) {
        historyBadge = `<div class="mt-2 p-1.5 rounded bg-white/75 border border-current text-[11px] font-bold text-center"><i class="fa-solid fa-circle-exclamation mr-1"></i>Bajo límite inferior LIC (${lowerLimit.toFixed(1)})</div>`;
    } else {
        historyBadge = `<div class="mt-2 p-1.5 rounded bg-white/75 border border-slate-300 text-slate-700 text-[11px] font-semibold text-center"><i class="fa-solid fa-check-circle text-emerald-600 mr-1"></i>Dentro de control 3σ (${lowerLimit.toFixed(1)} - ${upperLimit.toFixed(1)})</div>`;
    }

    let cardStyle = 'bg-slate-50 border-slate-300 text-slate-700';
    let iconHTML = '<i class="fa-solid fa-minus text-lg"></i>';
    let statusLabel = 'Sin cambios respecto a la evaluación anterior';

    if (diff > 0) {
        cardStyle = 'bg-emerald-50 border-emerald-400 text-emerald-800';
        iconHTML = '<i class="fa-solid fa-arrow-up text-lg"></i>';
        statusLabel = 'Incremento respecto a la evaluación anterior';
    } else if (diff < 0) {
        cardStyle = 'bg-red-50 border-red-400 text-red-800';
        iconHTML = '<i class="fa-solid fa-arrow-down text-lg"></i>';
        statusLabel = 'Disminución respecto a la evaluación anterior';
    }

    const prevLabel = points[points.length - 2].label.replace('\n', ' ');
    const currLabel = points[points.length - 1].label.replace('\n', ' ');

    container.innerHTML = `
        <div class="p-3 rounded-xl border-2 shadow-sm ${cardStyle}">
            <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5">
                    <div class="w-9 h-9 rounded-full bg-white/80 flex items-center justify-center shadow-sm shrink-0">
                        ${iconHTML}
                    </div>
                    <div>
                        <p class="text-[10px] font-bold uppercase opacity-80 leading-tight">${statusLabel}</p>
                        <p class="text-xl font-black">${pctText}</p>
                    </div>
                </div>
                <div class="text-right text-[11px] font-semibold opacity-90">
                    <div>Ant (${prevLabel}): <b>${prevVal}</b></div>
                    <div>Act (${currLabel}): <b>${currentVal}</b></div>
                </div>
            </div>
            <div class="grid grid-cols-3 gap-1.5 mt-2 pt-2 border-t border-current/20 text-center text-[11px]">
                <div class="bg-white/60 rounded p-1">
                    <span class="block text-[9px] uppercase opacity-75 font-bold">LIC (-3σ)</span>
                    <span class="font-black">${lowerLimit.toFixed(1)}</span>
                </div>
                <div class="bg-white/60 rounded p-1">
                    <span class="block text-[9px] uppercase opacity-75 font-bold">Prom (3m)</span>
                    <span class="font-black">${mean.toFixed(1)}</span>
                </div>
                <div class="bg-white/60 rounded p-1">
                    <span class="block text-[9px] uppercase opacity-75 font-bold">LSC (+3σ)</span>
                    <span class="font-black">${upperLimit.toFixed(1)}</span>
                </div>
            </div>
            ${historyBadge}
            <p class="text-[9px] text-center opacity-70 mt-1.5 font-medium">
                Base estadística del árbol: últimos 3 meses (${countUsed} evaluaciones)
            </p>
        </div>
    `;
}
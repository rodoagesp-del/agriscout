// =========================================================
// GRID - Malla de árboles in situ, intersecciones e historial
// =========================================================

let gridDraft = { origin: null, colEnd: null, rowEnd: null };
let gridDraftMarkers = L.featureGroup();
let selectedTreeId = null;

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

// --- CREACIÓN DE MALLA IN SITU ---
function startDrawingGrid() {
    document.getElementById('startGridBtn').classList.add('hidden');
    document.getElementById('gridControls').classList.remove('hidden');
    document.getElementById('gridControls').classList.add('flex');
    gridDraft = { origin: null, colEnd: null, rowEnd: null };
    if (map && !map.hasLayer(gridDraftMarkers)) map.addLayer(gridDraftMarkers);
    gridDraftMarkers.clearLayers();
    updateGridDraftUI();
    centerMapOnUser();
    showToast("Párate en el árbol A1 y marca el Origen GPS");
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
}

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

    // Vector de paso por columna (números: 1, 2, 3...)
    const dColLat = cols > 1 ? (gridDraft.colEnd[0] - oLat) / (cols - 1) : 0;
    const dColLng = cols > 1 ? (gridDraft.colEnd[1] - oLng) / (cols - 1) : 0;

    // Vector de paso por fila (letras: A, B, C...)
    const dRowLat = rows > 1 ? (gridDraft.rowEnd[0] - oLat) / (rows - 1) : 0;
    const dRowLng = rows > 1 ? (gridDraft.rowEnd[1] - oLng) / (rows - 1) : 0;

    // Detectar zona predominante usando el centro de la malla
    const centerLat = oLat + dRowLat * ((rows - 1) / 2) + dColLat * ((cols - 1) / 2);
    const centerLng = oLng + dRowLng * ((rows - 1) / 2) + dColLng * ((cols - 1) / 2);
    const centerZone = appData.zones.find(z => isPointInPolygon([centerLat, centerLng], z.polygon));

    const newGrid = {
        id: gridId,
        name: name,
        rows: rows,
        cols: cols,
        origin: gridDraft.origin,
        colEnd: gridDraft.colEnd,
        rowEnd: gridDraft.rowEnd,
        zoneId: centerZone ? centerZone.id : 'unknown'
    };

    appData.grids.push(newGrid);

    // Generar todas las intersecciones (árboles potenciales)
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
                status: 'pending', // 'pending' (por confirmar), 'active' (árbol existe), 'empty' (sin árbol)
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

// --- RENDERIZADO EN EL MAPA ---
function renderGridsOnMap() {
    if (!map) return;
    if (!map.hasLayer(gridLayer)) map.addLayer(gridLayer);
    gridLayer.clearLayers();

    const listEl = document.getElementById('gridsList');
    if (listEl) listEl.innerHTML = '';

    if (!appData.grids) return;

    appData.grids.forEach(grid => {
        const gridTrees = appData.trees.filter(t => t.gridId === grid.id);

        // Dibujar líneas horizontales (por cada letra)
        for (let r = 0; r < grid.rows; r++) {
            const rowPts = gridTrees.filter(t => t.rowIdx === r).sort((a, b) => a.colIdx - b.colIdx).map(t => [t.lat, t.lng]);
            if (rowPts.length > 1) {
                L.polyline(rowPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
            }
        }

        // Dibujar líneas verticales (por cada número)
        for (let c = 0; c < grid.cols; c++) {
            const colPts = gridTrees.filter(t => t.colIdx === c).sort((a, b) => a.rowIdx - b.rowIdx).map(t => [t.lat, t.lng]);
            if (colPts.length > 1) {
                L.polyline(colPts, { color: '#ffffff', weight: 1, opacity: 0.45, dashArray: '3,3' }).addTo(gridLayer);
            }
        }

        // Dibujar cada intersección
        gridTrees.forEach(tree => {
            let fillColor = '#f59e0b'; // Amarillo: pendiente de confirmar
            let radius = 5;
            let fillOpacity = 0.9;

            if (tree.status === 'active') {
                fillColor = '#10b981'; // Verde: árbol confirmado
                radius = 6;
            } else if (tree.status === 'empty') {
                fillColor = '#64748b'; // Gris: sin árbol / eliminado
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

            listEl.innerHTML += `
            <li class="py-3 flex justify-between items-center border-b last:border-0">
                <div class="flex flex-col">
                    <span class="font-bold text-slate-700">${grid.name} <span class="text-xs font-normal text-indigo-600">(${grid.rows}x${grid.cols})</span></span>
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

// --- MODAL DE ÁRBOL INDIVIDUAL (CONFIRMAR, ELIMINAR, RESEMBRAR, HISTORIAL) ---
function openTreeModal(treeId) {
    const tree = appData.trees.find(t => t.id === treeId);
    if (!tree) return;
    selectedTreeId = treeId;

    const modal = document.getElementById('treeModal');
    const grid = appData.grids.find(g => g.id === tree.gridId);
    document.getElementById('treeModalTitle').textContent = `Árbol ${tree.code} (${grid ? grid.name : ''})`;
    document.getElementById('treeModalCoords').textContent = `Lat: ${tree.lat.toFixed(6)}, Lng: ${tree.lng.toFixed(6)}`;

    // Estado actual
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

    // Selector manual de Campo/Zona
    const zoneSel = document.getElementById('treeModalZone');
    zoneSel.innerHTML = '<option value="unknown">-- Sin campo asignado --</option>';
    appData.zones.forEach(z => {
        zoneSel.innerHTML += `<option value="${z.id}" ${tree.zoneId === z.id ? 'selected' : ''}>${z.name}</option>`;
    });

    // Selector de Variedad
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

    // Cambiar a pestaña Evaluar e iniciar con este árbol
    const evalBtn = document.querySelectorAll('.nav-btn')[2];
    switchTab('eval', evalBtn);
    startEvaluation(tree.id);
}

// --- HISTORIAL Y VINCULACIÓN DE MUESTREOS PASADOS ---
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
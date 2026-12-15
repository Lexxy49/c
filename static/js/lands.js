let allLands = [];
let allAlerts = [];
let allScanPoints = [];
let alertSettings = { alertRadiusKm: 10, minInfectedLeaves: 5, minScanAreaHa: 0.5 };
let currentTab = 'lands';
let mapDisplayMode = 'free'; // 'free' | 'radar'

let freeMap = null;
let freeBaseLayer = null;
let freeHeatLayer = null;
let freeMarkersLayer = null;
let freeGeofenceLayer = null;
let freeThermalFallbackLayer = null;
let freeDeviceMarker = null;
let parcelMarkersById = {};
let liveSyncTimer = null;
let mapInitPromise = null;
let pendingFocusLandId = null;

const FREE_TILE_SOURCES = {
  streets: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxZoom: 18
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17
  }
};

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCurrentRole() {
  return window.__COFAI_USER__?.role || 'Farmer';
}

function isFarmerRole() {
  return getCurrentRole() === 'Farmer';
}

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const requestedTab = params.get('tab');
  const focusLand = params.get('focusLand');
  if (focusLand) pendingFocusLandId = focusLand;

  if (getCurrentRole() === 'Agricultural Officer') {
    loadOfficerFarmerOptions();
  }

  await refreshSurveillanceLive(false);

  if (requestedTab === 'map' || focusLand) {
    switchLandTab('map');
  } else if (requestedTab === 'alerts') {
    switchLandTab('alerts');
  }

  toggleAutoSyncPolling();

  if (window.lucide) {
    window.lucide.createIcons();
  }
});

async function loadOfficerFarmerOptions() {
  const select = document.getElementById('landFarmerId');
  if (!select || select.tagName !== 'SELECT') return;
  try {
    const data = await safeFetchJson('/api/farmers');
    if (data && data.success && Array.isArray(data.farmers) && data.farmers.length > 0) {
      select.innerHTML = data.farmers.map(f =>
        `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)} (${escapeHtml(f.id)} · ${escapeHtml(f.county)})</option>`
      ).join('');
    }
  } catch (e) {}
}

async function safeFetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    throw new Error(`Server returned status ${res.status}: ${text.substring(0, 100)}`);
  }
  const data = await res.json();
  if (!res.ok && data.error) {
    throw new Error(data.error);
  }
  return data;
}

async function refreshSurveillanceLive(manualTrigger = false) {
  try {
    const data = await safeFetchJson('/api/map/surveillance');
    if (data && data.success) {
      allLands = data.lands || [];
      allScanPoints = data.scanPoints || [];
      allAlerts = data.alerts || [];
      if (data.alertSettings) {
        alertSettings = data.alertSettings;
      }

      renderLandsGrid(getFilteredLandsList());
      renderAlertsList(allAlerts);
      updateMetrics();
      renderRadarPins(allLands);

      const syncLabel = document.getElementById('mapLastSyncLabel');
      if (syncLabel) {
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        syncLabel.textContent = `Live synced ${timeStr}${manualTrigger ? ' (updated)' : ''}`;
      }

      if (currentTab === 'map' && mapDisplayMode === 'free') {
        await ensureFreeMapInitialized();
        await syncMapOverlays();
      }
      return;
    }
  } catch (err) {
    console.warn('Surveillance feed fallback:', err);
  }

  // Fallback to separate endpoints if needed
  await Promise.all([loadLandsData(), loadAlertsData()]);
}

async function loadLandsData() {
  try {
    const data = await safeFetchJson('/api/lands');
    if (data && data.success) {
      allLands = data.lands || [];
      renderLandsGrid(getFilteredLandsList());
      updateMetrics();
      renderRadarPins(allLands);
      if (currentTab === 'map' && freeMap) {
        await syncMapOverlays();
      }
    }
  } catch (err) {
    console.error('Error loading lands:', err);
    const container = document.getElementById('landsGrid');
    if (container && allLands.length === 0) {
      container.innerHTML = `
        <div class="card" style="grid-column: 1/-1; text-align: center; padding: 2rem;">
          <p style="color: #64748b; font-size: 0.85rem;">Connecting to farm lands registry...</p>
        </div>
      `;
    }
  }
}

async function loadAlertsData() {
  try {
    const data = await safeFetchJson('/api/alerts');
    if (data && data.success) {
      allAlerts = data.alerts || [];
      renderAlertsList(allAlerts);
      updateMetrics();
    }
  } catch (err) {
    console.error('Error loading alerts:', err);
  }
}

function toggleAutoSyncPolling() {
  if (liveSyncTimer) {
    clearInterval(liveSyncTimer);
    liveSyncTimer = null;
  }
  const enabled = document.getElementById('toggleLiveAutoSync')?.checked;
  if (enabled) {
    liveSyncTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshSurveillanceLive(false);
      }
    }, 15000);
  }
}

function updateMetrics() {
  const total = allLands.length;
  const infected = allLands.filter(l => l.status && l.status !== 'Healthy' && l.status !== 'Under Surveillance').length;
  const unreadAlerts = allAlerts.filter(a => a.status === 'unread').length;
  const radiusKm = Number(alertSettings?.alertRadiusKm || 10);

  const elTotal = document.getElementById('metricTotalLands');
  if (elTotal) elTotal.textContent = `${total} Parcels`;

  const elInfected = document.getElementById('metricInfectedLands');
  if (elInfected) elInfected.textContent = `${infected} Outbreaks`;

  const elAlerts = document.getElementById('metricActiveAlerts');
  if (elAlerts) elAlerts.textContent = `${unreadAlerts} Unread`;

  const elRadius = document.getElementById('metricSurveillanceRadius');
  if (elRadius) elRadius.textContent = `${radiusKm.toFixed(1)} km`;

  const geoLabel = document.getElementById('geofenceToggleLabel');
  if (geoLabel) geoLabel.textContent = `Surveillance Rings (${radiusKm.toFixed(0)} km)`;

  const tabLands = document.getElementById('tabCountLands');
  if (tabLands) tabLands.textContent = total;

  const tabAlerts = document.getElementById('tabCountAlerts');
  if (tabAlerts) tabAlerts.textContent = allAlerts.length;

  if (total > 0) {
    const infRate = Math.min(100, Math.round((infected / total) * 100));
    const barInfected = document.getElementById('barInfectedLands');
    if (barInfected) barInfected.style.width = `${infRate}%`;
  }

  const barAlerts = document.getElementById('barActiveAlerts');
  const banner = document.getElementById('outbreakAlertBanner');
  if (unreadAlerts > 0) {
    if (barAlerts) barAlerts.style.width = `${Math.min(100, unreadAlerts * 25)}%`;
    if (banner) {
      banner.style.display = 'flex';
      const unreadCount = document.getElementById('bannerUnreadCount');
      if (unreadCount) unreadCount.textContent = unreadAlerts;
    }
  } else {
    if (barAlerts) barAlerts.style.width = '0%';
    if (banner) banner.style.display = 'none';
  }
}

async function switchLandTab(tab) {
  currentTab = tab;
  const tabContentLands = document.getElementById('tabContentLands');
  const tabContentAlerts = document.getElementById('tabContentAlerts');
  const tabContentMap = document.getElementById('tabContentMap');

  if (tabContentLands) tabContentLands.style.display = tab === 'lands' ? 'block' : 'none';
  if (tabContentAlerts) tabContentAlerts.style.display = tab === 'alerts' ? 'block' : 'none';
  if (tabContentMap) tabContentMap.style.display = tab === 'map' ? 'block' : 'none';

  const btnLands = document.getElementById('tabBtnLands');
  const btnAlerts = document.getElementById('tabBtnAlerts');
  const btnMap = document.getElementById('tabBtnMap');

  [btnLands, btnAlerts, btnMap].forEach(b => {
    if (b) {
      b.style.borderBottomColor = 'transparent';
      b.style.color = '#64748b';
    }
  });

  if (tab === 'lands' && btnLands) {
    btnLands.style.borderBottomColor = '#059669';
    btnLands.style.color = '#059669';
  } else if (tab === 'alerts' && btnAlerts) {
    btnAlerts.style.borderBottomColor = '#059669';
    btnAlerts.style.color = '#059669';
  } else if (tab === 'map' && btnMap) {
    btnMap.style.borderBottomColor = '#059669';
    btnMap.style.color = '#059669';
    renderRadarPins(allLands);
    if (mapDisplayMode === 'free') {
      await ensureFreeMapInitialized();
      if (freeMap) setTimeout(() => freeMap.invalidateSize(), 60);
      await syncMapOverlays();
      if (pendingFocusLandId) {
        focusParcelOnMap(pendingFocusLandId);
        pendingFocusLandId = null;
      }
    }
  }
}

function setMapDisplayMode(mode) {
  mapDisplayMode = mode === 'radar' ? 'radar' : 'free';
  const fWrap = document.getElementById('freeMapWrap');
  const rWrap = document.getElementById('radarFallbackWrap');
  const btnFree = document.getElementById('btnModeFreeMap');
  const btnRadar = document.getElementById('btnModeRadar');

  if (mapDisplayMode === 'free') {
    if (fWrap) fWrap.style.display = 'block';
    if (rWrap) rWrap.style.display = 'none';
    if (btnFree) {
      btnFree.style.background = '#0f172a';
      btnFree.style.color = '#ffffff';
      btnFree.style.borderColor = '#0f172a';
    }
    if (btnRadar) {
      btnRadar.style.background = '#ffffff';
      btnRadar.style.color = '#334155';
      btnRadar.style.borderColor = '#cbd5e1';
    }
    if (currentTab === 'map') {
      ensureFreeMapInitialized().then(() => {
        if (freeMap) setTimeout(() => freeMap.invalidateSize(), 60);
        syncMapOverlays();
      });
    }
  } else {
    if (fWrap) fWrap.style.display = 'none';
    if (rWrap) rWrap.style.display = 'flex';
    if (btnRadar) {
      btnRadar.style.background = '#0f172a';
      btnRadar.style.color = '#ffffff';
      btnRadar.style.borderColor = '#0f172a';
    }
    if (btnFree) {
      btnFree.style.background = '#ffffff';
      btnFree.style.color = '#334155';
      btnFree.style.borderColor = '#cbd5e1';
    }
    renderRadarPins(allLands);
  }
}

function scrollToAlerts() {
  switchLandTab('alerts');
}

function getFilteredLandsList() {
  const county = document.getElementById('filterCounty')?.value || 'All';
  const status = document.getElementById('filterStatus')?.value || 'All';
  const searchEl = document.getElementById('searchLandInput') || document.getElementById('searchLands');
  const search = (searchEl?.value || '').toLowerCase();

  return allLands.filter(land => {
    const matchCounty = county === 'All' || land.county === county;
    const matchStatus = status === 'All' || land.status === status;
    const matchSearch = !search ||
      (land.land_name || '').toLowerCase().includes(search) ||
      (land.farmer_name || '').toLowerCase().includes(search) ||
      (land.coffee_variety || '').toLowerCase().includes(search) ||
      (land.id || '').toLowerCase().includes(search);

    return matchCounty && matchStatus && matchSearch;
  });
}

function filterLands() {
  renderLandsGrid(getFilteredLandsList());
}

function filterAlerts() {
  const severity = document.getElementById('filterAlertSeverity')?.value || 'All';
  const filtered = allAlerts.filter(a => severity === 'All' || a.severity === severity);
  renderAlertsList(filtered);
}

function renderLandsGrid(lands) {
  const container = document.getElementById('landsGrid');
  if (!container) return;

  if (lands.length === 0) {
    container.innerHTML = `
      <div class="card" style="grid-column: 1/-1; text-align: center; padding: 3rem;">
        <i data-lucide="map-pin" style="width: 40px; height: 40px; color: #94a3b8; margin: 0 auto 0.75rem;"></i>
        <h4 style="font-size: 1rem; font-weight: 700; color: #0f172a;">No Land Parcels Found</h4>
        <p style="font-size: 0.8rem; color: #64748b; margin-top: 0.25rem;">Try adjusting your filters or register a new coffee farm parcel.</p>
        <button onclick="openAddLandModal()" class="btn-primary" style="margin: 1rem auto 0; font-size: 0.8rem; padding: 0.5rem 1rem;">
          <i data-lucide="plus" style="width: 14px;"></i> Register Land Parcel
        </button>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = lands.map(land => {
    let badgeClass = 'badge-healthy';
    let statusLabel = land.status || 'Healthy';
    if (statusLabel === 'Coffee Leaf Rust') {
      badgeClass = 'badge-rust';
    } else if (statusLabel === 'Spider Mites') {
      badgeClass = 'badge-mites';
    } else if (statusLabel === 'Under Surveillance') {
      badgeClass = 'badge-surveillance';
    }

    return `
      <div class="land-card">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.5rem;">
            <div>
              <span style="font-size: 0.7rem; font-family: monospace; color: #94a3b8; font-weight: 700;">${escapeHtml(land.id)}</span>
              <h4 style="font-size: 1.05rem; font-weight: 800; color: #0f172a; line-height: 1.2;">${escapeHtml(land.land_name)}</h4>
            </div>
            <span class="land-badge ${badgeClass}">${escapeHtml(statusLabel)}</span>
          </div>

          <p style="font-size: 0.75rem; color: #64748b; margin-bottom: 0.75rem;">
            Farmer: <strong style="color: #0f172a;">${escapeHtml(land.farmer_name || land.farmer_id)}</strong>
          </p>

          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem; font-size: 0.75rem; color: #334155; margin-bottom: 0.75rem; display: flex; flex-direction: column; gap: 0.35rem;">
            <div style="display: flex; justify-content: space-between;">
              <span>Area Size:</span>
              <span style="font-weight: 700;">${Number(land.area_size || 0)} Hectares</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span>Coffee Variety:</span>
              <span style="font-weight: 700;">${escapeHtml(land.coffee_variety || 'SL28')}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span>County:</span>
              <span style="font-weight: 700;">${escapeHtml(land.county || 'Kiambu County')}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span>Total Scans Logged:</span>
              <span style="font-weight: 700; color: #10b981;">${Number(land.total_scans || 0)} scans</span>
            </div>
          </div>

          <div style="margin-bottom: 1rem;">
            <span class="gps-chip">
              <i data-lucide="navigation" style="width: 12px; color: #10b981;"></i>
              ${Number(land.latitude).toFixed(4)}, ${Number(land.longitude).toFixed(4)}
            </span>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: ${isFarmerRole() ? '1fr 1fr 1fr' : '1fr 1fr'}; gap: 0.45rem; margin-top: 0.5rem; border-top: 1px solid #f1f5f9; padding-top: 0.75rem;">
          ${isFarmerRole() ? `
            <a href="/upload.html?landId=${encodeURIComponent(land.id)}" class="btn-primary" style="padding: 0.45rem; font-size: 0.72rem; justify-content: center; text-decoration: none;">
              <i data-lucide="camera" style="width: 13px;"></i> Scan
            </a>
          ` : ''}
          <button onclick="viewLandReport('${escapeHtml(land.id)}')" style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.72rem; font-weight: 700; color: #334155; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0.45rem;">
            <i data-lucide="file-text" style="width: 13px;"></i> Report
          </button>
          <button onclick="locateParcelOnLiveMap('${escapeHtml(land.id)}')" style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 6px; font-size: 0.72rem; font-weight: 700; color: #047857; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 0.45rem;">
            <i data-lucide="map-pin" style="width: 13px;"></i> Map
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function renderAlertsList(alerts) {
  const container = document.getElementById('alertsList');
  if (!container) return;

  if (alerts.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align: center; padding: 3rem;">
        <i data-lucide="shield-check" style="width: 40px; height: 40px; color: #10b981; margin: 0 auto 0.75rem;"></i>
        <h4 style="font-size: 1rem; font-weight: 700; color: #0f172a;">All Clear</h4>
        <p style="font-size: 0.8rem; color: #64748b; margin-top: 0.25rem;">No active regional outbreak alerts or scan reminders.</p>
      </div>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  container.innerHTML = alerts.map(alert => {
    const isUnread = alert.status === 'unread';
    const isScanReminder = alert.alert_type === 'scan_reminder';

    return `
      <div class="alert-item ${isUnread ? 'unread' : 'read'}">
        <div style="flex: 1;">
          <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.4rem; flex-wrap: wrap;">
            <span style="font-size: 0.7rem; font-weight: 800; text-transform: uppercase; background: ${isScanReminder ? '#ea580c' : '#ef4444'}; color: white; padding: 2px 6px; border-radius: 4px;">
              ${isScanReminder ? 'Scan Reminder' : 'Proximity Alert'}
            </span>
            <span style="font-size: 0.75rem; font-weight: 700; color: #0f172a;">${escapeHtml(alert.disease_detected)} Detected</span>
            <span style="font-size: 0.7rem; color: #64748b;">• ${alert.distance_km} km away</span>
            <span style="font-size: 0.7rem; color: #94a3b8;">(${escapeHtml(alert.created_at)})</span>
          </div>

          <p style="font-size: 0.82rem; color: #334155; line-height: 1.4;">${escapeHtml(alert.message)}</p>

          <div style="margin-top: 0.6rem; font-size: 0.72rem; color: #64748b; display: flex; gap: 1rem; flex-wrap: wrap;">
            <span>Target Land: <strong style="color: #0f172a;">${escapeHtml(alert.target_land_name)}</strong></span>
            <span>Target Farmer: <strong style="color: #0f172a;">${escapeHtml(alert.target_farmer_name || alert.target_farmer_id)}</strong></span>
            <span>Origin: <strong style="color: #0f172a;">${escapeHtml(alert.origin_land_name || 'Extension Division')}</strong></span>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 0.5rem; align-items: flex-end;">
          ${isFarmerRole() ? `
            <a href="/upload.html?landId=${encodeURIComponent(alert.target_land_id)}" class="btn-primary" style="padding: 4px 10px; font-size: 0.75rem; text-decoration: none;">
              Scan Target Land
            </a>
          ` : ''}
          <button onclick="locateParcelOnLiveMap('${escapeHtml(alert.origin_land_id || alert.target_land_id)}')" style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 3px 8px; font-size: 0.7rem; font-weight: 600; color: #334155; cursor: pointer;">
            View on Heatmap
          </button>
          ${isUnread ? `
            <button onclick="markAlertAsRead('${escapeHtml(alert.id)}')" style="background: none; border: none; font-size: 0.72rem; color: #64748b; text-decoration: underline; cursor: pointer;">
              Mark Read
            </button>
          ` : `
            <span style="font-size: 0.7rem; color: #94a3b8;">Read</span>
          `}
        </div>
      </div>
    `;
  }).join('');

  if (window.lucide) window.lucide.createIcons();
}

async function markAlertAsRead(alertId) {
  try {
    await safeFetchJson(`/api/alerts/${encodeURIComponent(alertId)}/read`, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' }
    });
    const item = allAlerts.find(a => a.id === alertId);
    if (item) item.status = 'read';
    renderAlertsList(allAlerts);
    updateMetrics();
  } catch (e) {}
}

async function markAllAlertsRead() {
  try {
    await safeFetchJson('/api/alerts/mark-read', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify({})
    });
    allAlerts.forEach(a => a.status = 'read');
    renderAlertsList(allAlerts);
    updateMetrics();
  } catch (e) {}
}

// ==========================================
// FREE LEAFLET MAP & OUTBREAK HEATMAP
// ==========================================
function getParcelColorConfig(status) {
  if (status === 'Coffee Leaf Rust') {
    return {
      hex: '#ea580c',
      border: '#9a3412',
      glyph: 'R',
      badgeBg: '#ffedd5',
      badgeText: '#9a3412',
      weight: 0.85
    };
  }
  if (status === 'Spider Mites') {
    return {
      hex: '#e11d48',
      border: '#9f1239',
      glyph: 'M',
      badgeBg: '#ffe4e6',
      badgeText: '#9f1239',
      weight: 0.95
    };
  }
  if (status === 'Under Surveillance') {
    return {
      hex: '#0284c7',
      border: '#075985',
      glyph: 'S',
      badgeBg: '#e0f2fe',
      badgeText: '#075985',
      weight: 0.45
    };
  }
  return {
    hex: '#059669',
    border: '#065f46',
    glyph: 'H',
    badgeBg: '#dcfce7',
    badgeText: '#065f46',
    weight: 0.2
  };
}

async function ensureFreeMapInitialized() {
  if (freeMap) return freeMap;
  if (mapInitPromise) return mapInitPromise;

  const mapContainer = document.getElementById('liveFreeMap');
  if (!mapContainer) return null;

  if (!window.L) {
    const engineLabel = document.getElementById('mapHeatmapEngineLabel');
    if (engineLabel) {
      engineLabel.textContent = 'Map tiles offline — switched to Proximity Radar view';
    }
    setMapDisplayMode('radar');
    return null;
  }

  mapInitPromise = (async () => {
    try {
      freeMap = window.L.map(mapContainer, {
        center: [-0.78, 36.45],
        zoom: 8,
        scrollWheelZoom: true
      });

      changeFreeMapTileLayer();

      freeGeofenceLayer = window.L.layerGroup().addTo(freeMap);
      freeThermalFallbackLayer = window.L.layerGroup().addTo(freeMap);
      freeMarkersLayer = window.L.layerGroup().addTo(freeMap);

      freeMap.on('click', (event) => {
        if (!event.latlng || !freeMap) return;
        const clickedLat = event.latlng.lat;
        const clickedLng = event.latlng.lng;

        window.L.popup()
          .setLatLng(event.latlng)
          .setContent(`
            <div style="font-family: Inter, system-ui, sans-serif; min-width: 210px; padding: 2px;">
              <p style="margin: 0 0 4px; font-weight: 800; font-size: 13px; color: #0f172a;">Plot Location Selected</p>
              <p style="margin: 0 0 8px; font-family: monospace; font-size: 11px; color: #475569;">${clickedLat.toFixed(5)}, ${clickedLng.toFixed(5)}</p>
              <button type="button" onclick="openAddLandModalWithCoords(${clickedLat.toFixed(5)}, ${clickedLng.toFixed(5)})"
                style="width: 100%; background: #059669; color: #ffffff; border: none; border-radius: 6px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer;">
                Register Parcel Here
              </button>
            </div>
          `)
          .openOn(freeMap);
      });

      fitAllMapParcels();
      return freeMap;
    } catch (err) {
      console.error('Free Leaflet Map initialization failed:', err);
      setMapDisplayMode('radar');
      return null;
    } finally {
      mapInitPromise = null;
    }
  })();

  return mapInitPromise;
}

function changeFreeMapTileLayer() {
  if (!freeMap || !window.L) return;
  const val = document.getElementById('mapTypeSelect')?.value || 'streets';
  const cfg = FREE_TILE_SOURCES[val] || FREE_TILE_SOURCES.streets;

  if (freeBaseLayer) {
    try { freeMap.removeLayer(freeBaseLayer); } catch (e) {}
  }

  freeBaseLayer = window.L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom
  }).addTo(freeMap);
}

function getMapFilteredParcels() {
  const filterVal = document.getElementById('mapFilterDisease')?.value || 'All';
  return allLands.filter(land => {
    const lat = Number(land.latitude);
    const lng = Number(land.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;

    if (filterVal === 'All') return true;
    if (filterVal === 'Outbreaks') {
      return land.status === 'Coffee Leaf Rust' || land.status === 'Spider Mites';
    }
    return land.status === filterVal;
  });
}

function buildHeatmapDataset(filteredLands) {
  const allowedLandIds = new Set(filteredLands.map(l => l.id));
  const filterVal = document.getElementById('mapFilterDisease')?.value || 'All';
  const points = [];

  filteredLands.forEach(land => {
    const cfg = getParcelColorConfig(land.status);
    const areaFactor = Math.max(0.6, Math.min(1.3, Number(land.area_size || 2) / 3));
    const intensity = Math.min(1.0, cfg.weight * areaFactor);
    points.push([Number(land.latitude), Number(land.longitude), intensity]);
  });

  allScanPoints.forEach(pt => {
    if (!Number.isFinite(pt.latitude) || !Number.isFinite(pt.longitude)) return;
    if (pt.land_id && allowedLandIds.size > 0 && filterVal !== 'All' && !allowedLandIds.has(pt.land_id)) {
      return;
    }
    if (filterVal === 'Outbreaks' && !pt.isInfected) return;
    if (filterVal === 'Coffee Leaf Rust' && pt.disease !== 'Coffee Leaf Rust') return;
    if (filterVal === 'Spider Mites' && pt.disease !== 'Spider Mites') return;
    if (filterVal === 'Healthy' && pt.disease !== 'Healthy') return;

    const confFactor = Math.max(0.5, Number(pt.confidence || 85) / 100);
    const baseW = pt.isInfected ? 0.85 : 0.2;
    points.push([pt.latitude, pt.longitude, Math.min(1.0, baseW * confFactor)]);
  });

  return points;
}

function clearMapLayers() {
  if (freeGeofenceLayer) freeGeofenceLayer.clearLayers();
  if (freeMarkersLayer) freeMarkersLayer.clearLayers();
  if (freeThermalFallbackLayer) freeThermalFallbackLayer.clearLayers();
  parcelMarkersById = {};
  if (freeHeatLayer && freeMap) {
    try { freeMap.removeLayer(freeHeatLayer); } catch (e) {}
    freeHeatLayer = null;
  }
}

async function syncMapOverlays() {
  if (!freeMap || !window.L) return;

  clearMapLayers();

  const showHeatmap = Boolean(document.getElementById('toggleHeatmapLayer')?.checked);
  const showGeofences = Boolean(document.getElementById('toggleGeofenceLayer')?.checked);
  const showMarkers = Boolean(document.getElementById('toggleMarkersLayer')?.checked);

  const filteredLands = getMapFilteredParcels();
  const radiusKm = Number(alertSettings?.alertRadiusKm || 10);
  const engineLabel = document.getElementById('mapHeatmapEngineLabel');

  // 1. Outbreak Heatmap (Leaflet.heat canvas + radial thermal circle fallback)
  if (showHeatmap) {
    const heatPoints = buildHeatmapDataset(filteredLands);
    if (typeof window.L.heatLayer === 'function' && heatPoints.length > 0) {
      freeHeatLayer = window.L.heatLayer(heatPoints, {
        radius: 36,
        blur: 24,
        maxZoom: 14,
        max: 1.0,
        gradient: {
          0.2: '#10b981',
          0.45: '#facc15',
          0.7: '#f97316',
          0.88: '#ea580c',
          1.0: '#e11d48'
        }
      }).addTo(freeMap);
      if (engineLabel) {
        engineLabel.textContent = `Free OpenStreetMap Heatmap active (${heatPoints.length} weighted parcel & scan signals)`;
      }
    } else {
      renderThermalCircleHeatmap(filteredLands);
      if (engineLabel) {
        engineLabel.textContent = heatPoints.length > 0
          ? `Thermal hotspot heatmap active (${filteredLands.length} parcels)`
          : 'No parcels match selected filter';
      }
    }
  } else if (engineLabel) {
    engineLabel.textContent = `Showing ${filteredLands.length} coffee parcels — Click any pin for report, or click map to register`;
  }

  // 2. Surveillance Geofence Rings around active disease parcels
  if (showGeofences) {
    filteredLands.forEach(land => {
      const isOutbreak = land.status === 'Coffee Leaf Rust' || land.status === 'Spider Mites';
      if (!isOutbreak) return;

      const cfg = getParcelColorConfig(land.status);
      const center = [Number(land.latitude), Number(land.longitude)];

      window.L.circle(center, {
        radius: 2000,
        color: cfg.hex,
        opacity: 0.8,
        weight: 1.8,
        fillColor: cfg.hex,
        fillOpacity: 0.12,
        interactive: false
      }).addTo(freeGeofenceLayer);

      window.L.circle(center, {
        radius: radiusKm * 1000,
        color: cfg.hex,
        opacity: 0.42,
        weight: 1.2,
        dashArray: '5, 5',
        fillColor: cfg.hex,
        fillOpacity: 0.04,
        interactive: false
      }).addTo(freeGeofenceLayer);
    });
  }

  // 3. Interactive Parcel Markers
  if (showMarkers) {
    filteredLands.forEach(land => {
      const cfg = getParcelColorConfig(land.status);
      const size = land.status === 'Healthy' ? 24 : 28;
      const icon = window.L.divIcon({
        className: 'cofai-leaflet-pin',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${cfg.hex};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);color:#ffffff;font-weight:800;font-size:${land.status === 'Healthy' ? 11 : 12}px;display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;">${cfg.glyph}</div>`
      });

      const marker = window.L.marker([Number(land.latitude), Number(land.longitude)], {
        icon,
        title: `${land.land_name} (${land.status || 'Healthy'})`
      });
      marker.bindPopup(buildLandPopupHtml(land), { maxWidth: 300 });
      marker.addTo(freeMarkersLayer);
      parcelMarkersById[land.id] = marker;
    });
  }
}

function renderThermalCircleHeatmap(lands) {
  if (!freeThermalFallbackLayer || !window.L) return;
  lands.forEach(land => {
    const cfg = getParcelColorConfig(land.status);
    const center = [Number(land.latitude), Number(land.longitude)];
    const isInfected = land.status === 'Coffee Leaf Rust' || land.status === 'Spider Mites';
    const baseRadius = isInfected ? 3400 : 1300;

    window.L.circle(center, {
      radius: baseRadius * 1.8,
      stroke: false,
      fillColor: isInfected ? '#f59e0b' : '#10b981',
      fillOpacity: isInfected ? 0.18 : 0.09,
      interactive: false
    }).addTo(freeThermalFallbackLayer);

    window.L.circle(center, {
      radius: baseRadius,
      stroke: false,
      fillColor: cfg.hex,
      fillOpacity: isInfected ? 0.34 : 0.14,
      interactive: false
    }).addTo(freeThermalFallbackLayer);
  });
}

function buildLandPopupHtml(land) {
  const cfg = getParcelColorConfig(land.status);
  const safeId = escapeHtml(land.id);

  return `
    <div style="font-family: Inter, system-ui, sans-serif; min-width: 235px; max-width: 280px; padding: 2px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px;">
        <span style="font-family: monospace; font-size: 11px; color: #64748b; font-weight: 700;">${safeId}</span>
        <span style="background: ${cfg.badgeBg}; color: ${cfg.badgeText}; padding: 2px 8px; border-radius: 5px; font-size: 11px; font-weight: 700;">${escapeHtml(land.status || 'Healthy')}</span>
      </div>
      <h4 style="margin: 0 0 4px; font-size: 14px; font-weight: 800; color: #0f172a;">${escapeHtml(land.land_name)}</h4>
      <p style="margin: 0 0 8px; font-size: 12px; color: #475569;">Farmer: <strong>${escapeHtml(land.farmer_name || land.farmer_id)}</strong></p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; font-size: 11px; color: #334155; margin-bottom: 10px; line-height: 1.55;">
        <div>County: <strong>${escapeHtml(land.county || 'Kiambu County')}</strong></div>
        <div>Size: <strong>${Number(land.area_size || 0)} Ha</strong> · Variety: <strong>${escapeHtml(land.coffee_variety || 'SL28')}</strong></div>
        <div>Logged Scans: <strong>${Number(land.total_scans || 0)}</strong></div>
        <div>GPS: <span style="font-family: monospace;">${Number(land.latitude).toFixed(4)}, ${Number(land.longitude).toFixed(4)}</span></div>
      </div>
      <div style="display: flex; gap: 6px;">
        <button type="button" onclick="viewLandReport('${safeId}')"
          style="flex: 1; background: #0f172a; color: #ffffff; border: none; border-radius: 6px; padding: 6px 8px; font-size: 11px; font-weight: 700; cursor: pointer;">
          Agronomic Report
        </button>
        ${isFarmerRole() ? `
          <a href="/upload.html?landId=${encodeURIComponent(land.id)}"
            style="flex: 1; text-align: center; text-decoration: none; background: #059669; color: #ffffff; border-radius: 6px; padding: 6px 8px; font-size: 11px; font-weight: 700;">
            Scan Parcel
          </a>
        ` : ''}
      </div>
    </div>
  `;
}

function fitAllMapParcels() {
  if (!freeMap || !window.L) return;
  const parcels = getMapFilteredParcels();
  if (parcels.length === 0) return;

  const bounds = window.L.latLngBounds(parcels.map(l => [Number(l.latitude), Number(l.longitude)]));
  freeMap.fitBounds(bounds, { padding: [45, 45] });
}

function focusMapCounty(countyName) {
  if (!freeMap || !window.L) return;
  const countyParcels = allLands.filter(l => l.county === countyName && Number.isFinite(Number(l.latitude)));
  if (countyParcels.length > 0) {
    const bounds = window.L.latLngBounds(countyParcels.map(l => [Number(l.latitude), Number(l.longitude)]));
    freeMap.fitBounds(bounds, { padding: [55, 55], maxZoom: 13 });
    return;
  }

  const defaults = {
    'Kiambu County': [-1.166, 36.838],
    'Nyeri County': [-0.416, 36.951],
    'Kericho County': [-0.372, 35.291]
  };
  const target = defaults[countyName];
  if (target) {
    freeMap.setView(target, 12);
  }
}

async function locateParcelOnLiveMap(landId) {
  pendingFocusLandId = landId;
  setMapDisplayMode('free');
  await switchLandTab('map');
  focusParcelOnMap(landId);
}

function focusParcelOnMap(landId) {
  const land = allLands.find(l => l.id === landId);
  if (!land || !freeMap) return;

  freeMap.setView([Number(land.latitude), Number(land.longitude)], 14);
  const matchedMarker = parcelMarkersById[landId];
  if (matchedMarker) {
    matchedMarker.openPopup();
  }
}

async function locateCurrentDevice() {
  if (!navigator.geolocation) return;
  await ensureFreeMapInitialized();
  if (!freeMap || !window.L) return;

  navigator.geolocation.getCurrentPosition((position) => {
    const pos = [position.coords.latitude, position.coords.longitude];
    freeMap.setView(pos, 13);

    if (freeDeviceMarker) {
      try { freeMap.removeLayer(freeDeviceMarker); } catch (e) {}
    }
    const gpsIcon = window.L.divIcon({
      className: 'cofai-leaflet-pin',
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      html: `<div style="width:30px;height:30px;border-radius:50%;background:#0284c7;border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.45);color:#ffffff;font-weight:800;font-size:10px;display:flex;align-items:center;justify-content:center;">GPS</div>`
    });
    freeDeviceMarker = window.L.marker(pos, { icon: gpsIcon, title: 'Your Current GPS Position' })
      .addTo(freeMap)
      .bindPopup('<strong>Your Current GPS Location</strong>')
      .openPopup();
  }, () => {
    fitAllMapParcels();
  }, { timeout: 8000 });
}

window.changeFreeMapTileLayer = changeFreeMapTileLayer;

// ==========================================
// SVG RADAR FALLBACK VISUALIZER
// ==========================================
function renderRadarPins(lands) {
  const g = document.getElementById('radarPinsGroup');
  if (!g) return;

  const centerLat = -1.1714;
  const centerLon = 36.8356;
  const scale = 1400;

  g.innerHTML = lands.map((land) => {
    const dx = (land.longitude - centerLon) * scale;
    const dy = -(land.latitude - centerLat) * scale;

    const cx = Math.max(40, Math.min(740, 400 + dx));
    const cy = Math.max(30, Math.min(350, 190 + dy));

    let pinColor = '#10b981';
    let ringColor = 'rgba(16, 185, 129, 0.4)';
    if (land.status === 'Coffee Leaf Rust') {
      pinColor = '#ea580c';
      ringColor = 'rgba(234, 88, 12, 0.5)';
    } else if (land.status === 'Spider Mites') {
      pinColor = '#e11d48';
      ringColor = 'rgba(225, 29, 72, 0.5)';
    }

    return `
      <g style="cursor: pointer;" onclick="viewLandReport('${escapeHtml(land.id)}')">
        <circle cx="${cx}" cy="${cy}" r="16" fill="${ringColor}">
          <animate attributeName="r" values="8;18;8" dur="3s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.8;0.2;0.8" dur="3s" repeatCount="indefinite" />
        </circle>
        <circle cx="${cx}" cy="${cy}" r="6" fill="${pinColor}" stroke="#ffffff" stroke-width="1.5" />
        <text x="${cx + 10}" y="${cy + 4}" fill="#f8fafc" font-size="10" font-weight="bold">${escapeHtml((land.land_name || '').substring(0, 18))}</text>
        <text x="${cx + 10}" y="${cy + 15}" fill="#94a3b8" font-size="8">${escapeHtml(land.status || 'Healthy')} (${Number(land.area_size || 0)} Ha)</text>
      </g>
    `;
  }).join('');
}

// ==========================================
// MODAL HANDLERS & CRUD
// ==========================================
function openAddLandModal() {
  const m = document.getElementById('modalAddLand');
  if (m) m.style.display = 'flex';
}

function openAddLandModalWithCoords(lat, lon) {
  const latInput = document.getElementById('landLat');
  const lonInput = document.getElementById('landLon');
  if (latInput) latInput.value = Number(lat).toFixed(4);
  if (lonInput) lonInput.value = Number(lon).toFixed(4);
  if (freeMap) freeMap.closePopup();
  openAddLandModal();
}

function closeAddLandModal() {
  const m = document.getElementById('modalAddLand');
  if (m) m.style.display = 'none';
}

function openBroadcastModal() {
  const m = document.getElementById('modalBroadcast');
  if (m) m.style.display = 'flex';
}
function closeBroadcastModal() {
  const m = document.getElementById('modalBroadcast');
  if (m) m.style.display = 'none';
}

function closeLandReportModal() {
  const m = document.getElementById('modalLandReport');
  if (m) m.style.display = 'none';
}

async function handleCreateLand(e) {
  e.preventDefault();
  const feedback = document.getElementById('landFormFeedback');
  if (feedback) feedback.style.display = 'none';

  const payload = {
    farmer_id: document.getElementById('landFarmerId').value,
    land_name: document.getElementById('landName').value,
    latitude: parseFloat(document.getElementById('landLat').value),
    longitude: parseFloat(document.getElementById('landLon').value),
    area_size: parseFloat(document.getElementById('landArea').value),
    coffee_variety: document.getElementById('landVariety').value,
    county: document.getElementById('landCounty').value,
    location_description: document.getElementById('landDesc').value
  };

  try {
    const data = await safeFetchJson('/api/lands', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify(payload)
    });
    if (data && data.success) {
      closeAddLandModal();
      await refreshSurveillanceLive(true);
      if (currentTab === 'map' && data.land?.id) {
        focusParcelOnMap(data.land.id);
      }
    } else if (feedback) {
      feedback.textContent = data?.error || 'Could not register land parcel.';
      feedback.style.background = '#fff1f2';
      feedback.style.color = '#9f1239';
      feedback.style.display = 'block';
    }
  } catch (err) {
    if (feedback) {
      feedback.textContent = err.message;
      feedback.style.background = '#fff1f2';
      feedback.style.color = '#9f1239';
      feedback.style.display = 'block';
    }
  }
}

async function handleBroadcastReminder(e) {
  e.preventDefault();
  const feedback = document.getElementById('broadcastFormFeedback');
  if (feedback) feedback.style.display = 'none';

  const payload = {
    county: document.getElementById('bCounty').value,
    disease: document.getElementById('bDisease').value,
    radius_km: parseFloat(document.getElementById('bRadius').value),
    custom_message: document.getElementById('bMessage').value
  };

  try {
    const data = await safeFetchJson('/api/alerts/broadcast-reminder', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify(payload)
    });
    if (data && data.success) {
      closeBroadcastModal();
      await refreshSurveillanceLive(true);
    }
  } catch (err) {
    if (feedback) {
      feedback.textContent = err.message;
      feedback.style.background = '#fff1f2';
      feedback.style.color = '#9f1239';
      feedback.style.display = 'block';
    }
  }
}

async function viewLandReport(landId) {
  const modal = document.getElementById('modalLandReport');
  const body = document.getElementById('reportBodyContent');
  if (!modal || !body) return;
  modal.style.display = 'flex';
  body.innerHTML = '<p style="color: #64748b;">Loading agronomic prescription and history...</p>';

  try {
    const data = await safeFetchJson(`/api/reports/land/${landId}`);
    if (data && data.success) {
      const { land, farmer, disease_rates, prescription, scans_history } = data;

      document.getElementById('reportLandTitle').textContent = land.land_name;
      document.getElementById('reportLandMeta').textContent = `Farmer: ${farmer?.name || land.farmer_name || land.farmer_id} • ${land.area_size} Ha • GPS: ${Number(land.latitude).toFixed(4)}, ${Number(land.longitude).toFixed(4)}`;

      body.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; text-align: center;">
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 0.75rem;">
            <span style="font-size: 0.7rem; font-weight: 700; color: #166534;">HEALTHY RATIO</span>
            <h4 style="font-size: 1.4rem; font-weight: 900; color: #15803d;">${disease_rates.healthy}%</h4>
          </div>
          <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 0.75rem;">
            <span style="font-size: 0.7rem; font-weight: 700; color: #9a3412;">LEAF RUST INCIDENCE</span>
            <h4 style="font-size: 1.4rem; font-weight: 900; color: #c2410c;">${disease_rates.rust}%</h4>
          </div>
          <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 0.75rem;">
            <span style="font-size: 0.7rem; font-weight: 700; color: #991b1b;">SPIDER MITES INCIDENCE</span>
            <h4 style="font-size: 1.4rem; font-weight: 900; color: #b91c1c;">${disease_rates.spider_mites}%</h4>
          </div>
        </div>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.25rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
            <h4 style="font-size: 0.95rem; font-weight: 800; color: #0f172a;">Agronomic Management Plan</h4>
            <span style="font-size: 0.7rem; font-weight: 700; background: #e2e8f0; padding: 2px 8px; border-radius: 4px;">Severity: ${escapeHtml(prescription.severity || 'Low')}</span>
          </div>
          <p style="font-size: 0.8rem; color: #475569; margin-bottom: 0.75rem;">${escapeHtml(prescription.description || '')}</p>

          <h5 style="font-size: 0.75rem; font-weight: 800; text-transform: uppercase; color: #0f172a; margin-bottom: 0.4rem;">Recommended Field Actions:</h5>
          <ul style="font-size: 0.8rem; color: #334155; list-style: disc; padding-left: 1.25rem; display: flex; flex-direction: column; gap: 0.3rem;">
            ${(prescription.recommendedTreatment || []).map(t => `<li>${escapeHtml(t)}</li>`).join('')}
          </ul>
        </div>

        <div>
          <h4 style="font-size: 0.9rem; font-weight: 800; color: #0f172a; margin-bottom: 0.5rem;">Recent Diagnostic Scans on This Land</h4>
          <table style="width: 100%; font-size: 0.75rem; border-collapse: collapse;">
            <thead>
              <tr style="background: #f1f5f9; text-align: left;">
                <th style="padding: 6px 8px;">Scan ID</th>
                <th style="padding: 6px 8px;">Disease</th>
                <th style="padding: 6px 8px;">Confidence</th>
                <th style="padding: 6px 8px;">Date</th>
              </tr>
            </thead>
            <tbody>
              ${scans_history && scans_history.length > 0 ? scans_history.map(s => `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                  <td style="padding: 6px 8px; font-weight: 600;">${escapeHtml(s.id || s.scan_id)}</td>
                  <td style="padding: 6px 8px;">${escapeHtml(s.diseaseClass || s.disease_detected)}</td>
                  <td style="padding: 6px 8px; font-weight: 700; color: #10b981;">${Number(s.confidenceScore || s.confidence_score)}%</td>
                  <td style="padding: 6px 8px; color: #64748b;">${escapeHtml(s.timestamp || s.scan_date)}</td>
                </tr>
              `).join('') : `<tr><td colspan="4" style="padding: 8px; color: #94a3b8; text-align: center;">No scans recorded for this parcel yet.</td></tr>`}
            </tbody>
          </table>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.5rem;">
          <button type="button" onclick="closeLandReportModal(); locateParcelOnLiveMap('${escapeHtml(land.id)}');" style="padding: 0.5rem 1rem; border: 1px solid #cbd5e1; background: #ffffff; border-radius: 8px; font-size: 0.8rem; font-weight: 600; cursor: pointer;">
            Focus on Live Map
          </button>
          ${isFarmerRole() ? `
            <a href="/upload.html?landId=${encodeURIComponent(land.id)}" class="btn-primary" style="text-decoration: none; padding: 0.5rem 1rem; font-size: 0.8rem;">
              Run New Disease Scan on This Land
            </a>
          ` : ''}
        </div>
      `;
    }
  } catch (e) {
    body.innerHTML = `<p style="color: #ef4444;">Error loading report: ${escapeHtml(e.message)}</p>`;
  }
}

window.openAddLandModalWithCoords = openAddLandModalWithCoords;
window.locateParcelOnLiveMap = locateParcelOnLiveMap;
window.viewLandReport = viewLandReport;

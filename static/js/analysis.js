let chartInstance1 = null;
let chartInstance2 = null;
let chartInstance3 = null;
let chartInstance4 = null;
let chartInstance5 = null;
let chartInstance6 = null;
let chartInstance7 = null;
let chartInstanceConf = null;
let chartInstanceVariety = null;
let chartInstanceReviews = null;

let cachedEarlyWarningData = null;
let analysisRecords = [];
let analysisLands = [];
let analysisScanPoints = [];
let analysisAlerts = [];
let analysisAlertSettings = {
  alertRadiusKm: 10.0,
  minInfectedLeaves: 5,
  minScanAreaHa: 0.5,
  maxAlertsPerTrigger: 25
};

let anaMap = null;
let anaBaseLayer = null;
let anaHeatLayer = null;
let anaMarkersLayer = null;
let anaGeofenceLayer = null;
let anaThermalFallbackLayer = null;
let anaParcelMarkersById = {};
let anaMapInitPromise = null;

const ANA_FREE_TILE_SOURCES = {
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

document.addEventListener('DOMContentLoaded', async () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  try {
    const [historyRes, datasetRes, survRes, ewRes] = await Promise.all([
      fetch('/api/history').then(r => r.json()).catch(() => ({ records: [] })),
      fetch('/api/dataset').then(r => r.json()).catch(() => ({ items: [] })),
      fetch('/api/map/surveillance').then(r => r.json()).catch(() => ({ lands: [], scanPoints: [], alerts: [] })),
      fetch('/api/early-warning-analysis').then(r => r.json()).catch(() => ({ success: false }))
    ]);

    analysisRecords = historyRes.records || [];
    const items = datasetRes.items || [];
    analysisLands = survRes.lands || [];
    analysisScanPoints = survRes.scanPoints || [];
    analysisAlerts = survRes.alerts || [];
    if (survRes.alertSettings) {
      analysisAlertSettings = survRes.alertSettings;
    }
    cachedEarlyWarningData = ewRes.earlyWarningData || null;

    if (analysisLands.length === 0) {
      const landsFallback = await fetch('/api/lands').then(r => r.json()).catch(() => ({ lands: [] }));
      analysisLands = landsFallback.lands || [];
    }

    renderAnalysisPage(analysisRecords, items, analysisLands, analysisAlerts, analysisAlertSettings);
    renderAnalysisParcelMatrix(analysisLands, analysisRecords);
    renderEarlyWarningSection(cachedEarlyWarningData);
    runSimulation();
    loadAnalysisBenchmarkSpecimens();

    await ensureAnalysisMapInitialized();
    await syncAnalysisMapOverlays();
  } catch (err) {
    console.error('Error initializing database analysis metrics:', err);
    renderAnalysisPage([], [], [], [], analysisAlertSettings);
  }
});

function renderAnalysisPage(records, items, lands, alerts, settings) {
  const allEntries = [...records, ...items];
  const totalCount = allEntries.length;

  let healthyCount = 0;
  let rustCount = 0;
  let mitesCount = 0;
  let invalidCount = 0;

  allEntries.forEach(entry => {
    const c = (entry.diseaseClass || '').toLowerCase();
    if (c.includes('healthy')) healthyCount++;
    else if (c.includes('rust')) rustCount++;
    else if (c.includes('mite') || c.includes('spider')) mitesCount++;
    else if (c.includes('invalid') || c.includes('unknown') || c.includes('blur')) invalidCount++;
    else healthyCount++;
  });

  const validCount = healthyCount + rustCount + mitesCount;
  const balanceRate = totalCount > 0 ? ((validCount / totalCount) * 100).toFixed(1) : '0.0';

  let blurryCount = 0;
  let duplicateCount = 0;
  let unlabeledCount = 0;

  allEntries.forEach(entry => {
    const q = (entry.quality || '').toLowerCase();
    const c = (entry.diseaseClass || '').toLowerCase();
    const title = (entry.title || '').toLowerCase();

    if (q.includes('low') || q.includes('blur') || c.includes('blur')) blurryCount++;
    if (q.includes('dup') || title.includes('duplicate')) duplicateCount++;
    if (!entry.diseaseClass || c.includes('invalid') || c.includes('unknown')) unlabeledCount++;
  });

  const flaggedCount = blurryCount + duplicateCount + unlabeledCount;
  const validatedCount = Math.max(0, totalCount - flaggedCount);

  const elBalance = document.getElementById('statBalanceRate');
  if (elBalance) elBalance.innerText = `${balanceRate}%`;

  const elBalanceSub = document.getElementById('statBalanceSub');
  if (elBalanceSub) elBalanceSub.innerText = `Computed from ${totalCount} database items`;

  const elFlagged = document.getElementById('statQualityFlagged');
  if (elFlagged) elFlagged.innerText = `${flaggedCount} Items`;

  const elQualitySub = document.getElementById('statQualitySub');
  if (elQualitySub) elQualitySub.innerText = `${blurryCount} Blurry · ${duplicateCount} Duplicates · ${unlabeledCount} Unlabeled`;

  const elTotalLands = document.getElementById('statTotalLands');
  if (elTotalLands) elTotalLands.innerText = `${lands.length} Lands`;

  const elActiveAlerts = document.getElementById('statActiveAlerts');
  if (elActiveAlerts) elActiveAlerts.innerText = `${alerts.filter(a => a.status === 'unread').length} Alerts`;

  const radiusKm = Number(settings?.alertRadiusKm ?? 10);
  const minLeaves = Number(settings?.minInfectedLeaves ?? 5);
  const minArea = Number(settings?.minScanAreaHa ?? 0.5);
  const maxAlerts = Number(settings?.maxAlertsPerTrigger ?? 25);

  const elAlertsSub = document.getElementById('statActiveAlertsSub');
  if (elAlertsSub) elAlertsSub.innerText = `Radius: ${radiusKm.toFixed(1)} km · Limit: ${minLeaves}+ leaves`;

  const geoRadiusEl = document.getElementById('geoRadiusVal');
  if (geoRadiusEl) geoRadiusEl.innerText = `${radiusKm.toFixed(1)} km`;
  const geoLeavesEl = document.getElementById('geoLeavesLimitVal');
  if (geoLeavesEl) geoLeavesEl.innerText = `${minLeaves} Leaves`;
  const geoAreaEl = document.getElementById('geoAreaLimitVal');
  if (geoAreaEl) geoAreaEl.innerText = `${minArea.toFixed(1)} Ha`;
  const geoMaxEl = document.getElementById('geoMaxAlertsVal');
  if (geoMaxEl) geoMaxEl.innerText = `${maxAlerts} Alerts`;

  const anaGeoCap = document.getElementById('anaGeofenceCaption');
  if (anaGeoCap) anaGeoCap.innerText = `Officer Radius: ${radiusKm.toFixed(1)} km · Danger Ring: 2.0 km · Threshold: ${minLeaves} leaves`;

  const elAuditTotal = document.getElementById('auditTotalValidated');
  if (elAuditTotal) elAuditTotal.innerText = `${validatedCount} Images (${totalCount > 0 ? ((validatedCount / totalCount) * 100).toFixed(1) : '0'}%)`;
  const elAuditBlurry = document.getElementById('auditBlurry');
  if (elAuditBlurry) elAuditBlurry.innerText = `${blurryCount} Images (${totalCount > 0 ? ((blurryCount / totalCount) * 100).toFixed(1) : '0'}%)`;
  const elAuditDup = document.getElementById('auditDuplicates');
  if (elAuditDup) elAuditDup.innerText = `${duplicateCount} Images (${totalCount > 0 ? ((duplicateCount / totalCount) * 100).toFixed(1) : '0'}%)`;
  const elAuditMissing = document.getElementById('auditMissing');
  if (elAuditMissing) elAuditMissing.innerText = `${unlabeledCount} Images (${totalCount > 0 ? ((unlabeledCount / totalCount) * 100).toFixed(1) : '0'}%)`;

  // Chart 1: Disease Doughnut
  const ctx1 = document.getElementById('chartDiseasePie');
  if (ctx1) {
    if (chartInstance1) chartInstance1.destroy();
    chartInstance1 = new Chart(ctx1, {
      type: 'doughnut',
      data: {
        labels: ['Healthy Leaves', 'Coffee Leaf Rust', 'Red Spider Mites', 'Unknown / Invalid'],
        datasets: [{
          data: [healthyCount, rustCount, mitesCount, invalidCount],
          backgroundColor: ['#10b981', '#ea580c', '#e11d48', '#94a3b8'],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } }
      }
    });
  }

  // Chart 2: Cumulative Upload & Scan Growth
  const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const baseGrowth = new Array(12).fill(0);
  const userGrowth = new Array(12).fill(0);

  items.forEach(item => {
    let monthIdx = 4;
    if (item.uploadDate) {
      const parts = item.uploadDate.split('-');
      if (parts.length > 1) monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    }
    baseGrowth[monthIdx]++;
  });

  records.forEach(rec => {
    let monthIdx = 7;
    const ts = rec.timestamp || rec.scan_date || '';
    if (ts) {
      const parts = ts.split('-');
      if (parts.length > 1) monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    }
    userGrowth[monthIdx]++;
  });

  let cumBase = 0;
  let cumUser = 0;
  const baseCumulative = baseGrowth.map(v => { cumBase += v; return cumBase; });
  const userCumulative = userGrowth.map(v => { cumUser += v; return cumUser; });

  const ctx2 = document.getElementById('chartGrowthLine');
  if (ctx2) {
    if (chartInstance2) chartInstance2.destroy();
    chartInstance2 = new Chart(ctx2, {
      type: 'line',
      data: {
        labels: monthLabels,
        datasets: [
          {
            label: 'Dataset Reference Samples',
            data: baseCumulative,
            borderColor: '#0284c7',
            backgroundColor: 'rgba(2, 132, 199, 0.1)',
            fill: true,
            tension: 0.3
          },
          {
            label: 'Field Diagnostic Scans',
            data: userCumulative,
            borderColor: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            fill: true,
            tension: 0.3
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } }
      }
    });
  }

  // Chart 3: Regional County Bar Chart (Healthy + Rust + Mites)
  const countyMap = {};
  const landCountyById = new Map(lands.map(l => [l.id, l.county]));
  allEntries.forEach(entry => {
    let loc = (entry.land_id && landCountyById.get(entry.land_id)) || entry.location || 'Kiambu County';
    let county = String(loc).split(' ')[0].replace(',', '').trim();
    if (!county || county === 'N/A') county = 'Kiambu';

    if (!countyMap[county]) {
      countyMap[county] = { rust: 0, mites: 0, healthy: 0 };
    }
    const c = (entry.diseaseClass || '').toLowerCase();
    if (c.includes('rust')) countyMap[county].rust++;
    else if (c.includes('mite') || c.includes('spider')) countyMap[county].mites++;
    else if (c.includes('healthy')) countyMap[county].healthy++;
  });

  const countyNames = Object.keys(countyMap);
  const ctx3 = document.getElementById('chartRegionalBar');
  if (ctx3) {
    if (chartInstance3) chartInstance3.destroy();
    chartInstance3 = new Chart(ctx3, {
      type: 'bar',
      data: {
        labels: countyNames.length > 0 ? countyNames : ['Kiambu', 'Nyeri', 'Kericho'],
        datasets: [
          {
            label: 'Healthy Leaves',
            data: countyNames.length > 0 ? countyNames.map(n => countyMap[n].healthy) : [18, 12, 10],
            backgroundColor: '#10b981'
          },
          {
            label: 'Coffee Leaf Rust',
            data: countyNames.length > 0 ? countyNames.map(n => countyMap[n].rust) : [12, 8, 5],
            backgroundColor: '#ea580c'
          },
          {
            label: 'Spider Mites',
            data: countyNames.length > 0 ? countyNames.map(n => countyMap[n].mites) : [6, 3, 2],
            backgroundColor: '#e11d48'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } }
      }
    });
  }

  // Chart 4: Land-level Scan Volume
  const ctx4 = document.getElementById('chartLandBar');
  if (ctx4) {
    if (chartInstance4) chartInstance4.destroy();
    const topLands = lands.slice(0, 8);
    const landNames = topLands.map(l => (l.land_name || l.id).substring(0, 18));
    const landScans = topLands.map(l => l.total_scans || 0);

    chartInstance4 = new Chart(ctx4, {
      type: 'bar',
      data: {
        labels: landNames.length > 0 ? landNames : ['Kiambu A4', 'Kiambu C2', 'Nyeri High'],
        datasets: [{
          label: 'Diagnostic Scans Logged',
          data: landScans.length > 0 ? landScans : [4, 2, 3],
          backgroundColor: topLands.map(l => {
            if (l.status === 'Coffee Leaf Rust') return '#ea580c';
            if (l.status === 'Spider Mites') return '#e11d48';
            return '#10b981';
          })
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } }
      }
    });
  }

  // NEW Chart 8: AI Confidence Score Distribution
  renderConfidenceBandsChart(records);

  // NEW Chart 9: Coffee Cultivar Vulnerability & Health
  renderCultivarRiskChart(lands);

  // NEW Chart 10: Post-Scan Field Review Audit
  renderReviewAuditChart(records);
}

function renderConfidenceBandsChart(records) {
  const ctx = document.getElementById('chartConfidenceBands');
  if (!ctx) return;
  if (chartInstanceConf) chartInstanceConf.destroy();

  const bands = [
    { label: '95–100%', min: 95, max: 101, healthy: 0, infected: 0 },
    { label: '90–94.9%', min: 90, max: 95, healthy: 0, infected: 0 },
    { label: '80–89.9%', min: 80, max: 90, healthy: 0, infected: 0 },
    { label: '< 80%', min: 0, max: 80, healthy: 0, infected: 0 }
  ];

  let confSum = 0;
  let confCount = 0;

  records.forEach(r => {
    const score = Number(r.confidenceScore ?? r.confidence_score ?? 0);
    if (!Number.isFinite(score)) return;
    confSum += score;
    confCount++;
    const cls = (r.diseaseClass || '').toLowerCase();
    const isInfected = cls.includes('rust') || cls.includes('mite') || cls.includes('spider');
    const band = bands.find(b => score >= b.min && score < b.max) || bands[3];
    if (isInfected) band.infected++;
    else band.healthy++;
  });

  const capEl = document.getElementById('confAvgCaption');
  if (capEl) {
    const mean = confCount > 0 ? (confSum / confCount).toFixed(1) : '0.0';
    capEl.innerText = `Mean confidence ${mean}% across ${confCount} diagnostic logs`;
  }

  chartInstanceConf = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: bands.map(b => b.label),
      datasets: [
        { label: 'Healthy / Baseline', data: bands.map(b => b.healthy), backgroundColor: '#10b981' },
        { label: 'Rust / Spider Mites', data: bands.map(b => b.infected), backgroundColor: '#ea580c' }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { stacked: true },
        y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }
      },
      plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
    }
  });
}

function renderCultivarRiskChart(lands) {
  const ctx = document.getElementById('chartVarietyRisk');
  if (!ctx) return;
  if (chartInstanceVariety) chartInstanceVariety.destroy();

  const byVar = {};
  lands.forEach(l => {
    const v = (l.coffee_variety || 'SL28').trim();
    if (!byVar[v]) byVar[v] = { healthy: 0, outbreak: 0 };
    if (l.status === 'Coffee Leaf Rust' || l.status === 'Spider Mites') {
      byVar[v].outbreak++;
    } else {
      byVar[v].healthy++;
    }
  });

  const vars = Object.keys(byVar);
  chartInstanceVariety = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: vars.length > 0 ? vars : ['SL28', 'Ruiru 11', 'Batian'],
      datasets: [
        {
          label: 'Healthy / Surveilled',
          data: vars.length > 0 ? vars.map(v => byVar[v].healthy) : [2, 1, 1],
          backgroundColor: '#0284c7'
        },
        {
          label: 'Active Outbreak Parcels',
          data: vars.length > 0 ? vars.map(v => byVar[v].outbreak) : [2, 0, 1],
          backgroundColor: '#e11d48'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: { stacked: true },
        y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }
      },
      plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
    }
  });
}

function renderReviewAuditChart(records) {
  const ctx = document.getElementById('chartReviewAudit');
  if (!ctx) return;
  if (chartInstanceReviews) chartInstanceReviews.destroy();

  const statusCounts = {
    Confirmed: 0,
    Treated: 0,
    Monitoring: 0,
    'Needs Re-scan': 0,
    'Pending Review': 0
  };
  let ratingSum = 0;
  let ratingCount = 0;

  records.forEach(r => {
    const revs = Array.isArray(r.reviews) ? r.reviews : [];
    if (revs.length === 0) {
      statusCounts['Pending Review']++;
      return;
    }
    const latest = revs[0];
    const st = statusCounts[latest.field_status] !== undefined ? latest.field_status : 'Confirmed';
    statusCounts[st]++;
    revs.forEach(rv => {
      ratingSum += Number(rv.rating || 5);
      ratingCount++;
    });
  });

  const capEl = document.getElementById('reviewAuditCaption');
  if (capEl) {
    const avg = ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : 'N/A';
    capEl.innerText = ratingCount > 0
      ? `${ratingCount} submitted reviews · Avg score ${avg}/5`
      : 'Submit post-scan reviews to verify model accuracy';
  }

  chartInstanceReviews = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: Object.keys(statusCounts),
      datasets: [{
        data: Object.values(statusCounts),
        backgroundColor: ['#10b981', '#0284c7', '#f59e0b', '#e11d48', '#cbd5e1'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
    }
  });
}

function renderAnalysisParcelMatrix(lands, records) {
  const tbody = document.getElementById('analysisParcelMatrixBody');
  if (!tbody) return;

  if (!lands || lands.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="padding: 1.5rem; text-align: center; color: #64748b;">No registered parcels found.</td></tr>`;
    return;
  }

  const revsByLand = {};
  records.forEach(r => {
    const lid = r.land_id;
    if (!lid) return;
    const count = Array.isArray(r.reviews) ? r.reviews.length : 0;
    revsByLand[lid] = (revsByLand[lid] || 0) + count;
  });

  tbody.innerHTML = lands.map(land => {
    let badgeBg = '#dcfce7';
    let badgeTxt = '#166534';
    if (land.status === 'Coffee Leaf Rust') { badgeBg = '#ffedd5'; badgeTxt = '#c2410c'; }
    else if (land.status === 'Spider Mites') { badgeBg = '#ffe4e6'; badgeTxt = '#be123c'; }
    else if (land.status === 'Under Surveillance') { badgeBg = '#e0f2fe'; badgeTxt = '#0369a1'; }

    const revCount = revsByLand[land.id] || 0;
    return `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 0.7rem 0.85rem;">
          <strong style="color: #0f172a;">${escapeHtml(land.land_name)}</strong>
          <div style="font-family: monospace; font-size: 0.68rem; color: #64748b;">${escapeHtml(land.id)}</div>
        </td>
        <td style="padding: 0.7rem 0.85rem; color: #334155;">${escapeHtml(land.county || 'Kiambu County')}</td>
        <td style="padding: 0.7rem 0.85rem; color: #334155;">${escapeHtml(land.coffee_variety || 'SL28')}</td>
        <td style="padding: 0.7rem 0.85rem;" class="tabular-nums">${Number(land.area_size || 0).toFixed(1)}</td>
        <td style="padding: 0.7rem 0.85rem;">
          <span style="background: ${badgeBg}; color: ${badgeTxt}; padding: 2px 8px; border-radius: 5px; font-size: 0.7rem; font-weight: 700;">
            ${escapeHtml(land.status || 'Healthy')}
          </span>
        </td>
        <td style="padding: 0.7rem 0.85rem; font-weight: 700; color: #059669;" class="tabular-nums">${Number(land.total_scans || 0)}</td>
        <td style="padding: 0.7rem 0.85rem;" class="tabular-nums">${revCount} review${revCount === 1 ? '' : 's'}</td>
        <td style="padding: 0.7rem 0.85rem;">
          <button type="button" onclick="focusAnalysisParcel('${escapeHtml(land.id)}')" style="background: #0f172a; color: white; border: none; border-radius: 6px; padding: 4px 8px; font-size: 0.7rem; font-weight: 700; cursor: pointer;">
            Focus Map
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function downloadAnalysisCsv() {
  const revsByLand = {};
  analysisRecords.forEach(r => {
    if (!r.land_id) return;
    revsByLand[r.land_id] = (revsByLand[r.land_id] || 0) + (Array.isArray(r.reviews) ? r.reviews.length : 0);
  });

  const csvEsc = (v) => {
    const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
    return (s.includes(',') || s.includes('"')) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const headers = ['Land ID', 'Parcel Name', 'County', 'Farmer', 'Variety', 'Area (Ha)', 'Status', 'Total Scans', 'Reviews Logged', 'Latitude', 'Longitude'];
  const rows = analysisLands.map(l => [
    l.id, l.land_name, l.county || '', l.farmer_name || l.farmer_id || '',
    l.coffee_variety || '', l.area_size ?? '', l.status || 'Healthy',
    l.total_scans || 0, revsByLand[l.id] || 0, l.latitude ?? '', l.longitude ?? ''
  ].map(csvEsc).join(','));

  const blob = new Blob([[headers.map(csvEsc).join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cofai-analysis-risk-matrix-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
window.downloadAnalysisCsv = downloadAnalysisCsv;

// ============================================================
// INTERACTIVE FREE ANALYSIS MAP & DISEASE HEATMAP (LEAFLET)
// ============================================================
function getAnaParcelStyle(status) {
  if (status === 'Coffee Leaf Rust') {
    return { hex: '#ea580c', border: '#9a3412', glyph: 'R', badgeBg: '#ffedd5', badgeText: '#9a3412', weight: 0.85 };
  }
  if (status === 'Spider Mites') {
    return { hex: '#e11d48', border: '#9f1239', glyph: 'M', badgeBg: '#ffe4e6', badgeText: '#9f1239', weight: 0.95 };
  }
  if (status === 'Under Surveillance') {
    return { hex: '#0284c7', border: '#075985', glyph: 'S', badgeBg: '#e0f2fe', badgeText: '#075985', weight: 0.45 };
  }
  return { hex: '#059669', border: '#065f46', glyph: 'H', badgeBg: '#dcfce7', badgeText: '#065f46', weight: 0.2 };
}

async function ensureAnalysisMapInitialized() {
  if (anaMap) return anaMap;
  if (anaMapInitPromise) return anaMapInitPromise;

  const container = document.getElementById('analysisFreeMap');
  if (!container || !window.L) return null;

  anaMapInitPromise = (async () => {
    try {
      anaMap = window.L.map(container, {
        center: [-0.78, 36.45],
        zoom: 8,
        scrollWheelZoom: true
      });

      changeAnalysisMapTileLayer();
      anaGeofenceLayer = window.L.layerGroup().addTo(anaMap);
      anaThermalFallbackLayer = window.L.layerGroup().addTo(anaMap);
      anaMarkersLayer = window.L.layerGroup().addTo(anaMap);

      fitAnalysisMapBounds();
      return anaMap;
    } catch (err) {
      console.error('Analysis Leaflet Map init failed:', err);
      return null;
    } finally {
      anaMapInitPromise = null;
    }
  })();

  return anaMapInitPromise;
}

function changeAnalysisMapTileLayer() {
  if (!anaMap || !window.L) return;
  const val = document.getElementById('anaMapTypeSelect')?.value || 'streets';
  const cfg = ANA_FREE_TILE_SOURCES[val] || ANA_FREE_TILE_SOURCES.streets;

  if (anaBaseLayer) {
    try { anaMap.removeLayer(anaBaseLayer); } catch (e) {}
  }

  anaBaseLayer = window.L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom
  }).addTo(anaMap);
}

function getFilteredAnalysisParcels() {
  const filterVal = document.getElementById('anaMapDiseaseFilter')?.value || 'All';
  return analysisLands.filter(land => {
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

function buildAnalysisHeatmapPoints(filteredLands) {
  const allowedIds = new Set(filteredLands.map(l => l.id));
  const filterVal = document.getElementById('anaMapDiseaseFilter')?.value || 'All';
  const points = [];

  filteredLands.forEach(land => {
    const cfg = getAnaParcelStyle(land.status);
    const areaFactor = Math.max(0.6, Math.min(1.3, Number(land.area_size || 2) / 3));
    const intensity = Math.min(1.0, cfg.weight * areaFactor);
    points.push([Number(land.latitude), Number(land.longitude), intensity]);
  });

  analysisScanPoints.forEach(pt => {
    if (!Number.isFinite(pt.latitude) || !Number.isFinite(pt.longitude)) return;
    if (pt.land_id && allowedIds.size > 0 && filterVal !== 'All' && !allowedIds.has(pt.land_id)) return;
    if (filterVal === 'Outbreaks' && !pt.isInfected) return;
    if (filterVal === 'Coffee Leaf Rust' && pt.disease !== 'Coffee Leaf Rust') return;
    if (filterVal === 'Spider Mites' && pt.disease !== 'Spider Mites') return;
    if (filterVal === 'Healthy' && pt.disease !== 'Healthy') return;

    const baseW = pt.isInfected ? 0.85 : 0.2;
    const conf = Math.max(0.5, Number(pt.confidence || 85) / 100);
    points.push([pt.latitude, pt.longitude, Math.min(1.0, baseW * conf)]);
  });

  return points;
}

function clearAnalysisMapOverlays() {
  if (anaGeofenceLayer) anaGeofenceLayer.clearLayers();
  if (anaMarkersLayer) anaMarkersLayer.clearLayers();
  if (anaThermalFallbackLayer) anaThermalFallbackLayer.clearLayers();
  anaParcelMarkersById = {};
  if (anaHeatLayer && anaMap) {
    try { anaMap.removeLayer(anaHeatLayer); } catch (e) {}
    anaHeatLayer = null;
  }
}

async function syncAnalysisMapOverlays() {
  if (!anaMap || !window.L) return;
  clearAnalysisMapOverlays();

  const showHeatmap = Boolean(document.getElementById('anaToggleHeatmap')?.checked);
  const showGeofences = Boolean(document.getElementById('anaToggleGeofences')?.checked);
  const showMarkers = Boolean(document.getElementById('anaToggleMarkers')?.checked);

  const filteredLands = getFilteredAnalysisParcels();
  const radiusKm = Number(analysisAlertSettings?.alertRadiusKm || 10);
  const engineLabel = document.getElementById('anaMapEngineLabel');

  if (showHeatmap) {
    const heatPoints = buildAnalysisHeatmapPoints(filteredLands);
    if (typeof window.L.heatLayer === 'function' && heatPoints.length > 0) {
      anaHeatLayer = window.L.heatLayer(heatPoints, {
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
      }).addTo(anaMap);

      if (engineLabel) {
        engineLabel.textContent = `Free OpenStreetMap heatmap active (${heatPoints.length} weighted parcel & scan signals) across ${filteredLands.length} parcels`;
      }
    } else {
      renderAnalysisThermalFallback(filteredLands);
      if (engineLabel) engineLabel.textContent = `Thermal outbreak plumes active across ${filteredLands.length} parcels`;
    }
  } else if (engineLabel) {
    engineLabel.textContent = `Showing ${filteredLands.length} coffee parcels on spatial surveillance map`;
  }

  if (showGeofences) {
    filteredLands.forEach(land => {
      if (land.status !== 'Coffee Leaf Rust' && land.status !== 'Spider Mites') return;
      const cfg = getAnaParcelStyle(land.status);
      const center = [Number(land.latitude), Number(land.longitude)];

      window.L.circle(center, {
        radius: 2000, color: cfg.hex, opacity: 0.8, weight: 1.8,
        fillColor: cfg.hex, fillOpacity: 0.12, interactive: false
      }).addTo(anaGeofenceLayer);

      window.L.circle(center, {
        radius: radiusKm * 1000, color: cfg.hex, opacity: 0.42, weight: 1.2,
        dashArray: '5, 5', fillColor: cfg.hex, fillOpacity: 0.04, interactive: false
      }).addTo(anaGeofenceLayer);
    });
  }

  if (showMarkers) {
    filteredLands.forEach(land => {
      const cfg = getAnaParcelStyle(land.status);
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
      marker.bindPopup(buildAnalysisParcelPopupHtml(land), { maxWidth: 280 });
      marker.addTo(anaMarkersLayer);
      anaParcelMarkersById[land.id] = marker;
    });
  }
}

function renderAnalysisThermalFallback(lands) {
  if (!anaThermalFallbackLayer || !window.L) return;
  lands.forEach(land => {
    const cfg = getAnaParcelStyle(land.status);
    const center = [Number(land.latitude), Number(land.longitude)];
    const isInfected = land.status === 'Coffee Leaf Rust' || land.status === 'Spider Mites';
    const baseRadius = isInfected ? 3400 : 1300;

    window.L.circle(center, {
      radius: baseRadius * 1.8, stroke: false,
      fillColor: isInfected ? '#f59e0b' : '#10b981',
      fillOpacity: isInfected ? 0.18 : 0.09, interactive: false
    }).addTo(anaThermalFallbackLayer);

    window.L.circle(center, {
      radius: baseRadius, stroke: false,
      fillColor: cfg.hex,
      fillOpacity: isInfected ? 0.34 : 0.14, interactive: false
    }).addTo(anaThermalFallbackLayer);
  });
}

function buildAnalysisParcelPopupHtml(land) {
  const cfg = getAnaParcelStyle(land.status);
  return `
    <div style="font-family: Inter, system-ui, sans-serif; min-width: 225px; padding: 2px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 5px;">
        <span style="font-family: monospace; font-size: 11px; color: #64748b; font-weight: 700;">${escapeHtml(land.id)}</span>
        <span style="background: ${cfg.badgeBg}; color: ${cfg.badgeText}; padding: 2px 7px; border-radius: 5px; font-size: 11px; font-weight: 700;">${escapeHtml(land.status || 'Healthy')}</span>
      </div>
      <h4 style="margin: 0 0 3px; font-size: 14px; font-weight: 800; color: #0f172a;">${escapeHtml(land.land_name)}</h4>
      <p style="margin: 0 0 6px; font-size: 12px; color: #475569;">${escapeHtml(land.county || 'Kiambu County')} · ${escapeHtml(land.coffee_variety || 'SL28')}</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; font-size: 11px; color: #334155; margin-bottom: 8px; line-height: 1.5;">
        <div>Area: <strong>${Number(land.area_size || 0)} Ha</strong> · Scans: <strong>${Number(land.total_scans || 0)}</strong></div>
        <div>GPS: <span style="font-family: monospace;">${Number(land.latitude).toFixed(4)}, ${Number(land.longitude).toFixed(4)}</span></div>
      </div>
      <a href="/lands.html?tab=map&focusLand=${encodeURIComponent(land.id)}" style="display: block; text-align: center; background: #059669; color: white; text-decoration: none; border-radius: 6px; padding: 6px 8px; font-size: 11px; font-weight: 700;">
        Open in Surveillance Map
      </a>
    </div>
  `;
}

function fitAnalysisMapBounds() {
  if (!anaMap || !window.L) return;
  const parcels = getFilteredAnalysisParcels();
  if (parcels.length === 0) return;
  const bounds = window.L.latLngBounds(parcels.map(l => [Number(l.latitude), Number(l.longitude)]));
  anaMap.fitBounds(bounds, { padding: [45, 45] });
}

function focusAnalysisCounty(countyName) {
  if (!anaMap || !window.L) return;
  const countyParcels = analysisLands.filter(l => l.county === countyName && Number.isFinite(Number(l.latitude)));
  if (countyParcels.length > 0) {
    const bounds = window.L.latLngBounds(countyParcels.map(l => [Number(l.latitude), Number(l.longitude)]));
    anaMap.fitBounds(bounds, { padding: [55, 55], maxZoom: 13 });
    return;
  }
  const defaults = {
    'Kiambu County': [-1.166, 36.838],
    'Nyeri County': [-0.416, 36.951],
    'Kericho County': [-0.372, 35.291]
  };
  const target = defaults[countyName];
  if (target) {
    anaMap.setView(target, 12);
  }
}

function focusAnalysisParcel(landId) {
  const land = analysisLands.find(l => l.id === landId);
  if (!land || !anaMap) return;
  document.getElementById('analysisMapSection')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  anaMap.setView([Number(land.latitude), Number(land.longitude)], 14);
  const matched = anaParcelMarkersById[landId];
  if (matched) {
    matched.openPopup();
  }
}

window.syncAnalysisMapOverlays = syncAnalysisMapOverlays;
window.changeAnalysisMapTileLayer = changeAnalysisMapTileLayer;
window.fitAnalysisMapBounds = fitAnalysisMapBounds;
window.focusAnalysisCounty = focusAnalysisCounty;
window.focusAnalysisParcel = focusAnalysisParcel;

// ============================================================
// EARLY WARNING & SIMULATION SECTION
// ============================================================
function renderEarlyWarningSection(ewData) {
  if (!ewData) return;

  const elInterception = document.getElementById('ewStatInterception');
  if (elInterception) elInterception.innerText = `${ewData.earlyWarningInterceptionRate || 78.4}%`;
  const elExcision = document.getElementById('ewStatExcision');
  if (elExcision) elExcision.innerText = `${ewData.moderateExcisionContainment || 87.2}%`;
  const elWater = document.getElementById('ewStatWater');
  if (elWater) elWater.innerText = `${ewData.waterJetNonChemicalSuccess || 84.0}%`;
  const elRisk = document.getElementById('ewStatRisk');
  if (elRisk) elRisk.innerText = 'Moderate';
  const elRiskSub = document.getElementById('ewStatRiskSub');
  if (elRiskSub) elRiskSub.innerText = ewData.avgRiskIndex || '74% RH · 5.2h Wetness';

  const ctx5 = document.getElementById('chartEarlyWarningCorrelation');
  if (ctx5 && ewData.environmentalCorrelation) {
    if (chartInstance5) chartInstance5.destroy();
    const corr = ewData.environmentalCorrelation;
    chartInstance5 = new Chart(ctx5, {
      type: 'line',
      data: {
        labels: corr.map(c => c.humidityBracket),
        datasets: [
          {
            label: 'Early Fleck Detection % (Stage 0)',
            data: corr.map(c => c.earlyFleckRate),
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245, 158, 11, 0.15)',
            fill: true,
            tension: 0.35,
            yAxisID: 'y'
          },
          {
            label: '14-Day Severe Outbreak Risk %',
            data: corr.map(c => c.severeOutbreakRisk),
            borderColor: '#e11d48',
            backgroundColor: 'rgba(225, 29, 72, 0.1)',
            fill: true,
            tension: 0.35,
            yAxisID: 'y'
          },
          {
            label: 'Leaf Wetness Duration (Hours)',
            data: corr.map(c => c.leafWetnessHours),
            borderColor: '#0284c7',
            borderDash: [5, 5],
            pointRadius: 4,
            fill: false,
            tension: 0.2,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { type: 'linear', display: true, position: 'left', min: 0, max: 100, title: { display: true, text: 'Percentage (%)', font: { size: 10 } } },
          y1: { type: 'linear', display: true, position: 'right', min: 0, max: 14, grid: { drawOnChartArea: false }, title: { display: true, text: 'Wetness (Hours)', font: { size: 10 } } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { font: { size: 11 } } },
          tooltip: {
            callbacks: {
              afterLabel: function(ctx) {
                const item = corr[ctx.dataIndex];
                return `Dominant: ${item.dominantPathogen}`;
              }
            }
          }
        }
      }
    });
  }

  const ctx6 = document.getElementById('chartExcisionStages');
  if (ctx6 && ewData.excisionStagesSummary) {
    if (chartInstance6) chartInstance6.destroy();
    const stages = ewData.excisionStagesSummary;
    chartInstance6 = new Chart(ctx6, {
      type: 'doughnut',
      data: {
        labels: stages.map(s => `${s.name} (${s.coverage})`),
        datasets: [{
          data: stages.map(s => s.count),
          backgroundColor: stages.map(s => s.color),
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
      }
    });
  }

  const ctx7 = document.getElementById('chartInterventionEfficacy');
  if (ctx7 && ewData.interventionEfficacy) {
    if (chartInstance7) chartInstance7.destroy();
    const eff = ewData.interventionEfficacy;
    chartInstance7 = new Chart(ctx7, {
      type: 'bar',
      data: {
        labels: eff.map(e => e.intervention),
        datasets: [
          { label: 'Field Containment Rate (%)', data: eff.map(e => e.containmentRate), backgroundColor: '#10b981' },
          { label: 'Yield Protection (%)', data: eff.map(e => e.yieldProtectionPct), backgroundColor: '#0284c7' }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: { x: { min: 60, max: 100 } },
        plugins: { legend: { position: 'bottom', labels: { font: { size: 10 } } } }
      }
    });
  }
}

async function runSimulation() {
  const disease = document.getElementById('simDiseaseSelect')?.value || 'Coffee Leaf Rust';
  const infectionPct = parseFloat(document.getElementById('simInfectionSlider')?.value) || 25;
  const humidity = parseFloat(document.getElementById('simHumiditySlider')?.value) || 78;
  const wetnessHours = parseFloat(document.getElementById('simWetnessSlider')?.value) || 6;

  const lblInf = document.getElementById('lblSimInfection');
  if (lblInf) {
    let cat = 'Mild';
    if (infectionPct > 40) cat = 'Severe / Outbreak';
    else if (infectionPct >= 15) cat = 'Moderate';
    lblInf.innerText = `${infectionPct}% (${cat})`;
    lblInf.style.color = infectionPct > 40 ? '#e11d48' : (infectionPct >= 15 ? '#ea580c' : '#10b981');
  }

  const lblHum = document.getElementById('lblSimHumidity');
  if (lblHum) {
    let cat = 'Optimal';
    if (humidity > 80) cat = 'Saturated Rain Risk';
    else if (humidity < 50) cat = 'Dry Drought (Mite Risk)';
    lblHum.innerText = `${humidity}% (${cat})`;
  }

  const lblWet = document.getElementById('lblSimWetness');
  if (lblWet) lblWet.innerText = `${wetnessHours.toFixed(1)} Hours`;

  try {
    const res = await fetch('/api/early-warning/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ disease, infectionPct, humidity, leafWetnessHours: wetnessHours })
    });
    const data = await res.json();
    if (data.success && data.simulation) {
      const sim = data.simulation;
      const riskBadge = document.getElementById('simRiskBadge');
      if (riskBadge) {
        riskBadge.innerText = `Risk Level: ${sim.riskLevel} (${sim.riskScore}/100)`;
        if (sim.riskLevel === 'Critical') {
          riskBadge.style.background = '#ffe4e6'; riskBadge.style.color = '#be123c';
        } else if (sim.riskLevel === 'High') {
          riskBadge.style.background = '#ffedd5'; riskBadge.style.color = '#c2410c';
        } else if (sim.riskLevel === 'Moderate') {
          riskBadge.style.background = '#fef3c7'; riskBadge.style.color = '#b45309';
        } else {
          riskBadge.style.background = '#ecfdf5'; riskBadge.style.color = '#047857';
        }
      }

      const stageTitle = document.getElementById('simStageTitle');
      if (stageTitle) stageTitle.innerText = sim.stage;
      const yieldSaved = document.getElementById('simYieldSaved');
      if (yieldSaved) yieldSaved.innerText = `${sim.projectedYieldSavedKgPerHa} (~${sim.projectedFinancialSavingsUsd})`;
      const excisionText = document.getElementById('simExcisionText');
      if (excisionText) excisionText.innerText = `${sim.excisionDirective} Tool: ${sim.tools}. Disposal: ${sim.disposal}`;
      const waterText = document.getElementById('simWaterText');
      if (waterText) waterText.innerText = sim.waterProtocol;
      const internetText = document.getElementById('simInternetText');
      if (internetText) internetText.innerText = sim.internetStandard;
    }
  } catch (err) {
    console.warn('Simulation fallback:', err);
  }
}
window.runSimulation = runSimulation;

async function loadAnalysisBenchmarkSpecimens() {
  const slots = [
    { id: 'anaImgMinorRust', disease: 'rust' },
    { id: 'anaImgMajorRust', disease: 'rust' },
    { id: 'anaImgMite', disease: 'mite' }
  ];
  await Promise.all(slots.map(async (slot) => {
    const imgEl = document.getElementById(slot.id);
    if (!imgEl) return;
    try {
      const res = await fetch(`/api/sample/${slot.disease}?t=${Date.now()}_${Math.random()}`);
      const data = await res.json();
      if (data.success && data.url) {
        imgEl.src = data.url;
      }
    } catch (e) {
      console.warn('Analysis benchmark specimen load warning:', e);
    }
  }));
}

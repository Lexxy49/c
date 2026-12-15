let userLands = [];
let allAlerts = [];
let currentAlertSettings = {
  minInfectedLeaves: 5,
  minScanAreaHa: 0.5,
  alertRadiusKm: 10.0,
  maxAlertsPerTrigger: 25,
  rollingWindowDays: 7
};

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

document.addEventListener('DOMContentLoaded', () => {
  loadRoleScopedDashboard();
  if (window.lucide) {
    window.lucide.createIcons();
  }
});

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

async function loadRoleScopedDashboard() {
  const isFarmerView = Boolean(document.getElementById('viewFarmer'));
  const isOfficerView = Boolean(document.getElementById('viewOfficer'));
  const isAdminView = Boolean(document.getElementById('viewAdmin'));

  try {
    if (isAdminView) {
      const stats = await safeFetchJson('/api/stats');
      if (stats && stats.success && stats.admin) {
        renderAdminDashboard(stats.admin);
      }
      return;
    }

    const requests = [
      safeFetchJson('/api/stats').catch(() => ({ success: false })),
      safeFetchJson('/api/lands').catch(() => ({ success: false, lands: [] })),
      safeFetchJson('/api/alerts').catch(() => ({ success: false, alerts: [] }))
    ];

    if (isOfficerView) {
      requests.push(safeFetchJson('/api/alerts/settings').catch(() => ({ success: false })));
    }

    const [stats, landsData, alertsData, alertSettingsData] = await Promise.all(requests);
    userLands = landsData?.lands || [];
    allAlerts = alertsData?.alerts || [];

    if (isFarmerView) {
      const landFilter = document.getElementById('farmerLandFilter');
      if (landFilter) {
        if (userLands.length > 0) {
          landFilter.innerHTML = `
            <option value="all">All Managed Land Parcels (${userLands.length} Lands)</option>
            ${userLands.map(l => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.land_name)} (${escapeHtml(l.county)} • ${Number(l.area_size || 0)} Ha)</option>`).join('')}
          `;
        } else {
          landFilter.innerHTML = '<option value="all">No land parcels registered yet</option>';
        }
        updateFarmerLandSummary('all');
      }

      if (stats && stats.success && stats.farmer) {
        renderFarmerDashboard(stats.farmer);
      } else {
        renderFarmerDashboard({
          totalScans: 0,
          rustCount: 0,
          healthyCount: 0,
          mitesCount: 0,
          recentLogs: []
        });
      }
      renderFarmerAlerts(allAlerts);
    }

    if (isOfficerView) {
      if (stats && stats.success && stats.officer) {
        renderOfficerDashboard(stats.officer, userLands);
        if (stats.officer.alertSettings) {
          applyAlertSettingsToUI(stats.officer.alertSettings);
        }
      }
      if (alertSettingsData && alertSettingsData.success && alertSettingsData.settings) {
        applyAlertSettingsToUI(alertSettingsData.settings);
      }
    }
  } catch (err) {
    console.error('Error loading dashboard statistics:', err);
  }
}

async function onFarmerLandFilterChange() {
  const landFilter = document.getElementById('farmerLandFilter');
  if (!landFilter) return;
  const selectedId = landFilter.value;
  updateFarmerLandSummary(selectedId);

  if (selectedId === 'all') {
    try {
      const stats = await safeFetchJson('/api/stats');
      if (stats && stats.success) renderFarmerDashboard(stats.farmer);
    } catch (e) {
      console.warn('Error reloading all stats:', e);
    }
  } else {
    try {
      const data = await safeFetchJson(`/api/reports/land/${encodeURIComponent(selectedId)}`);
      if (data && data.success) {
        const l = data.land;
        const scans = data.scans_history || [];
        const rustCount = scans.filter(s => (s.diseaseClass || s.disease_detected || '').toLowerCase().includes('rust')).length;
        const healthyCount = scans.filter(s => (s.diseaseClass || s.disease_detected || '').toLowerCase().includes('healthy')).length;
        const mitesCount = scans.filter(s => (s.diseaseClass || s.disease_detected || '').toLowerCase().includes('mite')).length;

        renderFarmerDashboard({
          totalScans: data.total_scans || scans.length,
          rustCount,
          healthyCount,
          mitesCount,
          recentLogs: scans.map(s => ({
            id: s.id || s.scan_id,
            land_id: l.id,
            land_name: l.land_name,
            diseaseClass: s.diseaseClass || s.disease_detected || 'Healthy',
            confidenceScore: s.confidenceScore || s.confidence_score || 96.0,
            latitude: l.latitude,
            longitude: l.longitude,
            timestamp: s.timestamp || s.scan_date,
            treatment: s.treatment || { recommendedTreatment: ['Regular field inspection'] }
          }))
        });
      }
    } catch (e) {
      console.warn('Error loading land report:', e);
    }
  }
}

function updateFarmerLandSummary(selectedId) {
  const badge = document.getElementById('farmerLandSummaryBadge');
  if (!badge) return;

  if (selectedId === 'all') {
    const totalArea = userLands.reduce((acc, l) => acc + (Number(l.area_size) || 0), 0);
    badge.textContent = `Tracking ${userLands.length} parcels • Total Area: ${totalArea.toFixed(1)} Ha`;
  } else {
    const l = userLands.find(item => item.id === selectedId);
    if (l) {
      badge.textContent = `Parcel ${l.id} • ${Number(l.area_size || 0)} Ha • GPS: ${Number(l.latitude).toFixed(4)}, ${Number(l.longitude).toFixed(4)}`;
    }
  }
}

function renderFarmerAlerts(alerts) {
  const section = document.getElementById('farmerAlertsSection');
  const list = document.getElementById('farmerAlertsList');
  if (!section || !list) return;

  const unread = alerts.filter(a => a.status === 'unread');
  if (unread.length > 0) {
    section.style.display = 'block';
    list.innerHTML = unread.slice(0, 3).map(a => `
      <div style="background: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 0.6rem 0.75rem; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <span style="font-weight: 700; color: #92400e;">${escapeHtml(a.disease_detected)} Alert</span>
          <span style="color: #5c6660;">· ${Number(a.distance_km || 0)} km from ${escapeHtml(a.target_land_name)}</span>
          <p style="font-size: 0.75rem; color: #374151; margin-top: 2px;">${escapeHtml(a.message)}</p>
        </div>
        <a href="/upload.html?landId=${encodeURIComponent(a.target_land_id)}" class="btn-primary" style="padding: 2px 8px; font-size: 0.7rem; text-decoration: none;">
          Scan
        </a>
      </div>
    `).join('');
  } else {
    section.style.display = 'none';
  }
}

function renderFarmerDashboard(farmer) {
  if (!farmer) return;

  const elTotal = document.getElementById('farmerTotalScans');
  const elRust = document.getElementById('farmerRustCount');
  const elHealthy = document.getElementById('farmerHealthyCount');
  const elMites = document.getElementById('farmerMitesCount');

  if (elTotal) elTotal.textContent = `${farmer.totalScans || 0} Scans`;
  if (elRust) elRust.textContent = `${farmer.rustCount || 0} Detected`;
  if (elHealthy) elHealthy.textContent = `${farmer.healthyCount || 0} Clean`;
  if (elMites) elMites.textContent = `${farmer.mitesCount || 0} Detected`;

  const total = Math.max(farmer.totalScans || 1, 1);
  const barTotal = document.getElementById('farmerTotalBar');
  const barRust = document.getElementById('farmerRustBar');
  const barHealthy = document.getElementById('farmerHealthyBar');
  const barMites = document.getElementById('farmerMitesBar');

  if (barTotal) barTotal.style.width = '100%';
  if (barRust) barRust.style.width = `${Math.round(((farmer.rustCount || 0) / total) * 100)}%`;
  if (barHealthy) barHealthy.style.width = `${Math.round(((farmer.healthyCount || 0) / total) * 100)}%`;
  if (barMites) barMites.style.width = `${Math.round(((farmer.mitesCount || 0) / total) * 100)}%`;

  const table = document.getElementById('tableFarmerLogs');
  if (table && farmer.recentLogs) {
    if (farmer.recentLogs.length === 0) {
      table.innerHTML = `<tr><td colspan="7" class="table-empty-cell" style="text-align: center; padding: 2rem; color: #94a3b8;">No scan records found for this land scope. Run a scan to see records.</td></tr>`;
      return;
    }

    table.innerHTML = farmer.recentLogs.map(log => {
      let badgeStyle = 'background: #dcfce7; color: #15803d;';
      const d = log.diseaseClass || log.disease_detected || 'Healthy';
      if (d === 'Coffee Leaf Rust') badgeStyle = 'background: #ffedd5; color: #c2410c;';
      if (d === 'Spider Mites') badgeStyle = 'background: #fee2e2; color: #b91c1c;';

      const landDisplay = log.land_name || log.land_id || 'Registered Parcel';
      const gpsDisplay = (log.latitude != null && log.longitude != null)
        ? `${Number(log.latitude).toFixed(3)}, ${Number(log.longitude).toFixed(3)}`
        : '-';

      const treatments = (log.treatment?.recommendedTreatment || ['Routine foliar scout']).slice(0, 1).join('');

      return `
        <tr>
          <td style="font-weight: 700; font-family: monospace; font-size: 0.75rem;">${escapeHtml(log.id || log.scan_id)}</td>
          <td><strong style="color: #0f172a; font-size: 0.8rem;">${escapeHtml(landDisplay)}</strong></td>
          <td><span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 0.75rem; ${badgeStyle}">${escapeHtml(d)}</span></td>
          <td style="font-weight: 700; color: #10b981;">${Number(log.confidenceScore || log.confidence_score || 96.5)}%</td>
          <td style="font-family: monospace; font-size: 0.72rem; color: #64748b;">${escapeHtml(gpsDisplay)}</td>
          <td style="font-size: 0.75rem; color: #64748b;">${escapeHtml(log.timestamp || log.scan_date)}</td>
          <td style="font-size: 0.75rem; color: #334155; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(treatments)}</td>
        </tr>
      `;
    }).join('');
  }
}

function renderOfficerDashboard(officer, lands) {
  if (!officer) return;

  const elSubmissions = document.getElementById('officerSubmissionsCount');
  const elOutbreaks = document.getElementById('officerOutbreaksCount');
  const elAdvisories = document.getElementById('officerAdvisoriesCount');
  const elCounties = document.getElementById('officerCountiesCount');

  if (elSubmissions) elSubmissions.textContent = `${officer.totalSubmissions || 0} Uploads`;
  if (elOutbreaks) elOutbreaks.textContent = `${officer.outbreaksFlagged || 0} Flagged`;
  if (elAdvisories) elAdvisories.textContent = `${allAlerts.length} Sent`;
  if (elCounties) elCounties.textContent = `${lands.length} Lands`;

  const barSub = document.getElementById('officerSubmissionsBar');
  const barOut = document.getElementById('officerOutbreaksBar');
  const barAdv = document.getElementById('officerAdvisoriesBar');
  const barCnt = document.getElementById('officerCountiesBar');

  if (barSub) barSub.style.width = '100%';
  if (barOut) barOut.style.width = `${Math.min(100, (officer.outbreaksFlagged || 0) * 20)}%`;
  if (barAdv) barAdv.style.width = `${Math.min(100, allAlerts.length * 15)}%`;
  if (barCnt) barCnt.style.width = '100%';

  const table = document.getElementById('tableOfficerLogs');
  if (table && officer.regionalSubmissions) {
    table.innerHTML = officer.regionalSubmissions.map(sub => {
      let badgeStyle = 'background: #dcfce7; color: #15803d;';
      const diag = sub.diagnosis || 'Healthy';
      if (diag === 'Coffee Leaf Rust') badgeStyle = 'background: #ffedd5; color: #c2410c;';
      if (diag === 'Spider Mites') badgeStyle = 'background: #fee2e2; color: #b91c1c;';

      const gps = (sub.latitude != null && sub.longitude != null)
        ? `${Number(sub.latitude).toFixed(3)}, ${Number(sub.longitude).toFixed(3)}`
        : '-';

      return `
        <tr>
          <td style="font-weight: 700; font-family: monospace; font-size: 0.75rem;">${escapeHtml(sub.id)}</td>
          <td style="font-weight: 600; color: #0f172a;">${escapeHtml(sub.farmer)}</td>
          <td style="font-size: 0.8rem; font-weight: 600; color: #334155;">${escapeHtml(sub.land_name || 'Parcel')}</td>
          <td>${escapeHtml(sub.county)}</td>
          <td><span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 0.75rem; ${badgeStyle}">${escapeHtml(diag)}</span></td>
          <td style="font-weight: 700; color: #10b981;">${Number(sub.confidence || 0)}%</td>
          <td style="font-family: monospace; font-size: 0.72rem; color: #64748b;">${escapeHtml(gps)}</td>
          <td><span style="font-size: 0.7rem; font-weight: 700; color: #2563eb; background: #eff6ff; padding: 2px 6px; border-radius: 4px;">${escapeHtml(sub.status)}</span></td>
        </tr>
      `;
    }).join('');
  }
}

function renderAdminDashboard(admin) {
  if (!admin) return;

  const elDataset = document.getElementById('adminDatasetCount');
  const elAccuracy = document.getElementById('adminAccuracyVal');
  const elInvalid = document.getElementById('adminInvalidCount');
  const elUsers = document.getElementById('adminActiveUsers');

  if (elDataset) elDataset.textContent = `${(admin.totalDatasetSize || 2480).toLocaleString()} Samples`;
  if (elAccuracy) elAccuracy.textContent = `${admin.modelAccuracy || 96.8}%`;
  if (elInvalid) elInvalid.textContent = `${admin.totalLands || 0} Lands`;
  if (elUsers) elUsers.textContent = `${admin.totalScans || 0} Scans`;

  const barData = document.getElementById('adminDatasetBar');
  const barAcc = document.getElementById('adminAccuracyBar');
  const barInv = document.getElementById('adminInvalidBar');
  const barUsr = document.getElementById('adminActiveUsersBar');

  if (barData) barData.style.width = '100%';
  if (barAcc) barAcc.style.width = `${admin.modelAccuracy || 96.8}%`;
  if (barInv) barInv.style.width = '100%';
  if (barUsr) barUsr.style.width = '85%';

  const table = document.getElementById('tableAdminOverview');
  if (table && admin.classBreakdown) {
    table.innerHTML = admin.classBreakdown.map(item => `
      <tr>
        <td style="font-weight: 700; color: #0f172a;">${escapeHtml(item.className)}</td>
        <td>${Number(item.datasetSamples || 0).toLocaleString()}</td>
        <td>${Number(item.scans || 0)}</td>
        <td style="font-weight: 700; color: #10b981;">${Number(item.accuracy || 0)}%</td>
        <td style="font-weight: 700; color: #0284c7;">${Number(item.precision || 0)}%</td>
        <td><span style="font-size: 0.7rem; font-weight: 700; color: #15803d; background: #dcfce7; padding: 2px 6px; border-radius: 4px;">Trained</span></td>
      </tr>
    `).join('');
  }
}

function applyAlertSettingsToUI(settings) {
  if (!settings) return;
  currentAlertSettings = { ...currentAlertSettings, ...settings };

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null) el.value = val;
  };
  setVal('inputMinInfectedLeaves', currentAlertSettings.minInfectedLeaves);
  setVal('inputMaxAlertsPerTrigger', currentAlertSettings.maxAlertsPerTrigger);
  setVal('inputMinScanAreaHa', currentAlertSettings.minScanAreaHa);
  setVal('inputAlertRadiusKm', currentAlertSettings.alertRadiusKm);
  setVal('inputRollingWindowDays', currentAlertSettings.rollingWindowDays);

  const badge = document.getElementById('officerAlertLimitBadge');
  if (badge) {
    badge.textContent = `Active: ${currentAlertSettings.minInfectedLeaves} Leaves • ${currentAlertSettings.minScanAreaHa} Ha • ${currentAlertSettings.alertRadiusKm} km • Max ${currentAlertSettings.maxAlertsPerTrigger} Alerts`;
  }

  const envDesc = document.getElementById('dashboardEnvAlertDesc');
  if (envDesc) {
    envDesc.textContent = `High relative humidity (>85%) detected in Kiambu and Nyeri coffee zones. Proximity alerts enabled within ${currentAlertSettings.alertRadiusKm} km radius after ${currentAlertSettings.minInfectedLeaves} infected leaf scans across ≥${currentAlertSettings.minScanAreaHa} Ha (limit: ${currentAlertSettings.maxAlertsPerTrigger} alerts).`;
  }
}

function adjustOfficerLimit(fieldId, delta, decimals, minVal, maxVal) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  const cur = parseFloat(el.value);
  const base = Number.isFinite(cur) ? cur : minVal;
  const next = Math.min(maxVal, Math.max(minVal, base + delta));
  el.value = decimals > 0 ? next.toFixed(decimals) : String(Math.round(next));
}

function applyOfficerAlertPreset(preset) {
  if (preset === 'immediate') {
    applyAlertSettingsToUI({
      minInfectedLeaves: 1,
      maxAlertsPerTrigger: 25,
      minScanAreaHa: 0.1,
      alertRadiusKm: 10.0,
      rollingWindowDays: 7
    });
  } else if (preset === 'epidemic') {
    applyAlertSettingsToUI({
      minInfectedLeaves: 12,
      maxAlertsPerTrigger: 50,
      minScanAreaHa: 1.0,
      alertRadiusKm: 15.0,
      rollingWindowDays: 7
    });
  } else {
    applyAlertSettingsToUI({
      minInfectedLeaves: 5,
      maxAlertsPerTrigger: 25,
      minScanAreaHa: 0.5,
      alertRadiusKm: 10.0,
      rollingWindowDays: 7
    });
  }
  saveOfficerAlertSettings();
}

async function saveOfficerAlertSettings() {
  const feedback = document.getElementById('officerAlertFeedback');
  const readNum = (id, fallback) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fallback;
  };

  const payload = {
    minInfectedLeaves: Math.round(readNum('inputMinInfectedLeaves', 5)),
    maxAlertsPerTrigger: Math.round(readNum('inputMaxAlertsPerTrigger', 25)),
    minScanAreaHa: readNum('inputMinScanAreaHa', 0.5),
    alertRadiusKm: readNum('inputAlertRadiusKm', 10.0),
    rollingWindowDays: Math.round(readNum('inputRollingWindowDays', 7))
  };

  try {
    const data = await safeFetchJson('/api/alerts/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify(payload)
    });
    if (data && data.success && data.settings) {
      applyAlertSettingsToUI(data.settings);
      if (feedback) {
        feedback.textContent = 'Alert limits saved';
        feedback.style.color = '#15803d';
        feedback.style.display = 'inline';
        setTimeout(() => { feedback.style.display = 'none'; }, 3500);
      }
    }
  } catch (err) {
    if (feedback) {
      feedback.textContent = `Save failed: ${err.message}`;
      feedback.style.color = '#ef4444';
      feedback.style.display = 'inline';
    }
  }
}

window.onFarmerLandFilterChange = onFarmerLandFilterChange;
window.adjustOfficerLimit = adjustOfficerLimit;
window.applyOfficerAlertPreset = applyOfficerAlertPreset;
window.saveOfficerAlertSettings = saveOfficerAlertSettings;

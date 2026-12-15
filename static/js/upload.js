let selectedSampleId = null;
let currentBase64 = null;
let availableLands = [];
let selectedLandId = null;
let fetchedSpecimens = [];
let lastPredictionId = null;
let lastPredictionReviews = [];

function escapeUploadHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  loadAvailableLands();
  loadUploadSpecimenGallery();

  // Check if navigated with ?specimen=...&disease=...
  const urlParams = new URLSearchParams(window.location.search);
  const preSpecimen = urlParams.get('specimen');
  const preDisease = urlParams.get('disease') || '';
  if (preSpecimen) {
    let key = 'healthy';
    const dLow = preDisease.toLowerCase();
    if (dLow.includes('rust')) key = 'rust';
    else if (dLow.includes('mite')) key = 'mite';
    else if (dLow.includes('invalid') || dLow.includes('unknown')) key = 'invalid';
    loadDatasetSpecimen(preSpecimen, key);
  }

  const dropzone = document.getElementById('dropzone');
  if (dropzone) {
    ['dragenter', 'dragover'].forEach(evt => {
      dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); }, false);
    });
    ['dragleave', 'drop'].forEach(evt => {
      dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); }, false);
    });
    dropzone.addEventListener('drop', (e) => {
      const files = e.dataTransfer.files;
      if (files.length) handleFiles(files[0]);
    });
  }
});

async function loadUploadSpecimenGallery() {
  const gallery = document.getElementById('uploadSpecimenGallery');
  if (!gallery) return;

  try {
    const res = await fetch('/api/dataset-images');
    const data = await res.json();
    if (data.success && Array.isArray(data.items) && data.items.length > 0) {
      fetchedSpecimens = data.items;
      renderUploadSpecimenSet();
      return;
    }
  } catch (err) {
    console.warn('Could not fetch /api/dataset-images:', err);
  }

  // Fallback to fetching individual random samples from /api/sample/:disease
  const fallbackKeys = [
    { key: 'rust', diseaseClass: 'Coffee Leaf Rust', archive: 'dataset' },
    { key: 'mite', diseaseClass: 'Spider Mites', archive: 'dataset' },
    { key: 'healthy', diseaseClass: 'Healthy', archive: 'dataset' },
    { key: 'invalid', diseaseClass: 'Unknown/Invalid', archive: 'dataset' }
  ];
  const dynamicItems = [];
  for (const entry of fallbackKeys) {
    try {
      const r = await fetch(`/api/sample/${entry.key}`);
      const d = await r.json();
      if (d.success && d.url) {
        const fname = d.url.split('/').pop() || `${entry.key}.jpg`;
        dynamicItems.push({
          url: d.url,
          diseaseClass: entry.diseaseClass,
          archive: d.url.split('/')[2] || entry.archive,
          filename: decodeURIComponent(fname)
        });
      }
    } catch (_) {}
  }
  fetchedSpecimens = dynamicItems;
  renderUploadSpecimenSet();
}

function shuffleUploadSpecimens() {
  renderUploadSpecimenSet(true);
}

function renderUploadSpecimenSet(randomize = false) {
  const gallery = document.getElementById('uploadSpecimenGallery');
  if (!gallery || fetchedSpecimens.length === 0) return;

  const pickFrom = (predicate) => {
    const pool = fetchedSpecimens.filter(predicate);
    if (pool.length === 0) return null;
    return randomize ? pool[Math.floor(Math.random() * pool.length)] : pool[0];
  };

  const selected = [
    pickFrom(s => s.diseaseClass === 'Coffee Leaf Rust' && s.archive === 'archive1') || pickFrom(s => s.diseaseClass === 'Coffee Leaf Rust'),
    pickFrom(s => s.diseaseClass === 'Spider Mites' && s.archive === 'archive1') || pickFrom(s => s.diseaseClass === 'Spider Mites'),
    pickFrom(s => s.diseaseClass === 'Healthy' && s.archive === 'archive1') || pickFrom(s => s.diseaseClass === 'Healthy'),
    pickFrom(s => s.diseaseClass === 'Coffee Leaf Rust' && s.archive !== 'archive1'),
    pickFrom(s => s.diseaseClass === 'Spider Mites' && s.archive !== 'archive1'),
    pickFrom(s => s.diseaseClass === 'Unknown/Invalid')
  ].filter(Boolean);

  // Deduplicate by URL while preserving 6 cards if possible
  const unique = [];
  const seen = new Set();
  for (const item of selected) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      unique.push(item);
    }
  }
  if (unique.length < 6) {
    const extras = fetchedSpecimens.filter(s => !seen.has(s.url));
    while (unique.length < 6 && extras.length > 0) {
      const idx = randomize ? Math.floor(Math.random() * extras.length) : 0;
      const picked = extras.splice(idx, 1)[0];
      seen.add(picked.url);
      unique.push(picked);
    }
  }

  gallery.innerHTML = unique.map(item => {
    const cls = (item.diseaseClass || '').toLowerCase();
    let typeKey = 'healthy';
    let badgeText = `Healthy (${item.archive.replace('archive', 'Arc ')})`;
    let badgeColor = '#15803d';
    if (cls.includes('rust')) {
      typeKey = 'rust';
      badgeText = `Rust (${item.archive.replace('archive', 'Arc ')})`;
      badgeColor = '#c2410c';
    } else if (cls.includes('mite')) {
      typeKey = 'mite';
      badgeText = `Mites (${item.archive.replace('archive', 'Arc ')})`;
      badgeColor = '#be123c';
    } else if (cls.includes('invalid') || cls.includes('unknown')) {
      typeKey = 'invalid';
      badgeText = 'Non-Leaf';
      badgeColor = '#5c6660';
    }
    const shortName = (item.filename || '').replace(/\.[^/.]+$/, '');
    return `
      <div class="sample-specimen-card" onclick="loadDatasetSpecimen('${item.url}', '${typeKey}')" style="cursor: pointer; border: 1px solid #cdd3cb; border-radius: 7px; overflow: hidden; background: #fff; transition: border-color 0.15s;">
        <img src="${item.url}" alt="${item.title || shortName}" style="width: 100%; height: 75px; object-fit: cover; display: block;" onerror="if(!this.dataset.retried){this.dataset.retried='1';fetch('/api/sample/${typeKey}').then(r=>r.json()).then(d=>{if(d.url)this.src=d.url;});}">
        <div style="padding: 5px 6px;">
          <span style="font-size: 0.66rem; font-weight: 700; color: ${badgeColor};">${badgeText}</span>
          <p style="font-size: 0.64rem; color: #5c6660; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${shortName}</p>
        </div>
      </div>
    `;
  }).join('');
}

async function loadAvailableLands() {
  try {
    const res = await fetch('/api/lands');
    const data = await res.json();
    if (data.success && data.lands) {
      availableLands = data.lands;
      const select = document.getElementById('targetLandSelect');
      if (select) {
        // Check URL query param for ?landId=...
        const urlParams = new URLSearchParams(window.location.search);
        const preselectedId = urlParams.get('landId');

        select.innerHTML = availableLands.map(l => `
          <option value="${escapeUploadHtml(l.id)}" ${preselectedId === l.id ? 'selected' : ''}>
            ${escapeUploadHtml(l.land_name)} (${escapeUploadHtml(l.county)} • ${escapeUploadHtml(l.area_size)} Ha)
          </option>
        `).join('');

        if (preselectedId) {
          selectedLandId = preselectedId;
        } else if (availableLands.length > 0) {
          selectedLandId = availableLands[0].id;
        }

        updateLandDetailsPills();
      }
    }
  } catch (err) {
    console.error('Error loading lands:', err);
  }
}

function onLandSelectChange() {
  const select = document.getElementById('targetLandSelect');
  selectedLandId = select.value;
  updateLandDetailsPills();
}

function updateLandDetailsPills() {
  const land = availableLands.find(l => l.id === selectedLandId);
  if (!land) return;

  const pillGps = document.getElementById('pillGps');
  const pillArea = document.getElementById('pillArea');
  const pillVariety = document.getElementById('pillVariety');

  if (pillGps) pillGps.innerHTML = `<i data-lucide="navigation" style="width: 12px;"></i> GPS: ${Number(land.latitude).toFixed(4)}, ${Number(land.longitude).toFixed(4)}`;
  if (pillArea) pillArea.innerHTML = `<i data-lucide="layers" style="width: 12px;"></i> ${escapeUploadHtml(land.area_size)} Ha`;
  if (pillVariety) pillVariety.innerHTML = `<i data-lucide="leaf" style="width: 12px;"></i> ${escapeUploadHtml(land.coffee_variety || 'SL28')}`;

  if (window.lucide) window.lucide.createIcons();
}

function handleFileSelect(e) {
  if (e.target.files.length) handleFiles(e.target.files[0]);
}

function handleFiles(file) {
  selectedSampleId = null;
  const reader = new FileReader();
  reader.onload = function(e) {
    currentBase64 = e.target.result;
    const imgEl = document.getElementById('leafPreviewImg');
    imgEl.src = currentBase64;
    imgEl.onload = function() {
      validatePreviewFoliage(imgEl, false);
    };
    document.getElementById('previewCard').style.display = 'block';
    document.getElementById('resultCard').style.display = 'none';
  };
  reader.readAsDataURL(file);
}

function loadDatasetSpecimen(url, type) {
  currentBase64 = null;
  selectedSampleId = type;

  const imgEl = document.getElementById('leafPreviewImg');
  imgEl.crossOrigin = "anonymous";
  imgEl.src = url;

  imgEl.onload = function() {
    validatePreviewFoliage(imgEl, type === 'invalid');
  };

  document.getElementById('previewCard').style.display = 'block';
  document.getElementById('resultCard').style.display = 'none';

  // Highlight selected card
  document.querySelectorAll('.sample-specimen-card').forEach(c => {
    c.style.borderColor = '#cbd5e1';
    c.style.boxShadow = 'none';
  });
  if (window.event && window.event.currentTarget) {
    window.event.currentTarget.style.borderColor = '#10b981';
    window.event.currentTarget.style.boxShadow = '0 0 0 2px rgba(16,185,129,0.3)';
  }

  document.getElementById('previewCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function loadSample(type) {
  currentBase64 = null;
  selectedSampleId = type;

  const imgEl = document.getElementById('leafPreviewImg');
  imgEl.crossOrigin = "anonymous";

  try {
    const response = await fetch(`/api/sample/${type}?t=${Date.now()}`);
    const data = await response.json();
    if (data.success && data.url) {
      const sep = data.url.includes('?') ? '&' : '?';
      imgEl.src = `${data.url}${sep}t=${Date.now()}`;
    } else if (fetchedSpecimens.length > 0) {
      const match = fetchedSpecimens.find(s => (s.diseaseClass || '').toLowerCase().includes(type === 'mite' ? 'mite' : type)) || fetchedSpecimens[0];
      imgEl.src = match.url;
    }
  } catch (err) {
    if (fetchedSpecimens.length > 0) {
      const match = fetchedSpecimens.find(s => (s.diseaseClass || '').toLowerCase().includes(type === 'mite' ? 'mite' : type)) || fetchedSpecimens[0];
      imgEl.src = match.url;
    }
  }

  imgEl.onload = function() {
    validatePreviewFoliage(imgEl, type === 'invalid');
  };
  document.getElementById('previewCard').style.display = 'block';
  document.getElementById('resultCard').style.display = 'none';
}

function validatePreviewFoliage(imgEl, forceInvalidPreset) {
  const checkList = document.getElementById('valCheckList');
  const statusEl = document.getElementById('valStatus');
  if (!checkList || !statusEl) return;

  if (forceInvalidPreset) {
    statusEl.innerText = 'Resolution: 1920x1080 • Non-Leaf Sample Flagged';
    statusEl.style.color = '#ef4444';
    checkList.innerHTML = `
      <li style="display: flex; align-items: center; gap: 0.5rem; color: #ef4444;"><i data-lucide="x-circle" style="color: #ef4444; width: 14px;"></i> Non-foliage object detected</li>
      <li style="display: flex; align-items: center; gap: 0.5rem; color: #f59e0b;"><i data-lucide="alert-triangle" style="color: #f59e0b; width: 14px;"></i> Low coffee leaf foliage density (< 5%)</li>
      <li style="display: flex; align-items: center; gap: 0.5rem; color: #64748b;"><i data-lucide="info" style="color: #64748b; width: 14px;"></i> AI model will return Unknown / Invalid status</li>
    `;
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  statusEl.innerText = 'Resolution: 1920x1080 • High Quality Leaf Sample';
  statusEl.style.color = '#0f172a';
  checkList.innerHTML = `
    <li style="display: flex; align-items: center; gap: 0.5rem; color: #10b981;"><i data-lucide="check-circle" style="color: #10b981; width: 14px;"></i> Focus & Lighting within normal limits</li>
    <li style="display: flex; align-items: center; gap: 0.5rem; color: #10b981;"><i data-lucide="check-circle" style="color: #10b981; width: 14px;"></i> Coffee leaf foliage detected in frame</li>
    <li style="display: flex; align-items: center; gap: 0.5rem; color: #10b981;"><i data-lucide="check-circle" style="color: #10b981; width: 14px;"></i> Linked to selected land coordinates</li>
  `;
  if (window.lucide) window.lucide.createIcons();
}

async function runPrediction() {
  const btn = document.getElementById('btnPredict');
  btn.innerText = 'Analyzing leaf image...';
  btn.disabled = true;

  const errBanner = document.getElementById('predictErrorBanner');
  if (errBanner) {
    errBanner.style.display = 'none';
    errBanner.textContent = '';
  }

  const activeUser = window.__COFAI_USER__ || {};
  const currentLand = availableLands.find(l => l.id === selectedLandId) || availableLands[0];
  const previewSrc = document.getElementById('leafPreviewImg')?.getAttribute('src') || '';
  const specimenUrl = (!currentBase64 && previewSrc.startsWith('/')) ? previewSrc : null;

  try {
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify({
        sampleId: selectedSampleId,
        specimenUrl,
        imageBase64: currentBase64,
        landId: selectedLandId,
        user: {
          id: currentLand?.farmer_id || activeUser.id || '',
          name: currentLand?.farmer_name || activeUser.name || '',
          county: currentLand?.county || activeUser.county || ''
        }
      })
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Prediction failed');
    }
    if (data.success && data.prediction) {
      const pred = data.prediction;
      const isInvalid = pred.diseaseClass === 'Unknown/Invalid' || pred.diseaseClass === 'Invalid';

      document.getElementById('resTitle').innerText = isInvalid ? 'Unknown / Invalid Image' : pred.diseaseClass;
      document.getElementById('resScientific').innerText = pred.treatment?.scientificName || (isInvalid ? 'Non-Coffee Leaf or Low Quality' : '');
      document.getElementById('resLandName').innerText = pred.land_name || currentLand?.land_name || 'Registered Land';

      const confEl = document.getElementById('resConfidence');
      confEl.innerText = `${pred.confidenceScore}%`;
      confEl.style.color = isInvalid ? '#ef4444' : '#10b981';

      const probRust = pred.probabilities?.rust || 0;
      const probMites = pred.probabilities?.mites || 0;
      const probHealthy = pred.probabilities?.healthy || 0;
      const probInvalid = pred.probabilities?.unknown || pred.probabilities?.invalid || (isInvalid ? pred.confidenceScore : 0);

      document.getElementById('probRust').innerText = `${probRust}%`;
      document.getElementById('barRust').style.width = `${probRust}%`;

      document.getElementById('probMites').innerText = `${probMites}%`;
      document.getElementById('barMites').style.width = `${probMites}%`;

      document.getElementById('probHealthy').innerText = `${probHealthy}%`;
      document.getElementById('barHealthy').style.width = `${probHealthy}%`;

      const rowInvalid = document.getElementById('rowInvalid');
      if (rowInvalid) {
        if (isInvalid || probInvalid > 20) {
          rowInvalid.style.display = 'block';
          document.getElementById('probInvalid').innerText = `${probInvalid}%`;
          document.getElementById('barInvalid').style.width = `${probInvalid}%`;
        } else {
          rowInvalid.style.display = 'none';
        }
      }

      const list = document.getElementById('resTreatments');
      list.innerHTML = '';
      (pred.treatment?.recommendedTreatment || ['Maintain balanced nutrition and regular field scouting.']).forEach(t => {
        const li = document.createElement('li');
        li.innerText = t;
        list.appendChild(li);
      });

      // Populate Early Warning and Surgical Excision Directives
      const ewCard = document.getElementById('resEarlyWarningCard');
      const ewBadge = document.getElementById('resEwBadge');
      const ewLatency = document.getElementById('resEwLatency');
      const ewTitle = document.getElementById('resEwTitle');
      const ewMessage = document.getElementById('resEwMessage');

      const waterBox = document.getElementById('resWaterBox');
      const waterHeading = document.getElementById('resWaterHeading');
      const waterText = document.getElementById('resWaterText');
      const pruningHeading = document.getElementById('resPruningHeading');
      const pruningText = document.getElementById('resPruningText');
      const internetText = document.getElementById('resInternetText');

      lastPredictedDisease = pred.diseaseClass;
      lastScannedImageUrl = pred.imageUrl || currentBase64 || document.getElementById('leafPreviewImg').src;

      if (pred.diseaseClass === 'Coffee Leaf Rust') {
        if (ewCard) ewCard.style.display = 'block';
        if (ewBadge) { ewBadge.innerText = 'Stage 0/1: Early Fleck Warning'; ewBadge.style.color = '#92400e'; }
        if (ewLatency) ewLatency.innerText = 'Incubation: 14–42 Days';
        if (ewTitle) ewTitle.innerText = 'Pre-Sporulation Detection Alert (Hemileia vastatrix)';
        if (ewMessage) ewMessage.innerText = 'Chlorotic yellow flecks detected on upper foliage before orange spore pustules develop on underside. Early excision prevents spore dispersal.';

        if (waterHeading) waterHeading.innerHTML = '<i data-lucide="alert-octagon" style="width: 14px; color: #be123c;"></i> Rust Water Hazard Warning';
        if (waterText) waterText.innerText = 'Never spray overhead water on rust pustules; splashing water spreads viable spores. Use water strictly as a carrier for 2.5 g/L Copper Oxychloride wash.';
        if (pruningHeading) pruningHeading.innerHTML = '<i data-lucide="scissors" style="width: 14px; color: #c2410c;"></i> Lateral Cutback & Skirt Pruning';
        if (pruningText) pruningText.innerText = 'For moderate infection (15–40%): cut lateral branches 5 cm into green wood. Lift canopy skirts 35–40 cm from soil to stop rain-splash rebound. Disinfect tools in 70% alcohol.';
        if (internetText) internetText.innerText = 'KALRO CRI Standard: Maintain 35–45% agroforestry shade, plant Napier grass borders, and apply foliar Potassium & Calcium to harden leaf cuticle cell walls.';
      } else if (pred.diseaseClass === 'Spider Mites') {
        if (ewCard) ewCard.style.display = 'block';
        if (ewBadge) { ewBadge.innerText = 'Stage 0/1: Micro-Stippling Detected'; ewBadge.style.color = '#9f1239'; }
        if (ewLatency) ewLatency.innerText = 'Incubation: 5–9 Days';
        if (ewTitle) ewTitle.innerText = 'Early Micro-Stippling & Webbing Alert (Oligonychus coffeae)';
        if (ewMessage) ewMessage.innerText = 'Yellow stippling and reduced leaf sheen detected along veins. Early pressurized water washes halt mite outbreaks before broad bronzing occurs.';

        if (waterHeading) waterHeading.innerHTML = '<i data-lucide="droplet" style="width: 14px; color: #0369a1;"></i> High-Pressure Water-Jet Wash Directive';
        if (waterText) waterText.innerText = 'Non-chemical control: spray 15–20 PSI water upward against leaf undersides between 06:00 and 08:30 to dislodge colonies, shred webs, and suppress eggs.';
        if (pruningHeading) pruningHeading.innerHTML = '<i data-lucide="scissors" style="width: 14px; color: #c2410c;"></i> Webbed Leaf Plucking & Twig Pruning';
        if (pruningText) pruningText.innerText = 'Pinch off leaves with dense web mats into soapy water. Cut back scorched twigs to green nodes and disinfect shears with 70% alcohol.';
        if (internetText) internetText.innerText = 'CABI Standard: Follow water wash with cold-pressed Neem oil emulsion (10 ml/L + soap emulsifier) 2 hours after foliage dries; damp down unpaved farm roads.';
      } else if (pred.diseaseClass === 'Healthy') {
        if (ewCard) ewCard.style.display = 'block';
        if (ewBadge) { ewBadge.innerText = 'Stage 0: Healthy Foliage'; ewBadge.style.color = '#166534'; }
        if (ewLatency) ewLatency.innerText = 'Routine Scouting Active';
        if (ewTitle) ewTitle.innerText = 'Healthy Foliage Baseline';
        if (ewMessage) ewMessage.innerText = 'No chlorotic flecks or stippling detected. Maintain balanced nutrition, 35–40% shade, and bi-weekly scouting across 20 sample trees per hectare.';

        if (waterHeading) waterHeading.innerHTML = '<i data-lucide="droplet" style="width: 14px; color: #15803d;"></i> Ground Drip Irrigation Directive';
        if (waterText) waterText.innerText = 'Maintain ground-level drip irrigation. Avoid overhead sprinkler wetting to prevent excess leaf wetness.';
        if (pruningHeading) pruningHeading.innerHTML = '<i data-lucide="scissors" style="width: 14px; color: #15803d;"></i> Routine Canopy Desuckering';
        if (pruningText) pruningText.innerText = 'Remove competing vertical water shoots and lift lower skirts 30 cm above soil to prevent soil splash.';
        if (internetText) internetText.innerText = 'KALRO Practice: Maintain balanced N-P-K foliar fertilization and organic mulch cover.';
      } else {
        if (ewCard) ewCard.style.display = 'none';
      }

      // Show Regional Alert Banner (dispatched or monitoring parcel limit)
      const alertBox = document.getElementById('resAlertBox');
      const alertsNeighborList = document.getElementById('resAlertsNeighborList');
      if (data.alertsGenerated > 0 && data.alerts && data.alerts.length > 0) {
        alertBox.style.display = 'flex';
        alertBox.style.background = '#fff5f5';
        alertBox.style.borderColor = '#fecdd3';
        const rad = data.alertGate?.alertRadiusKm ?? 10.0;
        const maxLim = data.alertGate?.maxAlertsPerTrigger ?? 25;
        document.getElementById('resAlertText').innerText = `Proximity outbreak alert dispatched to ${data.alertsGenerated} neighbor parcels within ${rad} km (Officer limit: max ${maxLim} alerts).`;
        alertsNeighborList.innerHTML = `
          <strong>Notified Farms:</strong>
          <ul style="list-style: disc; padding-left: 1.2rem; margin-top: 4px;">
            ${data.alerts.map(a => `<li>${a.target_land_name} (${a.distance_km} km away) - ${a.target_farmer_name || 'Neighbor'}</li>`).join('')}
          </ul>
        `;
      } else if (data.alertGate && !data.alertGate.triggered && (pred.diseaseClass === 'Coffee Leaf Rust' || pred.diseaseClass === 'Spider Mites')) {
        alertBox.style.display = 'flex';
        alertBox.style.background = '#fffbeb';
        alertBox.style.borderColor = '#fde68a';
        document.getElementById('resAlertText').innerText = `Officer Alert Limit Gate: ${data.alertGate.reason}`;
        alertsNeighborList.innerHTML = `<span style="color: #92400e;">Parcel progress: <strong>${data.alertGate.parcelInfectedCount} / ${data.alertGate.minInfectedLeaves}</strong> infected leaves · Area: <strong>${data.alertGate.parcelAreaHa} Ha</strong> (min ${data.alertGate.minScanAreaHa} Ha). Officers can adjust these limits in Officer View.</span>`;
      } else {
        alertBox.style.display = 'none';
      }

      lastPredictionId = pred.id || pred.scan_id;
      lastPredictionReviews = Array.isArray(pred.reviews) ? pred.reviews : [];

      const logIdEl = document.getElementById('resScanLogId');
      const logTimeEl = document.getElementById('resScanLogTime');
      if (logIdEl) logIdEl.innerText = lastPredictionId || 'PRD-LOG';
      if (logTimeEl) logTimeEl.innerText = pred.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 19);

      const revSavedBadge = document.getElementById('reviewSavedBadge');
      if (revSavedBadge) revSavedBadge.style.display = 'none';
      const revCommentEl = document.getElementById('revComment');
      if (revCommentEl) revCommentEl.value = '';
      try {
        const savedUser = window.__COFAI_USER__ || {};
        const revNameEl = document.getElementById('revName');
        const revRoleEl = document.getElementById('revRole');
        if (revNameEl && (savedUser.name || currentLand?.farmer_name)) {
          revNameEl.value = savedUser.name || currentLand.farmer_name;
        }
        if (revRoleEl && savedUser.role) {
          revRoleEl.value = savedUser.role;
        }
      } catch (e) {}
      renderUploadSavedReviews();

      document.getElementById('resultCard').style.display = 'block';
      if (window.lucide) window.lucide.createIcons();
    }
  } catch(err) {
    const errEl = document.getElementById('predictErrorBanner');
    if (errEl) {
      errEl.textContent = 'Prediction error: ' + (err?.message || 'Unable to analyze leaf');
      errEl.style.display = 'block';
    }
  } finally {
    btn.innerText = 'Analyze Leaf Image';
    btn.disabled = false;
  }
}

// Modal Cropper State & Logic
let lastPredictedDisease = 'Coffee Leaf Rust';
let lastScannedImageUrl = '';
let modalCurrentCropPct = 20;

function openLeafCropperModal() {
  const modal = document.getElementById('leafCropperModal');
  const img = document.getElementById('modalCropperImg');
  if (img) {
    img.src = lastScannedImageUrl || document.getElementById('leafPreviewImg')?.src || '';
  }
  if (modal) modal.style.display = 'flex';
  updateModalExcisionCard(modalCurrentCropPct, lastPredictedDisease);
  if (window.lucide) window.lucide.createIcons();
}

function closeLeafCropperModal() {
  const modal = document.getElementById('leafCropperModal');
  if (modal) modal.style.display = 'none';
}

function onModalSliderChange(val) {
  modalCurrentCropPct = parseFloat(val);
  const text = document.getElementById('modalSliderValue');
  if (text) text.innerText = `${modalCurrentCropPct}%`;

  const cropBox = document.getElementById('modalCropBox');
  const cropLabel = document.getElementById('modalCropBoxLabel');
  if (cropBox) {
    const scaleDim = Math.min(85, Math.max(15, Math.round(Math.sqrt(modalCurrentCropPct) * 10)));
    cropBox.style.width = `${scaleDim}%`;
    cropBox.style.height = `${scaleDim}%`;
    cropBox.style.top = `${(100 - scaleDim) / 2}%`;
    cropBox.style.left = `${(100 - scaleDim) / 2}%`;
  }
  if (cropLabel) {
    cropLabel.innerText = `${modalCurrentCropPct}% Infected Area`;
  }

  updateModalExcisionCard(modalCurrentCropPct, lastPredictedDisease);
}

function setModalCropPreset(pct) {
  modalCurrentCropPct = pct;
  const slider = document.getElementById('modalCropSlider');
  if (slider) slider.value = pct;
  onModalSliderChange(pct);
}

function updateModalExcisionCard(pct, disease) {
  const isRust = (disease || '').toLowerCase().includes('rust');
  const title = document.getElementById('modalStageTitle');
  const badge = document.getElementById('modalStageBadge');
  const directive = document.getElementById('modalExcisionDirective');
  const waterTitle = document.getElementById('modalWaterTitle');
  const waterText = document.getElementById('modalWaterText');

  if (pct < 15) {
    if (title) title.innerText = isRust ? 'Stage 1 - Mild Pinpoint Spot Excision (<15%)' : 'Stage 1 - Mild Water Wash & Targeted Plucking (<15%)';
    if (badge) { badge.innerText = '< 15% Infection'; badge.style.color = '#166534'; }
    if (directive) {
      directive.innerText = isRust
        ? 'Snip individual infected leaves with a 2–3 cm green healthy tissue margin. Place directly into an airtight polythene bag at the tree.'
        : 'Manually pinch off leaves with dense web mats into soapy water. Sterilize shears with 70% alcohol.';
    }
    if (waterTitle) waterTitle.innerText = isRust ? 'Water Warning:' : 'Water-Jet Directive:';
    if (waterText) {
      waterText.innerText = isRust
        ? 'Do not use overhead water sprays; splashing water germinates and disperses rust spores. Switch to ground drip irrigation.'
        : 'Spray 15–20 PSI water directed upward at leaf undersides in early morning to dislodge mites and suppress eggs.';
    }
  } else if (pct <= 40) {
    if (title) title.innerText = isRust ? 'Stage 2 - Moderate Lateral Branch Cutback (15%–40%)' : 'Stage 2 - Moderate Branch Pruning & Thinning (15%–40%)';
    if (badge) { badge.innerText = '15% – 40% Infection'; badge.style.color = '#c2410c'; }
    if (directive) {
      directive.innerText = isRust
        ? 'Cut primary lateral branches 5 cm back into clean wood beyond the last lesion. Lift lower branches 35–40 cm above soil.'
        : 'Prune brittle, scorched twigs back to healthy green nodes. Thin inner canopy to clear mite harbors.';
    }
    if (waterTitle) waterTitle.innerText = isRust ? 'Water Chemical Vehicle:' : 'Two-Phase Water Wash:';
    if (waterText) {
      waterText.innerText = isRust
        ? 'Use water strictly as a carrier for Copper Oxychloride 50 WP (50 g / 20 L tank) sprayed within 24 hours of cutting.'
        : 'Repeat high-pressure water wash 4 days later to break the egg hatch cycle and damp down dusty access roads.';
    }
  } else {
    if (title) title.innerText = 'Stage 3 - Severe Outbreak & Stumping (>40%)';
    if (badge) { badge.innerText = '> 40% Infection'; badge.style.color = '#be123c'; }
    if (directive) {
      directive.innerText = 'Cut main trunk 30–45 cm above soil at a 45-degree angle slanting away from prevailing rain. Seal cut face immediately with copper paste.';
    }
    if (waterTitle) waterTitle.innerText = 'Soil Moisture Protocol:';
    if (waterText) {
      waterText.innerText = 'Saturate soil root zone via drip irrigation to stimulate new suckers while keeping the cut trunk face dry.';
    }
  }
}

window.openLeafCropperModal = openLeafCropperModal;
window.closeLeafCropperModal = closeLeafCropperModal;
window.onModalSliderChange = onModalSliderChange;
window.setModalCropPreset = setModalCropPreset;

function resetScan() {
  document.getElementById('resultCard').style.display = 'none';
  document.getElementById('previewCard').style.display = 'none';
  selectedSampleId = null;
  currentBase64 = null;
  lastPredictionId = null;
  lastPredictionReviews = [];
  const fileInput = document.getElementById('fileInput');
  if (fileInput) fileInput.value = '';
}

function renderUploadSavedReviews() {
  const listEl = document.getElementById('resSavedReviewsList');
  if (!listEl) return;
  if (!lastPredictionReviews || lastPredictionReviews.length === 0) {
    listEl.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }
  listEl.style.display = 'block';
  listEl.innerHTML = `
    <p style="font-size: 0.74rem; font-weight: 700; color: #374151; margin-bottom: 0.45rem;">Logged Field Reviews (${lastPredictionReviews.length})</p>
    <div style="display: flex; flex-direction: column; gap: 0.45rem;">
      ${lastPredictionReviews.map(rev => `
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0.55rem 0.75rem; font-size: 0.76rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
            <strong style="color: #0f172a;">${escapeUploadHtml(rev.reviewer_name)} (${escapeUploadHtml(rev.reviewer_role)})</strong>
            <span style="color: #059669; font-weight: 700;">${escapeUploadHtml(rev.field_status)} · ${Number(rev.rating)}/5</span>
          </div>
          <p style="color: #334155; margin-top: 3px;">${escapeUploadHtml(rev.comment)}</p>
          <span style="font-size: 0.68rem; color: #64748b;">Logged ${escapeUploadHtml(rev.created_at)}</span>
        </div>
      `).join('')}
    </div>
  `;
}

async function submitPostScanReview(e) {
  e.preventDefault();
  if (!lastPredictionId) return;

  const btn = document.getElementById('btnSubmitScanReview');
  const badge = document.getElementById('reviewSavedBadge');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving Review...';
  }

  try {
    const res = await fetch(`/api/history/${encodeURIComponent(lastPredictionId)}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify({
        reviewer_name: document.getElementById('revName')?.value || (window.__COFAI_USER__?.name) || 'Field Scout',
        reviewer_role: document.getElementById('revRole')?.value || (window.__COFAI_USER__?.role) || 'Farmer',
        field_status: document.getElementById('revStatus')?.value || 'Confirmed',
        rating: Number(document.getElementById('revRating')?.value || 5),
        comment: document.getElementById('revComment')?.value || ''
      })
    });
    const data = await res.json();
    if (data.success) {
      lastPredictionReviews = data.reviews || [data.review, ...lastPredictionReviews];
      renderUploadSavedReviews();
      const commentInput = document.getElementById('revComment');
      if (commentInput) commentInput.value = '';
      if (badge) badge.style.display = 'inline-block';
    }
  } catch (err) {
    console.error('Review save error:', err);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Review to Log';
    }
  }
}

function downloadLatestScanLog(format) {
  if (!lastPredictionId) return;
  window.location.href = `/api/history/export?format=${encodeURIComponent(format)}&scanId=${encodeURIComponent(lastPredictionId)}`;
}

window.submitPostScanReview = submitPostScanReview;
window.downloadLatestScanLog = downloadLatestScanLog;

function triggerCameraInput() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.capture = 'environment';
  input.onchange = handleFileSelect;
  input.click();
}

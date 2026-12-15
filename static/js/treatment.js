let currentCropperDisease = 'rust';
let currentInfectionPct = 25;
let allDatasetSpecimens = [];
let activeSpecimenUrl = null;
let seenSpecimenUrls = new Set();

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // Dosage Calculator Listeners
  const typeEl = document.getElementById('calcTreatmentType');
  const waterEl = document.getElementById('calcWaterLiters');
  const acresEl = document.getElementById('calcAcres');

  if (typeEl) typeEl.addEventListener('change', calculateDosage);
  if (waterEl) waterEl.addEventListener('input', calculateDosage);
  if (acresEl) acresEl.addEventListener('input', calculateDosage);

  const copyBtn = document.getElementById('btnCopyRecipe');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      const mainText = document.getElementById('calcOutputDosage')?.innerText || '';
      const totalText = document.getElementById('calcOutputTotal')?.innerText || '';
      navigator.clipboard?.writeText?.(`${mainText}. ${totalText}`).catch(() => {});
      const prevHtml = copyBtn.innerHTML;
      copyBtn.textContent = 'Copied to Clipboard';
      setTimeout(() => {
        copyBtn.innerHTML = prevHtml;
        if (window.lucide) window.lucide.createIcons();
      }, 2200);
    });
  }

  // Load Dataset Specimens and pick an initial random leaf image (or ?specimen= param)
  loadDatasetSpecimens();

  // Initial calculations
  calculateDosage();
  updateSurgicalExcisionCard(currentInfectionPct, currentCropperDisease);

  // Initialize Outbreak Simulation
  runOutbreakSimulation();
});

// Load Dataset Specimen Images from Backend API (kept in memory for random selection only)
async function loadDatasetSpecimens() {
  try {
    const res = await fetch('/api/dataset-images');
    const data = await res.json();
    if (data.success && data.items && data.items.length > 0) {
      allDatasetSpecimens = data.items;
    } else {
      allDatasetSpecimens = [];
    }
  } catch (err) {
    console.warn('Falling back to /api/sample/:disease for treatment cropper:', err);
    allDatasetSpecimens = [];
  }

  // Check if navigated from Dataset page with a specific ?specimen=...
  const urlParams = new URLSearchParams(window.location.search);
  const preUrl = urlParams.get('specimen');
  if (preUrl) {
    const match = allDatasetSpecimens.find(s => s.url === preUrl);
    if (match) {
      applySpecimenToCropper(match);
      return;
    }
  }

  // Otherwise pick a random diseased specimen on load
  const randomCategories = ['rust', 'mites'];
  const startCategory = randomCategories[Math.floor(Math.random() * randomCategories.length)];
  pickRandomSpecimen(startCategory);
}

// Pick a random specimen from the dataset without repeating until all matching specimens are seen
async function pickRandomSpecimen(diseaseFilter = null) {
  let pool = allDatasetSpecimens.filter(s => {
    const cls = (s.diseaseClass || '').toLowerCase();
    if (cls.includes('invalid') || cls.includes('unknown')) return false;
    if (!diseaseFilter || diseaseFilter === 'any') return true;
    if (diseaseFilter === 'rust') return cls.includes('rust');
    if (diseaseFilter === 'mites' || diseaseFilter === 'mite') return cls.includes('mite');
    if (diseaseFilter === 'healthy') return cls.includes('healthy');
    return true;
  });

  if (pool.length === 0) {
    // Fallback to /api/sample/:disease endpoint
    try {
      const apiKey = diseaseFilter === 'mites' ? 'mite' : (diseaseFilter || 'rust');
      const res = await fetch(`/api/sample/${apiKey}`);
      const data = await res.json();
      if (data.success && data.url) {
        const filename = data.url.split('/').pop() || 'specimen.jpg';
        applySpecimenToCropper({
          url: data.url,
          archive: data.url.split('/')[2] || 'archive1',
          filename,
          diseaseClass: apiKey === 'mite' ? 'Spider Mites' : apiKey === 'healthy' ? 'Healthy' : 'Coffee Leaf Rust',
          stage: 'Randomly Selected Field Specimen'
        });
        return;
      }
    } catch (e) {
      console.warn('Random sample fetch failed:', e);
    }
    return;
  }

  // Prefer specimens not yet seen in this session
  let unseen = pool.filter(s => !seenSpecimenUrls.has(s.url) && s.url !== activeSpecimenUrl);
  if (unseen.length === 0) {
    // Reset seen history for this category while still avoiding immediate repeat
    pool.forEach(s => seenSpecimenUrls.delete(s.url));
    unseen = pool.filter(s => s.url !== activeSpecimenUrl);
    if (unseen.length === 0) unseen = pool;
  }

  const picked = unseen[Math.floor(Math.random() * unseen.length)];
  applySpecimenToCropper(picked);
}

function applySpecimenToCropper(specimen) {
  if (!specimen) return;
  activeSpecimenUrl = specimen.url;
  seenSpecimenUrls.add(specimen.url);

  const img = document.getElementById('cropperImage');
  if (img) {
    img.dataset.retried = '';
    img.onerror = function() {
      if (!this.dataset.retried) {
        this.dataset.retried = '1';
        const apiKey = currentCropperDisease === 'mites' ? 'mite' : currentCropperDisease || 'rust';
        fetch(`/api/sample/${apiKey}?t=${Date.now()}`)
          .then(r => r.json())
          .then(d => {
            if (d.success && d.url) this.src = d.url;
          })
          .catch(() => {});
      }
    };
    img.src = specimen.url;
  }

  const nameEl = document.getElementById('specimenActiveName');
  if (nameEl) {
    nameEl.innerText = `${(specimen.archive || 'ARCHIVE').toUpperCase()} • ${specimen.filename} (${specimen.diseaseClass})`;
  }

  const stageEl = document.getElementById('specimenActiveStage');
  if (stageEl) {
    stageEl.innerText = specimen.stage || specimen.notes || '';
  }

  const cls = (specimen.diseaseClass || '').toLowerCase();
  document.getElementById('btnFilterRust')?.classList.remove('active');
  document.getElementById('btnFilterMites')?.classList.remove('active');
  document.getElementById('btnFilterHealthy')?.classList.remove('active');

  if (cls.includes('rust')) {
    currentCropperDisease = 'rust';
    document.getElementById('btnFilterRust')?.classList.add('active');
  } else if (cls.includes('mite')) {
    currentCropperDisease = 'mites';
    document.getElementById('btnFilterMites')?.classList.add('active');
  } else {
    currentCropperDisease = 'healthy';
    document.getElementById('btnFilterHealthy')?.classList.add('active');
  }

  updateSurgicalExcisionCard(currentInfectionPct, currentCropperDisease);
}

// Tab Switcher
function switchTreatTab(tabId, btn) {
  document.querySelectorAll('.treat-tab-pane').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.treat-tab-btn').forEach(el => el.classList.remove('active'));

  const targetPane = document.getElementById(tabId);
  if (targetPane) targetPane.classList.add('active');
  if (btn) btn.classList.add('active');

  if (window.lucide) window.lucide.createIcons();
}

// Leaf Cropper Disease Switcher (picks a random specimen from that category)
function setCropperDisease(disease) {
  currentCropperDisease = disease;
  pickRandomSpecimen(disease);
}

// Quick presets
function applyInfectionPreset(pct) {
  currentInfectionPct = pct;
  const slider = document.getElementById('cropInfectionSlider');
  if (slider) slider.value = pct;
  onCropSliderChange(pct);
}

// Slider change
function onCropSliderChange(val) {
  currentInfectionPct = parseFloat(val);
  const text = document.getElementById('sliderValueText');
  if (text) text.innerText = `${currentInfectionPct}%`;

  // Scale visual crop overlay box
  const cropBox = document.getElementById('cropBox');
  const cropLabel = document.getElementById('cropBoxLabel');
  if (cropBox) {
    const scaleDim = Math.min(90, Math.max(15, Math.round(Math.sqrt(currentInfectionPct) * 10)));
    cropBox.style.width = `${scaleDim}%`;
    cropBox.style.height = `${scaleDim}%`;
    cropBox.style.top = `${(100 - scaleDim) / 2}%`;
    cropBox.style.left = `${(100 - scaleDim) / 2}%`;
  }
  if (cropLabel) {
    cropLabel.innerText = `${currentInfectionPct}% Infected Area`;
  }

  updateSurgicalExcisionCard(currentInfectionPct, currentCropperDisease);
}

// Update the Surgical Excision Card based on infection % and disease
function updateSurgicalExcisionCard(pct, disease) {
  const isRust = disease === 'rust';
  const outStage = document.getElementById('outStageBadge');
  const outTitle = document.getElementById('outActionTitle');
  const outTool = document.getElementById('outToolBadge');
  const outExcision = document.getElementById('outExcisionSteps');
  const outWater = document.getElementById('outWaterSteps');
  const outDisposal = document.getElementById('outDisposalSteps');
  const outSteril = document.getElementById('outSterilization');

  if (!outStage) return;

  if (pct < 15) {
    outStage.innerText = 'Stage 1 - Mild Infestation (< 15%)';
    outStage.style.background = '#dcfce7';
    outStage.style.color = '#15803d';
    outTool.innerText = 'Bypass Secateurs + 70% Alcohol';
    outTool.style.background = '#dcfce7';
    outTool.style.color = '#15803d';

    if (isRust) {
      outTitle.innerText = 'Pinpoint Leaf Cut & Immediate Bagging';
      outExcision.innerText = 'Clip individual affected leaves with a 2-3 cm buffer into green healthy tissue. NEVER let clipped leaves drop onto the soil bed.';
      outWater.innerText = 'STRICT WATER WARNING: Do NOT spray plain water! Water splashes millions of viable fungal urediniospores to adjacent healthy branches. Transition to ground drip irrigation.';
      outDisposal.innerText = 'Deposit severed leaves directly into an airtight polythene bag at the tree. Deep bury (>50 cm) with lime or incinerate.';
    } else {
      outTitle.innerText = 'High-Pressure Water-Jet Wash & Web Plucking';
      outExcision.innerText = 'Pinch off leaves with dense web mats and drop them into a bucket of soapy water. Clear overwintering crevices.';
      outWater.innerText = 'WATER WASH DIRECTIVE: Direct high-pressure water spray (15-20 PSI) upward against leaf undersides early in the morning to dislodge colonies, shred silk webs, and drown eggs.';
      outDisposal.innerText = 'Drown plucked webbed foliage in soapy water bucket; do not compost on field borders.';
    }
  } else if (pct <= 40) {
    outStage.innerText = 'Stage 2 - Moderate Infection (15% - 40%)';
    outStage.style.background = '#ffedd5';
    outStage.style.color = '#c2410c';
    outTool.innerText = 'Pruners + Curved Saw + Copper Wash';
    outTool.style.background = '#ffedd5';
    outTool.style.color = '#c2410c';

    if (isRust) {
      outTitle.innerText = 'Lateral Branch Cutback & Skirt Pruning';
      outExcision.innerText = 'Cut primary lateral branches 5 cm back into healthy wood beyond the last lesion. Perform Skirt Pruning: remove all lower branches within 35-40 cm of soil to stop rain-splash. Desucker tree centers to increase solar UV penetration.';
      outWater.innerText = 'WATER USAGE LIMITATION: Use water STRICTLY as a chemical vehicle for Copper Oxychloride 50 WP (50g per 20L water) applied within 24 hours of cutting to cauterize wound sites.';
      outDisposal.innerText = 'Bag all clipped lateral branches immediately, transport downwind outside orchard, and incinerate.';
    } else {
      outTitle.innerText = 'Selective Branch Pruning & Center Thinning';
      outExcision.innerText = 'Prune brittle, scorched twigs back to green nodes with active sap flow. Thin inner canopy to eliminate overwintering mite harbors.';
      outWater.innerText = 'TWO-PHASE WATER INTERVENTION: Perform two high-pressure water washes spaced 4 days apart to interrupt the 7-day egg hatching cycle, and damp down unpaved farm access roads with water to eliminate dust clouds.';
      outDisposal.innerText = 'Bag and safely incinerate heavily webbed branches downwind outside orchard perimeter.';
    }
  } else {
    outStage.innerText = 'Stage 3 - Severe Outbreak & Dieback (> 40%)';
    outStage.style.background = '#fee2e2';
    outStage.style.color = '#b91c1c';
    outTool.innerText = 'Bow Saw + Thick Copper Paste Seal';
    outTool.style.background = '#fee2e2';
    outTool.style.color = '#b91c1c';

    outTitle.innerText = 'Stumping (Rejuvenation Pruning) at 45° Angle';
    outExcision.innerText = 'Saw main coffee trunk 30-45 cm (12-18 inches) above soil level at a sharp 45-degree angle slanting away from prevailing rains (sheds moisture and prevents stem rot). Immediately paint stump with thick copper oxychloride paste.';
    outWater.innerText = 'POST-STUMPING WATER PROTOCOL: Saturate soil root zone via drip irrigation to stimulate vigorous emergence of 2-3 new orthotropic suckers; keep stump surface dry.';
    outDisposal.innerText = 'Immediate controlled incineration of all amputated tree limbs downwind outside coffee perimeter.';
  }

  if (outSteril) {
    outSteril.innerText = 'Dip pruning blades into 70% Isopropyl Alcohol or 1:10 household bleach solution for 30 seconds between EVERY coffee bush.';
  }
}

// Dosage Calculator
function calculateDosage() {
  const type = document.getElementById('calcTreatmentType')?.value || 'rust_copper';
  const waterLiters = parseFloat(document.getElementById('calcWaterLiters')?.value || '20');
  const acres = parseFloat(document.getElementById('calcAcres')?.value || '1.5');

  const mainOut = document.getElementById('calcOutputDosage');
  const subOut = document.getElementById('calcOutputTotal');
  if (!mainOut || !subOut) return;

  const standardWaterPerAcre = 100; // Liters
  const totalWaterNeeded = acres * standardWaterPerAcre;
  const numTanks = (totalWaterNeeded / waterLiters).toFixed(1);

  if (type === 'rust_copper') {
    const ratePerLiter = 2.5; // grams
    const tankDosage = (waterLiters * ratePerLiter).toFixed(0);
    const totalRequired = ((totalWaterNeeded * ratePerLiter) / 1000).toFixed(2);
    mainOut.innerText = `${tankDosage} grams Copper Oxychloride 50 WP per ${waterLiters}L Tank`;
    subOut.innerText = `Total Farm Requirement: ~${totalRequired} kg powder across ~${totalWaterNeeded} Liters spray solution (${numTanks} tanks).`;
  } else if (type === 'rust_bordeaux') {
    const copperSulfate = (waterLiters * 10).toFixed(0);
    const lime = (waterLiters * 10).toFixed(0);
    const totalCu = ((totalWaterNeeded * 10) / 1000).toFixed(1);
    mainOut.innerText = `${copperSulfate}g Copper Sulfate + ${lime}g Agricultural Lime per ${waterLiters}L Tank (1% Mix)`;
    subOut.innerText = `Total Farm Requirement: ~${totalCu} kg Copper Sulfate + ${totalCu} kg Lime across ${totalWaterNeeded}L (${numTanks} tanks).`;
  } else if (type === 'rust_systemic') {
    const ratePerLiter = 0.5; // ml
    const tankDosage = (waterLiters * ratePerLiter).toFixed(1);
    const totalRequired = (totalWaterNeeded * ratePerLiter).toFixed(0);
    mainOut.innerText = `${tankDosage} ml Epoxiconazole / Triadimefon Systemic per ${waterLiters}L Tank`;
    subOut.innerText = `Total Farm Requirement: ~${totalRequired} ml concentrated systemic fungicide across ${totalWaterNeeded}L (${numTanks} tanks).`;
  } else if (type === 'mites_neem') {
    const ratePerLiter = 10; // ml
    const soapPerLiter = 2; // ml
    const tankNeem = (waterLiters * ratePerLiter).toFixed(0);
    const tankSoap = (waterLiters * soapPerLiter).toFixed(0);
    const totalNeem = ((totalWaterNeeded * ratePerLiter) / 1000).toFixed(2);
    mainOut.innerText = `${tankNeem} ml Pure Cold-Pressed Neem Oil + ${tankSoap} ml Liquid Soap Emulsifier per ${waterLiters}L Tank`;
    subOut.innerText = `Total Farm Requirement: ~${totalNeem} Liters pure neem oil across ${totalWaterNeeded}L spray solution (${numTanks} tanks).`;
  } else if (type === 'mites_abamectin') {
    const ratePerLiter = 0.5; // ml
    const tankDosage = (waterLiters * ratePerLiter).toFixed(1);
    const totalRequired = (totalWaterNeeded * ratePerLiter).toFixed(0);
    mainOut.innerText = `${tankDosage} ml Abamectin 1.8% EC per ${waterLiters}L Tank`;
    subOut.innerText = `Total Farm Requirement: ~${totalRequired} ml concentrated miticide solution across ${totalWaterNeeded}L (${numTanks} tanks).`;
  }
}

// Outbreak Literature Simulator
async function runOutbreakSimulation() {
  const disease = document.getElementById('simOutbreakDisease')?.value || 'rust';
  const leafIncidencePct = parseFloat(document.getElementById('simLeafIncidence')?.value || '8');
  const canopyDefoliationPct = parseFloat(document.getElementById('simDefoliation')?.value || '10');
  const leafWetnessHours = parseFloat(document.getElementById('simLeafWetness')?.value || '4.0');
  const neighborAlertsCount = parseInt(document.getElementById('simNeighborAlerts')?.value || '0', 10);
  const hasStage0Flecks = document.getElementById('simCheckStage0')?.checked || false;
  const hasEggClustering = document.getElementById('simCheckEggs')?.checked || false;

  try {
    const res = await fetch('/api/outbreak-evaluation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        disease,
        leafIncidencePct,
        canopyDefoliationPct,
        leafWetnessHours,
        humidityPct: 75,
        neighborAlertsCount,
        hasStage0Flecks,
        hasEggClustering
      })
    });
    const data = await res.json();
    if (data.success && data.evaluation) {
      renderOutbreakEvaluation(data.evaluation);
      return;
    }
  } catch (err) {
    console.warn('API error in outbreak simulation, using client-side calculation:', err);
  }

  // Fallback client-side calculation
  let riskScore = (leafIncidencePct * 1.5) + (canopyDefoliationPct * 0.8) + (leafWetnessHours * 3.5) + (neighborAlertsCount * 10);
  if (hasStage0Flecks) riskScore += 15;
  if (hasEggClustering) riskScore += 15;
  riskScore = Math.min(100, Math.round(riskScore));

  let classification = "Minor Outbreak (Endemic / Incipient)";
  let classificationColor = "#10b981";
  let statusBadge = "Manageable with Cultural & Preventative Controls";
  let literatureVerdict = "Field metrics remain below the epidemic inflection point documented by Kushalappa & Eskes (1989). Localized containment via spot excision and skirt pruning is recommended.";

  if (riskScore >= 65 || leafIncidencePct >= 20 || (leafWetnessHours >= 6 && leafIncidencePct >= 15)) {
    classification = "Major Outbreak (Epidemic Contagion)";
    classificationColor = "#ef4444";
    statusBadge = "CRITICAL: Immediate Landscape-Level Action Required";
    literatureVerdict = "Field metrics have surpassed the critical thresholds identified by Avelino et al. (2018) and Zambolim (2016). Exponential pathogen multiplication and catastrophic defoliation (> 30% yield loss) are imminent without emergency systemic interventions.";
  } else if (riskScore >= 35 || leafIncidencePct >= 10 || leafWetnessHours >= 5) {
    classification = "Imminent Major Outbreak Warning (Escalation Phase)";
    classificationColor = "#ea580c";
    statusBadge = "WARNING: Transitioning from Minor to Major Outbreak";
    literatureVerdict = "Early warning indicators show the pathogen is rapidly transitioning toward the logarithmic growth phase. Immediate protective spray barriers, desuckering, and water-management are required within 48 hours to avert an epidemic.";
  }

  const triggeredSigns = [];
  if (leafIncidencePct >= 20) triggeredSigns.push("Leaf Incidence ≥ 20% (Kushalappa & Eskes logarithmic threshold)");
  if (leafWetnessHours >= 6) triggeredSigns.push("Continuous Leaf Wetness ≥ 6 hours (Spore germination threshold)");
  if (neighborAlertsCount >= 2) triggeredSigns.push("Regional Contagion: ≥ 2 proximity alerts within 2 km (KALRO CRI cluster)");
  if (hasStage0Flecks) triggeredSigns.push("Stage 0 Chlorotic Flecks Surge: Latent mycelium pre-sporulation detected");
  if (hasEggClustering) triggeredSigns.push("Microscopic Egg Clusters > 10 eggs/cm² (Exponential population explosion)");

  renderOutbreakEvaluation({
    riskScore,
    classification,
    classificationColor,
    statusBadge,
    literatureVerdict,
    triggeredSigns,
    recommendedInterventions: riskScore >= 65 ? [
      "Apply emergency curative systemic fungicide (Triazole + Strobilurin mixture) within 48 hours",
      "Perform heavy lateral sanitation pruning and skirt lifting 40 cm above ground",
      "Notify agricultural extension officer (KALRO/CRI) of regional quarantine cluster",
      "Eliminate overhead foliar watering completely; switch to soil drip lines"
    ] : riskScore >= 35 ? [
      "Apply preventative Copper Hydroxide or Copper Oxychloride 50 WP barrier spray",
      "Perform pinpoint spot excision on all leaves exhibiting Stage 0 chlorotic flecks",
      "Desucker central water shoots to lower canopy relative humidity below 80%",
      "Scout all neighboring rows within a 50-meter radius every 5 days"
    ] : [
      "Continue bi-weekly zigzag scouting across 20 sample trees per hectare",
      "Maintain balanced foliar nutrition (NPK + Zinc/Boron) to reinforce cuticle cell walls",
      "Maintain 35-45% regulated agroforestry shade canopy"
    ]
  });
}

function renderOutbreakEvaluation(ev) {
  const badge = document.getElementById('simClassificationBadge');
  const title = document.getElementById('simClassificationTitle');
  const meter = document.getElementById('simRiskMeter');
  const verdict = document.getElementById('simLiteratureVerdict');
  const signsList = document.getElementById('simTriggeredSignsList');
  const interList = document.getElementById('simInterventionsList');

  if (badge) {
    badge.innerText = ev.classification;
    badge.style.background = ev.riskScore >= 65 ? '#fee2e2' : ev.riskScore >= 35 ? '#ffedd5' : '#ecfdf5';
    badge.style.color = ev.classificationColor;
  }
  if (title) {
    title.innerText = ev.statusBadge;
  }
  if (meter) {
    meter.innerText = `${ev.riskScore} / 100`;
    meter.style.color = ev.classificationColor;
  }
  if (verdict) {
    verdict.innerText = ev.literatureVerdict;
  }
  if (signsList) {
    if (ev.triggeredSigns && ev.triggeredSigns.length > 0) {
      signsList.innerHTML = ev.triggeredSigns.map(s => `
        <li style="display: flex; align-items: center; gap: 6px;">
          <span style="width: 8px; height: 8px; border-radius: 50%; background: ${ev.classificationColor}; display: inline-block;"></span>
          <strong>${s}</strong>
        </li>
      `).join('');
    } else {
      signsList.innerHTML = '<li style="color: #15803d;">No epidemic early-warning signals triggered; parcel remains in manageable baseline.</li>';
    }
  }
  if (interList) {
    interList.innerHTML = ev.recommendedInterventions.map(i => `<li>${i}</li>`).join('');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }
  loadHistoryLogs();
});

window.historyRecordsMap = {};
const datasetImageCache = {};

async function fetchDatasetSampleImage(diseaseClass) {
  const cls = (diseaseClass || 'healthy').toLowerCase();
  let key = 'healthy';
  if (cls.includes('rust')) key = 'rust';
  else if (cls.includes('mite') || cls.includes('spider')) key = 'mite';
  else if (cls.includes('invalid') || cls.includes('unknown') || cls.includes('blur')) key = 'invalid';

  try {
    const res = await fetch(`/api/sample/${key}?t=${Date.now()}_${Math.random()}`);
    const data = await res.json();
    if (data && data.url) {
      return data.url;
    }
  } catch (e) {
    console.warn('Failed to fetch dataset sample image for key:', key, e);
  }

  return null;
}

async function getRecordImageUrl(r) {
  const url = (typeof r === 'string') ? r : (r && r.imageUrl ? r.imageUrl : '');
  
  if (url && url.startsWith('data:image/')) {
    return url;
  }

  const diseaseClass = (typeof r === 'object' && r && r.diseaseClass) ? r.diseaseClass : (typeof r === 'string' ? r : 'healthy');
  const sampleUrl = await fetchDatasetSampleImage(diseaseClass);
  if (sampleUrl) {
    return sampleUrl;
  }

  if (url && (url.startsWith('/Datasets/') || url.startsWith('/api/sample-image/'))) {
    return url;
  }
  return '';
}

async function loadHistoryLogs() {
  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    if (data.success && data.records && data.records.length > 0) {
      renderHistoryTable(data.records);
    }
  } catch(e) {
    console.warn('Error loading history logs:', e);
  }
}

function renderHistoryTable(records) {
  const tbody = document.getElementById('historyTbody') || document.querySelector('table tbody');
  if (!tbody) return;

  tbody.innerHTML = '';
  window.historyRecordsMap = {};

  records.forEach(r => {
    window.historyRecordsMap[r.id] = r;

    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid #f1f5f9';
    tr.setAttribute('data-class', r.diseaseClass || '');

    let badgeBg = '#dcfce7';
    let badgeTxt = '#15803d';
    if (r.diseaseClass && r.diseaseClass.includes('Rust')) {
      badgeBg = '#ffedd5'; badgeTxt = '#c2410c';
    } else if (r.diseaseClass && (r.diseaseClass.includes('Mite') || r.diseaseClass.includes('Spider'))) {
      badgeBg = '#ffe4e6'; badgeTxt = '#be123c';
    } else if (r.diseaseClass && (r.diseaseClass.includes('Invalid') || r.diseaseClass.includes('Unknown'))) {
      badgeBg = '#f1f5f9'; badgeTxt = '#475569';
    }

    const imgId = `hist-img-${r.id}`;
    const landName = r.land_name || r.land_id || 'Parcel LND-101';
    const gps = r.latitude && r.longitude ? `${r.latitude.toFixed(3)}, ${r.longitude.toFixed(3)}` : (r.location || 'Kiambu');

    tr.innerHTML = `
      <td style="padding: 0.875rem 1rem; font-weight: 700; font-family: monospace; font-size: 0.75rem;">${r.id}</td>
      <td style="padding: 0.875rem 1rem;">
        <img id="${imgId}" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='32' viewBox='0 0 44 32'%3E%3Crect width='44' height='32' fill='%23f1f5f9'/%3E%3C/svg%3E" alt="Leaf Sample" class="history-sample-img" style="width: 44px; height: 32px; border-radius: 6px; object-fit: cover; background: #f1f5f9;">
      </td>
      <td style="padding: 0.875rem 1rem;"><strong style="color: #0f172a; font-size: 0.8rem;">${landName}</strong></td>
      <td style="padding: 0.875rem 1rem;"><span style="background: ${badgeBg}; color: ${badgeTxt}; padding: 3px 8px; border-radius: 999px; font-size: 0.7rem; font-weight: 700;">${r.diseaseClass}</span></td>
      <td style="padding: 0.875rem 1rem; font-weight: 700; color: #10b981;">${r.confidenceScore}%</td>
      <td style="padding: 0.875rem 1rem;">${r.userName || 'Wanjiku Kamau'}</td>
      <td style="padding: 0.875rem 1rem; font-size: 0.75rem; color: #64748b; font-family: monospace;">${gps}</td>
      <td style="padding: 0.875rem 1rem; color: #64748b; font-size: 0.75rem;">${r.timestamp || ''}</td>
      <td style="padding: 0.875rem 1rem;"><button style="background: #10b981; color: white; border: none; padding: 4px 8px; border-radius: 6px; font-size: 0.7rem; font-weight: 700; cursor: pointer;" onclick="openHistoryModal('${r.id}')">View Details</button></td>
    `;
    tbody.appendChild(tr);

    getRecordImageUrl(r).then(resolvedUrl => {
      if (!resolvedUrl) return;
      r.resolvedImageUrl = resolvedUrl;
      const imgEl = document.getElementById(imgId);
      if (imgEl) {
        imgEl.src = resolvedUrl;
        imgEl.onerror = async function() {
          if (this.dataset.retried) return;
          this.dataset.retried = '1';
          const fallback = await fetchDatasetSampleImage(r.diseaseClass);
          if (fallback) this.src = fallback;
        };
      }
    });
  });
}

async function openHistoryModal(id) {
  const modal = document.getElementById('historyModal');
  if (!modal) return;

  const record = window.historyRecordsMap[id];
  if (!record) return;

  const modalId = document.getElementById('modalHistId');
  const modalTime = document.getElementById('modalHistTime');
  const modalImg = document.getElementById('modalHistImg');
  const modalTitle = document.getElementById('modalHistTitle');
  const modalConf = document.getElementById('modalHistConf');
  const modalUserLoc = document.getElementById('modalHistUserLoc');
  const modalTreatment = document.getElementById('modalHistTreatment');

  if (modalId) modalId.innerText = `Diagnostic Record ${record.id}`;
  if (modalTime) modalTime.innerText = record.timestamp || '';
  
  const imgSrc = record.resolvedImageUrl || await getRecordImageUrl(record);
  if (modalImg && imgSrc) {
    modalImg.src = imgSrc;
    modalImg.onerror = async function() {
      if (this.dataset.retried) return;
      this.dataset.retried = '1';
      const fallback = await fetchDatasetSampleImage(record.diseaseClass);
      if (fallback) this.src = fallback;
    };
  }

  if (modalTitle) modalTitle.innerText = record.diseaseClass || 'Diagnostic Result';
  if (modalConf) modalConf.innerText = `${record.confidenceScore}% Confidence`;
  
  const landDisplay = record.land_name || record.land_id || 'Kiambu Block A4';
  if (modalUserLoc) modalUserLoc.innerText = `Land: ${landDisplay} • Farmer: ${record.userName || 'Wanjiku Kamau'}`;

  let treatText = '';
  if (record.treatment) {
    if (typeof record.treatment === 'string') {
      treatText = record.treatment;
    } else if (record.treatment.recommendedTreatment) {
      if (Array.isArray(record.treatment.recommendedTreatment)) {
        treatText = record.treatment.recommendedTreatment.join('. ');
      } else {
        treatText = String(record.treatment.recommendedTreatment);
      }
    } else if (record.treatment.summary) {
      treatText = record.treatment.summary;
    }
  }
  if (!treatText) treatText = 'Maintain normal crop observation and agronomic care.';
  if (modalTreatment) modalTreatment.innerText = treatText;

  modal.style.display = 'flex';
}

function closeHistoryModal() {
  const modal = document.getElementById('historyModal');
  if (modal) modal.style.display = 'none';
}

function filterHistoryTable() {
  const filterVal = document.getElementById('historyClassFilter')?.value || 'All';
  const searchVal = (document.getElementById('historySearchInput')?.value || '').toLowerCase();
  const rows = document.querySelectorAll('#historyTable tbody tr');

  rows.forEach(row => {
    const text = row.innerText.toLowerCase();
    const cls = row.getAttribute('data-class') || '';
    
    const matchesFilter = (filterVal === 'All' || cls.includes(filterVal) || text.includes(filterVal.toLowerCase()));
    const matchesSearch = (!searchVal || text.includes(searchVal));

    if (matchesFilter && matchesSearch) {
      row.style.display = '';
    } else {
      row.style.display = 'none';
    }
  });
}

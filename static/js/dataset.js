let datasetItems = [
  {
    id: 'DS-ARC1-001',
    title: 'Archive 1: Hemileia Vastatrix Rust Lesion #1',
    diseaseClass: 'Coffee Leaf Rust',
    source: 'Dataset Archive 1',
    uploadDate: '2026-05-12',
    quality: 'High',
    resolution: '1920x1080',
    fileSize: '2.8 MB',
    farmerName: 'KALRO Plant Pathology',
    location: 'Nyeri County',
    imageUrl: '/Datasets/archive1/Coffee_Leaf_Rust/rust_specimen_1.jpg'
  },
  {
    id: 'DS-ARC1-002',
    title: 'Archive 1: Healthy Arabica Leaf #1',
    diseaseClass: 'Healthy',
    source: 'Dataset Archive 1',
    uploadDate: '2026-05-14',
    quality: 'High',
    resolution: '1920x1080',
    fileSize: '2.4 MB',
    farmerName: 'Agronomy Research',
    location: 'Kiambu County',
    imageUrl: '/Datasets/archive1/Healthy_Leaves/healthy_specimen_1.jpg'
  },
  {
    id: 'DS-ARC1-003',
    title: 'Archive 1: Red Spider Mite Infestation #1',
    diseaseClass: 'Spider Mites',
    source: 'Dataset Archive 1',
    uploadDate: '2026-05-18',
    quality: 'High',
    resolution: '1920x1080',
    fileSize: '2.2 MB',
    farmerName: 'Entomological Unit',
    location: 'Kericho County',
    imageUrl: '/Datasets/archive1/Spider_Mites/mite_specimen_1.jpg'
  },
  {
    id: 'DS-ARC2-001',
    title: 'Archive 2: Coffee Leaf Rust Spore Cluster #1',
    diseaseClass: 'Coffee Leaf Rust',
    source: 'Dataset Archive 2',
    uploadDate: '2026-06-01',
    quality: 'High',
    resolution: '1920x1080',
    fileSize: '3.1 MB',
    farmerName: 'CRI Field Station',
    location: 'Murang\'a County',
    imageUrl: '/Datasets/archive2/Coffee_Leaf_Rust/arc2_rust_1.jpg'
  },
  {
    id: 'DS-ARC2-002',
    title: 'Archive 2: Spider Mites Stippling & Webbing #1',
    diseaseClass: 'Spider Mites',
    source: 'Dataset Archive 2',
    uploadDate: '2026-06-05',
    quality: 'High',
    resolution: '1920x1080',
    fileSize: '2.5 MB',
    farmerName: 'Entomological Unit',
    location: 'Kirinyaga County',
    imageUrl: '/Datasets/archive2/Spider_Mites/arc2_mite_1.jpg'
  }
];

document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }
  fetchDatasetFromBackend();
});

async function fetchDatasetFromBackend() {
  try {
    const res = await fetch('/api/dataset-images');
    const data = await res.json();
    if (data.success && data.items && data.items.length > 0) {
      datasetItems = data.items.map(item => ({
        id: item.id,
        title: item.title,
        diseaseClass: item.diseaseClass,
        source: item.source || item.archive,
        uploadDate: '2026-06-15',
        quality: item.quality || 'High',
        resolution: item.resolution || '1920x1080',
        fileSize: '2.6 MB',
        farmerName: 'CofAI Research Repository',
        location: item.id.includes('1') ? 'Kiambu County' : item.id.includes('2') ? 'Nyeri County' : 'Kericho County',
        imageUrl: item.url
      }));
    } else {
      // Fallback to /api/dataset
      const resOld = await fetch('/api/dataset');
      const dataOld = await resOld.json();
      if (dataOld.success && dataOld.items) {
        datasetItems = dataOld.items;
      }
    }
  } catch(e) {
    console.warn('Using local fallback dataset items:', e);
  }
  renderDataset(datasetItems);
}

function renderDataset(items) {
  const container = document.getElementById('datasetGrid');
  if (!container) return;
  container.innerHTML = '';
  
  if (items.length === 0) {
    container.innerHTML = '<div style="grid-column: 1/-1; padding: 2rem; text-align: center; color: #64748b;">No dataset specimens matching filter criteria.</div>';
    return;
  }

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'dataset-card';
    card.style.display = 'flex';
    card.style.flexDirection = 'column';
    card.style.justifyContent = 'space-between';

    const isRust = (item.diseaseClass || '').toLowerCase().includes('rust');
    const isMite = (item.diseaseClass || '').toLowerCase().includes('mite');
    const classColor = isRust ? '#ea580c' : isMite ? '#dc2626' : '#16a34a';
    const classBg = isRust ? '#ffedd5' : isMite ? '#fee2e2' : '#ecfdf5';

    card.innerHTML = `
      <img src="${item.imageUrl}" alt="${item.title}" style="height: 160px; object-fit: cover;" onerror="this.src='/Datasets/archive1/Healthy_Leaves/healthy_specimen_1.jpg'">
      <div class="dataset-card-body" style="padding: 0.85rem; flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 0.5rem;">
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 0.65rem; font-weight: 800; color: ${classColor}; background: ${classBg}; padding: 2px 6px; border-radius: 4px;">
              ${item.diseaseClass}
            </span>
            <span style="font-size: 0.65rem; color: #64748b;">${item.resolution}</span>
          </div>
          <h4 style="font-size: 0.85rem; font-weight: 700; color: #0f172a; margin-top: 4px; line-height: 1.35;">${item.title}</h4>
          <p style="font-size: 0.7rem; color: #64748b; margin-top: 2px;">${item.source}</p>
          <p style="font-size: 0.68rem; color: #94a3b8;">${item.location}</p>
        </div>
        <div style="display: flex; gap: 0.4rem; margin-top: 0.5rem;">
          <a href="/treatment.html?specimen=${encodeURIComponent(item.imageUrl)}&disease=${encodeURIComponent(item.diseaseClass)}" class="btn-secondary" style="flex: 1; padding: 0.35rem 0.5rem; font-size: 0.7rem; text-align: center; text-decoration: none; border-radius: 6px; border: 1px solid #cbd5e1; font-weight: 700; color: #334155;">
            ✂️ Crop
          </a>
          <a href="/upload.html?specimen=${encodeURIComponent(item.imageUrl)}&disease=${encodeURIComponent(item.diseaseClass)}" class="btn-primary" style="flex: 1; padding: 0.35rem 0.5rem; font-size: 0.7rem; text-align: center; text-decoration: none; border-radius: 6px; justify-content: center;">
            🔬 Scan
          </a>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function filterDataset() {
  const query = document.getElementById('datasetSearch')?.value.toLowerCase() || '';
  const cat = document.getElementById('filterCategory')?.value || 'All';
  const src = document.getElementById('filterSource')?.value || 'All';

  const filtered = datasetItems.filter(item => {
    const matchesSearch = item.title.toLowerCase().includes(query) || 
                          (item.location && item.location.toLowerCase().includes(query)) ||
                          item.id.toLowerCase().includes(query);
    const matchesCat = cat === 'All' || item.diseaseClass.toLowerCase().includes(cat.toLowerCase());
    const matchesSrc = src === 'All' || item.source.toLowerCase().includes(src.toLowerCase());
    return matchesSearch && matchesCat && matchesSrc;
  });

  renderDataset(filtered);
}

// Index JS Script for CofAI System
document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }
  loadIndexSpotlightSpecimens();
});

async function loadIndexSpotlightSpecimens() {
  const slots = [
    { imgId: 'idxImgRust', titleId: 'idxTitleRust', disease: 'rust' },
    { imgId: 'idxImgMite', titleId: 'idxTitleMite', disease: 'mite' },
    { imgId: 'idxImgHealthy', titleId: 'idxTitleHealthy', disease: 'healthy' },
    { imgId: 'idxImgMajorRust', titleId: 'idxTitleMajorRust', disease: 'rust' }
  ];

  await Promise.all(slots.map(async (slot) => {
    const imgEl = document.getElementById(slot.imgId);
    if (!imgEl) return;
    try {
      const res = await fetch(`/api/sample/${slot.disease}?t=${Date.now()}_${Math.random()}`);
      const data = await res.json();
      if (data.success && data.url) {
        imgEl.src = data.url;
        const titleEl = document.getElementById(slot.titleId);
        if (titleEl) {
          const parts = decodeURI(data.url).split('/');
          const fname = (parts.pop() || '').replace(/\.[^/.]+$/, '');
          const arc = parts[2] || 'Dataset';
          titleEl.innerText = `${arc} • ${fname}`;
        }
      }
    } catch (e) {
      console.warn('Spotlight specimen fetch warning:', e);
    }
  }));
}

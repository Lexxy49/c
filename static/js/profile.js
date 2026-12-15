function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showProfileBanner(id, message, isError = false) {
  const box = document.getElementById(id);
  if (!box) return;
  box.style.display = 'block';
  box.textContent = message;
  if (isError) {
    box.style.background = '#fff1f2';
    box.style.border = '1px solid #fecdd3';
    box.style.color = '#9f1239';
  } else {
    box.style.background = '#ecfdf5';
    box.style.border = '1px solid #a7f3d0';
    box.style.color = '#065f46';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  let currentUser = window.__COFAI_USER__ || null;
  if (!currentUser) {
    try {
      const meRes = await fetch('/api/auth/me');
      const meData = await meRes.json();
      if (meData.success && meData.user) {
        currentUser = meData.user;
        window.__COFAI_USER__ = currentUser;
      }
    } catch (_) {}
  }

  if (currentUser) {
    applyUserToProfileUI(currentUser);
  }

  if (currentUser && (currentUser.role === 'Farmer' || currentUser.role === 'Agricultural Officer')) {
    loadScopedLands(currentUser);
  }
});

function applyUserToProfileUI(u) {
  const elName = document.getElementById('profName');
  const elRole = document.getElementById('profRole');
  const elInit = document.getElementById('profAvatarInitial');
  const inName = document.getElementById('profInputName');
  const inEmail = document.getElementById('profInputEmail');
  const inCounty = document.getElementById('profInputCounty');
  const inPhone = document.getElementById('profInputPhone');
  const inFarm = document.getElementById('profInputFarm');

  if (elName) elName.textContent = u.name || 'User';
  if (elRole) elRole.textContent = `${u.role || 'User'} · ${u.county || ''} · ${u.id || ''}`;
  if (elInit && u.name) elInit.textContent = u.name.trim()[0].toUpperCase();
  if (inName && u.name) inName.value = u.name;
  if (inEmail && u.email) inEmail.value = u.email;
  if (inCounty && u.county) inCounty.value = u.county;
  if (inPhone) inPhone.value = u.phone || '';
  if (inFarm) inFarm.value = u.farmName || '';
}

async function loadScopedLands(currentUser) {
  const container = document.getElementById('profileLandsGrid');
  if (!container) return;

  try {
    const res = await fetch('/api/lands');
    const data = await res.json();
    if (data.success && Array.isArray(data.lands)) {
      const lands = data.lands;
      if (lands.length === 0) {
        container.innerHTML = `
          <div style="grid-column: 1/-1; padding: 2rem; background: #f8fafc; border-radius: 8px; text-align: center;">
            <p style="color: #64748b; font-size: 0.85rem;">No land parcels registered yet under this account.</p>
            <a href="/lands.html" class="btn-primary" style="margin-top: 0.75rem; display: inline-flex; text-decoration: none; font-size: 0.75rem; padding: 4px 12px;">+ Register Land Parcel</a>
          </div>
        `;
        return;
      }

      const isFarmer = currentUser?.role === 'Farmer';
      container.innerHTML = lands.map(l => {
        let badgeBg = '#dcfce7';
        let badgeColor = '#059669';
        if (l.status === 'Coffee Leaf Rust') {
          badgeBg = '#ffedd5';
          badgeColor = '#ea580c';
        } else if (l.status === 'Spider Mites') {
          badgeBg = '#fee2e2';
          badgeColor = '#b91c1c';
        }

        return `
          <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 1rem; display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              <div style="display: flex; justify-content: space-between; align-items: flex-start;">
                <div>
                  <span style="font-size: 0.68rem; font-family: monospace; color: #94a3b8;">${escapeHtml(l.id)}</span>
                  <h4 style="font-size: 0.95rem; font-weight: 800; color: #0f172a;">${escapeHtml(l.land_name)}</h4>
                </div>
                <span style="background: ${badgeBg}; color: ${badgeColor}; padding: 2px 6px; border-radius: 4px; font-size: 0.68rem; font-weight: 700;">
                  ${escapeHtml(l.status || 'Healthy')}
                </span>
              </div>

              <div style="margin-top: 0.5rem; font-size: 0.72rem; color: #64748b; display: flex; flex-direction: column; gap: 0.25rem;">
                <div>Area: <strong style="color: #334155;">${Number(l.area_size || 0)} Hectares</strong></div>
                <div>Variety: <strong style="color: #334155;">${escapeHtml(l.coffee_variety || 'SL28')}</strong></div>
                <div>GPS: <strong style="color: #334155; font-family: monospace;">${Number(l.latitude).toFixed(4)}, ${Number(l.longitude).toFixed(4)}</strong></div>
                <div>Total Scans: <strong style="color: #059669;">${Number(l.total_scans || 0)}</strong></div>
              </div>
            </div>

            <div style="margin-top: 0.75rem; border-top: 1px solid #f1f5f9; padding-top: 0.5rem; display: flex; justify-content: space-between; align-items: center;">
              ${isFarmer ? `
                <a href="/upload.html?landId=${encodeURIComponent(l.id)}" class="btn-primary" style="padding: 3px 8px; font-size: 0.7rem; text-decoration: none;">
                  Scan This Land
                </a>
              ` : `
                <span style="font-size: 0.7rem; color: #64748b;">Farmer: ${escapeHtml(l.farmer_name || l.farmer_id)}</span>
              `}
              <a href="/lands.html?tab=map&focusLand=${encodeURIComponent(l.id)}" style="font-size: 0.7rem; color: #64748b; text-decoration: underline;">
                Live Map
              </a>
            </div>
          </div>
        `;
      }).join('');

      if (window.lucide) window.lucide.createIcons();
    }
  } catch (err) {
    console.error('Error loading profile lands:', err);
  }
}

async function saveProfile(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSaveProfile');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving...';
  }

  const name = (document.getElementById('profInputName')?.value || '').trim();
  const county = (document.getElementById('profInputCounty')?.value || '').trim();
  const phone = (document.getElementById('profInputPhone')?.value || '').trim();
  const farmName = document.getElementById('profInputFarm')?.value?.trim();

  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: JSON.stringify({
        name,
        county,
        phone,
        ...(farmName !== undefined ? { farmName } : {})
      })
    });
    const data = await res.json();
    if (res.ok && data.success && data.user) {
      window.__COFAI_USER__ = data.user;
      try { localStorage.setItem('cofai_user', JSON.stringify(data.user)); } catch (_) {}
      applyUserToProfileUI(data.user);

      const globalName = document.getElementById('globalUserName');
      const globalRole = document.getElementById('globalUserRole');
      if (globalName) globalName.textContent = data.user.name;
      if (globalRole) globalRole.textContent = `${data.user.role} · ${data.user.county}`;

      showProfileBanner('profileSaveFeedback', data.message || 'Account profile saved to Supabase.', false);
    } else {
      showProfileBanner('profileSaveFeedback', data.error || 'Could not update profile.', true);
    }
  } catch (err) {
    showProfileBanner('profileSaveFeedback', 'Failed to save profile changes.', true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Update Account Settings';
    }
  }
}

async function saveAlertPrefs(e) {
  e.preventDefault();
  const farmName = document.getElementById('profInputFarm')?.value?.trim();
  if (farmName !== undefined) {
    try {
      await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: JSON.stringify({
          name: document.getElementById('profInputName')?.value?.trim(),
          county: document.getElementById('profInputCounty')?.value?.trim(),
          farmName
        })
      });
    } catch (_) {}
  }
  showProfileBanner('alertPrefFeedback', 'Proximity notification preferences updated.', false);
}

window.saveProfile = saveProfile;
window.saveAlertPrefs = saveAlertPrefs;

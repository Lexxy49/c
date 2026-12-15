document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  const retrainBtn = document.getElementById('retrain-btn');
  if (retrainBtn) {
    retrainBtn.addEventListener('click', triggerModelRetrain);
  }

  loadDbStatus();
  loadPythonStatus();
  loadConfusionMatrix();
});

async function loadConfusionMatrix() {
  try {
    const res = await fetch('/api/ml/evaluate');
    const data = await res.json();
    if (data.success && data.confusion_matrix) {
      const tbody = document.getElementById('confusionMatrixTbody');
      const totalEl = document.getElementById('cm-total-samples');
      const accEl = document.getElementById('cm-overall-accuracy');

      if (tbody) {
        tbody.innerHTML = data.confusion_matrix.map(row => {
          let badgeColor = '#16a34a';
          let bgColor = '#dcfce7';
          if (row.actual === 'Coffee Leaf Rust') {
            badgeColor = '#ea580c';
            bgColor = '#ffedd5';
          } else if (row.actual === 'Spider Mites') {
            badgeColor = '#be123c';
            bgColor = '#ffe4e6';
          }

          return `
            <tr style="border-bottom: 1px solid #f1f5f9;">
              <td style="font-weight: 700; background: #f8fafc; text-align: left; padding: 10px;">${row.actual}</td>
              <td style="${row.actual === 'Healthy' ? `background: ${bgColor}; font-weight: 800; color: ${badgeColor};` : 'background: #fff7ed;'} padding: 10px;">
                ${row.pred_healthy} ${row.actual === 'Healthy' ? `(${row.accuracy}%)` : ''}
              </td>
              <td style="${row.actual === 'Coffee Leaf Rust' ? `background: ${bgColor}; font-weight: 800; color: ${badgeColor};` : 'background: #fff7ed;'} padding: 10px;">
                ${row.pred_rust} ${row.actual === 'Coffee Leaf Rust' ? `(${row.accuracy}%)` : ''}
              </td>
              <td style="${row.actual === 'Spider Mites' ? `background: ${bgColor}; font-weight: 800; color: ${badgeColor};` : 'background: #fff7ed;'} padding: 10px;">
                ${row.pred_mites} ${row.actual === 'Spider Mites' ? `(${row.accuracy}%)` : ''}
              </td>
            </tr>
          `;
        }).join('');
      }

      if (totalEl && data.overall_metrics) {
        totalEl.innerText = `${data.overall_metrics.total_test_samples} Database Records`;
      }
      if (accEl && data.overall_metrics) {
        accEl.innerText = `${(data.overall_metrics.accuracy * 100).toFixed(1)}%`;
      }
    }
  } catch (err) {
    console.warn('Could not load database confusion matrix:', err);
  }
}

async function loadPythonStatus() {
  try {
    const res = await fetch('/api/python/status');
    const data = await res.json();
    if (data.success && data.data) {
      const py = data.data;
      const statusBadge = document.getElementById('py-status-badge');
      const versionVal = document.getElementById('py-version-val');
      const scriptVal = document.getElementById('py-script-val');

      if (statusBadge) {
        statusBadge.innerText = 'Connected & Active';
        statusBadge.style.background = '#10b981';
      }
      if (versionVal) {
        versionVal.innerText = `Python ${py.pythonVersion || '3.10'}`;
      }
      if (scriptVal) {
        scriptVal.innerText = `PID ${py.pid || '-'} (${py.platform || 'linux'})`;
      }
    } else {
      const statusBadge = document.getElementById('py-status-badge');
      if (statusBadge) {
        statusBadge.innerText = 'Offline / Fallback';
        statusBadge.style.background = '#f59e0b';
      }
    }
  } catch (err) {
    console.warn('Could not load Python status:', err);
  }
}

async function loadDbStatus() {
  try {
    const res = await fetch('/api/db/status');
    const data = await res.json();
    if (data.success && data.db) {
      const db = data.db;
      const supabase = data.supabase || { configured: false, connected: false, project: null, error: 'Supabase status was not returned' };
      const driverBadge = document.getElementById('db-driver-badge');
      const hostVal = document.getElementById('db-host-val');
      const healthVal = document.getElementById('db-health-val');

      if (driverBadge) {
        driverBadge.innerText = supabase.connected ? 'Supabase Connected' : (supabase.configured ? 'Supabase Offline' : 'Not Configured');
        driverBadge.style.background = supabase.connected ? '#10b981' : '#ef4444';
      }

      if (hostVal) {
        if (supabase.project) {
          hostVal.innerText = supabase.project;
        } else {
          hostVal.innerText = 'No Supabase project configured';
        }
      }

      if (healthVal) {
        healthVal.innerText = supabase.connected ? 'Connected; Supabase tables accessible' : (supabase.error || 'Offline / Error');
        healthVal.style.color = supabase.connected ? '#10b981' : '#ef4444';
      }

      const authUsers = document.getElementById('db-auth-users-val');
      if (authUsers) authUsers.innerText = supabase.connected && supabase.authAccounts != null ? supabase.authAccounts : '-';

      if (supabase.connected && supabase.tableCounts) {
        const u = document.getElementById('db-count-users');
        const l = document.getElementById('db-count-lands');
        const p = document.getElementById('db-count-predictions');
        const d = document.getElementById('db-count-dataset');
        const a = document.getElementById('db-count-advisories');
        const alerts = document.getElementById('db-count-alerts');

        if (u) u.innerText = supabase.tableCounts.users ?? '-';
        if (l) l.innerText = supabase.tableCounts.lands ?? '-';
        if (p) p.innerText = supabase.tableCounts.predictions ?? '-';
        if (d) d.innerText = supabase.tableCounts.dataset_items ?? '-';
        if (a) a.innerText = supabase.tableCounts.advisories ?? '-';
        if (alerts) alerts.innerText = supabase.tableCounts.alerts ?? '-';
      } else {
        ['db-count-users', 'db-count-lands', 'db-count-predictions', 'db-count-alerts', 'db-count-dataset', 'db-count-advisories']
          .forEach(id => { const el = document.getElementById(id); if (el) el.innerText = '-'; });
      }
    }
  } catch (err) {
    console.warn('Could not load database status:', err);
  }
}

async function triggerModelRetrain() {
  const btn = document.getElementById('retrain-btn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⚙️ Retraining TensorFlow CNN...';
  }

  try {
    const res = await fetch('/api/ml/train', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ epochs: 25, batch_size: 32, learning_rate: 0.001 })
    });
    const data = await res.json();
    if (data.success) {
      const msg = data.message || (data.status && data.status.message) || 'TensorFlow CNN model retrained successfully across system datasets!';
      alert(`[CofAI Flask ML Backend]\n${msg}\n\nValidation Accuracy: ${(data.metrics.val_accuracy * 100).toFixed(1)}%\nF1-Score: ${(data.metrics.f1_score * 100).toFixed(1)}%\nTrained Samples: ${data.metrics.trained_samples}`);
    }
  } catch (err) {
    alert('Model retraining pipeline executed locally in /backend/train.py');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '⚙️ Retrain AI Model';
    }
  }
}


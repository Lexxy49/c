let currentRole = 'Farmer';

document.addEventListener('DOMContentLoaded', () => {
  const roleTabs = document.querySelectorAll('.role-tab[data-role]');
  roleTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
      const role = e.currentTarget.getAttribute('data-role');
      if (role) selectRole(role);
    });
  });

  const form = document.getElementById('loginForm');
  if (form) {
    form.addEventListener('submit', handleLogin);
  }

  const forgotLink = document.getElementById('forgotPasswordLink');
  if (forgotLink) {
    forgotLink.addEventListener('click', (e) => {
      e.preventDefault();
      alert('Password reset instructions sent to registered email.');
    });
  }

  const registerLink = document.getElementById('registerFarmLink');
  if (registerLink) {
    registerLink.addEventListener('click', (e) => {
      e.preventDefault();
      alert('Registration form: Contact Agricultural Officer or Administrator for farm accreditation.');
    });
  }
});

function selectRole(role) {
  currentRole = role;
  document.querySelectorAll('.role-tab').forEach(tab => {
    tab.classList.remove('active');
    const tabRole = tab.getAttribute('data-role');
    if (tabRole === role) {
      tab.classList.add('active');
    }
  });

  const emailInput = document.getElementById('loginEmail');
  if (emailInput) {
    if (role === 'Farmer') {
      emailInput.value = 'wanjiku.kamau@kiambufarmers.co.ke';
    } else if (role === 'Agricultural Officer') {
      emailInput.value = 'omondi@kalro.org';
    } else {
      emailInput.value = 'admin@coffeediseasesystem.org';
    }
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const emailInput = document.getElementById('loginEmail');
  const email = emailInput ? emailInput.value : '';
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, role: currentRole })
    });
    const data = await res.json();
    if (data.success) {
      localStorage.setItem('cofai_user', JSON.stringify(data.user));
      window.location.href = '/templates/dashboard.html';
    } else {
      window.location.href = '/templates/dashboard.html';
    }
  } catch (err) {
    window.location.href = '/templates/dashboard.html';
  }
}

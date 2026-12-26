function showStatus(message) {
  document.getElementById('pref-status').textContent = message;
}

// Extract query parameters
const params = new URLSearchParams(window.location.search);
const emailParam = params.get('email') || '';
const tableParam = params.get('table') || 'users';
const tokenParam = params.get('token') || '';

const emailInput = document.getElementById('email');
const btnConfirm = document.getElementById('btn-confirm');
const btnResubscribe = document.getElementById('btn-resubscribe');
const activeState = document.getElementById('unsub-active-state');
const successState = document.getElementById('unsub-success-state');

// Populate email param
if (emailParam) {
  emailInput.value = emailParam;
  // Keep it disabled if we have a valid parameter to prevent editing wrong email
  emailInput.disabled = true;
}

btnConfirm.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  if (!email || !emailInput.checkValidity()) {
    showStatus('Please provide a valid email address.');
    return;
  }

  showStatus('');
  btnConfirm.disabled = true;
  btnConfirm.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Processing...';

  try {
    const response = await fetch((['5500','5501'].includes(location.port)?'http://127.0.0.1:3000':'')+'/api/unsubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: email,
        table: tableParam,
        token: tokenParam
      })
    });

    const data = await response.json();
    if (response.ok && data.success) {
      activeState.classList.add('hidden');
      successState.classList.remove('hidden');
    } else {
      showStatus('Error: ' + (data.error || 'Failed to complete unsubscribe request.'));
      btnConfirm.disabled = false;
      btnConfirm.innerHTML = '<i class="fa-solid fa-user-minus"></i> Confirm unsubscribe';
    }
  } catch (err) {
    showStatus('Connection error: ' + err.message);
    btnConfirm.disabled = false;
    btnConfirm.innerHTML = '<i class="fa-solid fa-user-minus"></i> Confirm unsubscribe';
  }
});

btnResubscribe.addEventListener('click', async () => {
  const email = emailInput.value.trim();
  showStatus('');
  btnResubscribe.disabled = true;
  btnResubscribe.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Processing...';

  try {
    const response = await fetch((['5500','5501'].includes(location.port)?'http://127.0.0.1:3000':'')+'/api/resubscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: email,
        table: tableParam,
        token: tokenParam
      })
    });

    const data = await response.json();
    if (response.ok && data.success) {
      successState.classList.add('hidden');
      activeState.classList.remove('hidden');
      showStatus('You’re subscribed again.');
      btnResubscribe.disabled = false;
      btnResubscribe.textContent = 'Subscribe again';
      btnConfirm.disabled = false;
      btnConfirm.innerHTML = '<i class="fa-solid fa-user-minus"></i> Confirm unsubscribe';
    } else {
      showStatus('Error: ' + (data.error || 'Failed to complete resubscribe request.'));
      btnResubscribe.disabled = false;
      btnResubscribe.innerHTML = '<i class="fa-solid fa-user-plus"></i> Subscribe again';
    }
  } catch (err) {
    showStatus('Connection error: ' + err.message);
    btnResubscribe.disabled = false;
    btnResubscribe.innerHTML = '<i class="fa-solid fa-user-plus"></i> Subscribe again';
  }
});

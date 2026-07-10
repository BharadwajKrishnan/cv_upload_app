const params = new URLSearchParams(window.location.search);
const name = params.get('name') || 'Unknown';
const email = params.get('email');

const loadingState = document.getElementById('loading-state');
const rejectedState = document.getElementById('rejected-state');
const shortlistedState = document.getElementById('shortlisted-state');

const reuploadLink = document.getElementById('reupload-link');
reuploadLink.href = `/?${new URLSearchParams({ name, email: email || '' }).toString()}`;

const POLL_INTERVAL_MS = 4000;
let pollTimer = null;

function showState(state) {
  loadingState.classList.add('hidden');
  rejectedState.classList.add('hidden');
  shortlistedState.classList.add('hidden');

  if (state === 'rejected') rejectedState.classList.remove('hidden');
  else if (state === 'shortlisted') shortlistedState.classList.remove('hidden');
  else loadingState.classList.remove('hidden');
}

async function checkStatus() {
  try {
    const response = await fetch(
      `/api/status?${new URLSearchParams({ name, email }).toString()}`
    );
    const data = await response.json();

    if (data.status === 'shortlisted' || data.status === 'rejected') {
      clearInterval(pollTimer);
      showState(data.status);
    }
  } catch (err) {
    console.error('Failed to check application status:', err);
  }
}

if (!email) {
  loadingState.innerHTML =
    '<p>Keine E-Mail im Link gefunden. Bitte nutze den dir zugesandten Link.</p>';
} else {
  checkStatus();
  pollTimer = setInterval(checkStatus, POLL_INTERVAL_MS);
}

document.querySelectorAll('.slot-btn').forEach((button) => {
  button.addEventListener('click', async () => {
    const slot = button.dataset.slot;
    const slotStatusMessage = document.getElementById('slot-status-message');

    document.querySelectorAll('.slot-btn').forEach((btn) => (btn.disabled = true));
    slotStatusMessage.textContent = 'Wird bestätigt...';
    slotStatusMessage.className = '';

    try {
      const response = await fetch('/api/select-slot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, slot }),
      });
      const result = await response.json();

      if (result.success) {
        slotStatusMessage.textContent = `Slot bestätigt: ${slot} ✓`;
        slotStatusMessage.className = 'success';
      } else {
        slotStatusMessage.textContent = result.error || 'Slot konnte nicht bestätigt werden.';
        slotStatusMessage.className = 'error';
        document.querySelectorAll('.slot-btn').forEach((btn) => (btn.disabled = false));
      }
    } catch (err) {
      slotStatusMessage.textContent = 'Etwas ist schiefgelaufen. Bitte versuche es erneut.';
      slotStatusMessage.className = 'error';
      document.querySelectorAll('.slot-btn').forEach((btn) => (btn.disabled = false));
    }
  });
});

const params = new URLSearchParams(window.location.search);
const name = params.get('name');
const email = params.get('email');

const fileInput = document.getElementById('cv-input');
const fileNameLabel = document.getElementById('file-name');
const DEFAULT_DROPZONE_LABEL = 'CV hier hochladen';

fileInput.addEventListener('change', () => {
  fileNameLabel.textContent = fileInput.files[0]
    ? fileInput.files[0].name
    : DEFAULT_DROPZONE_LABEL;
});

const form = document.getElementById('upload-form');
const uploadBtn = document.getElementById('upload-btn');
const statusMessage = document.getElementById('status-message');

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  if (!fileInput.files[0]) {
    return;
  }

  if (!email) {
    statusMessage.textContent = 'Keine E-Mail im Link gefunden. Bitte nutze den dir zugesandten Link.';
    statusMessage.className = 'error';
    return;
  }

  const formData = new FormData();
  formData.append('cv', fileInput.files[0]);
  formData.append('name', name || 'Unknown');
  formData.append('email', email);

  uploadBtn.disabled = true;
  statusMessage.textContent = 'Wird hochgeladen...';
  statusMessage.className = '';

  try {
    const response = await fetch('/upload', {
      method: 'POST',
      body: formData,
    });
    const result = await response.json();

    if (result.success) {
      statusMessage.textContent = result.ghlNotified
        ? 'CV erfolgreich hochgeladen!'
        : 'CV erfolgreich hochgeladen! (Benachrichtigung an GoHighLevel steht noch aus)';
      statusMessage.className = 'success';
      form.reset();
      fileNameLabel.textContent = DEFAULT_DROPZONE_LABEL;
    } else {
      statusMessage.textContent = result.error || 'Upload fehlgeschlagen.';
      statusMessage.className = 'error';
    }
  } catch (err) {
    statusMessage.textContent = 'Etwas ist schiefgelaufen. Bitte versuche es erneut.';
    statusMessage.className = 'error';
  } finally {
    uploadBtn.disabled = false;
  }
});

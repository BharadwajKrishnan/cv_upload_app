const params = new URLSearchParams(window.location.search);
const name = params.get('name');
const email = params.get('email');

document.getElementById('greeting').textContent = name
  ? `Welcome, ${name}!`
  : 'Welcome!';

const fileInput = document.getElementById('cv-input');
const fileNameLabel = document.getElementById('file-name');
fileInput.addEventListener('change', () => {
  fileNameLabel.textContent = fileInput.files[0]
    ? fileInput.files[0].name
    : 'Choose a file (PDF, DOC, DOCX)';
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
    statusMessage.textContent = 'No email found in the link. Please use the link you were sent.';
    statusMessage.className = 'error';
    return;
  }

  const formData = new FormData();
  formData.append('cv', fileInput.files[0]);
  formData.append('name', name || 'Unknown');
  formData.append('email', email);

  uploadBtn.disabled = true;
  statusMessage.textContent = 'Uploading...';
  statusMessage.className = '';

  try {
    const response = await fetch('/upload', {
      method: 'POST',
      body: formData,
    });
    const result = await response.json();

    if (result.success) {
      statusMessage.textContent = result.ghlNotified
        ? 'CV uploaded successfully!'
        : 'CV uploaded successfully! (GoHighLevel workflow notification pending)';
      statusMessage.className = 'success';
      form.reset();
      fileNameLabel.textContent = 'Choose a file (PDF, DOC, DOCX)';
    } else {
      statusMessage.textContent = result.error || 'Upload failed.';
      statusMessage.className = 'error';
    }
  } catch (err) {
    statusMessage.textContent = 'Something went wrong. Please try again.';
    statusMessage.className = 'error';
  } finally {
    uploadBtn.disabled = false;
  }
});

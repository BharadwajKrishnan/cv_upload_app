require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GHL_API_BASE = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';
const GHL_API_TOKEN = process.env.GHL_API_TOKEN;
const GHL_WEBHOOK_URL = process.env.GHL_WEBHOOK_URL;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Only PDF, DOC, or DOCX files are allowed.'));
    }
    cb(null, true);
  },
});

async function uploadCvToGhlMedia(file) {
  const formData = new FormData();
  formData.append('file', new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  formData.append('name', file.originalname);

  const response = await fetch(`${GHL_API_BASE}/medias/upload-file`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GHL_API_TOKEN}`,
      Version: GHL_API_VERSION,
    },
    body: formData,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || `GHL media upload failed with status ${response.status}`);
  }
  return data;
}

async function notifyGhlWorkflow({ name, email, fileUrl, fileId }) {
  if (!GHL_WEBHOOK_URL) {
    console.warn('GHL_WEBHOOK_URL is not set; skipping workflow notification.');
    return false;
  }

  try {
    const response = await fetch(GHL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, fileUrl, fileId }),
    });
    if (!response.ok) {
      console.error(`GHL webhook responded with status ${response.status}`);
    }
    return response.ok;
  } catch (err) {
    console.error('Failed to notify GHL webhook:', err.message);
    return false;
  }
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.post('/upload', (req, res) => {
  upload.single('cv')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file was uploaded.' });
    }

    const name = req.body.name || 'Unknown';
    const email = req.body.email;
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }

    try {
      const { fileId, url } = await uploadCvToGhlMedia(req.file);
      const ghlNotified = await notifyGhlWorkflow({ name, email, fileUrl: url, fileId });
      res.json({ success: true, ghlNotified });
    } catch (ghlErr) {
      console.error('GHL integration error:', ghlErr.message);
      res.status(502).json({ success: false, error: 'Failed to store CV in GoHighLevel.' });
    }
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

module.exports = app;

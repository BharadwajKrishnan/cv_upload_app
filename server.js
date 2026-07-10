require('dotenv').config();

const express = require('express');
const multer = require('multer');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GHL_API_BASE = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';
const GHL_API_TOKEN = process.env.GHL_API_TOKEN;
const GHL_WEBHOOK_URL = process.env.GHL_WEBHOOK_URL;
const GHL_LOCATION_ID = process.env.GHL_LOCATION_ID;

const STATUS_TAGS = {
  PENDING: 'cv-status-pending',
  SHORTLISTED: 'cv-status-shortlisted',
  REJECTED: 'cv-status-rejected',
};

const SLOT_TAGS = {
  'Montag 17:00 Uhr CET': 'interview-slot-montag-1700',
  'Mittwoch 17:00 Uhr CET': 'interview-slot-mittwoch-1700',
};
const SLOT_TAG_TO_LABEL = Object.fromEntries(
  Object.entries(SLOT_TAGS).map(([label, tag]) => [tag, label])
);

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

async function upsertContact(name, email) {
  const response = await fetch(`${GHL_API_BASE}/contacts/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GHL_API_TOKEN}`,
      Version: GHL_API_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ locationId: GHL_LOCATION_ID, name, email }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || `GHL upsert contact failed with status ${response.status}`);
  }
  return data.contact;
}

async function addTags(contactId, tags) {
  const response = await fetch(`${GHL_API_BASE}/contacts/${contactId}/tags`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GHL_API_TOKEN}`,
      Version: GHL_API_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ tags }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || `GHL add tags failed with status ${response.status}`);
  }
  return data.tags;
}

function statusFromTags(tags) {
  const tagSet = new Set((tags || []).map((tag) => tag.toLowerCase()));
  if (tagSet.has(STATUS_TAGS.SHORTLISTED)) return 'shortlisted';
  if (tagSet.has(STATUS_TAGS.REJECTED)) return 'rejected';
  return 'pending';
}

function slotFromTags(tags) {
  const match = (tags || []).find((tag) => SLOT_TAG_TO_LABEL[tag.toLowerCase()]);
  return match ? SLOT_TAG_TO_LABEL[match.toLowerCase()] : null;
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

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

    let fileId;
    let url;
    try {
      ({ fileId, url } = await uploadCvToGhlMedia(req.file));
    } catch (mediaErr) {
      console.error('GHL media upload error:', mediaErr.message);
      return res.status(502).json({ success: false, error: 'Failed to store CV in GoHighLevel.' });
    }

    const ghlNotified = await notifyGhlWorkflow({ name, email, fileUrl: url, fileId });

    try {
      const contact = await upsertContact(name, email);
      await addTags(contact.id, [STATUS_TAGS.PENDING]);
    } catch (trackingErr) {
      console.error('GHL status-tracking error (non-fatal):', trackingErr.message);
    }

    res.json({ success: true, ghlNotified });
  });
});

app.get('/api/status', async (req, res) => {
  const { name, email } = req.query;
  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  try {
    const contact = await upsertContact(name || 'Unknown', email);
    res.json({
      status: statusFromTags(contact.tags),
      slot: slotFromTags(contact.tags),
    });
  } catch (err) {
    console.error('Failed to fetch application status:', err.message);
    res.status(502).json({ error: 'Failed to fetch application status.' });
  }
});

app.post('/api/select-slot', async (req, res) => {
  const { name, email, slot } = req.body || {};
  if (!email || !slot || !SLOT_TAGS[slot]) {
    return res.status(400).json({ success: false, error: 'A valid email and slot are required.' });
  }

  try {
    const contact = await upsertContact(name || 'Unknown', email);
    await addTags(contact.id, [SLOT_TAGS[slot]]);
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to record interview slot:', err.message);
    res.status(502).json({ success: false, error: 'Failed to record interview slot.' });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

module.exports = app;

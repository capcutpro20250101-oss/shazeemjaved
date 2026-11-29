import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

// Load env from server/.env and root .env
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const PORT = Number(process.env.PORT || 5000);
const ADMIN_PIN = process.env.ADMIN_PIN || 'SHazeemJA00@@';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

// Hostinger MySQL Config
const DB_HOST = process.env.DB_HOST || '127.0.0.1';
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_NAME = process.env.DB_NAME || '';
const DB_USER = process.env.DB_USER || '';
const DB_PASSWORD = process.env.DB_PASSWORD || '';

const USE_MYSQL = Boolean(DB_NAME && DB_USER);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const VIDEOS_DIR = path.join(UPLOADS_DIR, 'videos');
const THUMBNAILS_DIR = path.join(UPLOADS_DIR, 'thumbnails');
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

// Ensure required directories exist
for (const dir of [DATA_DIR, UPLOADS_DIR, VIDEOS_DIR, THUMBNAILS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify({ portfolio_items: [], contact_messages: [] }, null, 2),
    'utf-8'
  );
}

// ====================================================================
// DATABASE LAYER (HOSTINGER MYSQL WITH LOCAL JSON FALLBACK)
// ====================================================================
let pool = null;
let mysqlReady = false;

async function initMySQL() {
  if (!USE_MYSQL) {
    console.log('DB_NAME / DB_USER not set — using local JSON store (server/data/db.json).');
    return;
  }

  try {
    pool = mysql.createPool({
      host: DB_HOST,
      port: DB_PORT,
      user: DB_USER,
      password: DB_PASSWORD,
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS portfolio_items (
        id VARCHAR(36) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        category ENUM('ai-video', 'video', 'website', 'project') NOT NULL DEFAULT 'project',
        description TEXT NOT NULL,
        video_url TEXT NULL,
        website_url TEXT NULL,
        thumbnail_url TEXT NULL,
        tags JSON NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS contact_messages (
        id VARCHAR(36) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    mysqlReady = true;
    console.log(`Connected to Hostinger MySQL database: ${DB_NAME}`);
  } catch (err) {
    console.error('MySQL connection failed, falling back to local JSON store:', err.message);
    mysqlReady = false;
  }
}

function readJsonDb() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      portfolio_items: Array.isArray(parsed.portfolio_items) ? parsed.portfolio_items : [],
      contact_messages: Array.isArray(parsed.contact_messages) ? parsed.contact_messages : [],
    };
  } catch {
    return { portfolio_items: [], contact_messages: [] };
  }
}

function writeJsonDb(data) {
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tempFile, DB_FILE);
}

function parseTagsRow(rawTags) {
  if (Array.isArray(rawTags)) return rawTags.map(String);
  if (typeof rawTags === 'string') {
    try {
      const parsed = JSON.parse(rawTags);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

// ====================================================================
// FILE UPLOAD STORAGE (HOSTINGER DISK)
// ====================================================================
const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'video') {
      cb(null, VIDEOS_DIR);
    } else {
      cb(null, THUMBNAILS_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
    const unique = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max per file
  },
});

const app = express();

app.use(
  cors({
    origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function requireAdminPin(req, res, next) {
  const pin = String(req.headers['x-admin-pin'] || '').trim();
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Unauthorized: Invalid Admin PIN' });
  }
  return next();
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    backend: 'hostinger-express',
    database: mysqlReady ? 'hostinger-mysql' : 'local-json',
    timestamp: new Date().toISOString(),
  });
});

// Verify Admin PIN
app.post('/api/admin/verify', (req, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (pin === ADMIN_PIN) {
    return res.json({ valid: true });
  }
  return res.status(401).json({ valid: false, error: 'Invalid PIN' });
});

// GET all portfolio items
app.get('/api/portfolio', async (_req, res) => {
  try {
    if (mysqlReady && pool) {
      const [rows] = await pool.query(
        'SELECT id, title, category, description, video_url, website_url, thumbnail_url, tags, created_at FROM portfolio_items ORDER BY created_at DESC'
      );
      const formatted = rows.map((row) => ({
        ...row,
        tags: parseTagsRow(row.tags),
      }));
      return res.json(formatted);
    }
    const db = readJsonDb();
    return res.json(db.portfolio_items);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Database read error' });
  }
});

// POST create portfolio item (file uploads + links)
app.post(
  '/api/portfolio',
  requireAdminPin,
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'thumbnail', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const uploadedVideo = files.video?.[0];
      const uploadedThumb = files.thumbnail?.[0];

      const title = String(req.body?.title || '').trim();
      const category = String(req.body?.category || 'project').trim();
      const description = String(req.body?.description || '').trim();
      const websiteUrl = String(req.body?.website_url || '').trim() || null;

      if (!title) {
        return res.status(400).json({ error: 'Project title is required.' });
      }

      const validCategories = ['ai-video', 'video', 'website', 'project'];
      const safeCategory = validCategories.includes(category) ? category : 'project';

      const videoUrl = uploadedVideo
        ? `/uploads/videos/${uploadedVideo.filename}`
        : String(req.body?.video_url || '').trim() || null;

      const thumbnailUrl = uploadedThumb
        ? `/uploads/thumbnails/${uploadedThumb.filename}`
        : String(req.body?.thumbnail_url || '').trim() || null;

      let tags = [];
      if (typeof req.body?.tags === 'string') {
        try {
          const parsed = JSON.parse(req.body.tags);
          tags = Array.isArray(parsed) ? parsed.map(String) : [];
        } catch {
          tags = req.body.tags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
        }
      } else if (Array.isArray(req.body?.tags)) {
        tags = req.body.tags.map(String);
      }

      const newItem = {
        id: crypto.randomUUID(),
        title,
        category: safeCategory,
        description,
        video_url: videoUrl,
        website_url: websiteUrl,
        thumbnail_url: thumbnailUrl,
        tags,
        created_at: new Date().toISOString(),
      };

      if (mysqlReady && pool) {
        await pool.query(
          `INSERT INTO portfolio_items (id, title, category, description, video_url, website_url, thumbnail_url, tags)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newItem.id,
            newItem.title,
            newItem.category,
            newItem.description,
            newItem.video_url,
            newItem.website_url,
            newItem.thumbnail_url,
            JSON.stringify(newItem.tags),
          ]
        );
      } else {
        const db = readJsonDb();
        db.portfolio_items.unshift(newItem);
        writeJsonDb(db);
      }

      return res.status(201).json(newItem);
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Upload failed' });
    }
  }
);

// DELETE portfolio item + clean up uploaded files
app.delete('/api/portfolio/:id', requireAdminPin, async (req, res) => {
  try {
    const { id } = req.params;
    let removed = null;

    if (mysqlReady && pool) {
      const [rows] = await pool.query(
        'SELECT id, video_url, thumbnail_url FROM portfolio_items WHERE id = ?',
        [id]
      );
      if (!rows.length) {
        return res.status(404).json({ error: 'Item not found' });
      }
      removed = rows[0];
      await pool.query('DELETE FROM portfolio_items WHERE id = ?', [id]);
    } else {
      const db = readJsonDb();
      const idx = db.portfolio_items.findIndex((item) => item.id === id);
      if (idx === -1) {
        return res.status(404).json({ error: 'Item not found' });
      }
      [removed] = db.portfolio_items.splice(idx, 1);
      writeJsonDb(db);
    }

    for (const field of [removed?.video_url, removed?.thumbnail_url]) {
      if (typeof field === 'string' && field.startsWith('/uploads/')) {
        const localPath = path.join(__dirname, field);
        if (fs.existsSync(localPath)) {
          try {
            fs.unlinkSync(localPath);
          } catch {
            // Ignore cleanup errors
          }
        }
      }
    }

    return res.json({ deleted: true, id });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
  }
});

// POST contact message
app.post('/api/contact', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim();
    const message = String(req.body?.message || '').trim();

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Name, email, and message are required.' });
    }

    const entry = {
      id: crypto.randomUUID(),
      name,
      email,
      message,
      created_at: new Date().toISOString(),
    };

    if (mysqlReady && pool) {
      await pool.query(
        'INSERT INTO contact_messages (id, name, email, message) VALUES (?, ?, ?, ?)',
        [entry.id, entry.name, entry.email, entry.message]
      );
    } else {
      const db = readJsonDb();
      db.contact_messages.unshift(entry);
      writeJsonDb(db);
    }

    return res.status(201).json({ ok: true, id: entry.id });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save message' });
  }
});

// GET contact messages (Admin only)
app.get('/api/contact', requireAdminPin, async (_req, res) => {
  try {
    if (mysqlReady && pool) {
      const [rows] = await pool.query(
        'SELECT id, name, email, message, created_at FROM contact_messages ORDER BY created_at DESC'
      );
      return res.json(rows);
    }
    const db = readJsonDb();
    return res.json(db.contact_messages);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load messages' });
  }
});

// Serve built React frontend in production (when dist/ exists)
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

initMySQL().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hostinger Portfolio Express Server running on port ${PORT}`);
  });
});

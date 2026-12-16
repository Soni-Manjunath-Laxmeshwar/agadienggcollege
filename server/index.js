const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const { initDb, DEFAULT_SETTINGS, query, queryOne, execute, isPg } = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

// Initialize and ensure schema + defaults across SQLite / PostgreSQL
const dbReady = Promise.resolve(initDb());

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Basic Auth Middleware (supports env master credentials + admin_users DB accounts)
async function authMiddleware(req, res, next) {
  try {
    await dbReady;
    const adminUser = process.env.ADMIN_USER || (process.env.NODE_ENV === 'production' ? '' : 'admin');
    const adminPass = process.env.ADMIN_PASS || (process.env.NODE_ENV === 'production' ? '' : 'changeme');

    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Basic ')) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const token = authHeader.slice(6).trim();
    if (!token) {
      return res.status(401).json({ success: false, error: 'Invalid Authorization header format' });
    }

    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const sepIndex = decoded.indexOf(':');
    if (sepIndex === -1) {
      return res.status(401).json({ success: false, error: 'Invalid Authorization header format' });
    }

    const user = decoded.slice(0, sepIndex);
    const pass = decoded.slice(sepIndex + 1);

    if (adminUser && adminPass && safeEqual(user, adminUser) && safeEqual(pass, adminPass)) {
      req.adminUser = { username: user, role: 'Super Admin', source: 'env' };
      return next();
    }

    const dbUser = await queryOne('SELECT * FROM admin_users WHERE username = ?', [user]);
    if (dbUser && verifyPassword(pass, dbUser.password_hash)) {
      req.adminUser = { id: dbUser.id, username: dbUser.username, full_name: dbUser.full_name, role: dbUser.role || 'Admin', source: 'db' };
      return next();
    }

    if (!adminUser || !adminPass) {
      const countRow = await queryOne('SELECT count(*) as count FROM admin_users');
      if (Number(countRow?.count || 0) === 0) {
        return res.status(503).json({
          success: false,
          error: 'Admin credentials are not configured on the server. Set ADMIN_USER and ADMIN_PASS environment variables.'
        });
      }
    }

    return res.status(403).json({ success: false, error: 'Invalid admin username or password' });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}

app.use(cors());
app.use(express.json());
app.use('/api', async (req, res, next) => {
  await dbReady;
  next();
});

// Serve static assets if client build exists in production
app.use(express.static(path.join(__dirname, '../client/dist')));

/**
 * Registers standard GET / POST / PUT / DELETE endpoints for simple tables.
 */
function registerCrudRoutes({ pathName, table, orderBy = 'id DESC', required = [], fields = [], publicGet = true }) {
  const getHandlers = publicGet ? [] : [authMiddleware];

  app.get(pathName, ...getHandlers, async (req, res) => {
    try {
      const rows = await query(`SELECT * FROM ${table} ORDER BY ${orderBy}`);
      res.json({ success: true, count: rows.length, data: rows });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.post(pathName, authMiddleware, async (req, res) => {
    try {
      for (const reqField of required) {
        if (req.body[reqField] === undefined || req.body[reqField] === '') {
          return res.status(400).json({ success: false, error: `${reqField} is required.` });
        }
      }
      const cols = [];
      const placeholders = [];
      const values = [];
      for (const f of fields) {
        if (req.body[f.name] !== undefined) {
          cols.push(f.name);
          placeholders.push('?');
          values.push(req.body[f.name]);
        } else if (f.default !== undefined) {
          cols.push(f.name);
          placeholders.push('?');
          values.push(typeof f.default === 'function' ? f.default() : f.default);
        }
      }
      const result = await execute(
        `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`,
        values
      );
      const created = await queryOne(`SELECT * FROM ${table} WHERE id = ?`, [result.lastInsertRowid]);
      res.status(201).json({ success: true, data: created });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.put(`${pathName}/:id`, authMiddleware, async (req, res) => {
    try {
      const existing = await queryOne(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      const updates = [];
      const values = [];
      for (const f of fields) {
        if (req.body[f.name] !== undefined) {
          updates.push(`${f.name} = ?`);
          values.push(req.body[f.name]);
        }
      }
      if (updates.length === 0) {
        return res.json({ success: true, data: existing });
      }
      values.push(req.params.id);
      await execute(`UPDATE ${table} SET ${updates.join(', ')} WHERE id = ?`, values);
      const updated = await queryOne(`SELECT * FROM ${table} WHERE id = ?`, [req.params.id]);
      res.json({ success: true, data: updated });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.delete(`${pathName}/:id`, authMiddleware, async (req, res) => {
    try {
      const result = await execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
      if (!result.changes) {
        return res.status(404).json({ success: false, error: 'Record not found.' });
      }
      res.json({ success: true, message: 'Deleted successfully.' });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });
}

// ----------------------------------------------------
// API ROUTES
// ----------------------------------------------------

// 0. Health Check & Diagnostics
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    database: isPg ? 'PostgreSQL (Cloud Supabase/Neon) connected' : 'SQLite (better-sqlite3) connected',
    institution: 'S.V.M.V.V. Society SKSVMACET Lakshmeshwar',
    vtuCode: '2KA',
    cetCode: 'E167',
    comedkCode: 'E099'
  });
});

// Admin login verification endpoint
app.get('/api/admin/login', authMiddleware, (req, res) => {
  res.json({ success: true, message: 'Authenticated', user: req.adminUser });
});

// Admin Dashboard summary counts
app.get('/api/admin/dashboard', authMiddleware, async (req, res) => {
  try {
    const tables = [
      ['departments', 'departments'],
      ['courses', 'courses'],
      ['faculty', 'faculty'],
      ['facilities', 'facilities'],
      ['labs', 'labs'],
      ['heroSlides', 'hero_slides'],
      ['events', 'events'],
      ['announcements', 'announcements'],
      ['gallery', 'gallery'],
      ['recruiters', 'recruiters'],
      ['testimonials', 'testimonials'],
      ['inquiries', 'inquiries'],
      ['libraryBooks', 'library_books'],
      ['libraryReservations', 'library_reservations'],
      ['adminUsers', 'admin_users']
    ];
    const counts = {};
    for (const [key, tbl] of tables) {
      const row = await queryOne(`SELECT count(*) as count FROM ${tbl}`);
      counts[key] = Number(row?.count || 0);
    }
    const newInq = await queryOne("SELECT count(*) as count FROM inquiries WHERE status = 'New'");
    counts.newInquiries = Number(newInq?.count || 0);
    res.json({ success: true, data: counts });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Admin Users Management
app.get('/api/admin/users', authMiddleware, async (req, res) => {
  try {
    const users = await query('SELECT id, username, full_name, role, created_at FROM admin_users ORDER BY id DESC');
    res.json({ success: true, count: users.length, data: users });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/users', authMiddleware, async (req, res) => {
  try {
    const { username, password, full_name, role } = req.body;
    const cleanUser = (username || '').trim();
    if (!cleanUser || !password || password.length < 6) {
      return res.status(400).json({ success: false, error: 'Username and a password (min 6 characters) are required.' });
    }
    const existing = await queryOne('SELECT id FROM admin_users WHERE username = ?', [cleanUser]);
    if (existing) {
      return res.status(409).json({ success: false, error: 'Username already exists.' });
    }
    const result = await execute(
      'INSERT INTO admin_users (username, password_hash, full_name, role, created_at) VALUES (?, ?, ?, ?, ?)',
      [cleanUser, hashPassword(password), full_name || cleanUser, role || 'Admin', new Date().toISOString()]
    );
    const created = await queryOne('SELECT id, username, full_name, role, created_at FROM admin_users WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/users/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM admin_users WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Admin user not found.' });
    const { full_name, role, password } = req.body;
    const newHash = password && password.length >= 6 ? hashPassword(password) : existing.password_hash;
    await execute(
      'UPDATE admin_users SET full_name = ?, role = ?, password_hash = ? WHERE id = ?',
      [full_name ?? existing.full_name, role ?? existing.role, newHash, req.params.id]
    );
    const updated = await queryOne('SELECT id, username, full_name, role, created_at FROM admin_users WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/users/:id', authMiddleware, async (req, res) => {
  try {
    if (req.adminUser?.source === 'db' && String(req.adminUser.id) === String(req.params.id)) {
      return res.status(400).json({ success: false, error: 'Cannot delete the currently signed-in admin account.' });
    }
    const result = await execute('DELETE FROM admin_users WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Admin user not found.' });
    res.json({ success: true, message: 'Admin user deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Site Settings (Public GET, Admin PUT)
async function getMergedSettings() {
  const rows = await query('SELECT setting_key, setting_value FROM site_settings');
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    merged[row.setting_key] = row.setting_value;
  }
  return merged;
}

app.get('/api/settings', async (req, res) => {
  try {
    const settings = await getMergedSettings();
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/settings', authMiddleware, async (req, res) => {
  try {
    const allowedKeys = Object.keys(DEFAULT_SETTINGS);
    for (const key of allowedKeys) {
      if (req.body[key] !== undefined) {
        const val = String(req.body[key]);
        const existing = await queryOne('SELECT id FROM site_settings WHERE setting_key = ?', [key]);
        if (existing) {
          await execute('UPDATE site_settings SET setting_value = ? WHERE setting_key = ?', [val, key]);
        } else {
          await execute('INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)', [key, val]);
        }
      }
    }
    const settings = await getMergedSettings();
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 1. Overview & Campus Stats
app.get('/api/stats', async (req, res) => {
  try {
    const deptRow = await queryOne('SELECT count(*) as count FROM departments');
    const facultyRow = await queryOne('SELECT count(*) as count FROM faculty');
    const recruitersRow = await queryOne('SELECT count(*) as count FROM recruiters');
    const settings = await getMergedSettings();

    const deptCount = deptRow ? deptRow.count : 0;
    const facultyCount = facultyRow ? facultyRow.count : 0;
    const recruitersCount = recruitersRow ? recruitersRow.count : 0;
    const yearsVal = String(settings.years_of_excellence || '23').replace(/\+$/, '');

    res.json({
      success: true,
      data: {
        yearsOfExcellence: `${yearsVal}+`,
        totalStudents: settings.total_students || '1850',
        alumniCount: settings.alumni_count || '6500',
        establishedYear: 2003,
        vtuCode: '2KA',
        cetCode: 'E167',
        comedkCode: 'E099',
        principalName: 'Dr. Parashuram Baraki',
        campusAcres: '45+ Acres (Laxmeshwar)',
        totalDepartments: Number(deptCount),
        facultyMembers: `${facultyCount}+ Faculty & Researchers`,
        placementRate: settings.placement_rate || '92%+',
        highestPackage: settings.highest_package || '₹8.50 LPA',
        partnerRecruiters: `${recruitersCount}+ Corporate Recruiters`,
        libraryName: 'Prof. Venkata Subba Setti Library',
        libraryVolumes: '38,322+ Volumes (4,926+ Titles)',
        accreditations: ['AICTE Approved', 'VTU Affiliated (Code: 2KA)', 'NAAC Accredited', 'Govt of Karnataka Recognized']
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Events & Banners
app.get('/api/events', async (req, res) => {
  try {
    const { banner, featured, category } = req.query;
    let queryStr = 'SELECT * FROM events WHERE 1=1';
    const params = [];

    if (banner === 'true') {
      queryStr += ' AND is_banner = 1';
    }
    if (featured === 'true') {
      queryStr += ' AND is_featured = 1';
    }
    if (category) {
      queryStr += ' AND category = ?';
      params.push(category);
    }

    queryStr += ' ORDER BY id DESC';
    const events = await query(queryStr, params);
    res.json({ success: true, count: events.length, data: events });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/events', authMiddleware, async (req, res) => {
  try {
    const { title, subtitle, category, event_date, event_time, venue, description, banner_image, is_featured, is_banner, registration_link, organizer } = req.body;
    
    if (!title || !category || !event_date) {
      return res.status(400).json({ success: false, error: 'Title, category and event_date are required.' });
    }

    const result = await execute(`
      INSERT INTO events (title, subtitle, category, event_date, event_time, venue, description, banner_image, is_featured, is_banner, registration_link, organizer)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      title,
      subtitle || '',
      category,
      event_date,
      event_time || '',
      venue || 'Campus Auditorium',
      description || '',
      banner_image || 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=1600&auto=format&fit=crop&q=80',
      is_featured ? 1 : 0,
      is_banner ? 1 : 0,
      registration_link || '',
      organizer || 'SKSVMACET'
    ]);

    const created = await queryOne('SELECT * FROM events WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/events/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM events WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Event not found.' });
    const { title, subtitle, category, event_date, event_time, venue, description, banner_image, is_featured, is_banner, registration_link, organizer } = req.body;
    await execute(
      `UPDATE events SET title = ?, subtitle = ?, category = ?, event_date = ?, event_time = ?, venue = ?, description = ?, banner_image = ?, is_featured = ?, is_banner = ?, registration_link = ?, organizer = ? WHERE id = ?`,
      [
        title ?? existing.title,
        subtitle ?? existing.subtitle,
        category ?? existing.category,
        event_date ?? existing.event_date,
        event_time ?? existing.event_time,
        venue ?? existing.venue,
        description ?? existing.description,
        banner_image ?? existing.banner_image,
        is_featured !== undefined ? (is_featured ? 1 : 0) : existing.is_featured,
        is_banner !== undefined ? (is_banner ? 1 : 0) : existing.is_banner,
        registration_link ?? existing.registration_link,
        organizer ?? existing.organizer,
        req.params.id
      ]
    );
    const updated = await queryOne('SELECT * FROM events WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/events/:id', authMiddleware, async (req, res) => {
  try {
    const result = await execute('DELETE FROM events WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Event not found.' });
    res.json({ success: true, message: 'Event deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Announcements & Notices
app.get('/api/announcements', async (req, res) => {
  try {
    const { category, urgent } = req.query;
    let queryStr = 'SELECT * FROM announcements WHERE 1=1';
    const params = [];

    if (urgent === 'true') {
      queryStr += ' AND is_urgent = 1';
    }
    if (category) {
      queryStr += ' AND category = ?';
      params.push(category);
    }

    queryStr += ' ORDER BY id DESC';
    const announcements = await query(queryStr, params);
    res.json({ success: true, count: announcements.length, data: announcements });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/announcements', authMiddleware, async (req, res) => {
  try {
    const { title, date, category, is_new, is_urgent, document_url, details } = req.body;
    if (!title || !category) {
      return res.status(400).json({ success: false, error: 'Title and category are required.' });
    }

    const result = await execute(`
      INSERT INTO announcements (title, date, category, is_new, is_urgent, document_url, details)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      title,
      date || new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
      category,
      is_new !== undefined ? (is_new ? 1 : 0) : 1,
      is_urgent ? 1 : 0,
      document_url || '',
      details || ''
    ]);

    const created = await queryOne('SELECT * FROM announcements WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/announcements/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Announcement not found.' });
    const { title, date, category, is_new, is_urgent, document_url, details } = req.body;
    await execute(
      `UPDATE announcements SET title = ?, date = ?, category = ?, is_new = ?, is_urgent = ?, document_url = ?, details = ? WHERE id = ?`,
      [
        title ?? existing.title,
        date ?? existing.date,
        category ?? existing.category,
        is_new !== undefined ? (is_new ? 1 : 0) : existing.is_new,
        is_urgent !== undefined ? (is_urgent ? 1 : 0) : existing.is_urgent,
        document_url ?? existing.document_url,
        details ?? existing.details,
        req.params.id
      ]
    );
    const updated = await queryOne('SELECT * FROM announcements WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/announcements/:id', authMiddleware, async (req, res) => {
  try {
    const result = await execute('DELETE FROM announcements WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Announcement not found.' });
    res.json({ success: true, message: 'Announcement deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. Departments
app.get('/api/departments', async (req, res) => {
  try {
    const departments = await query(`
      SELECT d.*, 
        (SELECT count(*) FROM faculty WHERE department_id = d.id) as faculty_count,
        (SELECT count(*) FROM labs WHERE department_id = d.id) as lab_count
      FROM departments d
    `);

    const formatted = departments.map(d => ({
      ...d,
      curriculum_highlights: typeof d.curriculum_highlights === 'string' ? JSON.parse(d.curriculum_highlights) : (d.curriculum_highlights || [])
    }));

    res.json({ success: true, count: formatted.length, data: formatted });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Single Department with full details, faculty list, and labs
app.get('/api/departments/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const department = await queryOne('SELECT * FROM departments WHERE id = ?', [id.toLowerCase()]);

    if (!department) {
      return res.status(404).json({ success: false, error: 'Department not found' });
    }

    const faculty = await query('SELECT * FROM faculty WHERE department_id = ? ORDER BY id ASC', [id.toLowerCase()]);
    const labs = await query('SELECT * FROM labs WHERE department_id = ? ORDER BY id ASC', [id.toLowerCase()]);

    res.json({
      success: true,
      data: {
        ...department,
        curriculum_highlights: typeof department.curriculum_highlights === 'string' ? JSON.parse(department.curriculum_highlights) : (department.curriculum_highlights || []),
        faculty,
        labs
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Recruiters (Direct company hyperlinks)
app.get('/api/recruiters', async (req, res) => {
  try {
    const { sector, tier } = req.query;
    let queryStr = 'SELECT * FROM recruiters WHERE 1=1';
    const params = [];

    if (sector) {
      queryStr += ' AND sector = ?';
      params.push(sector);
    }
    if (tier) {
      queryStr += ' AND tier = ?';
      params.push(tier);
    }

    queryStr += ' ORDER BY id ASC';
    const recruiters = await query(queryStr, params);
    res.json({ success: true, count: recruiters.length, data: recruiters });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Library Books & Resources
app.get('/api/library/books', async (req, res) => {
  try {
    const { search, department, category, available_only } = req.query;
    let queryStr = 'SELECT * FROM library_books WHERE 1=1';
    const params = [];

    if (search) {
      queryStr += ' AND (title LIKE ? OR author LIKE ? OR isbn LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (department && department !== 'All') {
      queryStr += ' AND department = ?';
      params.push(department);
    }

    if (category && category !== 'All') {
      queryStr += ' AND category = ?';
      params.push(category);
    }

    if (available_only === 'true') {
      queryStr += ' AND copies_available > 0';
    }

    queryStr += ' ORDER BY id ASC';
    const books = await query(queryStr, params);
    res.json({ success: true, count: books.length, data: books });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Book Reservation
app.post('/api/library/reserve', async (req, res) => {
  try {
    const { book_id, student_name, usn, email, branch, semester } = req.body;

    if (!book_id || !student_name || !usn || !email) {
      return res.status(400).json({ success: false, error: 'Book ID, Student Name, USN, and Email are required.' });
    }

    const cleanUsn = usn.trim().toUpperCase();
    if (!cleanUsn.startsWith('2KA')) {
      return res.status(400).json({
        success: false,
        error: `Invalid USN (${cleanUsn}). SKSVMACET Laxmeshwar VTU USN must start with '2KA' (e.g., 2KA21CS045, 2KA22EC012).`
      });
    }

    const book = await queryOne('SELECT * FROM library_books WHERE id = ?', [book_id]);
    if (!book) {
      return res.status(404).json({ success: false, error: 'Book not found.' });
    }

    if (book.copies_available <= 0) {
      return res.status(400).json({ success: false, error: 'Currently no copies available for issue. You may be waitlisted.' });
    }

    const dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
    const result = await execute(`
      INSERT INTO library_reservations (book_id, student_name, usn, email, branch, semester, request_date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Approved')
    `, [book_id, student_name, cleanUsn, email, branch || 'Engineering', semester || '4th', dateStr]);

    // Decrement available copies
    await execute('UPDATE library_books SET copies_available = copies_available - 1 WHERE id = ?', [book_id]);

    res.status(201).json({
      success: true,
      message: `Reservation confirmed for "${book.title}"! Registered under USN ${cleanUsn}. Please collect your copy from Prof. Venkata Subba Setti Library Circulation Counter within 48 hours.`,
      reservationId: result.lastInsertRowid,
      shelfLocation: book.shelf_location,
      usn: cleanUsn
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7. Inquiries / Contact / Admission Applications
app.post('/api/inquiries', async (req, res) => {
  try {
    const { name, email, phone, course_interested, message } = req.body;

    if (!name || !email) {
      return res.status(400).json({ success: false, error: 'Name and email are required.' });
    }

    const dateStr = new Date().toISOString();
    const result = await execute(`
      INSERT INTO inquiries (name, email, phone, course_interested, message, created_at, status)
      VALUES (?, ?, ?, ?, ?, ?, 'New')
    `, [name, email, phone || '', course_interested || 'General Admission', message || '', dateStr]);

    res.status(201).json({
      success: true,
      message: 'Thank you! Your inquiry has been submitted successfully. Our Admissions Cell will contact you shortly.',
      inquiryId: result.lastInsertRowid
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/inquiries', authMiddleware, async (req, res) => {
  try {
    const inquiries = await query('SELECT * FROM inquiries ORDER BY id DESC');
    res.json({ success: true, count: inquiries.length, data: inquiries });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/inquiries/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM inquiries WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Inquiry not found.' });
    const status = req.body.status || existing.status;
    await execute('UPDATE inquiries SET status = ? WHERE id = ?', [status, req.params.id]);
    const updated = await queryOne('SELECT * FROM inquiries WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/inquiries/:id', authMiddleware, async (req, res) => {
  try {
    const result = await execute('DELETE FROM inquiries WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Inquiry not found.' });
    res.json({ success: true, message: 'Inquiry deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 8. Departments Admin CRUD
app.post('/api/departments', authMiddleware, async (req, res) => {
  try {
    const { id, name, short_name, degree, established, intake, duration, hod_name, hod_designation, hod_email, hod_phone, hod_message, hod_photo, vision, mission, banner_image, about_text, curriculum_highlights } = req.body;
    if (!name || !short_name || !degree) {
      return res.status(400).json({ success: false, error: 'Department name, short_name, and degree are required.' });
    }
    const slug = (id || short_name || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const existing = await queryOne('SELECT id FROM departments WHERE id = ?', [slug]);
    if (existing) return res.status(409).json({ success: false, error: `Department with ID "${slug}" already exists.` });
    const highlights = Array.isArray(curriculum_highlights) ? JSON.stringify(curriculum_highlights) : (curriculum_highlights || '[]');
    await execute(
      `INSERT INTO departments (id, name, short_name, degree, established, intake, duration, hod_name, hod_designation, hod_email, hod_phone, hod_message, hod_photo, vision, mission, banner_image, about_text, curriculum_highlights)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [slug, name, short_name, degree, Number(established) || new Date().getFullYear(), Number(intake) || 60, duration || '4 Years', hod_name || '', hod_designation || '', hod_email || '', hod_phone || '', hod_message || '', hod_photo || '', vision || '', mission || '', banner_image || '', about_text || '', highlights]
    );
    const created = await queryOne('SELECT * FROM departments WHERE id = ?', [slug]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/departments/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM departments WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Department not found.' });
    const b = req.body;
    const highlights = b.curriculum_highlights !== undefined
      ? (Array.isArray(b.curriculum_highlights) ? JSON.stringify(b.curriculum_highlights) : b.curriculum_highlights)
      : existing.curriculum_highlights;
    await execute(
      `UPDATE departments SET name = ?, short_name = ?, degree = ?, established = ?, intake = ?, duration = ?, hod_name = ?, hod_designation = ?, hod_email = ?, hod_phone = ?, hod_message = ?, hod_photo = ?, vision = ?, mission = ?, banner_image = ?, about_text = ?, curriculum_highlights = ? WHERE id = ?`,
      [
        b.name ?? existing.name,
        b.short_name ?? existing.short_name,
        b.degree ?? existing.degree,
        b.established !== undefined ? Number(b.established) : existing.established,
        b.intake !== undefined ? Number(b.intake) : existing.intake,
        b.duration ?? existing.duration,
        b.hod_name ?? existing.hod_name,
        b.hod_designation ?? existing.hod_designation,
        b.hod_email ?? existing.hod_email,
        b.hod_phone ?? existing.hod_phone,
        b.hod_message ?? existing.hod_message,
        b.hod_photo ?? existing.hod_photo,
        b.vision ?? existing.vision,
        b.mission ?? existing.mission,
        b.banner_image ?? existing.banner_image,
        b.about_text ?? existing.about_text,
        highlights,
        req.params.id
      ]
    );
    const updated = await queryOne('SELECT * FROM departments WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/departments/:id', authMiddleware, async (req, res) => {
  try {
    await execute('DELETE FROM faculty WHERE department_id = ?', [req.params.id]);
    await execute('DELETE FROM labs WHERE department_id = ?', [req.params.id]);
    const result = await execute('DELETE FROM departments WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Department not found.' });
    res.json({ success: true, message: 'Department deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 9. Faculty Admin CRUD & Filterable GET
app.get('/api/faculty', async (req, res) => {
  try {
    const { department_id } = req.query;
    const rows = department_id && department_id !== 'All'
      ? await query('SELECT * FROM faculty WHERE department_id = ? ORDER BY id DESC', [department_id])
      : await query('SELECT * FROM faculty ORDER BY id DESC');
    res.json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/faculty', authMiddleware, async (req, res) => {
  try {
    const { department_id, name, designation, qualification, experience, email, phone, specialization, photo } = req.body;
    if (!department_id || !name || !designation) {
      return res.status(400).json({ success: false, error: 'department_id, name, and designation are required.' });
    }
    const result = await execute(
      'INSERT INTO faculty (department_id, name, designation, qualification, experience, email, phone, specialization, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [department_id, name, designation, qualification || '', experience || '', email || '', phone || '', specialization || '', photo || '']
    );
    const created = await queryOne('SELECT * FROM faculty WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/faculty/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM faculty WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Faculty member not found.' });
    const b = req.body;
    await execute(
      'UPDATE faculty SET department_id = ?, name = ?, designation = ?, qualification = ?, experience = ?, email = ?, phone = ?, specialization = ?, photo = ? WHERE id = ?',
      [b.department_id ?? existing.department_id, b.name ?? existing.name, b.designation ?? existing.designation, b.qualification ?? existing.qualification, b.experience ?? existing.experience, b.email ?? existing.email, b.phone ?? existing.phone, b.specialization ?? existing.specialization, b.photo ?? existing.photo, req.params.id]
    );
    const updated = await queryOne('SELECT * FROM faculty WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/faculty/:id', authMiddleware, async (req, res) => {
  try {
    const result = await execute('DELETE FROM faculty WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Faculty member not found.' });
    res.json({ success: true, message: 'Faculty member deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 10. Library Reservations Admin View & Status Update
app.get('/api/library/reservations', authMiddleware, async (req, res) => {
  try {
    const rows = await query(`
      SELECT r.*, b.title as book_title, b.shelf_location
      FROM library_reservations r
      LEFT JOIN library_books b ON r.book_id = b.id
      ORDER BY r.id DESC
    `);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/library/reservations/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM library_reservations WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Reservation not found.' });
    const nextStatus = req.body.status || existing.status;
    const wasActive = existing.status !== 'Returned' && existing.status !== 'Cancelled';
    const becomesInactive = nextStatus === 'Returned' || nextStatus === 'Cancelled';
    await execute('UPDATE library_reservations SET status = ? WHERE id = ?', [nextStatus, req.params.id]);
    if (wasActive && becomesInactive) {
      await execute('UPDATE library_books SET copies_available = copies_available + 1 WHERE id = ? AND copies_available < copies_total', [existing.book_id]);
    }
    const updated = await queryOne(
      'SELECT r.*, b.title as book_title, b.shelf_location FROM library_reservations r LEFT JOIN library_books b ON r.book_id = b.id WHERE r.id = ?',
      [req.params.id]
    );
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 11. Extended Content CRUD Modules (Home Slider, Courses, Facilities, Labs, Gallery, Recruiters, Testimonials, Books)
registerCrudRoutes({
  pathName: '/api/hero-slides',
  table: 'hero_slides',
  orderBy: 'sort_order ASC, id ASC',
  required: ['title'],
  fields: [
    { name: 'title' },
    { name: 'subtitle', default: '' },
    { name: 'tag', default: '' },
    { name: 'cta', default: 'Learn More' },
    { name: 'cta_link', default: '/departments' },
    { name: 'bg_image', default: '' },
    { name: 'sort_order', default: 1 }
  ]
});

registerCrudRoutes({
  pathName: '/api/courses',
  table: 'courses',
  orderBy: 'id ASC',
  required: ['title', 'code'],
  fields: [
    { name: 'title' },
    { name: 'code' },
    { name: 'department_id', default: '' },
    { name: 'degree', default: 'B.E.' },
    { name: 'duration', default: '4 Years' },
    { name: 'intake', default: 60 },
    { name: 'eligibility', default: '' },
    { name: 'description', default: '' }
  ]
});

registerCrudRoutes({
  pathName: '/api/facilities',
  table: 'facilities',
  orderBy: 'id DESC',
  required: ['name'],
  fields: [
    { name: 'name' },
    { name: 'category', default: 'Campus Facility' },
    { name: 'location', default: '' },
    { name: 'capacity', default: '' },
    { name: 'description', default: '' },
    { name: 'image', default: '' }
  ]
});

registerCrudRoutes({
  pathName: '/api/labs',
  table: 'labs',
  orderBy: 'id DESC',
  required: ['department_id', 'name'],
  fields: [
    { name: 'department_id' },
    { name: 'name' },
    { name: 'description', default: '' },
    { name: 'equipment', default: '' },
    { name: 'image', default: '' }
  ]
});

registerCrudRoutes({
  pathName: '/api/gallery',
  table: 'gallery',
  orderBy: 'id DESC',
  required: ['title', 'image_url'],
  fields: [
    { name: 'title' },
    { name: 'category', default: 'Campus' },
    { name: 'image_url' },
    { name: 'caption', default: '' },
    { name: 'created_at', default: () => new Date().toISOString() }
  ]
});

registerCrudRoutes({
  pathName: '/api/testimonials',
  table: 'testimonials',
  orderBy: 'id DESC',
  required: ['name', 'quote'],
  fields: [
    { name: 'name' },
    { name: 'role', default: 'Alumni' },
    { name: 'batch', default: '' },
    { name: 'quote' },
    { name: 'rating', default: 5 },
    { name: 'photo_url', default: '' }
  ]
});

app.post('/api/recruiters', authMiddleware, async (req, res) => {
  try {
    const { name, logo_url, website_url, sector, tier, highest_package, avg_package, placed_count, description } = req.body;
    if (!name || !website_url) {
      return res.status(400).json({ success: false, error: 'Recruiter name and website_url are required.' });
    }
    const result = await execute(
      'INSERT INTO recruiters (name, logo_url, website_url, sector, tier, highest_package, avg_package, placed_count, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [name, logo_url || '', website_url, sector || 'IT & Software', tier || 'Tier-1', highest_package || '', avg_package || '', Number(placed_count) || 0, description || '']
    );
    const created = await queryOne('SELECT * FROM recruiters WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/recruiters/:id', authMiddleware, async (req, res) => {
  try {
    const existing = await queryOne('SELECT * FROM recruiters WHERE id = ?', [req.params.id]);
    if (!existing) return res.status(404).json({ success: false, error: 'Recruiter not found.' });
    const b = req.body;
    await execute(
      'UPDATE recruiters SET name = ?, logo_url = ?, website_url = ?, sector = ?, tier = ?, highest_package = ?, avg_package = ?, placed_count = ?, description = ? WHERE id = ?',
      [b.name ?? existing.name, b.logo_url ?? existing.logo_url, b.website_url ?? existing.website_url, b.sector ?? existing.sector, b.tier ?? existing.tier, b.highest_package ?? existing.highest_package, b.avg_package ?? existing.avg_package, b.placed_count !== undefined ? Number(b.placed_count) : existing.placed_count, b.description ?? existing.description, req.params.id]
    );
    const updated = await queryOne('SELECT * FROM recruiters WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/recruiters/:id', authMiddleware, async (req, res) => {
  try {
    const result = await execute('DELETE FROM recruiters WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Recruiter not found.' });
    res.json({ success: true, message: 'Recruiter deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/library/books', authMiddleware, async (req, res) => {
  try {
    const { title, author, isbn, department, category, copies_total, copies_available, shelf_location, cover_image, publication_year } = req.body;
    if (!title || !author) {
      return res.status(400).json({ success: false, error: 'Book title and author are required.' });
    }
    const total = Number(copies_total) || 5;
    const avail = copies_available !== undefined ? Number(copies_available) : total;
    const result = await execute(
      'INSERT INTO library_books (title, author, isbn, department, category, copies_total, copies_available, shelf_location, cover_image, publication_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [title, author, isbn || '', department || 'General', category || 'Textbook', total, avail, shelf_location || 'Central Stack', cover_image || '', Number(publication_year) || new Date().getFullYear()]
    );
    const created = await queryOne('SELECT * FROM library_books WHERE id = ?', [result.lastInsertRowid]);
    res.status(201).json({ success: true, data: created });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/library/books/:id', authMiddleware, async (req, res) => {
  try {
    await execute('DELETE FROM library_reservations WHERE book_id = ?', [req.params.id]);
    const result = await execute('DELETE FROM library_books WHERE id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ success: false, error: 'Book not found.' });
    res.json({ success: true, message: 'Book deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Fallback for SPA routing & 404
app.use((req, res) => {
  const indexPath = path.join(__dirname, '../client/dist/index.html');
  if (require('fs').existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({
      message: 'Agadi Engineering College (SKSVMACET) API Server is active.',
      endpoints: [
        '/api/health',
        '/api/stats',
        '/api/events',
        '/api/announcements',
        '/api/departments',
        '/api/departments/:id',
        '/api/recruiters',
        '/api/library/books',
        '/api/library/reserve',
        '/api/inquiries'
      ]
    });
  }
});

// Start Server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`>>> SKSVMACET Portal Server running on http://localhost:${PORT}`);
  console.log(`>>> Serving React frontend and REST API on port ${PORT}`);
});

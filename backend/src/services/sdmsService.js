const mysql = require('mysql2/promise');

let pool = null;

function getPool() {
  if (!pool) {
    const host = process.env.DB_HOST || 'student-database.cfu0qmo26gh3.ap-south-1.rds.amazonaws.com';
    const port = parseInt(process.env.DB_PORT || '3306', 10);
    const user = process.env.DB_USER || 'admin';
    const password = process.env.DB_PASSWORD || 'Student!0000';
    const database = process.env.DB_NAME || 'student_database';
    const useSsl = process.env.DB_SSL !== 'false';

    pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 10000
    });

    console.log(`🍃 SDMS MySQL Connection Pool initialized for ${database} at ${host}`);
  }
  return pool;
}

// In-memory LRU/TTL caches to eliminate repeat AWS RDS roundtrips
const searchCache = new Map();
const studentCache = new Map();
const photoCache = new Map();

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL
const PHOTO_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes TTL
const MAX_CACHE_ENTRIES = 250;

function pruneCache(cache) {
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
}

/**
 * High-performance search for SDMS students
 * Excludes multi-megabyte base64 photos from batch list for ~15x speedup
 */
async function searchStudents(query = '', limit = 20, collegeIds = []) {
  const clean = String(query || '').trim();
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 15));
  const normalizedCollegeIds = Array.isArray(collegeIds)
    ? [...new Set(collegeIds.map(Number).filter(n => !Number.isNaN(n)))]
    : [];
  const cacheKey = `${clean.toLowerCase()}:${limitNum}:${normalizedCollegeIds.slice().sort().join(',')}`;

  // 1. Return immediately from RAM cache if valid
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  try {
    const p = getPool();
    // Exclude massive blob `student_photo` in search list for fast latency & low bandwidth
    let sql = `
      SELECT 
        s.id,
        s.student_name,
        s.pin_no,
        s.admission_number,
        s.current_year,
        s.current_semester,
        s.email,
        s.college_id,
        col.code AS college_code,
        col.name AS college_name,
        r.roll_number,
        b.name AS branch_name,
        b.code AS branch_code,
        c.name AS course_name,
        c.code AS course_code,
        (CASE WHEN s.student_photo IS NOT NULL THEN 1 ELSE 0 END) AS has_photo
      FROM students s
      LEFT JOIN student_roll_numbers r ON s.id = r.student_id
      LEFT JOIN course_branches b ON s.branch_id = b.id
      LEFT JOIN courses c ON s.course_id = c.id
      LEFT JOIN colleges col ON s.college_id = col.id
    `;
    const params = [];
    const collegeFilterSql = normalizedCollegeIds.length > 0
      ? `s.college_id IN (${normalizedCollegeIds.map(() => '?').join(',')})`
      : '';

    if (clean) {
      const patternStart = `${clean}%`;
      const patternAny = `%${clean}%`;
      const patternWord = `% ${clean}%`;

      sql += `
        WHERE 
          ${collegeFilterSql ? `${collegeFilterSql} AND ` : ''}
          (s.pin_no LIKE ? OR 
          s.admission_number LIKE ? OR 
          r.roll_number LIKE ? OR
          s.student_name LIKE ?)
        ORDER BY 
          (CASE 
            WHEN LOWER(s.pin_no) = LOWER(?) OR LOWER(s.admission_number) = LOWER(?) OR LOWER(r.roll_number) = LOWER(?) OR LOWER(s.student_name) = LOWER(?) THEN 0
            WHEN s.pin_no LIKE ? OR s.admission_number LIKE ? OR r.roll_number LIKE ? THEN 1
            WHEN s.student_name LIKE ? THEN 2
            WHEN s.student_name LIKE ? THEN 3
            ELSE 4
          END),
          s.student_name ASC,
          s.id DESC
        LIMIT ?
      `;

      if (normalizedCollegeIds.length > 0) {
        params.push(...normalizedCollegeIds);
      }
      params.push(
        patternStart, patternStart, patternStart, patternAny,
        clean, clean, clean, clean,
        patternStart, patternStart, patternStart,
        patternStart, patternWord,
        limitNum
      );
    } else {
      sql += ` WHERE ${collegeFilterSql ? `${collegeFilterSql} AND ` : ''}(s.student_name IS NOT NULL AND s.student_name != '') ORDER BY s.id DESC LIMIT ?`;
      if (normalizedCollegeIds.length > 0) {
        params.push(...normalizedCollegeIds);
      }
      params.push(limitNum);
    }

    const [rows] = await p.query(sql, params);

    const formatted = rows.map(s => {
      const pin = s.pin_no || s.roll_number || s.admission_number || `STU-${s.id}`;
      const branchDisplay = s.branch_name || s.branch_code || '';
      const courseDisplay = s.course_code || s.course_name || '';
      const dept = branchDisplay && courseDisplay
        ? `${branchDisplay} (${courseDisplay})`
        : (branchDisplay || courseDisplay || 'General');

      // Use efficient dedicated browser-cached photo endpoint URL
      const photoEndpoint = s.has_photo ? `/api/sdms/students/${encodeURIComponent(pin)}/photo` : null;

      return {
        id: s.id,
        name: s.student_name || 'Student',
        student_name: s.student_name || 'Student',
        pin_no: s.pin_no || '',
        admission_number: s.admission_number || '',
        roll_number: s.roll_number || s.pin_no || s.admission_number,
        rollNo: pin,
        department: dept,
        college_id: s.college_id || null,
        college_code: s.college_code || '',
        college_name: s.college_name || '',
        year: s.current_year ? `${s.current_year}${getOrdinal(s.current_year)} Year` : '1st Year',
        semester: s.current_semester ? `Sem ${s.current_semester}` : '',
        email: s.email ? String(s.email).trim() : '',
        photo: photoEndpoint,
        image: photoEndpoint,
        photo_url: photoEndpoint,
        has_photo: !!s.has_photo,
        status: 'Active',
        source: 'SDMS Database'
      };
    });

    // Save to in-memory cache
    pruneCache(searchCache);
    searchCache.set(cacheKey, { data: formatted, timestamp: Date.now() });

    return formatted;
  } catch (err) {
    console.error('Error querying SDMS students:', err.message);
    pool = null;
    return [];
  }
}

/**
 * Get single student by PIN number, Roll Number, or Admission Number
 * Returns full profile including high-res photo for selected patron
 */
async function getStudentByPin(pinOrId, collegeIds = []) {
  const clean = String(pinOrId || '').trim();
  if (!clean) return null;

  const normalizedCollegeIds = Array.isArray(collegeIds)
    ? [...new Set(collegeIds.map(Number).filter(n => !Number.isNaN(n)))]
    : [];
  const cacheKey = `${clean.toLowerCase()}:${normalizedCollegeIds.slice().sort().join(',')}`;
  const cached = studentCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  try {
    const p = getPool();
    const collegeFilterSql = normalizedCollegeIds.length > 0
      ? ` AND s.college_id IN (${normalizedCollegeIds.map(() => '?').join(',')})`
      : '';
    const sql = `
      SELECT 
        s.*,
        r.roll_number,
        b.name AS branch_name,
        b.code AS branch_code,
        c.name AS course_name,
        c.code AS course_code,
        col.code AS college_code,
        col.name AS college_name
      FROM students s
      LEFT JOIN student_roll_numbers r ON s.id = r.student_id
      LEFT JOIN course_branches b ON s.branch_id = b.id
      LEFT JOIN courses c ON s.course_id = c.id
      LEFT JOIN colleges col ON s.college_id = col.id
      WHERE 
        (s.pin_no = ? OR 
        s.admission_number = ? OR 
        r.roll_number = ? OR 
        s.id = ?)${collegeFilterSql}
      LIMIT 1
    `;
    const queryParams = [clean, clean, clean, clean, ...normalizedCollegeIds];
    const [rows] = await p.query(sql, queryParams);
    if (!rows || rows.length === 0) return null;

    const s = rows[0];
    const pin = s.pin_no || s.roll_number || s.admission_number || `STU-${s.id}`;
    const branchDisplay = s.branch_name || s.branch_code || '';
    const courseDisplay = s.course_code || s.course_name || '';
    const dept = branchDisplay && courseDisplay
      ? `${branchDisplay} (${courseDisplay})`
      : (branchDisplay || courseDisplay || 'General');

    const photoUrl = s.student_photo || s.photo || s.image || s.student_image || s.profile_photo || s.photo_url || s.image_url || null;

    const studentObj = {
      id: s.id,
      name: s.student_name || 'Student',
      student_name: s.student_name || 'Student',
      pin_no: s.pin_no || '',
      admission_number: s.admission_number || '',
      roll_number: s.roll_number || s.pin_no || s.admission_number,
      rollNo: pin,
      department: dept,
      college_id: s.college_id || null,
      college_code: s.college_code || '',
      college_name: s.college_name || '',
      year: s.current_year ? `${s.current_year}${getOrdinal(s.current_year)} Year` : '1st Year',
      semester: s.current_semester ? `Sem ${s.current_semester}` : '',
      email: s.email ? String(s.email).trim() : '',
      photo: photoUrl,
      image: photoUrl,
      photo_url: photoUrl,
      student_photo: photoUrl,
      has_photo: !!photoUrl,
      status: 'Active',
      source: 'SDMS Database'
    };

    // Cache student profile & photo
    pruneCache(studentCache);
    studentCache.set(cacheKey, { data: studentObj, timestamp: Date.now() });
    if (s.pin_no && normalizedCollegeIds.length === 0) {
      studentCache.set(String(s.pin_no).toLowerCase(), { data: studentObj, timestamp: Date.now() });
    }

    if (photoUrl) {
      photoCache.set(cacheKey, { data: photoUrl, timestamp: Date.now() });
      if (s.pin_no) photoCache.set(String(s.pin_no).toLowerCase(), { data: photoUrl, timestamp: Date.now() });
    }

    return studentObj;
  } catch (err) {
    console.error('Error fetching SDMS student by PIN:', err.message);
    throw err;
  }
}

/**
 * Get individual photo for a student by PIN/ID (for fast browser caching)
 */
async function getStudentPhoto(pinOrId) {
  const clean = String(pinOrId || '').trim();
  if (!clean) return null;

  const cacheKey = clean.toLowerCase();
  const cached = photoCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < PHOTO_CACHE_TTL_MS)) {
    return cached.data;
  }

  try {
    const p = getPool();
    const sql = `
      SELECT s.student_photo, s.pin_no
      FROM students s
      LEFT JOIN student_roll_numbers r ON s.id = r.student_id
      WHERE s.pin_no = ? OR s.admission_number = ? OR r.roll_number = ? OR s.id = ?
      LIMIT 1
    `;
    const [rows] = await p.query(sql, [clean, clean, clean, clean]);
    const photo = rows[0]?.student_photo || null;

    if (photo) {
      pruneCache(photoCache);
      photoCache.set(cacheKey, { data: photo, timestamp: Date.now() });
      if (rows[0]?.pin_no) {
        photoCache.set(String(rows[0].pin_no).toLowerCase(), { data: photo, timestamp: Date.now() });
      }
    }

    return photo;
  } catch (err) {
    console.error('Error fetching student photo:', err.message);
    return null;
  }
}

function getOrdinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

async function getStudentFilterOptions(collegeIds = []) {
  const normalizedCollegeIds = Array.isArray(collegeIds)
    ? [...new Set(collegeIds.map(Number).filter(n => !Number.isNaN(n)))]
    : [];
  const cacheKey = `filters:${normalizedCollegeIds.slice().sort().join(',')}`;
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  try {
    const p = getPool();
    const collegeWhere = normalizedCollegeIds.length > 0
      ? `WHERE s.college_id IN (${normalizedCollegeIds.map(() => '?').join(',')})`
      : '';

    const [colleges] = await p.query(
      `SELECT DISTINCT col.id, col.name, col.code
       FROM students s
       INNER JOIN colleges col ON s.college_id = col.id
       ${collegeWhere}
       ORDER BY col.name ASC`,
      normalizedCollegeIds
    );

    const [courses] = await p.query(
      `SELECT DISTINCT c.id, c.name, c.code
       FROM students s
       INNER JOIN courses c ON s.course_id = c.id
       ${collegeWhere}
       ORDER BY c.name ASC`,
      normalizedCollegeIds
    );

    const [branches] = await p.query(
      `SELECT DISTINCT b.id, b.name, b.code, c.name AS course_name, c.code AS course_code
       FROM students s
       INNER JOIN course_branches b ON s.branch_id = b.id
       LEFT JOIN courses c ON b.course_id = c.id
       ${collegeWhere}
       ORDER BY b.name ASC`,
      normalizedCollegeIds
    );

    const [years] = await p.query(
      `SELECT DISTINCT s.current_year AS year_num
       FROM students s
       ${collegeWhere ? `${collegeWhere} AND` : 'WHERE'} s.current_year IS NOT NULL AND s.current_year > 0
       ORDER BY s.current_year ASC`,
      normalizedCollegeIds
    );

    const result = {
      colleges: colleges.map(c => ({ id: c.id, name: c.name, code: c.code })),
      courses: courses.map(c => ({ id: c.id, name: c.name || c.code, code: c.code || c.name })),
      branches: branches.map(b => ({
        id: b.id,
        name: b.name || b.code,
        code: b.code || b.name,
        course_name: b.course_name || '',
        course_code: b.course_code || ''
      })),
      years: years.map(y => Number(y.year_num)).filter(n => !Number.isNaN(n))
    };

    pruneCache(searchCache);
    searchCache.set(cacheKey, { data: result, timestamp: Date.now() });
    return result;
  } catch (err) {
    console.error('Error fetching SDMS filter options:', err.message);
    return { colleges: [], courses: [], branches: [], years: [] };
  }
}

async function getStudentsDirectory({
  search = '',
  page = 1,
  limit = 50,
  collegeIds = [],
  college = '',
  course = '',
  branch = '',
  year = ''
} = {}) {
  const clean = String(search || '').trim();
  const cleanCollege = String(college || '').trim();
  const cleanCourse = String(course || '').trim();
  const cleanBranch = String(branch || '').trim();
  const cleanYear = String(year || '').trim();
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const offset = (pageNum - 1) * limitNum;
  const normalizedCollegeIds = Array.isArray(collegeIds)
    ? [...new Set(collegeIds.map(Number).filter(n => !Number.isNaN(n)))]
    : [];

  const cacheKey = `dir:${clean.toLowerCase()}:${cleanCollege}:${cleanCourse.toLowerCase()}:${cleanBranch.toLowerCase()}:${cleanYear}:${pageNum}:${limitNum}:${normalizedCollegeIds.slice().sort().join(',')}`;
  const cached = searchCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  try {
    const p = getPool();
    const whereParts = ['(s.student_name IS NOT NULL AND s.student_name != \'\')'];
    const whereParams = [];

    if (normalizedCollegeIds.length > 0) {
      whereParts.push(`s.college_id IN (${normalizedCollegeIds.map(() => '?').join(',')})`);
      whereParams.push(...normalizedCollegeIds);
    }

    if (cleanCollege) {
      const colIdNum = Number(cleanCollege);
      if (!Number.isNaN(colIdNum)) {
        whereParts.push('s.college_id = ?');
        whereParams.push(colIdNum);
      } else {
        whereParts.push('(col.code = ? OR col.name = ?)');
        whereParams.push(cleanCollege, cleanCollege);
      }
    }

    if (cleanCourse) {
      whereParts.push('(c.name = ? OR c.code = ?)');
      whereParams.push(cleanCourse, cleanCourse);
    }

    if (cleanBranch) {
      whereParts.push('(b.name = ? OR b.code = ?)');
      whereParams.push(cleanBranch, cleanBranch);
    }

    if (cleanYear) {
      const yrNum = parseInt(cleanYear, 10);
      if (!Number.isNaN(yrNum)) {
        whereParts.push('s.current_year = ?');
        whereParams.push(yrNum);
      }
    }

    if (clean) {
      const patternStart = `${clean}%`;
      const patternAny = `%${clean}%`;
      whereParts.push(`(s.pin_no LIKE ? OR s.admission_number LIKE ? OR r.roll_number LIKE ? OR s.student_name LIKE ?)`);
      whereParams.push(patternStart, patternStart, patternStart, patternAny);
    }

    const whereSql = `WHERE ${whereParts.join(' AND ')}`;
    const joinsSql = `
      FROM students s
      LEFT JOIN student_roll_numbers r ON s.id = r.student_id
      LEFT JOIN course_branches b ON s.branch_id = b.id
      LEFT JOIN courses c ON s.course_id = c.id
      LEFT JOIN colleges col ON s.college_id = col.id
    `;

    const [[countRow]] = await p.query(
      `SELECT COUNT(DISTINCT s.id) AS total ${joinsSql} ${whereSql}`,
      whereParams
    );
    const total = Number(countRow?.total || 0);

    const dataSql = `
      SELECT
        s.id,
        s.student_name,
        s.pin_no,
        s.admission_number,
        s.current_year,
        s.current_semester,
        s.email,
        s.college_id,
        col.code AS college_code,
        col.name AS college_name,
        r.roll_number,
        b.name AS branch_name,
        b.code AS branch_code,
        c.name AS course_name,
        c.code AS course_code,
        (CASE WHEN s.student_photo IS NOT NULL THEN 1 ELSE 0 END) AS has_photo
      ${joinsSql}
      ${whereSql}
      ORDER BY s.student_name ASC, s.id DESC
      LIMIT ? OFFSET ?
    `;

    const [rows] = await p.query(dataSql, [...whereParams, limitNum, offset]);
    const seenIds = new Set();
    let students = [];
    for (const s of rows) {
      if (seenIds.has(s.id)) continue;
      seenIds.add(s.id);
      const pin = s.pin_no || s.roll_number || s.admission_number || `STU-${s.id}`;
      const branchDisplay = s.branch_name || s.branch_code || '';
      const courseDisplay = s.course_code || s.course_name || '';
      const dept = branchDisplay && courseDisplay
        ? `${branchDisplay} (${courseDisplay})`
        : (branchDisplay || courseDisplay || 'General');
      const photoEndpoint = s.has_photo ? `/api/sdms/students/${encodeURIComponent(pin)}/photo` : null;

      students.push({
        id: s.id,
        name: s.student_name || 'Student',
        student_name: s.student_name || 'Student',
        pin_no: s.pin_no || '',
        admission_number: s.admission_number || '',
        roll_number: s.roll_number || s.pin_no || s.admission_number,
        rollNo: pin,
        department: dept,
        branch_name: branchDisplay,
        course_name: courseDisplay,
        college_id: s.college_id || null,
        college_code: s.college_code || '',
        college_name: s.college_name || '',
        year: s.current_year ? `${s.current_year}${getOrdinal(s.current_year)} Year` : '1st Year',
        semester: s.current_semester ? `Sem ${s.current_semester}` : '',
        email: s.email ? String(s.email).trim() : '',
        photo: photoEndpoint,
        has_photo: !!s.has_photo,
        status: 'Active'
      });
    }

    let effectiveTotal = total;
    if (clean) {
      const cleanLower = clean.toLowerCase();
      const exactMatches = students.filter(st =>
        String(st.pin_no || '').trim().toLowerCase() === cleanLower ||
        String(st.roll_number || '').trim().toLowerCase() === cleanLower ||
        String(st.admission_number || '').trim().toLowerCase() === cleanLower ||
        String(st.rollNo || '').trim().toLowerCase() === cleanLower
      );
      if (exactMatches.length > 0) {
        students = exactMatches;
        effectiveTotal = exactMatches.length;
      }
    }

    const result = {
      total: effectiveTotal,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.max(1, Math.ceil(effectiveTotal / limitNum)),
      students
    };

    pruneCache(searchCache);
    searchCache.set(cacheKey, { data: result, timestamp: Date.now() });
    return result;
  } catch (err) {
    console.error('Error querying SDMS students directory:', err.message);
    return { total: 0, page: pageNum, limit: limitNum, totalPages: 1, students: [], error: err.message };
  }
}

module.exports = {
  getPool,
  searchStudents,
  getStudentFilterOptions,
  getStudentsDirectory,
  getStudentByPin,
  getStudentPhoto
};

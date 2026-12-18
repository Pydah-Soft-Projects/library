const mongoose = require('mongoose');
const sdmsService = require('../services/sdmsService');
const Library = require('../models/Library');

const libraryCollegeCache = new Map();
const LIBRARY_COLLEGE_CACHE_TTL_MS = 60 * 1000;

async function resolveCollegeIdsForLibrary(libraryId) {
  if (!libraryId || !mongoose.Types.ObjectId.isValid(libraryId)) return [];
  const key = String(libraryId);
  const cached = libraryCollegeCache.get(key);
  if (cached && (Date.now() - cached.ts < LIBRARY_COLLEGE_CACHE_TTL_MS)) {
    return cached.ids;
  }
  const lib = await Library.findById(libraryId).select('mapped_colleges').lean();
  const ids = (!lib || !Array.isArray(lib.mapped_colleges))
    ? []
    : lib.mapped_colleges.map(c => Number(c.id)).filter(n => !Number.isNaN(n));
  libraryCollegeCache.set(key, { ids, ts: Date.now() });
  return ids;
}

async function getStudents(req, res) {
  try {
    const { search = '', limit = 30, library_id } = req.query;
    const effectiveLibId = library_id || req.user?.library_id || null;
    const collegeIds = await resolveCollegeIdsForLibrary(effectiveLibId);
    if (effectiveLibId && collegeIds.length === 0) {
      return res.json({ total: 0, students: [] });
    }
    const students = await sdmsService.searchStudents(search, limit, collegeIds);
    res.json({
      total: students.length,
      students
    });
  } catch (err) {
    console.error('SDMS getStudents controller error:', err.message);
    res.json({ total: 0, students: [], error: err.message });
  }
}

async function getStudentByPin(req, res) {
  try {
    const { pin } = req.params;
    const { library_id } = req.query || {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    const collegeIds = await resolveCollegeIdsForLibrary(effectiveLibId);
    if (effectiveLibId && collegeIds.length === 0) {
      return res.status(404).json({ error: 'No colleges are mapped to this library yet.' });
    }
    const student = await sdmsService.getStudentByPin(pin, collegeIds);
    if (!student) {
      return res.status(404).json({ error: `Student with PIN / Roll Number "${pin}" not found in SDMS for this library.` });
    }
    res.json({ student });
  } catch (err) {
    console.error('SDMS getStudentByPin controller error:', err.message);
    res.status(500).json({ error: 'Failed to lookup student in SDMS: ' + err.message });
  }
}

async function getStudentPhoto(req, res) {
  try {
    const photo = await sdmsService.getStudentPhoto(req.params.pin);
    if (!photo) {
      return res.status(404).json({ error: 'Student photo not found.' });
    }

    const binaryPhoto = Buffer.isBuffer(photo)
      ? photo
      : Buffer.isBuffer(photo?.buffer)
        ? photo.buffer
        : Buffer.isBuffer(photo?.data)
          ? photo.data
          : null;
    if (binaryPhoto) {
      res.type(photo?.contentType || photo?.mimetype || 'image/jpeg').send(binaryPhoto);
      return;
    }

    const value = typeof photo === 'string'
      ? photo.trim()
      : typeof photo?.data === 'string' ? photo.data.trim() : '';
    if (!value) {
      return res.status(404).json({ error: 'Student photo format is not supported.' });
    }
    if (/^https?:\/\//i.test(value)) {
      return res.redirect(302, value);
    }
    const dataUrl = value.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s);
    const contentType = dataUrl?.[1] || photo?.contentType || photo?.mimetype || 'image/jpeg';
    const base64 = dataUrl ? dataUrl[2] : value;
    res.type(contentType).send(Buffer.from(base64, 'base64'));
  } catch (err) {
    console.error('SDMS getStudentPhoto controller error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve student photo.' });
  }
}

async function getStudentsDirectory(req, res) {
  try {
    const { search = '', page = 1, limit = 50, library_id, college = '', course = '', branch = '', year = '' } = req.query;
    const effectiveLibId = library_id || req.user?.library_id || null;
    const collegeIds = await resolveCollegeIdsForLibrary(effectiveLibId);
    if (effectiveLibId && collegeIds.length === 0) {
      return res.json({ total: 0, page: 1, limit: Number(limit) || 50, totalPages: 1, students: [] });
    }
    const result = await sdmsService.getStudentsDirectory({ search, page, limit, collegeIds, college, course, branch, year });
    res.json(result);
  } catch (err) {
    console.error('SDMS getStudentsDirectory controller error:', err.message);
    res.json({ total: 0, page: 1, limit: 50, totalPages: 1, students: [], error: err.message });
  }
}

async function getStudentFilters(req, res) {
  try {
    const { library_id } = req.query;
    const effectiveLibId = library_id || req.user?.library_id || null;
    const collegeIds = await resolveCollegeIdsForLibrary(effectiveLibId);
    if (effectiveLibId && collegeIds.length === 0) {
      return res.json({ colleges: [], courses: [], branches: [], years: [] });
    }
    const filters = await sdmsService.getStudentFilterOptions(collegeIds);
    res.json(filters);
  } catch (err) {
    console.error('SDMS getStudentFilters controller error:', err.message);
    res.json({ colleges: [], courses: [], branches: [], years: [] });
  }
}

module.exports = {
  getStudents,
  getStudentsDirectory,
  getStudentFilters,
  getStudentByPin,
  getStudentPhoto
};

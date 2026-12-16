const Library = require('../models/Library');
const { getPool } = require('../services/sdmsService');
const { logAudit } = require('../services/auditService');

async function getLibraries(req, res) {
  try {
    const libraries = await Library.find().sort({ created_at: -1 }).lean();
    res.json({
      total: libraries.length,
      libraries: libraries.map(lib => ({
        ...lib,
        id: lib._id.toString()
      }))
    });
  } catch (err) {
    console.error('Error fetching libraries:', err.message);
    res.status(500).json({ error: 'Failed to retrieve libraries' });
  }
}

async function createLibrary(req, res) {
  try {
    const { name, code, description = '', is_active = true } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Library name is required.' });
    }
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: 'Library code is required.' });
    }

    const cleanName = String(name).trim();
    const cleanCode = String(code).trim().toUpperCase();

    const existing = await Library.findOne({
      $or: [
        { name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } },
        { code: cleanCode }
      ]
    });

    if (existing) {
      return res.status(409).json({
        error: existing.code === cleanCode
          ? `A library with code "${cleanCode}" already exists.`
          : `A library named "${cleanName}" already exists.`
      });
    }

    const library = await Library.create({
      name: cleanName,
      code: cleanCode,
      description: String(description || '').trim(),
      is_active: Boolean(is_active)
    });

    await logAudit({
      actor_id: req.user?.patron_id || 'ADMIN',
      action_key: 'library.create',
      target_resource: 'LIBRARY',
      payload: { name: library.name, code: library.code }
    }).catch(() => {});

    res.status(201).json({
      message: `Library "${library.name}" created successfully.`,
      library: { ...library.toObject(), id: library._id.toString() }
    });
  } catch (err) {
    console.error('Error creating library:', err.message);
    res.status(500).json({ error: 'Failed to create library: ' + err.message });
  }
}

async function updateLibrary(req, res) {
  try {
    const { id } = req.params;
    const library = await Library.findById(id);
    if (!library) {
      return res.status(404).json({ error: 'Library not found.' });
    }

    const {
      name,
      code,
      mapped_colleges,
      mapped_staff,
      description,
      is_active
    } = req.body || {};

    if (name !== undefined && String(name).trim()) {
      library.name = String(name).trim();
    }
    if (code !== undefined && String(code).trim()) {
      library.code = String(code).trim().toUpperCase();
    }
    if (Array.isArray(mapped_colleges)) {
      const seen = new Set();
      const cleanedColleges = mapped_colleges
        .filter(c => c && c.id !== undefined && (c.code || c.id !== undefined))
        .map(c => ({
          id: Number(c.id),
          code: String(c.code || c.id).trim()
        }))
        .filter(c => {
          if (Number.isNaN(c.id) || !c.code || seen.has(c.id)) return false;
          seen.add(c.id);
          return true;
        });

      const collegeIds = cleanedColleges.map(c => c.id);
      if (collegeIds.length > 0) {
        const conflictingLibraries = await Library.find({
          _id: { $ne: library._id },
          'mapped_colleges.id': { $in: collegeIds }
        }).lean();

        if (conflictingLibraries.length > 0) {
          const conflictLib = conflictingLibraries[0];
          const conflictCol = (conflictLib.mapped_colleges || []).find(mc => collegeIds.includes(Number(mc.id)));
          return res.status(409).json({
            error: `College "${conflictCol?.code || conflictCol?.id}" is already linked to "${conflictLib.name}". One college can only be linked to a single library.`
          });
        }
      }

      library.mapped_colleges = cleanedColleges;
    }
    if (Array.isArray(mapped_staff)) {
      library.mapped_staff = mapped_staff
        .filter(s => s && s.emp_no)
        .map(s => ({
          emp_no: String(s.emp_no).trim(),
          full_name: String(s.full_name || s.employee_name || 'Staff').trim(),
          department: String(s.department || 'General').trim(),
          role: String(s.role || 'Librarian').trim()
        }));
    }
    if (description !== undefined) library.description = String(description || '').trim();
    if (is_active !== undefined) library.is_active = Boolean(is_active);

    await library.save();

    await logAudit({
      actor_id: req.user?.patron_id || 'ADMIN',
      action_key: 'library.update',
      target_resource: 'LIBRARY',
      payload: {
        id: library._id.toString(),
        name: library.name,
        mapped_colleges: (library.mapped_colleges || []).map(c => c.code)
      }
    }).catch(() => {});

    res.json({
      message: `Library "${library.name}" updated successfully.`,
      library: { ...library.toObject(), id: library._id.toString() }
    });
  } catch (err) {
    console.error('Error updating library:', err.message);
    res.status(500).json({ error: 'Failed to update library: ' + err.message });
  }
}

async function deleteLibrary(req, res) {
  try {
    const { id } = req.params;
    const deleted = await Library.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Library not found.' });
    }

    await logAudit({
      actor_id: req.user?.patron_id || 'ADMIN',
      action_key: 'library.delete',
      target_resource: 'LIBRARY',
      payload: { id, name: deleted.name }
    }).catch(() => {});

    res.json({ message: `Library "${deleted.name}" deleted successfully.` });
  } catch (err) {
    console.error('Error deleting library:', err.message);
    res.status(500).json({ error: 'Failed to delete library: ' + err.message });
  }
}

async function getAvailableColleges(req, res) {
  try {
    const p = getPool();
    const [rows] = await p.query(
      'SELECT id, name, code, is_active FROM colleges WHERE is_active = 1 OR is_active IS NULL ORDER BY name ASC'
    );
    const colleges = (rows || []).map(c => ({
      id: Number(c.id),
      name: String(c.name || '').trim(),
      code: String(c.code || '').trim()
    })).filter(c => c.name);

    res.json({ colleges });
  } catch (err) {
    console.error('Error fetching SDMS colleges:', err.message);
    res.status(500).json({ error: 'Failed to fetch available colleges from SDMS', colleges: [] });
  }
}

async function getScopedLibraryData(req, res) {
  try {
    const { id } = req.params;
    const library = await Library.findById(id).lean();
    if (!library) {
      return res.status(404).json({ error: 'Library not found.' });
    }

    const mappedColleges = Array.isArray(library.mapped_colleges) ? library.mapped_colleges : [];
    const collegeIds = mappedColleges.map(c => Number(c.id)).filter(n => !Number.isNaN(n));
    let scopedStudents = [];

    if (collegeIds.length > 0) {
      try {
        const p = getPool();
        const placeholders = collegeIds.map(() => '?').join(',');
        const [students] = await p.query(
          `SELECT s.id, s.student_name, s.pin_no, r.roll_number, col.name AS college_name, col.code AS college_code
           FROM students s
           LEFT JOIN student_roll_numbers r ON s.id = r.student_id
           LEFT JOIN colleges col ON s.college_id = col.id
           WHERE s.college_id IN (${placeholders})
           ORDER BY s.id DESC
           LIMIT 25`,
          collegeIds
        );
        scopedStudents = (students || []).map(s => ({
          id: s.id,
          name: s.student_name || 'Student',
          pin_no: s.pin_no || s.roll_number || `STU-${s.id}`,
          college_name: s.college_name || s.college_code || 'College'
        }));
      } catch (err) {
        console.warn('SDMS scoped college students lookup error:', err.message);
      }
    }

    res.json({
      library: { ...library, id: library._id.toString() },
      mapped_colleges: mappedColleges,
      scoped_students: scopedStudents
    });
  } catch (err) {
    console.error('Error fetching scoped library data:', err.message);
    res.status(500).json({ error: 'Failed to load scoped library data' });
  }
}

module.exports = {
  getLibraries,
  createLibrary,
  updateLibrary,
  deleteLibrary,
  getAvailableColleges,
  getScopedLibraryData
};

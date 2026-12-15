const Library = require('../models/Library');
const { getPool } = require('../services/sdmsService');
const { logAudit } = require('../services/auditService');

const FALLBACK_PROGRAMS = [
  { name: 'B.Tech', code: 'BTECH', branches: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'IT', 'AI & ML'] },
  { name: 'Pharmacy', code: 'PHARM', branches: ['B.Pharm', 'M.Pharm', 'Pharm.D'] },
  { name: 'M.Tech', code: 'MTECH', branches: ['CSE', 'VLSI', 'Power Systems'] },
  { name: 'Diploma', code: 'DIP', branches: ['DCSE', 'DECE', 'DEEE', 'DMECH'] },
  { name: 'MBA', code: 'MBA', branches: ['Finance', 'HR', 'Marketing'] },
  { name: 'MCA', code: 'MCA', branches: ['Computer Applications'] }
];

function normalizeProgramName(val) {
  return String(val || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function programMatches(assignedList, candidateName, candidateCode) {
  const normCandidateName = normalizeProgramName(candidateName);
  const normCandidateCode = normalizeProgramName(candidateCode);
  return assignedList.some((assigned) => {
    const normAssigned = normalizeProgramName(assigned);
    if (!normAssigned) return false;
    return (
      normCandidateName === normAssigned ||
      normCandidateCode === normAssigned ||
      (normCandidateName && (normCandidateName.includes(normAssigned) || normAssigned.includes(normCandidateName))) ||
      (normCandidateCode && (normCandidateCode.includes(normAssigned) || normAssigned.includes(normCandidateCode)))
    );
  });
}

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
    const { name, code, assigned_programs, location = '', description = '', is_active = true } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Library name is required.' });
    }
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: 'Library code is required.' });
    }
    if (!Array.isArray(assigned_programs) || assigned_programs.length === 0) {
      return res.status(400).json({ error: 'Please assign at least one course/program (e.g., B.Tech or Pharmacy) to this library.' });
    }

    const cleanName = String(name).trim();
    const cleanCode = String(code).trim().toUpperCase();
    const cleanPrograms = [...new Set(assigned_programs.map(p => String(p).trim()).filter(Boolean))];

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
      assigned_programs: cleanPrograms,
      location: String(location || '').trim(),
      description: String(description || '').trim(),
      is_active: Boolean(is_active)
    });

    await logAudit({
      actor_id: req.user?.patron_id || 'ADMIN',
      action_key: 'library.create',
      target_resource: 'LIBRARY',
      payload: { name: library.name, code: library.code, assigned_programs: library.assigned_programs }
    }).catch(() => {});

    res.status(201).json({
      message: `Library "${library.name}" created and scoped to ${library.assigned_programs.join(', ')}.`,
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
      assigned_programs,
      mapped_branches,
      mapped_staff,
      location,
      description,
      is_active
    } = req.body || {};

    if (name !== undefined && String(name).trim()) {
      library.name = String(name).trim();
    }
    if (code !== undefined && String(code).trim()) {
      library.code = String(code).trim().toUpperCase();
    }
    if (Array.isArray(assigned_programs)) {
      const cleanPrograms = [...new Set(assigned_programs.map(p => String(p).trim()).filter(Boolean))];
      if (cleanPrograms.length === 0) {
        return res.status(400).json({ error: 'At least one program/course must remain assigned.' });
      }
      library.assigned_programs = cleanPrograms;
    }
    if (Array.isArray(mapped_branches)) {
      library.mapped_branches = [...new Set(mapped_branches.map(b => String(b).trim()).filter(Boolean))];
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
    if (location !== undefined) library.location = String(location || '').trim();
    if (description !== undefined) library.description = String(description || '').trim();
    if (is_active !== undefined) library.is_active = Boolean(is_active);

    await library.save();

    await logAudit({
      actor_id: req.user?.patron_id || 'ADMIN',
      action_key: 'library.update',
      target_resource: 'LIBRARY',
      payload: { id: library._id.toString(), name: library.name, assigned_programs: library.assigned_programs }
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

async function getAvailablePrograms(req, res) {
  const programsMap = new Map();

  // 1. Seed with SDMS live courses & branches if available
  try {
    const p = getPool();
    const [courses] = await p.query('SELECT id, name, code FROM courses ORDER BY name ASC');
    const [branches] = await p.query('SELECT id, course_id, name, code FROM course_branches ORDER BY name ASC');

    for (const c of courses) {
      const label = String(c.name || c.code || '').trim();
      if (!label) continue;
      const key = normalizeProgramName(label);
      const courseBranches = branches
        .filter(b => b.course_id === c.id)
        .map(b => String(b.name || b.code || '').trim())
        .filter(Boolean);

      programsMap.set(key, {
        name: label,
        code: String(c.code || label).trim().toUpperCase(),
        branches: [...new Set(courseBranches)],
        source: 'SDMS'
      });
    }
  } catch (err) {
    console.warn('SDMS courses lookup fallback:', err.message);
  }

  // 2. Ensure standard institutional courses exist if SDMS returned none
  if (programsMap.size === 0) {
    for (const item of FALLBACK_PROGRAMS) {
      programsMap.set(normalizeProgramName(item.name), {
        ...item,
        source: 'Standard'
      });
    }
  }

  res.json({
    programs: Array.from(programsMap.values())
  });
}

async function getScopedLibraryData(req, res) {
  try {
    const { id } = req.params;
    const library = await Library.findById(id).lean();
    if (!library) {
      return res.status(404).json({ error: 'Library not found.' });
    }

    const assigned = library.assigned_programs || [];
    const scopedBranches = new Set(library.mapped_branches || []);
    let scopedStudents = [];

    // Fetch strictly scoped branches & sample students from SDMS matching ONLY assigned_programs
    try {
      const p = getPool();
      const [courses] = await p.query('SELECT id, name, code FROM courses');
      const matchingCourseIds = courses
        .filter(c => programMatches(assigned, c.name, c.code))
        .map(c => c.id);

      if (matchingCourseIds.length > 0) {
        const placeholders = matchingCourseIds.map(() => '?').join(',');
        const [branches] = await p.query(
          `SELECT id, name, code FROM course_branches WHERE course_id IN (${placeholders}) ORDER BY name ASC`,
          matchingCourseIds
        );
        branches.forEach(b => {
          const bName = String(b.name || b.code || '').trim();
          if (bName) scopedBranches.add(bName);
        });

        const [students] = await p.query(
          `SELECT s.id, s.student_name, s.pin_no, r.roll_number, b.name AS branch_name, c.name AS course_name, c.code AS course_code
           FROM students s
           LEFT JOIN student_roll_numbers r ON s.id = r.student_id
           LEFT JOIN course_branches b ON s.branch_id = b.id
           LEFT JOIN courses c ON s.course_id = c.id
           WHERE s.course_id IN (${placeholders})
           ORDER BY s.id DESC
           LIMIT 25`,
          matchingCourseIds
        );
        scopedStudents = students.map(s => ({
          id: s.id,
          name: s.student_name || 'Student',
          pin_no: s.pin_no || s.roll_number || `STU-${s.id}`,
          branch_name: s.branch_name || 'General',
          course_name: s.course_name || s.course_code || assigned[0]
        }));
      }
    } catch (err) {
      console.warn('SDMS scoped data fallback:', err.message);
    }

    // Also include fallback branches strictly for matching assigned programs if none came from SDMS
    for (const fb of FALLBACK_PROGRAMS) {
      if (programMatches(assigned, fb.name, fb.code)) {
        fb.branches.forEach(b => scopedBranches.add(b));
      }
    }

    res.json({
      library: { ...library, id: library._id.toString() },
      assigned_programs: assigned,
      available_branches: Array.from(scopedBranches).sort(),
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
  getAvailablePrograms,
  getScopedLibraryData
};

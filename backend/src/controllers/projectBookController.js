const mongoose = require('mongoose');
const ProjectBook = require('../models/ProjectBook');
const Library = require('../models/Library');

const VALID_COURSES = {
  'M.Pharmacy': ['4-1', '4-2'],
  'PharmD': ['5th Year'],
  'B.Tech': ['4-1', '4-2'],
  'Degree': ['5th Sem', '6th Sem', '3rd Year']
};

const ALL_COURSES = Object.keys(VALID_COURSES);

function getAllowedCoursesForLibrary(lib) {
  if (!lib) return ALL_COURSES;
  const descriptor = `${lib.code || ''} ${lib.name || ''}`.toLowerCase();
  if (/pharm/.test(descriptor)) {
    return ['M.Pharmacy', 'PharmD'];
  }
  return ['B.Tech', 'Degree'];
}

async function resolveLibrary(libraryId) {
  if (!libraryId || !mongoose.Types.ObjectId.isValid(libraryId)) return null;
  return Library.findById(libraryId).lean();
}

async function getProjectBooks(req, res) {
  try {
    const { library_id, course, year_sem, q } = req.query || {};
    const query = {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(effectiveLibId);
    const allowedCourses = getAllowedCoursesForLibrary(resolvedLib);

    if (resolvedLib) {
      query.library_id = resolvedLib._id;
    }
    if (course && VALID_COURSES[course]) {
      if (!allowedCourses.includes(course)) {
        return res.json({ total: 0, projectBooks: [] });
      }
      query.course = course;
    } else if (resolvedLib) {
      query.course = { $in: allowedCourses };
    }

    if (year_sem) {
      query.year_sem = year_sem;
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { student_id: rx },
        { student_name: rx },
        { title: rx },
        { guide_name: rx }
      ];
    }

    const items = await ProjectBook.find(query).sort({ created_at: -1 }).lean();
    res.json({
      total: items.length,
      projectBooks: items.map(item => ({
        ...item,
        id: item._id.toString(),
        _id: item._id.toString(),
        library_id: item.library_id ? item.library_id.toString() : null
      }))
    });
  } catch (err) {
    console.error('Error fetching project books:', err);
    res.status(500).json({ error: 'Failed to load project books' });
  }
}

async function createProjectBook(req, res) {
  try {
    const { course, year_sem, student_id, student_name, title, guide_name, fee, library_id } = req.body || {};

    if (!course || !VALID_COURSES[course]) {
      return res.status(400).json({ error: `Course must be one of: ${ALL_COURSES.join(', ')}.` });
    }
    if (!year_sem || !VALID_COURSES[course].includes(year_sem)) {
      return res.status(400).json({
        error: `Invalid year/semester for ${course}. Allowed: ${VALID_COURSES[course].join(', ')}.`
      });
    }
    if (!student_id || !String(student_id).trim()) {
      return res.status(400).json({ error: 'Student ID Number is required.' });
    }
    if (!student_name || !String(student_name).trim()) {
      return res.status(400).json({ error: 'Student Name is required.' });
    }
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Project Title is required.' });
    }
    if (!guide_name || !String(guide_name).trim()) {
      return res.status(400).json({ error: 'Guide Name is required.' });
    }

    const effectiveLibId = library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(effectiveLibId);
    const allowedCourses = getAllowedCoursesForLibrary(resolvedLib);
    if (resolvedLib && !allowedCourses.includes(course)) {
      return res.status(403).json({
        error: `Library "${resolvedLib.name}" is restricted to ${allowedCourses.join(' and ')} project books only.`
      });
    }

    const created = await ProjectBook.create({
      course,
      year_sem,
      student_id: String(student_id).trim(),
      student_name: String(student_name).trim(),
      title: String(title).trim(),
      guide_name: String(guide_name).trim(),
      fee: Math.max(0, Number(fee) || 0),
      library_id: resolvedLib ? resolvedLib._id : null,
      library_name: resolvedLib ? resolvedLib.name : '',
      library_code: resolvedLib ? resolvedLib.code : ''
    });

    res.status(201).json({
      message: 'Project book added successfully.',
      projectBook: {
        ...created.toObject(),
        id: created._id.toString(),
        _id: created._id.toString(),
        library_id: created.library_id ? created.library_id.toString() : null
      }
    });
  } catch (err) {
    console.error('Error creating project book:', err);
    res.status(500).json({ error: 'Failed to create project book: ' + err.message });
  }
}

async function updateProjectBook(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid project book ID' });
    }
    const existing = await ProjectBook.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Project book not found' });
    }

    const { course, year_sem, student_id, student_name, title, guide_name, fee } = req.body || {};
    const nextCourse = course || existing.course;
    const nextYearSem = year_sem || existing.year_sem;

    if (!VALID_COURSES[nextCourse] || !VALID_COURSES[nextCourse].includes(nextYearSem)) {
      return res.status(400).json({ error: `Invalid course/year combination (${nextCourse} / ${nextYearSem}).` });
    }

    const libId = existing.library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(libId);
    const allowedCourses = getAllowedCoursesForLibrary(resolvedLib);
    if (resolvedLib && !allowedCourses.includes(nextCourse)) {
      return res.status(403).json({
        error: `Library "${resolvedLib.name}" is restricted to ${allowedCourses.join(' and ')} project books only.`
      });
    }

    existing.course = nextCourse;
    existing.year_sem = nextYearSem;
    if (student_id !== undefined) existing.student_id = String(student_id).trim();
    if (student_name !== undefined) existing.student_name = String(student_name).trim();
    if (title !== undefined) existing.title = String(title).trim();
    if (guide_name !== undefined) existing.guide_name = String(guide_name).trim();
    if (fee !== undefined) existing.fee = Math.max(0, Number(fee) || 0);

    await existing.save();

    res.json({
      message: 'Project book updated successfully.',
      projectBook: {
        ...existing.toObject(),
        id: existing._id.toString(),
        _id: existing._id.toString(),
        library_id: existing.library_id ? existing.library_id.toString() : null
      }
    });
  } catch (err) {
    console.error('Error updating project book:', err);
    res.status(500).json({ error: 'Failed to update project book: ' + err.message });
  }
}

async function deleteProjectBook(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid project book ID' });
    }
    const deleted = await ProjectBook.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Project book not found' });
    }
    res.json({ message: 'Project book deleted successfully.' });
  } catch (err) {
    console.error('Error deleting project book:', err);
    res.status(500).json({ error: 'Failed to delete project book: ' + err.message });
  }
}

module.exports = {
  getProjectBooks,
  createProjectBook,
  updateProjectBook,
  deleteProjectBook
};

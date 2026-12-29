const mongoose = require('mongoose');
const ProjectBook = require('../models/ProjectBook');
const Library = require('../models/Library');

const PHARMACY_COURSES = ['M.Pharmacy', 'PharmD', 'B.Pharmacy'];
const ENGG_COURSES = ['B.Tech', 'M.Tech', 'Degree'];

function getDisallowedCoursesForLibrary(lib) {
  if (!lib) return [];
  const descriptor = `${lib.code || ''} ${lib.name || ''}`.toLowerCase();
  if (/pharm/.test(descriptor)) {
    return ENGG_COURSES;
  }
  return PHARMACY_COURSES;
}

async function resolveLibrary(libraryId) {
  if (!libraryId || !mongoose.Types.ObjectId.isValid(libraryId)) return null;
  return Library.findById(libraryId).lean();
}

async function getProjectBooks(req, res) {
  try {
    const { library_id, course, year_sem, academic_year, q } = req.query || {};
    const query = {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(effectiveLibId);
    const disallowedCourses = getDisallowedCoursesForLibrary(resolvedLib);

    if (resolvedLib) {
      query.library_id = resolvedLib._id;
    }
    if (course && String(course).trim()) {
      const cleanCourse = String(course).trim();
      if (disallowedCourses.includes(cleanCourse)) {
        return res.json({ total: 0, projectBooks: [] });
      }
      query.course = cleanCourse;
    } else if (disallowedCourses.length > 0) {
      query.course = { $nin: disallowedCourses };
    }

    if (year_sem && String(year_sem).trim()) {
      query.year_sem = String(year_sem).trim();
    }
    if (academic_year && String(academic_year).trim()) {
      query.academic_year = String(academic_year).trim();
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { student_id: rx },
        { student_name: rx },
        { 'members.student_id': rx },
        { 'members.student_name': rx },
        { title: rx },
        { guide_name: rx },
        { course: rx }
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
    const { course, year_sem, student_id, student_name, members, title, guide_name, academic_year, library_id } = req.body || {};

    if (!course || !String(course).trim()) {
      return res.status(400).json({ error: 'Course is required.' });
    }
    if (!year_sem || !String(year_sem).trim()) {
      return res.status(400).json({ error: 'Year / Semester is required.' });
    }

    let normalizedMembers = Array.isArray(members)
      ? members
          .map(m => ({
            student_id: String(m?.student_id || '').trim(),
            student_name: String(m?.student_name || '').trim()
          }))
          .filter(m => m.student_id || m.student_name)
      : [];

    if (normalizedMembers.length === 0 && (student_id || student_name)) {
      normalizedMembers = [
        {
          student_id: String(student_id || '').trim(),
          student_name: String(student_name || '').trim()
        }
      ];
    }

    if (normalizedMembers.length === 0) {
      return res.status(400).json({ error: 'At least 1 student member is required.' });
    }
    if (normalizedMembers.length > 5) {
      return res.status(400).json({ error: 'Maximum 5 student members allowed per project book.' });
    }
    if (normalizedMembers.some(m => !m.student_id || !m.student_name)) {
      return res.status(400).json({ error: 'Every member must have both Student ID Number and Name.' });
    }
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Project Title is required.' });
    }
    if (!guide_name || !String(guide_name).trim()) {
      return res.status(400).json({ error: 'Guide Name is required.' });
    }

    const cleanCourse = String(course).trim();
    const effectiveLibId = library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(effectiveLibId);
    const disallowedCourses = getDisallowedCoursesForLibrary(resolvedLib);
    if (resolvedLib && disallowedCourses.includes(cleanCourse)) {
      return res.status(403).json({
        error: `Course "${cleanCourse}" is not allowed in "${resolvedLib.name}".`
      });
    }

    const created = await ProjectBook.create({
      course: cleanCourse,
      year_sem: String(year_sem).trim(),
      student_id: normalizedMembers[0].student_id,
      student_name: normalizedMembers[0].student_name,
      members: normalizedMembers,
      title: String(title).trim(),
      guide_name: String(guide_name).trim(),
      academic_year: academic_year ? String(academic_year).trim() : '',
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

    const { course, year_sem, student_id, student_name, members, title, guide_name, academic_year } = req.body || {};
    const nextCourse = course !== undefined ? String(course).trim() : existing.course;
    const nextYearSem = year_sem !== undefined ? String(year_sem).trim() : existing.year_sem;

    if (!nextCourse || !nextYearSem) {
      return res.status(400).json({ error: 'Course and Year / Semester are required.' });
    }

    const libId = existing.library_id || req.user?.library_id || null;
    const resolvedLib = await resolveLibrary(libId);
    const disallowedCourses = getDisallowedCoursesForLibrary(resolvedLib);
    if (resolvedLib && disallowedCourses.includes(nextCourse)) {
      return res.status(403).json({
        error: `Course "${nextCourse}" is not allowed in "${resolvedLib.name}".`
      });
    }

    if (Array.isArray(members)) {
      const normalizedMembers = members
        .map(m => ({
          student_id: String(m?.student_id || '').trim(),
          student_name: String(m?.student_name || '').trim()
        }))
        .filter(m => m.student_id || m.student_name);
      if (normalizedMembers.length === 0 || normalizedMembers.length > 5) {
        return res.status(400).json({ error: 'Provide between 1 and 5 student members.' });
      }
      if (normalizedMembers.some(m => !m.student_id || !m.student_name)) {
        return res.status(400).json({ error: 'Every member must have both Student ID Number and Name.' });
      }
      existing.members = normalizedMembers;
      existing.student_id = normalizedMembers[0].student_id;
      existing.student_name = normalizedMembers[0].student_name;
    } else {
      if (student_id !== undefined) existing.student_id = String(student_id).trim();
      if (student_name !== undefined) existing.student_name = String(student_name).trim();
    }

    existing.course = nextCourse;
    existing.year_sem = nextYearSem;
    if (title !== undefined) existing.title = String(title).trim();
    if (guide_name !== undefined) existing.guide_name = String(guide_name).trim();
    if (academic_year !== undefined) existing.academic_year = String(academic_year).trim();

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

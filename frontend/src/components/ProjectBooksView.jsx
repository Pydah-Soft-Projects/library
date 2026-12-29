import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  BookMarked,
  Plus,
  Search,
  Edit3,
  Trash2,
  Download,
  X,
  Check,
  Building2
} from 'lucide-react';
import { apiUrl } from '../utils/basePath';

const COURSE_YEARS = {
  'M.Pharmacy': ['2-1', '2-2', '3-1', '3-2', '4-1', '4-2'],
  'PharmD': ['5th Year'],
  'B.Pharmacy': ['2-1', '2-2', '3-1', '3-2', '4-1', '4-2'],
  'B.Tech': ['2-1', '2-2', '3-1', '3-2', '4-1', '4-2'],
  'Degree': ['5th Sem', '6th Sem', '3rd Year']
};

const ALL_COURSES = ['M.Pharmacy', 'PharmD', 'B.Pharmacy', 'B.Tech', 'Degree'];

const getAllowedCoursesForLib = (libObj, currentUser) => {
  const descriptor = libObj
    ? `${libObj.code || ''} ${libObj.name || ''}`.toLowerCase()
    : `${currentUser?.library_code || ''} ${currentUser?.library_name || ''}`.toLowerCase();
  if (!descriptor.trim()) return ALL_COURSES;
  if (/pharm/.test(descriptor)) return ['M.Pharmacy', 'PharmD', 'B.Pharmacy'];
  return ['B.Tech', 'Degree'];
};

export default function ProjectBooksView({
  currentUser = null,
  libraries = [],
  onToast
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const lockedLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';

  const [projectBooks, setProjectBooks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Filters
  const [courseFilter, setCourseFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [academicYearFilter, setAcademicYearFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLibraryId, setSelectedLibraryId] = useState(() => lockedLibraryId || '');

  const activeLibraryId = lockedLibraryId || selectedLibraryId;
  const activeLibObj = useMemo(
    () => (Array.isArray(libraries) ? libraries : []).find(l => String(l.id || l._id) === String(activeLibraryId)) || null,
    [libraries, activeLibraryId]
  );

  const allowedCourses = useMemo(() => {
    const base = (isSuperadmin && !activeLibraryId)
      ? ALL_COURSES
      : getAllowedCoursesForLib(activeLibObj, currentUser);
    const descriptor = activeLibObj
      ? `${activeLibObj.code || ''} ${activeLibObj.name || ''}`.toLowerCase()
      : `${currentUser?.library_code || ''} ${currentUser?.library_name || ''}`.toLowerCase();
    const disallowed = (isSuperadmin && !activeLibraryId)
      ? []
      : /pharm/.test(descriptor)
        ? ['B.Tech', 'Degree']
        : ['M.Pharmacy', 'PharmD', 'B.Pharmacy'];
    const merged = new Set(base);
    projectBooks.forEach(pb => {
      if (pb?.course && !disallowed.includes(pb.course)) {
        merged.add(pb.course);
      }
    });
    return Array.from(merged);
  }, [isSuperadmin, activeLibraryId, activeLibObj, currentUser, projectBooks]);

  // Add / Edit form
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCustomCourse, setIsCustomCourse] = useState(false);
  const [isCustomYear, setIsCustomYear] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    course: allowedCourses[0] || 'M.Pharmacy',
    year_sem: COURSE_YEARS[allowedCourses[0] || 'M.Pharmacy'][0],
    student_id: '',
    student_name: '',
    title: '',
    guide_name: '',
    academic_year: '2025-26',
    library_id: lockedLibraryId || ''
  });

  useEffect(() => {
    if (courseFilter !== 'All' && !allowedCourses.includes(courseFilter)) {
      setCourseFilter('All');
      setYearFilter('All');
    }
  }, [allowedCourses, courseFilter]);

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const fetchProjectBooks = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeLibraryId) params.set('library_id', activeLibraryId);
      const res = await fetch(apiUrl(`/api/project-books?${params.toString()}`));
      const data = await res.json();
      if (res.ok && Array.isArray(data.projectBooks)) {
        setProjectBooks(data.projectBooks);
      } else {
        setProjectBooks([]);
      }
    } catch {
      if (onToastRef.current) onToastRef.current('Failed to load project books.', 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [activeLibraryId]);

  useEffect(() => {
    fetchProjectBooks();
  }, [fetchProjectBooks]);

  const handleOpenAdd = () => {
    setEditingId(null);
    const defaultCourse = courseFilter !== 'All' && allowedCourses.includes(courseFilter)
      ? courseFilter
      : allowedCourses[0];
    const allowedYears = COURSE_YEARS[defaultCourse] || ['4-1'];
    const defaultYear = yearFilter !== 'All' && allowedYears.includes(yearFilter)
      ? yearFilter
      : allowedYears[0];
    setFormData({
      course: defaultCourse,
      year_sem: defaultYear,
      student_id: '',
      student_name: '',
      title: '',
      guide_name: '',
      academic_year: academicYearFilter !== 'All' ? academicYearFilter : '2025-26',
      library_id: activeLibraryId || ''
    });
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingId(item.id || item._id);
    const itemCourse = allowedCourses.includes(item.course) ? item.course : allowedCourses[0];
    const allowedYears = COURSE_YEARS[itemCourse] || ['4-1'];
    setFormData({
      course: itemCourse,
      year_sem: allowedYears.includes(item.year_sem) ? item.year_sem : allowedYears[0],
      student_id: item.student_id || '',
      student_name: item.student_name || '',
      title: item.title || '',
      guide_name: item.guide_name || '',
      academic_year: item.academic_year || '2025-26',
      library_id: item.library_id || activeLibraryId || ''
    });
    setIsFormOpen(true);
  };

  const handleCourseChange = (newCourse) => {
    const allowed = COURSE_YEARS[newCourse] || ['4-1'];
    setFormData(prev => ({
      ...prev,
      course: newCourse,
      year_sem: allowed.includes(prev.year_sem) ? prev.year_sem : allowed[0]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.student_id.trim() || !formData.student_name.trim() || !formData.title.trim() || !formData.guide_name.trim()) {
      if (onToast) onToast('Please fill all required fields.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingId ? apiUrl(`/api/project-books/${editingId}`) : apiUrl('/api/project-books');
      const method = editingId ? 'PUT' : 'POST';
      const payload = {
        ...formData,
        library_id: lockedLibraryId || formData.library_id || activeLibraryId || null
      };
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save project book');
      }

      if (editingId) {
        setProjectBooks(prev => prev.map(p => (p.id === editingId || p._id === editingId ? data.projectBook : p)));
        if (onToast) onToast('Project book updated successfully.', 'success');
      } else {
        setProjectBooks(prev => [data.projectBook, ...prev]);
        if (onToast) onToast('Project book added successfully.', 'success');
      }
      setIsFormOpen(false);
      setEditingId(null);
    } catch (err) {
      if (onToast) onToast(err.message || 'Failed to save project book.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (item) => {
    const id = item.id || item._id;
    if (!window.confirm(`Delete project book "${item.title}" for ${item.student_name}?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/project-books/${id}`), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete');
      setProjectBooks(prev => prev.filter(p => (p.id || p._id) !== id));
      if (onToast) onToast('Project book deleted.', 'info');
    } catch (err) {
      if (onToast) onToast(err.message || 'Delete failed.', 'danger');
    }
  };

  const filteredBooks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return projectBooks.filter(item => {
      if (!allowedCourses.includes(item.course)) return false;
      if (courseFilter !== 'All' && item.course !== courseFilter) return false;
      if (yearFilter !== 'All' && item.year_sem !== yearFilter) return false;
      if (academicYearFilter !== 'All' && (item.academic_year || '') !== academicYearFilter) return false;
      if (!q) return true;
      return (
        String(item.student_id || '').toLowerCase().includes(q) ||
        String(item.student_name || '').toLowerCase().includes(q) ||
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.guide_name || '').toLowerCase().includes(q) ||
        String(item.academic_year || '').toLowerCase().includes(q)
      );
    });
  }, [projectBooks, allowedCourses, courseFilter, yearFilter, academicYearFilter, searchTerm]);

  const handleExportExcel = () => {
    const rows = filteredBooks.map((item, idx) => ({
      'S.No': idx + 1,
      'Student ID Number': item.student_id,
      'Name': item.student_name,
      'Title': item.title,
      'Guide Name': item.guide_name,
      'Academic Year': item.academic_year || '—',
      'Course': item.course,
      'Year / Sem': item.year_sem
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Project Books');
    XLSX.writeFile(wb, `project_books_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const academicYearOptions = useMemo(() => {
    const set = new Set(['2023-24', '2024-25', '2025-26', '2026-27', '2027-28']);
    projectBooks.forEach(pb => {
      if (pb?.academic_year) set.add(pb.academic_year);
    });
    return ['All', ...Array.from(set).sort()];
  }, [projectBooks]);

  const availableYearOptions = useMemo(() => {
    const years = new Set();
    if (courseFilter !== 'All') {
      (COURSE_YEARS[courseFilter] || []).forEach(y => years.add(y));
      projectBooks.forEach(pb => {
        if (pb?.course === courseFilter && pb?.year_sem) years.add(pb.year_sem);
      });
    } else {
      allowedCourses.forEach(c => {
        (COURSE_YEARS[c] || []).forEach(y => years.add(y));
      });
      projectBooks.forEach(pb => {
        if (pb?.year_sem && allowedCourses.includes(pb.course)) years.add(pb.year_sem);
      });
    }
    return ['All', ...Array.from(years)];
  }, [courseFilter, allowedCourses, projectBooks]);

  const subtitleText = allowedCourses.includes('M.Pharmacy') && !allowedCourses.includes('B.Tech')
    ? 'Manage M.Pharmacy (4-1 & 4-2), B.Pharmacy (4-1 & 4-2), and PharmD (5th Year) student project books'
    : !allowedCourses.includes('M.Pharmacy') && allowedCourses.includes('B.Tech')
      ? 'Manage B.Tech (4-1 & 4-2) and Degree student project books'
      : 'Manage M.Pharmacy, B.Pharmacy, PharmD, B.Tech, and Degree student project books';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Project Books
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            {subtitleText}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSuperadmin && libraries.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-zinc-400" />
              <select
                value={selectedLibraryId}
                onChange={(e) => setSelectedLibraryId(e.target.value)}
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="">All Libraries</option>
                {libraries.map(lib => (
                  <option key={lib.id || lib._id} value={lib.id || lib._id}>
                    {lib.name} ({lib.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project Book</span>
          </button>
        </div>
      </div>

      {/* Course & Year Filters + Search */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 text-xs font-semibold">
            {['All', ...allowedCourses].map(course => (
              <button
                key={course}
                type="button"
                onClick={() => {
                  setCourseFilter(course);
                  setYearFilter('All');
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  courseFilter === course
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {course === 'All' ? 'All Courses' : course}
              </button>
            ))}
          </div>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {availableYearOptions.map(yr => (
              <option key={yr} value={yr}>
                {yr === 'All' ? 'All Years / Sem' : yr}
              </option>
            ))}
          </select>

          <select
            value={academicYearFilter}
            onChange={(e) => setAcademicYearFilter(e.target.value)}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {academicYearOptions.map(ay => (
              <option key={ay} value={ay}>
                {ay === 'All' ? 'All Academic Years' : ay}
              </option>
            ))}
          </select>
        </div>

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Student ID, Name, Title, or Guide Name..."
            className="w-full pl-9 pr-8 py-2 border border-zinc-200 rounded-xl text-xs text-zinc-900 bg-white focus:outline-none focus:border-blue-600"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-zinc-900">
                  {editingId ? 'Edit Project Book' : 'Add Project Book'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-zinc-700">Course *</label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !isCustomCourse;
                        setIsCustomCourse(next);
                        if (next) {
                          setIsCustomYear(true);
                          setFormData(prev => ({ ...prev, course: '', year_sem: '' }));
                        } else {
                          const fallbackCourse = allowedCourses[0] || 'M.Pharmacy';
                          const fallbackYears = COURSE_YEARS[fallbackCourse] || [];
                          setIsCustomYear(fallbackYears.length === 0);
                          setFormData(prev => ({
                            ...prev,
                            course: fallbackCourse,
                            year_sem: fallbackYears[0] || ''
                          }));
                        }
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      {isCustomCourse ? 'Choose Existing' : '+ Add New Course'}
                    </button>
                  </div>
                  {isCustomCourse ? (
                    <input
                      type="text"
                      required
                      value={formData.course}
                      onChange={(e) => setFormData(prev => ({ ...prev, course: e.target.value }))}
                      placeholder="e.g. B.Pharmacy, M.Tech, MBA"
                      className="w-full px-3 py-2 border border-blue-300 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                    />
                  ) : (
                    <select
                      value={formData.course}
                      onChange={(e) => {
                        const val = e.target.value;
                        const presetYears = COURSE_YEARS[val] || [];
                        setIsCustomYear(presetYears.length === 0);
                        handleCourseChange(val);
                      }}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                    >
                      {allowedCourses.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-zinc-700">Year / Sem *</label>
                    {!isCustomCourse && (COURSE_YEARS[formData.course] || []).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isCustomYear;
                          setIsCustomYear(next);
                          if (!next) {
                            const presetYears = COURSE_YEARS[formData.course] || [];
                            setFormData(prev => ({ ...prev, year_sem: presetYears[0] || '' }));
                          } else {
                            setFormData(prev => ({ ...prev, year_sem: '' }));
                          }
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        {isCustomYear ? 'Preset' : '+ Custom'}
                      </button>
                    )}
                  </div>
                  {isCustomCourse || isCustomYear || !(COURSE_YEARS[formData.course] || []).length ? (
                    <input
                      type="text"
                      required
                      value={formData.year_sem}
                      onChange={(e) => setFormData(prev => ({ ...prev, year_sem: e.target.value }))}
                      placeholder="e.g. 4-1, 4-2, 5th Year"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                    />
                  ) : (
                    <select
                      value={formData.year_sem}
                      onChange={(e) => setFormData(prev => ({ ...prev, year_sem: e.target.value }))}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                    >
                      {(COURSE_YEARS[formData.course] || []).map(yr => (
                        <option key={yr} value={yr}>{yr}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Student ID Number *</label>
                  <input
                    type="text"
                    required
                    value={formData.student_id}
                    onChange={(e) => setFormData(prev => ({ ...prev, student_id: e.target.value }))}
                    placeholder="e.g. 246T1S0001"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Student Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.student_name}
                    onChange={(e) => setFormData(prev => ({ ...prev, student_name: e.target.value }))}
                    placeholder="Enter student name"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Project Title *</label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter project book title"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Guide Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.guide_name}
                    onChange={(e) => setFormData(prev => ({ ...prev, guide_name: e.target.value }))}
                    placeholder="Enter faculty guide name"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Academic Year</label>
                  <select
                    value={formData.academic_year}
                    onChange={(e) => setFormData(prev => ({ ...prev, academic_year: e.target.value }))}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                  >
                    {academicYearOptions.filter(ay => ay !== 'All').map(ay => (
                      <option key={ay} value={ay}>{ay}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : editingId ? 'Update Project Book' : 'Save Project Book'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Project Books Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4 w-16">S.No</th>
                <th className="py-3 px-4">Student ID Number</th>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Guide Name</th>
                <th className="py-3 px-4">Academic Year</th>
                <th className="py-3 px-4">Course &amp; Year</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500">
                    Loading project books...
                  </td>
                </tr>
              ) : filteredBooks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500">
                    No project books entered yet. Click "Add Project Book" to add one.
                  </td>
                </tr>
              ) : (
                filteredBooks.map((item, idx) => (
                  <tr key={item.id || item._id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-blue-700">{item.student_id}</td>
                    <td className="py-3 px-4 font-semibold text-zinc-900">{item.student_name}</td>
                    <td className="py-3 px-4 text-zinc-800">{item.title}</td>
                    <td className="py-3 px-4 text-zinc-700 font-medium">{item.guide_name}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-zinc-700">{item.academic_year || '—'}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        {item.course} ({item.year_sem})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

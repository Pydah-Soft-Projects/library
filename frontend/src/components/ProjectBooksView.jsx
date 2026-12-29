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
  'B.Pharmacy': [ '4-1', '4-2'],
  'B.Tech': [ '4-1', '4-2'],
  'M.Tech': ['2-2'],
  'Degree': ['5th Sem', '6th Sem']
};

const ALL_COURSES = ['M.Pharmacy', 'PharmD', 'B.Pharmacy', 'B.Tech', 'M.Tech', 'Degree'];

const getAllowedCoursesForLib = (libObj, currentUser) => {
  const descriptor = libObj
    ? `${libObj.code || ''} ${libObj.name || ''}`.toLowerCase()
    : `${currentUser?.library_code || ''} ${currentUser?.library_name || ''}`.toLowerCase();
  if (!descriptor.trim()) return ALL_COURSES;
  if (/pharm/.test(descriptor)) return ['M.Pharmacy', 'PharmD', 'B.Pharmacy'];
  return ['B.Tech', 'M.Tech', 'Degree'];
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
        ? ['B.Tech', 'M.Tech', 'Degree']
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
  const [sdmsFromPin, setSdmsFromPin] = useState('');
  const [sdmsToPin, setSdmsToPin] = useState('');
  const [isFetchingSdmsRange, setIsFetchingSdmsRange] = useState(false);
  const [sdmsRangeError, setSdmsRangeError] = useState('');
  const [sdmsSingleQuery, setSdmsSingleQuery] = useState('');
  const [sdmsSingleResults, setSdmsSingleResults] = useState([]);
  const [isSearchingSingleSdms, setIsSearchingSingleSdms] = useState(false);
  const sdmsSingleDebounceRef = useRef(null);
  const sdmsSingleAbortRef = useRef(null);
  const memberLookupTimersRef = useRef({});
  const [formData, setFormData] = useState({
    course: allowedCourses[0] || 'M.Pharmacy',
    year_sem: COURSE_YEARS[allowedCourses[0] || 'M.Pharmacy'][0],
    members: [{ student_id: '', student_name: '' }],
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
    setSdmsFromPin('');
    setSdmsToPin('');
    setSdmsRangeError('');
    setSdmsSingleQuery('');
    setSdmsSingleResults([]);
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
      members: [{ student_id: '', student_name: '' }],
      title: '',
      guide_name: '',
      academic_year: academicYearFilter !== 'All' ? academicYearFilter : '2025-26',
      library_id: activeLibraryId || ''
    });
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingId(item.id || item._id);
    setSdmsFromPin('');
    setSdmsToPin('');
    setSdmsRangeError('');
    setSdmsSingleQuery('');
    setSdmsSingleResults([]);
    const itemCourse = allowedCourses.includes(item.course) ? item.course : allowedCourses[0];
    const allowedYears = COURSE_YEARS[itemCourse] || ['4-1'];
    const existingMembers = Array.isArray(item.members) && item.members.length > 0
      ? item.members.map(m => ({ student_id: m.student_id || '', student_name: m.student_name || '' }))
      : [{ student_id: item.student_id || '', student_name: item.student_name || '' }];
    setFormData({
      course: itemCourse,
      year_sem: allowedYears.includes(item.year_sem) ? item.year_sem : allowedYears[0],
      members: existingMembers.slice(0, 5),
      title: item.title || '',
      guide_name: item.guide_name || '',
      academic_year: item.academic_year || '2025-26',
      library_id: item.library_id || activeLibraryId || ''
    });
    setIsFormOpen(true);
  };

  const handleMemberChange = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      members: prev.members.map((m, idx) => (idx === index ? { ...m, [field]: value } : m))
    }));

    if (field === 'student_id') {
      clearTimeout(memberLookupTimersRef.current[index]);
      const pin = String(value || '').trim();
      if (pin.length < 5) return;
      memberLookupTimersRef.current[index] = setTimeout(async () => {
        try {
          const params = new URLSearchParams();
          if (activeLibraryId) params.set('library_id', activeLibraryId);
          const res = await fetch(apiUrl(`/api/sdms/students/${encodeURIComponent(pin)}?${params.toString()}`));
          if (!res.ok) return;
          const data = await res.json();
          const st = data.student;
          if (!st) return;
          const resolvedName = String(st.name || st.student_name || '').trim();
          const resolvedPin = String(st.pin_no || st.rollNo || pin).trim();
          if (!resolvedName) return;
          setFormData(prev => ({
            ...prev,
            members: prev.members.map((m, idx) => {
              if (idx !== index) return m;
              if (String(m.student_id || '').trim().toLowerCase() !== pin.toLowerCase()) return m;
              return { ...m, student_id: resolvedPin, student_name: resolvedName };
            })
          }));
        } catch {
          // Ignore transient lookup errors during typing
        }
      }, 280);
    }
  };

  const handleAddMember = () => {
    setFormData(prev => {
      if (prev.members.length >= 5) return prev;
      return { ...prev, members: [...prev.members, { student_id: '', student_name: '' }] };
    });
  };

  const handleRemoveMember = (index) => {
    setFormData(prev => {
      if (prev.members.length <= 1) return prev;
      return { ...prev, members: prev.members.filter((_, idx) => idx !== index) };
    });
  };

  const handleSingleSdmsSearch = (val) => {
    setSdmsSingleQuery(val);
    clearTimeout(sdmsSingleDebounceRef.current);
    if (sdmsSingleAbortRef.current) sdmsSingleAbortRef.current.abort();

    const q = val.trim();
    if (!q || q.length < 2) {
      setSdmsSingleResults([]);
      setIsSearchingSingleSdms(false);
      return;
    }

    setIsSearchingSingleSdms(true);
    sdmsSingleDebounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      sdmsSingleAbortRef.current = controller;
      try {
        const params = new URLSearchParams({ search: q, limit: '15' });
        if (activeLibraryId) params.set('library_id', activeLibraryId);
        const res = await fetch(apiUrl(`/api/sdms/students?${params.toString()}`), {
          signal: controller.signal
        });
        if (!res.ok) throw new Error('SDMS search failed');
        const data = await res.json();
        if (!controller.signal.aborted) {
          setSdmsSingleResults(Array.isArray(data.students) ? data.students : []);
        }
      } catch (err) {
        if (err.name !== 'AbortError') setSdmsSingleResults([]);
      } finally {
        if (sdmsSingleAbortRef.current === controller) setIsSearchingSingleSdms(false);
      }
    }, 120);
  };

  const handleSelectSdmsMember = (student) => {
    const pin = String(student.pin_no || student.rollNo || '').trim();
    const name = String(student.name || student.student_name || '').trim();
    if (!pin) return;

    setFormData(prev => {
      const already = prev.members.some(m => String(m.student_id || '').trim().toLowerCase() === pin.toLowerCase());
      if (already) {
        if (onToastRef.current) onToastRef.current(`${name} (${pin}) is already in the team.`, 'info');
        return prev;
      }
      const emptyIdx = prev.members.findIndex(m => !String(m.student_id || '').trim() && !String(m.student_name || '').trim());
      if (emptyIdx !== -1) {
        const updated = [...prev.members];
        updated[emptyIdx] = { student_id: pin, student_name: name };
        return { ...prev, members: updated };
      }
      if (prev.members.length >= 5) {
        if (onToastRef.current) onToastRef.current('Maximum 5 members allowed per project book.', 'warning');
        return prev;
      }
      return { ...prev, members: [...prev.members, { student_id: pin, student_name: name }] };
    });
    setSdmsSingleQuery('');
    setSdmsSingleResults([]);
  };

  const handleFetchSdmsRange = async () => {
    setSdmsRangeError('');
    const fromClean = sdmsFromPin.trim().toUpperCase();
    const toClean = sdmsToPin.trim().toUpperCase();
    if (!fromClean) {
      setSdmsRangeError('Enter starting Student PIN / Roll No.');
      return;
    }

    let pinsToFetch = [];
    if (!toClean || toClean === fromClean) {
      pinsToFetch = [fromClean];
    } else {
      const mFrom = fromClean.match(/^(.*?)(\d+)$/);
      const mTo = toClean.match(/^(.*?)(\d+)$/);
      if (!mFrom || !mTo || mFrom[1] !== mTo[1]) {
        setSdmsRangeError('From and To PINs must share the same prefix (e.g. 236T1A4310 to 236T1A4314).');
        return;
      }
      const prefix = mFrom[1];
      const startNum = parseInt(mFrom[2], 10);
      const endNum = parseInt(mTo[2], 10);
      const padLen = Math.max(mFrom[2].length, mTo[2].length);
      if (endNum < startNum) {
        setSdmsRangeError('To PIN must be greater than or equal to From PIN.');
        return;
      }
      if (endNum - startNum + 1 > 5) {
        setSdmsRangeError('Maximum 5 members allowed per project book.');
        return;
      }
      for (let n = startNum; n <= endNum; n++) {
        pinsToFetch.push(`${prefix}${String(n).padStart(padLen, '0')}`);
      }
    }

    setIsFetchingSdmsRange(true);
    try {
      const fetched = await Promise.all(
        pinsToFetch.map(async (pin) => {
          try {
            const params = new URLSearchParams();
            if (activeLibraryId) params.set('library_id', activeLibraryId);
            const res = await fetch(apiUrl(`/api/sdms/students/${encodeURIComponent(pin)}?${params.toString()}`));
            if (!res.ok) return { student_id: pin, student_name: '', found: false };
            const data = await res.json();
            const st = data.student;
            if (!st) return { student_id: pin, student_name: '', found: false };
            return {
              student_id: st.pin_no || st.rollNo || pin,
              student_name: st.name || st.student_name || '',
              found: true
            };
          } catch {
            return { student_id: pin, student_name: '', found: false };
          }
        })
      );

      const foundCount = fetched.filter(f => f.found).length;
      if (foundCount === 0) {
        setSdmsRangeError('No matching SDMS students found for the entered PIN(s).');
      } else {
        setFormData(prev => ({
          ...prev,
          members: fetched.map(({ student_id, student_name }) => ({ student_id, student_name }))
        }));
        if (onToast) onToast(`Fetched ${foundCount} student(s) from SDMS.`, 'success');
      }
    } finally {
      setIsFetchingSdmsRange(false);
    }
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
    const cleanedMembers = (formData.members || []).map(m => ({
      student_id: String(m.student_id || '').trim(),
      student_name: String(m.student_name || '').trim()
    }));
    if (
      cleanedMembers.length === 0 ||
      cleanedMembers.some(m => !m.student_id || !m.student_name) ||
      !formData.title.trim() ||
      !formData.guide_name.trim()
    ) {
      if (onToast) onToast('Please fill all student member IDs, names, project title, and guide name.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingId ? apiUrl(`/api/project-books/${editingId}`) : apiUrl('/api/project-books');
      const method = editingId ? 'PUT' : 'POST';
      const payload = {
        ...formData,
        members: cleanedMembers,
        student_id: cleanedMembers[0].student_id,
        student_name: cleanedMembers[0].student_name,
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

  const getItemMembers = (item) => {
    if (Array.isArray(item.members) && item.members.length > 0) return item.members;
    return [{ student_id: item.student_id || '', student_name: item.student_name || '' }];
  };

  const filteredBooks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return projectBooks.filter(item => {
      if (!allowedCourses.includes(item.course)) return false;
      if (courseFilter !== 'All' && item.course !== courseFilter) return false;
      if (yearFilter !== 'All' && item.year_sem !== yearFilter) return false;
      if (academicYearFilter !== 'All' && (item.academic_year || '') !== academicYearFilter) return false;
      if (!q) return true;
      const membersList = Array.isArray(item.members) && item.members.length > 0
        ? item.members
        : [{ student_id: item.student_id, student_name: item.student_name }];
      return (
        membersList.some(m =>
          String(m?.student_id || '').toLowerCase().includes(q) ||
          String(m?.student_name || '').toLowerCase().includes(q)
        ) ||
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.guide_name || '').toLowerCase().includes(q) ||
        String(item.academic_year || '').toLowerCase().includes(q)
      );
    });
  }, [projectBooks, allowedCourses, courseFilter, yearFilter, academicYearFilter, searchTerm]);

  const handleExportExcel = () => {
    const headers = ['S.No', 'Student ID Number', 'Name', 'Title', 'Guide Name', 'Academic Year', 'Course & Year'];
    const rows = filteredBooks.map((item, idx) => {
      const membersList = getItemMembers(item);
      const studentIds = membersList
        .map((m, mIdx) => (membersList.length > 1 ? `${mIdx + 1}. ${m.student_id}` : m.student_id))
        .join('\n');
      const studentNames = membersList
        .map((m, mIdx) => (membersList.length > 1 ? `${mIdx + 1}. ${m.student_name}` : m.student_name))
        .join('\n');
      return {
        'S.No': idx + 1,
        'Student ID Number': studentIds,
        'Name': studentNames,
        'Title': item.title,
        'Guide Name': item.guide_name,
        'Academic Year': item.academic_year || '—',
        'Course & Year': `${item.course} (${item.year_sem})`
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
    ws['!cols'] = [
      { wch: 8 },
      { wch: 24 },
      { wch: 30 },
      { wch: 42 },
      { wch: 24 },
      { wch: 15 },
      { wch: 22 }
    ];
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
      ? 'Manage B.Tech, M.Tech, and Degree student project books'
      : 'Manage M.Pharmacy, B.Pharmacy, PharmD, B.Tech, M.Tech, and Degree student project books';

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
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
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

              {/* Group Members (1 to 5 Students) */}
              <div className="p-3 bg-zinc-50/80 border border-zinc-200 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-zinc-800">
                    Project Members ({formData.members.length}/5) *
                  </label>
                  {formData.members.length < 5 && (
                    <button
                      type="button"
                      onClick={handleAddMember}
                      className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Member</span>
                    </button>
                  )}
                </div>

                {/* Fetch 1-5 Students from SDMS by PIN Range */}
                <div className="p-2.5 bg-blue-50/60 border border-blue-200 rounded-lg space-y-1.5">
                  <div className="text-[11px] font-semibold text-blue-900">
                    Fetch Members from SDMS (PIN Range, max 5)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={sdmsFromPin}
                      onChange={(e) => setSdmsFromPin(e.target.value)}
                      placeholder="From PIN (e.g. 236T1A4310)"
                      className="sm:col-span-4 px-2.5 py-1.5 border border-blue-200 rounded-lg bg-white text-zinc-900 font-mono text-[11px] focus:outline-none focus:border-blue-600"
                    />
                    <input
                      type="text"
                      value={sdmsToPin}
                      onChange={(e) => setSdmsToPin(e.target.value)}
                      placeholder="To PIN (optional)"
                      className="sm:col-span-4 px-2.5 py-1.5 border border-blue-200 rounded-lg bg-white text-zinc-900 font-mono text-[11px] focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      disabled={isFetchingSdmsRange}
                      onClick={handleFetchSdmsRange}
                      className="sm:col-span-4 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold text-[11px] cursor-pointer"
                    >
                      {isFetchingSdmsRange ? 'Fetching...' : 'Fetch from SDMS'}
                    </button>
                  </div>
                  {sdmsRangeError && (
                    <div className="text-[11px] text-rose-600 font-medium">{sdmsRangeError}</div>
                  )}
                </div>

                {/* Search & Add Individual Student from SDMS (Shuffled / Any PIN or Name) */}
                <div className="relative space-y-1">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      value={sdmsSingleQuery}
                      onChange={(e) => handleSingleSdmsSearch(e.target.value)}
                      placeholder="Search SDMS by PIN or Name to add team member (max 5)..."
                      className="w-full pl-8 pr-3 py-1.5 border border-zinc-200 rounded-lg bg-white text-zinc-900 text-[11px] focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  {isSearchingSingleSdms && (
                    <div className="text-[11px] text-zinc-400">Searching SDMS...</div>
                  )}
                  {sdmsSingleResults.length > 0 && (
                    <div className="max-h-36 overflow-y-auto border border-blue-200 rounded-lg bg-white divide-y divide-zinc-100 shadow-sm">
                      {sdmsSingleResults.map(st => {
                        const pin = st.pin_no || st.rollNo;
                        return (
                          <button
                            key={pin}
                            type="button"
                            onClick={() => handleSelectSdmsMember(st)}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                          >
                            <div className="truncate">
                              <span className="font-semibold text-zinc-900">{st.name}</span>{' '}
                              <span className="font-mono text-blue-700">({pin})</span>
                              {st.department && <span className="text-zinc-400"> • {st.department}</span>}
                            </div>
                            <span className="font-bold text-blue-600 shrink-0">+ Add</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {formData.members.map((member, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <span className="col-span-1 text-[11px] font-mono font-bold text-zinc-500 text-center">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        required
                        value={member.student_id}
                        onChange={(e) => handleMemberChange(idx, 'student_id', e.target.value)}
                        placeholder={`Student ${idx + 1} ID`}
                        className="col-span-5 px-2.5 py-1.5 border border-zinc-200 rounded-lg bg-white text-zinc-900 font-mono focus:outline-none focus:border-blue-600"
                      />
                      <input
                        type="text"
                        required
                        value={member.student_name}
                        onChange={(e) => handleMemberChange(idx, 'student_name', e.target.value)}
                        placeholder={`Student ${idx + 1} Name`}
                        className="col-span-5 px-2.5 py-1.5 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                      {formData.members.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(idx)}
                          className="col-span-1 p-1 text-zinc-400 hover:text-rose-600 flex justify-center cursor-pointer"
                          title="Remove member"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="col-span-1" />
                      )}
                    </div>
                  ))}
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
                filteredBooks.map((item, idx) => {
                  const membersList = getItemMembers(item);
                  return (
                  <tr key={item.id || item._id} className="hover:bg-blue-50/30 transition-colors align-top">
                    <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">{idx + 1}</td>
                    <td className="py-3 px-4 font-mono font-semibold text-blue-700 space-y-1">
                      {membersList.map((m, mIdx) => (
                        <div key={mIdx} className="whitespace-nowrap">
                          {membersList.length > 1 ? `${mIdx + 1}. ` : ''}{m.student_id}
                        </div>
                      ))}
                    </td>
                    <td className="py-3 px-4 font-semibold text-zinc-900 space-y-1">
                      {membersList.map((m, mIdx) => (
                        <div key={mIdx}>
                          {membersList.length > 1 ? `${mIdx + 1}. ` : ''}{m.student_name}
                        </div>
                      ))}
                    </td>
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
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

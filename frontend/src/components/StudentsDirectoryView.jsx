import { apiUrl } from '../utils/basePath';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  GraduationCap,
  Search,
  RefreshCw,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Lock,
  BookOpen,
  X,
  Clock,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export default function StudentsDirectoryView({
  currentUser = null,
  libraries = [],
  loans = [],
  fines = [],
  authToken = null,
  onToast
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const [selectedLibraryId, setSelectedLibraryId] = useState(() =>
    !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : ''
  );

  useEffect(() => {
    if (!isSuperadmin && currentUser?.library_id) {
      setSelectedLibraryId(String(currentUser.library_id));
    }
  }, [isSuperadmin, currentUser?.library_id]);

  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [filterOptions, setFilterOptions] = useState({ colleges: [], courses: [], branches: [], years: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);

  // Fetch College, Course, Branch, Year filter options scoped to the active library
  useEffect(() => {
    const effectiveLibId = !isSuperadmin ? (currentUser?.library_id || selectedLibraryId) : selectedLibraryId;
    const params = new URLSearchParams();
    if (effectiveLibId) params.set('library_id', effectiveLibId);
    fetch(apiUrl(`/api/sdms/students/filters?${params.toString()}`), {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
    })
      .then(res => res.json())
      .then(data => {
        if (data) {
          setFilterOptions({
            colleges: Array.isArray(data.colleges) ? data.colleges : [],
            courses: Array.isArray(data.courses) ? data.courses : [],
            branches: Array.isArray(data.branches) ? data.branches : [],
            years: Array.isArray(data.years) ? data.years : []
          });
        }
      })
      .catch(() => {});
  }, [isSuperadmin, currentUser?.library_id, selectedLibraryId, authToken]);

  const availableBranches = useMemo(() => {
    if (!courseFilter) return filterOptions.branches;
    return filterOptions.branches.filter(b =>
      b.course_name === courseFilter || b.course_code === courseFilter
    );
  }, [filterOptions.branches, courseFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchStudents = useCallback(async () => {
    setIsLoading(true);
    try {
      const effectiveLibId = !isSuperadmin ? (currentUser?.library_id || selectedLibraryId) : selectedLibraryId;
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize)
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (effectiveLibId) params.set('library_id', effectiveLibId);
      if (collegeFilter) params.set('college', collegeFilter);
      if (courseFilter) params.set('course', courseFilter);
      if (branchFilter) params.set('branch', branchFilter);
      if (yearFilter) params.set('year', yearFilter);

      const res = await fetch(apiUrl(`/api/sdms/students/directory?${params.toString()}`), {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load students');
      }
      setStudents(Array.isArray(data.students) ? data.students : []);
      setTotal(Number(data.total || 0));
      setTotalPages(Math.max(1, Number(data.totalPages || 1)));
    } catch (err) {
      setStudents([]);
      setTotal(0);
      setTotalPages(1);
      onToast?.(err.message || 'Could not load students from SDMS', 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [isSuperadmin, currentUser?.library_id, selectedLibraryId, page, pageSize, debouncedSearch, collegeFilter, courseFilter, branchFilter, yearFilter, authToken, onToast]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const activeLibrary = libraries.find(
    l => String(l.id || l._id) === String(!isSuperadmin ? (currentUser?.library_id || selectedLibraryId) : selectedLibraryId)
  );

  // Match loans & fines for a student by PIN / Roll No / Admission No
  const getStudentIdentifiers = (stu) => {
    if (!stu) return new Set();
    return new Set(
      [stu.pin_no, stu.rollNo, stu.roll_number, stu.admission_number]
        .map(v => String(v || '').trim().toLowerCase())
        .filter(Boolean)
    );
  };

  const getStudentLoans = useCallback((stu) => {
    const ids = getStudentIdentifiers(stu);
    if (ids.size === 0) return [];
    return loans.filter(l => {
      const pid = String(l.patronId || l.patron_id || '').trim().toLowerCase();
      return pid && ids.has(pid);
    });
  }, [loans]);

  const selectedStudentStats = useMemo(() => {
    if (!selectedStudent) return null;
    const stuLoans = getStudentLoans(selectedStudent);
    const ids = getStudentIdentifiers(selectedStudent);

    const activeLoans = stuLoans.filter(l =>
      String(l.status || '').trim().toLowerCase() !== 'returned' &&
      !(l.return_date || l.returnDate || l.returned_at || l.returnedAt)
    );
    const returnedLoans = stuLoans.filter(l =>
      String(l.status || '').trim().toLowerCase() === 'returned' ||
      Boolean(l.return_date || l.returnDate || l.returned_at || l.returnedAt)
    );
    const overdueLoans = activeLoans.filter(l => {
      if (String(l.status || '').toLowerCase() === 'overdue') return true;
      const due = new Date(l.due_date || l.dueDate || '');
      return !Number.isNaN(due.getTime()) && due < new Date();
    });

    const stuFines = fines.filter(f => {
      const pid = String(f.patronId || f.patron_id || '').trim().toLowerCase();
      return pid && ids.has(pid) && (f.status === 'Unpaid' || f.status === 'Pending');
    });
    const pendingFineAmount = stuFines.reduce((sum, f) => sum + Number(f.amount || 0), 0);

    return {
      allLoans: stuLoans,
      totalTaken: stuLoans.length,
      carryingCount: activeLoans.length,
      returnedCount: returnedLoans.length,
      overdueCount: overdueLoans.length,
      pendingFineAmount
    };
  }, [selectedStudent, getStudentLoans, fines]);

  const formatDateTime = (raw) => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getDaysCarried = (loan) => {
    const startRaw = loan.issue_date || loan.issueDate || loan.created_at;
    const endRaw = loan.return_date || loan.returnDate || loan.returned_at;
    const start = startRaw ? new Date(startRaw) : null;
    if (!start || Number.isNaN(start.getTime())) return '—';
    const end = endRaw ? new Date(endRaw) : new Date();
    if (Number.isNaN(end.getTime())) return '—';
    const diffDays = Math.max(0, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
    return `${diffDays} day${diffDays === 1 ? '' : 's'}`;
  };

  const startItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
              Students
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {total.toLocaleString()} Students
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Click any student to view their library borrowing history, books carried, and returns
          </p>
        </div>

        {/* College / Library Scope Indicator or Selector */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {!isSuperadmin ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-900 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-blue-600" />
              <span>
                {activeLibrary ? `${activeLibrary.name} (${activeLibrary.code})` : (currentUser?.library_name || 'Assigned College Scope')}
              </span>
            </div>
          ) : (
            libraries.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <Building2 className="w-4 h-4 text-zinc-400" />
                <select
                  value={selectedLibraryId}
                  onChange={(e) => {
                    setSelectedLibraryId(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="">All Colleges (Global)</option>
                  {libraries.map(lib => (
                    <option key={lib.id || lib._id} value={lib.id || lib._id}>
                      {lib.name} ({lib.code})
                    </option>
                  ))}
                </select>
              </div>
            )
          )}

          <button
            type="button"
            onClick={fetchStudents}
            disabled={isLoading}
            className="px-3 py-2 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-xl text-xs font-semibold text-zinc-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search, College/Course/Branch/Year Filters & Page Size Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by exact PIN / Roll No or student name..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-200 rounded-xl text-zinc-900 bg-white placeholder:text-zinc-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <span>Per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>

        {/* College, Course, Branch, Year Filter Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={collegeFilter}
            onChange={(e) => {
              setCollegeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
            title="Filter by College"
          >
            <option value="">All Colleges</option>
            {filterOptions.colleges.map(c => (
              <option key={c.id} value={c.id}>
                {c.code ? `${c.name} (${c.code})` : c.name}
              </option>
            ))}
          </select>

          <select
            value={courseFilter}
            onChange={(e) => {
              setCourseFilter(e.target.value);
              setBranchFilter('');
              setPage(1);
            }}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
            title="Filter by Course"
          >
            <option value="">All Courses</option>
            {filterOptions.courses.map(c => (
              <option key={c.id || c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
            title="Filter by Branch"
          >
            <option value="">All Branches</option>
            {availableBranches.map(b => (
              <option key={b.id || b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
            title="Filter by Year"
          >
            <option value="">All Years</option>
            {filterOptions.years.map(yr => (
              <option key={yr} value={yr}>
                {yr === 1 ? '1st Year' : yr === 2 ? '2nd Year' : yr === 3 ? '3rd Year' : `${yr}th Year`}
              </option>
            ))}
          </select>

          {(collegeFilter || courseFilter || branchFilter || yearFilter || searchInput) && (
            <button
              type="button"
              onClick={() => {
                setCollegeFilter('');
                setCourseFilter('');
                setBranchFilter('');
                setYearFilter('');
                setSearchInput('');
                setPage(1);
              }}
              className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-2xs">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-zinc-500">
            Loading college-scoped students from SDMS...
          </div>
        ) : students.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <GraduationCap className="w-8 h-8 mx-auto text-zinc-300" />
            <p className="text-xs font-semibold text-zinc-700">No students found</p>
            <p className="text-[11px] text-zinc-500">
              {debouncedSearch
                ? `No matching student found for "${debouncedSearch}" in this library's mapped college.`
                : 'No students found for this library\'s mapped college(s).'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4 font-semibold">Student Name</th>
                  <th className="py-3 px-4 font-semibold">Roll No / PIN</th>
                  <th className="py-3 px-4 font-semibold">Course &amp; Branch</th>
                  <th className="py-3 px-4 font-semibold">Year / Sem</th>
                  <th className="py-3 px-4 font-semibold">College</th>
                  <th className="py-3 px-4 font-semibold text-center">Books Carried</th>
                  <th className="py-3 px-4 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {students.map((stu) => {
                  const pin = stu.pin_no || stu.rollNo || stu.roll_number || '—';
                  const initial = (stu.name || 'S').charAt(0).toUpperCase();
                  const stuLoans = getStudentLoans(stu);
                  const carryingNow = stuLoans.filter(l =>
                    String(l.status || '').trim().toLowerCase() !== 'returned' &&
                    !(l.return_date || l.returnDate || l.returned_at || l.returnedAt)
                  ).length;

                  return (
                    <tr
                      key={stu.id || pin}
                      onClick={() => setSelectedStudent(stu)}
                      className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {stu.photo ? (
                            <img
                              src={stu.photo}
                              alt={stu.name}
                              loading="lazy"
                              className="w-8 h-8 rounded-lg object-cover border border-zinc-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center font-bold text-xs shrink-0">
                              {initial}
                            </div>
                          )}
                          <span className="font-semibold text-zinc-900">{stu.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-blue-700">
                        {pin}
                      </td>
                      <td className="py-3 px-4 text-zinc-700">
                        {stu.department || 'General'}
                      </td>
                      <td className="py-3 px-4 text-zinc-600">
                        {stu.year}{stu.semester ? ` • ${stu.semester}` : ''}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 text-zinc-800 border border-zinc-200">
                          {stu.college_code || stu.college_name || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {carryingNow > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            {carryingNow} Carrying
                          </span>
                        ) : (
                          <span className="text-[11px] text-zinc-400">
                            {stuLoans.length > 0 ? `${stuLoans.length} Returned` : '0'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStudent(stu);
                          }}
                          className="px-2.5 py-1 rounded-lg border border-zinc-200 hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-zinc-700 hover:text-blue-700 transition-colors cursor-pointer"
                        >
                          View Library
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Bar */}
      {total > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-zinc-500">
          <span>
            Showing <strong className="text-zinc-900">{startItem}</strong> to <strong className="text-zinc-900">{endItem}</strong> of <strong className="text-zinc-900">{total.toLocaleString()}</strong> students
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage(1)}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
              title="First Page"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
              title="Previous Page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-3 py-1 font-semibold text-zinc-800">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
              title="Next Page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPage(totalPages)}
              disabled={page >= totalPages}
              className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
              title="Last Page"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STUDENT LIBRARY DETAILS & BORROWING HISTORY MODAL */}
      {selectedStudent && selectedStudentStats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header: Student Profile */}
            <div className="p-5 border-b border-zinc-200 flex items-start justify-between gap-4 bg-zinc-50/70">
              <div className="flex items-center gap-3.5">
                {selectedStudent.photo ? (
                  <img
                    src={selectedStudent.photo}
                    alt={selectedStudent.name}
                    className="w-14 h-14 rounded-xl object-cover border border-zinc-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                    {(selectedStudent.name || 'S').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="font-bold text-base sm:text-lg text-zinc-900">
                    {selectedStudent.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                    <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      PIN: {selectedStudent.pin_no || selectedStudent.rollNo}
                    </span>
                    <span className="text-zinc-600">{selectedStudent.department || 'General'}</span>
                    <span className="text-zinc-400">•</span>
                    <span className="text-zinc-600">
                      {selectedStudent.year}{selectedStudent.semester ? ` (${selectedStudent.semester})` : ''}
                    </span>
                    {(selectedStudent.college_code || selectedStudent.college_name) && (
                      <>
                        <span className="text-zinc-400">•</span>
                        <span className="px-2 py-0.5 rounded bg-zinc-200/70 text-zinc-800 font-semibold text-[11px]">
                          {selectedStudent.college_name || selectedStudent.college_code}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5">
              {/* Student Library Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-zinc-200 bg-white">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                    <span>Total Books Taken</span>
                  </div>
                  <div className="text-2xl font-bold text-zinc-900 mt-1">
                    {selectedStudentStats.totalTaken}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Currently Carrying</span>
                  </div>
                  <div className="text-2xl font-bold text-blue-900 mt-1">
                    {selectedStudentStats.carryingCount}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Books Returned</span>
                  </div>
                  <div className="text-2xl font-bold text-emerald-900 mt-1">
                    {selectedStudentStats.returnedCount}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    <span>Overdue / Fines</span>
                  </div>
                  <div className="text-2xl font-bold text-rose-800 mt-1">
                    {selectedStudentStats.overdueCount}
                    {selectedStudentStats.pendingFineAmount > 0 && (
                      <span className="text-xs font-semibold ml-1.5">
                        (₹{selectedStudentStats.pendingFineAmount.toFixed(0)})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Complete Borrowing & Return History Table */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-600 mb-2.5">
                  Library Book History (Taken, Carrying &amp; Returned)
                </h3>

                {selectedStudentStats.allLoans.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border border-zinc-200 bg-zinc-50/50 text-xs text-zinc-500">
                    This student has not borrowed any books from the library yet.
                  </div>
                ) : (
                  <div className="border border-zinc-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[10px] tracking-wider">
                          <th className="py-2.5 px-3 font-semibold">Book Title &amp; No</th>
                          <th className="py-2.5 px-3 font-semibold">Taken Date &amp; Time</th>
                          <th className="py-2.5 px-3 font-semibold">Due Date</th>
                          <th className="py-2.5 px-3 font-semibold">Return Date &amp; Time</th>
                          <th className="py-2.5 px-3 font-semibold text-center">Duration Carried</th>
                          <th className="py-2.5 px-3 font-semibold text-center">Fine</th>
                          <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {selectedStudentStats.allLoans.map((loan, idx) => {
                          const isReturned =
                            String(loan.status || '').trim().toLowerCase() === 'returned' ||
                            Boolean(loan.return_date || loan.returnDate || loan.returned_at || loan.returnedAt);
                          const dueDateObj = new Date(loan.due_date || loan.dueDate || '');
                          const isPastDue = !isReturned && !Number.isNaN(dueDateObj.getTime()) && dueDateObj < new Date();
                          const isOverdue = !isReturned && (String(loan.status || '').toLowerCase() === 'overdue' || isPastDue);

                          const loanIdStr = String(loan.id || loan._id || '');
                          const matchedFine = fines.find(f =>
                            (f.loan_id && loanIdStr && String(f.loan_id) === loanIdStr) ||
                            (
                              String(f.patronId || f.patron_id || '').trim().toLowerCase() === String(loan.patronId || loan.patron_id || '').trim().toLowerCase() &&
                              String(f.bookTitle || f.book_title || '').trim().toLowerCase() === String(loan.bookTitle || loan.book_title || '').trim().toLowerCase()
                            )
                          );
                          const estimatedOverdueFine = isOverdue && !matchedFine && !Number.isNaN(dueDateObj.getTime())
                            ? Math.max(1, Math.ceil((new Date() - dueDateObj) / (1000 * 60 * 60 * 24))) * 5
                            : 0;
                          const fineAmount = matchedFine ? Number(matchedFine.amount || 0) : estimatedOverdueFine;
                          const fineStatus = matchedFine?.status || (fineAmount > 0 ? 'Unpaid' : 'None');

                          return (
                            <tr key={loan.id || loan._id || idx} className="hover:bg-zinc-50/70">
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-zinc-900">
                                  {loan.bookTitle || loan.book_title || 'Library Book'}
                                </div>
                                <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                                  Book No: #{loan.accession || loan.bookBarcode || '—'}
                                  {loan.shelfLocation && (
                                    <span className="text-zinc-400 ml-2">• Shelf: {loan.shelfLocation}</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-zinc-700 whitespace-nowrap font-mono text-[11px]">
                                {formatDateTime(loan.issue_date || loan.issueDate || loan.created_at)}
                              </td>
                              <td className="py-2.5 px-3 text-zinc-700 whitespace-nowrap font-mono text-[11px]">
                                {loan.dueDateFormatted || formatDateTime(loan.due_date || loan.dueDate)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px]">
                                {isReturned ? (
                                  <span className="text-emerald-700 font-semibold">
                                    {formatDateTime(loan.return_date || loan.returnDate || loan.returned_at)}
                                  </span>
                                ) : (
                                  <span className="text-blue-600 font-medium">Currently Carrying</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-[11px] text-zinc-700">
                                {getDaysCarried(loan)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-[11px] whitespace-nowrap">
                                {fineAmount > 0 ? (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      fineStatus === 'Paid' || fineStatus === 'Waived'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                    }`}
                                  >
                                    ₹{fineAmount.toFixed(0)} ({fineStatus})
                                  </span>
                                ) : (
                                  <span className="text-zinc-400">₹0</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    isReturned
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : isOverdue
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-blue-50 text-blue-700 border-blue-200'
                                  }`}
                                >
                                  {isReturned ? 'Returned' : isOverdue ? 'Overdue' : 'Carrying'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-zinc-200 bg-zinc-50/50 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

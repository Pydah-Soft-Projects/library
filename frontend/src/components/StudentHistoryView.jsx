import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  History,
  Search,
  Printer,
  BookOpen,
  CheckCircle2,
  Clock,
  AlertTriangle,
  GraduationCap,
  X,
  IndianRupee,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowLeft,
  RefreshCw
} from 'lucide-react';
import { apiUrl } from '../utils/basePath';

const isActiveLoan = (loan) =>
  Boolean(loan) &&
  String(loan.status || '').trim().toLowerCase() !== 'returned' &&
  !(loan.return_date || loan.returnDate || loan.returned_at || loan.returnedAt || loan.returned_date);

const normalizePin = (val) => String(val ?? '').trim().toLowerCase();

const parseDateStartLocal = (dateStr) => {
  if (!dateStr) return null;
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const getOverdueDaysWithFineFreePeriods = (dueDateObj, returnDateObj, fineFreePeriods = []) => {
  if (!dueDateObj || !returnDateObj) return 0;
  const dueDay = new Date(dueDateObj);
  dueDay.setHours(0, 0, 0, 0);
  const retDay = new Date(returnDateObj);
  retDay.setHours(0, 0, 0, 0);
  if (Number.isNaN(dueDay.getTime()) || Number.isNaN(retDay.getTime()) || retDay <= dueDay) return 0;
  const periods = Array.isArray(fineFreePeriods) ? fineFreePeriods : [];
  let effectiveDue = new Date(dueDay);
  for (const period of periods) {
    const fromDay = parseDateStartLocal(period?.from_date);
    const toDay = parseDateStartLocal(period?.to_date);
    if (!fromDay || !toDay || toDay < fromDay) continue;
    if (effectiveDue >= fromDay && effectiveDue <= toDay) {
      const graceEnd = new Date(toDay);
      graceEnd.setDate(graceEnd.getDate() + 1);
      if (retDay <= graceEnd) return 0;
      effectiveDue = graceEnd;
    }
  }
  if (retDay <= effectiveDue) return 0;
  return Math.max(1, Math.ceil((retDay - effectiveDue) / (1000 * 60 * 60 * 24)));
};

const formatDisplayDate = (raw) => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function StudentHistoryView({
  loans = [],
  fines = [],
  systemSettings = {},
  currentUser = null,
  authToken = null
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const effectiveLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';
  const libraryFineRates = Array.isArray(systemSettings?.library_fine_rates) ? systemSettings.library_fine_rates : [];
  const matchedLibFine = effectiveLibraryId
    ? libraryFineRates.find(r => String(r.library_id) === String(effectiveLibraryId))
    : null;
  const dailyFineRate = matchedLibFine !== undefined && matchedLibFine !== null
    ? Number(matchedLibFine.daily_fine_rate)
    : Number(systemSettings?.daily_fine_rate ?? 5.0);
  const fineFreePeriods = Array.isArray(systemSettings?.fine_free_periods) ? systemSettings.fine_free_periods : [];

  // Directory state (matching Students page)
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

  // Selected individual student history state
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');

  // Fetch filter options scoped to active library
  useEffect(() => {
    const params = new URLSearchParams();
    if (effectiveLibraryId) params.set('library_id', effectiveLibraryId);
    fetch(apiUrl(`/api/sdms/students/filters?${params.toString()}`), {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
    })
      .then((res) => res.json())
      .then((data) => {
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
  }, [effectiveLibraryId, authToken]);

  const availableBranches = useMemo(() => {
    if (!courseFilter) return filterOptions.branches;
    return filterOptions.branches.filter(
      (b) => b.course_name === courseFilter || b.course_code === courseFilter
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
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize)
      });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (effectiveLibraryId) params.set('library_id', effectiveLibraryId);
      if (collegeFilter) params.set('college', collegeFilter);
      if (courseFilter) params.set('course', courseFilter);
      if (branchFilter) params.set('branch', branchFilter);
      if (yearFilter) params.set('year', yearFilter);

      const res = await fetch(apiUrl(`/api/sdms/students/directory?${params.toString()}`), {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load students');
      setStudents(Array.isArray(data.students) ? data.students : []);
      setTotal(Number(data.total || 0));
      setTotalPages(Math.max(1, Number(data.totalPages || 1)));
    } catch {
      setStudents([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize, debouncedSearch, effectiveLibraryId, collegeFilter, courseFilter, branchFilter, yearFilter, authToken]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  // Scoped student loans for current library
  const scopedStudentLoans = useMemo(() => {
    const list = Array.isArray(loans) ? loans : [];
    return list.filter((l) => {
      if (!l) return false;
      const pType = String(l.patronType || l.patron_type || 'student').toLowerCase();
      if (pType === 'faculty') return false;
      if (effectiveLibraryId && l.library_id && String(l.library_id) !== effectiveLibraryId) {
        return false;
      }
      return true;
    });
  }, [loans, effectiveLibraryId]);

  // Per-student quick stats map for the directory table
  const statsByPin = useMemo(() => {
    const map = new Map();
    const finesList = Array.isArray(fines) ? fines : [];
    const today = new Date();

    for (const loan of scopedStudentLoans) {
      const pin = normalizePin(loan.patronId || loan.patron_id);
      if (!pin) continue;
      if (!map.has(pin)) {
        map.set(pin, { issued: 0, carrying: 0, returned: 0, dues: 0 });
      }
      const entry = map.get(pin);
      entry.issued += 1;
      const active = isActiveLoan(loan);
      if (active) {
        entry.carrying += 1;
        const isFineExempt = loan.collect_fine === false || loan.collectFine === false;
        const dueObj = loan.due_date || loan.dueDate ? new Date(loan.due_date || loan.dueDate) : null;
        if (!isFineExempt && dueObj && !Number.isNaN(dueObj.getTime())) {
          const overdueDays = getOverdueDaysWithFineFreePeriods(dueObj, today, fineFreePeriods);
          if (overdueDays > 0) {
            entry.dues += overdueDays * dailyFineRate;
          }
        }
      } else {
        entry.returned += 1;
      }
    }

    for (const f of finesList) {
      if (!f || (f.status || 'Unpaid') !== 'Unpaid') continue;
      const pin = normalizePin(f.patronId || f.patron_id);
      if (!pin) continue;
      if (!map.has(pin)) {
        map.set(pin, { issued: 0, carrying: 0, returned: 0, dues: 0 });
      }
      const entry = map.get(pin);
      entry.dues += Number(f.amount || 0);
    }

    return map;
  }, [scopedStudentLoans, fines, dailyFineRate, fineFreePeriods]);

  const handleSelectStudent = (student) => {
    setSelectedStudent(student);
    setStatusFilter('all');
  };

  // Detailed history records + dues for selected student
  const studentHistory = useMemo(() => {
    if (!selectedStudent) {
      return {
        records: [],
        totalIssued: 0,
        carryingCount: 0,
        returnedCount: 0,
        totalDues: 0,
        paidFinesTotal: 0
      };
    }

    const targetPin = normalizePin(selectedStudent.pin_no || selectedStudent.rollNo || selectedStudent.id);
    const matchingLoans = scopedStudentLoans
      .filter((l) => normalizePin(l.patronId || l.patron_id) === targetPin)
      .sort((a, b) => new Date(b.issue_date || b.created_at || 0) - new Date(a.issue_date || a.created_at || 0));

    const finesList = Array.isArray(fines) ? fines : [];
    let carryingCount = 0;
    let returnedCount = 0;
    let totalDues = 0;
    let paidFinesTotal = 0;

    const records = matchingLoans.map((loan) => {
      const active = isActiveLoan(loan);
      if (active) carryingCount += 1;
      else returnedCount += 1;

      const loanId = String(loan.id || loan._id || '');
      const dueRaw = loan.due_date || loan.dueDate;
      const dueObj = dueRaw ? new Date(dueRaw) : null;
      const isFineExempt = loan.collect_fine === false || loan.collectFine === false;

      const overdueDays = active && !isFineExempt && dueObj && !Number.isNaN(dueObj.getTime())
        ? getOverdueDaysWithFineFreePeriods(dueObj, new Date(), fineFreePeriods)
        : 0;
      const liveFine = overdueDays * dailyFineRate;

      const matchedFine = finesList.find((f) => {
        if (!f) return false;
        if (loanId && String(f.loan_id?._id || f.loan_id || '') === loanId) return true;
        return (
          normalizePin(f.patronId || f.patron_id) === targetPin &&
          String(f.book_title || f.bookTitle || '').trim().toLowerCase() ===
            String(loan.bookTitle || loan.book_title || '').trim().toLowerCase()
        );
      });

      let fineAmount = 0;
      let fineStatus = 'None';
      if (matchedFine) {
        fineAmount = Number(matchedFine.amount || 0);
        fineStatus = matchedFine.status || 'Unpaid';
        if (fineStatus === 'Unpaid') totalDues += fineAmount;
        else if (fineStatus === 'Paid') paidFinesTotal += fineAmount;
      } else if (liveFine > 0) {
        fineAmount = liveFine;
        fineStatus = 'Overdue Due';
        totalDues += fineAmount;
      }

      return {
        ...loan,
        id: loanId,
        active,
        overdueDays,
        isFineExempt,
        fineAmount,
        fineStatus
      };
    });

    const listedLoanIds = new Set(records.map((r) => r.id).filter(Boolean));
    finesList.forEach((f) => {
      if (!f || normalizePin(f.patronId || f.patron_id) !== targetPin) return;
      const fLoanId = String(f.loan_id?._id || f.loan_id || '');
      if (fLoanId && listedLoanIds.has(fLoanId)) return;
      const alreadyMatched = records.some(
        (r) =>
          String(r.bookTitle || r.book_title || '').trim().toLowerCase() ===
          String(f.book_title || f.bookTitle || '').trim().toLowerCase()
      );
      if (alreadyMatched) return;
      const amt = Number(f.amount || 0);
      if ((f.status || 'Unpaid') === 'Unpaid') totalDues += amt;
      else if (f.status === 'Paid') paidFinesTotal += amt;
    });

    return {
      records,
      totalIssued: records.length,
      carryingCount,
      returnedCount,
      totalDues,
      paidFinesTotal
    };
  }, [selectedStudent, scopedStudentLoans, fines, dailyFineRate, fineFreePeriods]);

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'carrying') return studentHistory.records.filter((r) => r.active);
    if (statusFilter === 'returned') return studentHistory.records.filter((r) => !r.active);
    if (statusFilter === 'dues') {
      return studentHistory.records.filter(
        (r) => r.fineStatus === 'Unpaid' || r.fineStatus === 'Overdue Due' || r.overdueDays > 0
      );
    }
    return studentHistory.records;
  }, [studentHistory.records, statusFilter]);

  const listedStudentsTotals = useMemo(() => {
    let issued = 0;
    let carrying = 0;
    let returned = 0;
    let dues = 0;
    for (const stu of students) {
      const pin = stu.pin_no || stu.rollNo || stu.id;
      const st = statsByPin.get(normalizePin(pin));
      if (st) {
        issued += st.issued;
        carrying += st.carrying;
        returned += st.returned;
        dues += st.dues;
      }
    }
    return { issued, carrying, returned, dues };
  }, [students, statsByPin]);

  const handlePrint = () => {
    if (!selectedStudent) return;
    window.print();
  };

  return (
    <div className="space-y-5">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body * {
            visibility: hidden !important;
          }
          #student-history-printable,
          #student-history-printable *,
          #student-history-all-printable,
          #student-history-all-printable * {
            visibility: visible !important;
          }
          #student-history-printable,
          #student-history-all-printable {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            background: #fff !important;
            padding: 0 !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            overflow: visible !important;
          }
          #student-history-printable .overflow-x-auto,
          #student-history-all-printable .overflow-x-auto {
            overflow: visible !important;
          }
          #student-history-printable table,
          #student-history-all-printable table {
            width: 100% !important;
            border-collapse: collapse !important;
            table-layout: auto !important;
            font-size: 10px !important;
            line-height: 1.3 !important;
          }
          #student-history-printable thead,
          #student-history-all-printable thead {
            display: table-header-group !important;
          }
          #student-history-printable tr,
          #student-history-all-printable tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          #student-history-printable th,
          #student-history-all-printable th {
            background: #f1f5f9 !important;
            color: #0f172a !important;
            font-size: 9px !important;
            font-weight: 700 !important;
            padding: 5px 6px !important;
            border: 1px solid #94a3b8 !important;
            white-space: normal !important;
            vertical-align: middle !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #student-history-printable td,
          #student-history-all-printable td {
            padding: 5px 6px !important;
            border: 1px solid #cbd5e1 !important;
            vertical-align: middle !important;
            word-break: break-word !important;
          }
          .print-only-header {
            display: block !important;
            padding: 0 0 8px 0 !important;
            border-bottom: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600" />
            <span>Student Book History</span>
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Browse or search students in your college scope, view issued/returned books &amp; dues, and print individual reports.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!selectedStudent && (
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          )}
          <button
            type="button"
            onClick={fetchStudents}
            className="px-3.5 py-2 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-xl text-xs font-semibold text-zinc-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Selected Individual Student View */}
      {selectedStudent ? (
        <div id="student-history-printable" className="space-y-4">
          <div className="no-print">
            <button
              type="button"
              onClick={() => setSelectedStudent(null)}
              className="px-3 py-1.5 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-lg text-xs font-semibold text-zinc-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to All Students</span>
            </button>
          </div>

          {/* Student Header Card */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-blue-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                  {String(selectedStudent.name || 'S').charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-base font-bold text-zinc-900">{selectedStudent.name}</h2>
                  <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                    <span>
                      PIN: <strong className="font-mono text-blue-700">{selectedStudent.pin_no || selectedStudent.rollNo}</strong>
                    </span>
                    {(selectedStudent.course || selectedStudent.department) && (
                      <span>• {selectedStudent.course || selectedStudent.department}</span>
                    )}
                    {selectedStudent.branch && <span>• {selectedStudent.branch}</span>}
                    {selectedStudent.current_year && <span>• Year {selectedStudent.current_year}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 self-start sm:self-auto">
                <div className="text-[11px] text-zinc-500 text-left sm:text-right">
                  <div>Library Book History Report</div>
                  <div className="font-mono">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                </div>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer no-print"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100">
                <div className="text-[11px] font-semibold text-blue-700 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Total Issued</span>
                </div>
                <div className="text-xl font-bold text-blue-950 mt-1">{studentHistory.totalIssued}</div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-100">
                <div className="text-[11px] font-semibold text-amber-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Currently Carrying</span>
                </div>
                <div className="text-xl font-bold text-amber-950 mt-1">{studentHistory.carryingCount}</div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Returned</span>
                </div>
                <div className="text-xl font-bold text-emerald-950 mt-1">{studentHistory.returnedCount}</div>
              </div>

              <div className={`p-3 rounded-xl border ${studentHistory.totalDues > 0 ? 'bg-rose-50/70 border-rose-200' : 'bg-zinc-50 border-zinc-200'}`}>
                <div className={`text-[11px] font-semibold flex items-center gap-1.5 ${studentHistory.totalDues > 0 ? 'text-rose-700' : 'text-zinc-600'}`}>
                  <IndianRupee className="w-3.5 h-3.5" />
                  <span>Pending Dues</span>
                </div>
                <div className={`text-xl font-bold mt-1 ${studentHistory.totalDues > 0 ? 'text-rose-700' : 'text-zinc-900'}`}>
                  ₹{studentHistory.totalDues.toFixed(0)}
                </div>
              </div>
            </div>
          </div>

          {/* Filter Tabs + History Table */}
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: `All (${studentHistory.totalIssued})` },
                  { id: 'carrying', label: `Carrying (${studentHistory.carryingCount})` },
                  { id: 'returned', label: `Returned (${studentHistory.returnedCount})` },
                  {
                    id: 'dues',
                    label: `Dues (${studentHistory.records.filter((r) => r.fineStatus === 'Unpaid' || r.fineStatus === 'Overdue Due' || r.overdueDays > 0).length})`
                  }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4 w-14">S.No</th>
                    <th className="py-3 px-4">Book Title &amp; Number</th>
                    <th className="py-3 px-4">Issue Date</th>
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Return Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Dues / Fine</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-zinc-500">
                        No book history records found for this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-blue-50/20">
                        <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-zinc-900">{item.bookTitle || item.book_title}</div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            Book No: #{item.accession || item.bookBarcode || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                          {formatDisplayDate(item.issue_date || item.issueDate)}
                        </td>
                        <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                          {formatDisplayDate(item.due_date || item.dueDate)}
                        </td>
                        <td className="py-3 px-4 text-zinc-700 whitespace-nowrap">
                          {item.active
                            ? <span className="text-zinc-400 italic">Not Returned</span>
                            : formatDisplayDate(item.return_date || item.returnDate)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {!item.active ? (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Returned
                            </span>
                          ) : item.overdueDays > 0 ? (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Overdue ({item.overdueDays}d)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                              Issued / Carrying
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap font-mono font-semibold">
                          {item.fineStatus === 'Unpaid' || item.fineStatus === 'Overdue Due' ? (
                            <span className="text-rose-700">₹{item.fineAmount.toFixed(0)} Due</span>
                          ) : item.fineStatus === 'Paid' ? (
                            <span className="text-emerald-700">₹{item.fineAmount.toFixed(0)} Paid</span>
                          ) : item.isFineExempt ? (
                            <span className="text-zinc-500 font-sans text-[11px]">No Fine</span>
                          ) : (
                            <span className="text-zinc-400">₹0</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Filters & Search Bar (matching Students page) */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by student PIN (e.g. 236T1A4310) or student name..."
                  className="w-full pl-10 pr-9 py-2 border border-zinc-200 rounded-xl text-xs text-zinc-900 focus:outline-none focus:border-blue-600"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-zinc-600">
                <span>Show:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="px-2.5 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-900 font-semibold"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <select
                value={collegeFilter}
                onChange={(e) => {
                  setCollegeFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800"
              >
                <option value="">All Colleges</option>
                {filterOptions.colleges.map((c) => (
                  <option key={c.id || c.name} value={c.name}>
                    {c.name}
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
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800"
              >
                <option value="">All Courses</option>
                {filterOptions.courses.map((c) => (
                  <option key={c.name} value={c.name}>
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
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800"
              >
                <option value="">All Branches</option>
                {availableBranches.map((b) => (
                  <option key={b.name} value={b.name}>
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
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800"
              >
                <option value="">All Years</option>
                {filterOptions.years.map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* All Scoped Students Table */}
          <div id="student-history-all-printable" className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
            <div className="hidden print-only-header px-4 py-3 border-b border-zinc-200">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-zinc-900">Student Book History Report</h2>
                <span className="text-xs font-mono text-zinc-600">
                  {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Total Students: {total}
                  {collegeFilter ? ` • College: ${collegeFilter}` : ''}
                  {courseFilter ? ` • Course: ${courseFilter}` : ''}
                  {branchFilter ? ` • Branch: ${branchFilter}` : ''}
                  {yearFilter ? ` • Year: ${yearFilter}` : ''}
                </span>
                <span className="font-mono font-bold text-zinc-900">
                  Total Due: ₹{listedStudentsTotals.dues.toFixed(0)}
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4 w-14">S.No</th>
                    <th className="py-3 px-4">Student Name &amp; PIN</th>
                    <th className="py-3 px-4">Course / Branch / Year</th>
                    <th className="py-3 px-4 text-center">Issued</th>
                    <th className="py-3 px-4 text-center">Carrying</th>
                    <th className="py-3 px-4 text-center">Returned</th>
                    <th className="py-3 px-4 text-right">Dues</th>
                    <th className="py-3 px-4 text-right no-print">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs">
                  {isLoading ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-zinc-500">
                        Loading students...
                      </td>
                    </tr>
                  ) : students.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-zinc-500">
                        <GraduationCap className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                        No students found for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    students.map((stu, idx) => {
                      const pin = stu.pin_no || stu.rollNo || stu.id;
                      const st = statsByPin.get(normalizePin(pin)) || { issued: 0, carrying: 0, returned: 0, dues: 0 };
                      return (
                        <tr
                          key={`${pin}-${idx}`}
                          onClick={() => handleSelectStudent(stu)}
                          className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">
                            {(page - 1) * pageSize + idx + 1}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-zinc-900">{stu.name}</div>
                            <div className="text-[11px] font-mono font-semibold text-blue-700">{pin}</div>
                          </td>
                          <td className="py-3 px-4 text-zinc-700">
                            <div>
                              {stu.course || stu.department || '—'}
                              {stu.branch ? ` (${stu.branch})` : ''}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {stu.current_year ? `Year ${stu.current_year}` : ''}
                              {stu.college_name ? ` • ${stu.college_name}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-semibold text-zinc-800">{st.issued}</td>
                          <td className="py-3 px-4 text-center font-mono font-semibold text-amber-700">{st.carrying}</td>
                          <td className="py-3 px-4 text-center font-mono font-semibold text-emerald-700">{st.returned}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold">
                            {st.dues > 0 ? (
                              <span className="text-rose-700">₹{st.dues.toFixed(0)}</span>
                            ) : (
                              <span className="text-zinc-400">₹0</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right no-print">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectStudent(stu);
                              }}
                              className="px-2.5 py-1 border border-zinc-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 rounded-lg text-xs font-semibold text-zinc-700 cursor-pointer"
                            >
                              View History
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {students.length > 0 && (
                  <tfoot>
                    <tr className="bg-zinc-50 border-t-2 border-zinc-300 text-xs font-bold text-zinc-900">
                      <td colSpan={3} className="py-3 px-4 text-right uppercase tracking-wider text-[11px]">
                        Total ({students.length} Students)
                      </td>
                      <td className="py-3 px-4 text-center font-mono">{listedStudentsTotals.issued}</td>
                      <td className="py-3 px-4 text-center font-mono text-amber-700">{listedStudentsTotals.carrying}</td>
                      <td className="py-3 px-4 text-center font-mono text-emerald-700">{listedStudentsTotals.returned}</td>
                      <td className="py-3 px-4 text-right font-mono text-rose-700">
                        ₹{listedStudentsTotals.dues.toFixed(0)}
                      </td>
                      <td className="py-3 px-4 no-print" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="px-4 py-3 border-t border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-600 no-print">
              <div>
                Showing <strong>{total === 0 ? 0 : (page - 1) * pageSize + 1}</strong> to{' '}
                <strong>{Math.min(page * pageSize, total)}</strong> of <strong>{total}</strong> students
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage(1)}
                  className="p-1.5 border border-zinc-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 border border-zinc-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 font-mono font-semibold">
                  Page {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 border border-zinc-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage(totalPages)}
                  className="p-1.5 border border-zinc-200 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

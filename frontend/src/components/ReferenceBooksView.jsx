import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  BookCopy,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  IndianRupee,
  Download,
  Trash2,
  X,
  Check,
  Building2,
  Calendar
} from 'lucide-react';
import { apiUrl } from '../utils/basePath';

const formatDateInput = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const getNextMondayOrHolidayDue = (fromDateStr) => {
  const base = fromDateStr ? new Date(`${fromDateStr}T12:00:00`) : new Date();
  const day = base.getDay(); // 0=Sun, 6=Sat
  const offset = day === 6 ? 2 : day === 0 ? 1 : day === 5 ? 3 : 2;
  const due = new Date(base.getTime());
  due.setDate(due.getDate() + offset);
  return formatDateInput(due);
};

export default function ReferenceBooksView({
  books = [],
  libraries = [],
  currentUser = null,
  onToast
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const lockedLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';

  const [referenceLoans, setReferenceLoans] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [statusTab, setStatusTab] = useState('Issued'); // 'Issued' | 'Returned' | 'All'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLibraryId, setSelectedLibraryId] = useState(() => lockedLibraryId || '');

  // Issue Modal State
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState('');
  const [studentResults, setStudentResults] = useState([]);
  const [isSearchingStudent, setIsSearchingStudent] = useState(false);
  const [studentSearchError, setStudentSearchError] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const studentDebounceRef = useRef(null);
  const studentAbortRef = useRef(null);

  const [bookQuery, setBookQuery] = useState('');
  const [selectedBook, setSelectedBook] = useState(null);
  const [manualBookTitle, setManualBookTitle] = useState('');
  const [manualBookNumber, setManualBookNumber] = useState('');

  const todayStr = formatDateInput(new Date());
  const [issueDate, setIssueDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(() => getNextMondayOrHolidayDue(todayStr));
  const [feeApplicable, setFeeApplicable] = useState(false);
  const [feeAmount, setFeeAmount] = useState('');
  const [notes, setNotes] = useState('');

  const activeLibraryId = lockedLibraryId || selectedLibraryId;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const fetchReferenceLoans = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeLibraryId) params.set('library_id', activeLibraryId);
      const res = await fetch(apiUrl(`/api/reference-books?${params.toString()}`));
      const data = await res.json();
      if (res.ok && Array.isArray(data.referenceLoans)) {
        setReferenceLoans(data.referenceLoans);
      } else {
        setReferenceLoans([]);
      }
    } catch {
      if (onToastRef.current) onToastRef.current('Failed to load reference book records.', 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [activeLibraryId]);

  useEffect(() => {
    fetchReferenceLoans();
  }, [fetchReferenceLoans]);

  const scopedCatalogBooks = useMemo(() => {
    if (!activeLibraryId) return books;
    return books.filter(b => {
      const bLibId = String(b?.library_id?._id || b?.library_id?.id || b?.library_id || '');
      return bLibId === String(activeLibraryId);
    });
  }, [books, activeLibraryId]);

  const matchingCatalogBooks = useMemo(() => {
    const q = bookQuery.trim().toLowerCase().replace(/^#/, '');
    if (!q) return [];
    return scopedCatalogBooks
      .filter(b =>
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.accession || '').toLowerCase().includes(q) ||
        String(b.author || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [scopedCatalogBooks, bookQuery]);

  const handleStudentSearch = (val) => {
    setStudentQuery(val);
    setSelectedStudent(null);
    setStudentSearchError('');
    clearTimeout(studentDebounceRef.current);
    if (studentAbortRef.current) studentAbortRef.current.abort();

    const q = val.trim();
    if (!q || q.length < 2) {
      setStudentResults([]);
      setIsSearchingStudent(false);
      return;
    }

    setStudentResults([]);
    setIsSearchingStudent(true);
    studentDebounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      studentAbortRef.current = controller;
      try {
        const params = new URLSearchParams({ search: q, limit: '20' });
        if (activeLibraryId) params.set('library_id', activeLibraryId);
        const res = await fetch(apiUrl(`/api/sdms/students?${params.toString()}`), {
          signal: controller.signal
        });
        if (!res.ok) throw new Error(`SDMS status ${res.status}`);
        const data = await res.json();
        if (controller.signal.aborted) return;
        setStudentResults(Array.isArray(data.students) ? data.students : []);
      } catch (err) {
        if (err.name === 'AbortError') return;
        setStudentResults([]);
        setStudentSearchError('Could not search SDMS. Please try again.');
      } finally {
        if (studentAbortRef.current === controller) {
          setIsSearchingStudent(false);
        }
      }
    }, 120);
  };

  const handleOpenIssueModal = () => {
    const nowStr = formatDateInput(new Date());
    setSelectedStudent(null);
    setStudentQuery('');
    setStudentResults([]);
    setStudentSearchError('');
    setSelectedBook(null);
    setBookQuery('');
    setManualBookTitle('');
    setManualBookNumber('');
    setIssueDate(nowStr);
    setDueDate(getNextMondayOrHolidayDue(nowStr));
    setFeeApplicable(false);
    setFeeAmount('');
    setNotes('Holiday / Weekend Reference Issue');
    setIsIssueModalOpen(true);
  };

  const handleIssueSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent) {
      if (onToast) onToast('Please select a student from SDMS search.', 'warning');
      return;
    }
    const finalTitle = selectedBook ? selectedBook.title : manualBookTitle.trim();
    const finalBookNo = selectedBook ? (selectedBook.accession || '') : manualBookNumber.trim();
    if (!finalTitle) {
      if (onToast) onToast('Please select or enter a reference book title.', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/reference-books/issue'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          book_id: selectedBook ? (selectedBook.id || selectedBook._id) : null,
          book_title: finalTitle,
          book_number: finalBookNo,
          patron_id: selectedStudent.pin_no || selectedStudent.rollNo || '',
          patron_name: selectedStudent.name || selectedStudent.student_name || 'Student',
          department: selectedStudent.department || 'General',
          library_id: activeLibraryId || null,
          issue_date: issueDate,
          due_date: dueDate,
          fee_applicable: feeApplicable,
          fee_amount: feeApplicable ? (Number(feeAmount) || 0) : 0,
          notes
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to issue reference book');

      setReferenceLoans(prev => [data.referenceLoan, ...prev]);
      setIsIssueModalOpen(false);
      if (onToast) onToast('Reference book issued successfully.', 'success');
    } catch (err) {
      if (onToast) onToast(err.message || 'Failed to issue reference book.', 'danger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReturn = async (item) => {
    const id = item.id || item._id;
    try {
      const res = await fetch(apiUrl(`/api/reference-books/${id}/return`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ return_date: formatDateInput(new Date()) })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark returned');
      setReferenceLoans(prev => prev.map(r => ((r.id || r._id) === id ? data.referenceLoan : r)));
      if (onToast) onToast(`"${item.book_title}" returned.`, 'success');
    } catch (err) {
      if (onToast) onToast(err.message || 'Return failed.', 'danger');
    }
  };

  const handleDelete = async (item) => {
    const id = item.id || item._id;
    if (!window.confirm(`Delete reference book record for "${item.book_title}"?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/reference-books/${id}`), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setReferenceLoans(prev => prev.filter(r => (r.id || r._id) !== id));
      if (onToast) onToast('Reference book record deleted.', 'info');
    } catch (err) {
      if (onToast) onToast(err.message || 'Delete failed.', 'danger');
    }
  };

  const { issuedCount, returnedCount, totalFeeCollected } = useMemo(() => {
    let issued = 0;
    let returned = 0;
    let fees = 0;
    referenceLoans.forEach(r => {
      if (r.status === 'Returned') returned += 1;
      else issued += 1;
      if (r.fee_applicable) fees += Number(r.fee_amount || 0);
    });
    return { issuedCount: issued, returnedCount: returned, totalFeeCollected: fees };
  }, [referenceLoans]);

  const filteredLoans = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return referenceLoans.filter(item => {
      if (statusTab !== 'All' && item.status !== statusTab) return false;
      if (!q) return true;
      return (
        String(item.book_title || '').toLowerCase().includes(q) ||
        String(item.book_number || '').toLowerCase().includes(q) ||
        String(item.patron_id || '').toLowerCase().includes(q) ||
        String(item.patron_name || '').toLowerCase().includes(q) ||
        String(item.department || '').toLowerCase().includes(q)
      );
    });
  }, [referenceLoans, statusTab, searchTerm]);

  const handleExportExcel = () => {
    const rows = filteredLoans.map((item, idx) => ({
      'S.No': idx + 1,
      'Book Title': item.book_title,
      'Book No': item.book_number || '—',
      'Student Name': item.patron_name,
      'Student PIN': item.patron_id,
      'Department': item.department || 'General',
      'Issue Date': item.issue_date ? new Date(item.issue_date).toLocaleDateString('en-IN') : '—',
      'Return / Due Date': item.due_date ? new Date(item.due_date).toLocaleDateString('en-IN') : '—',
      'Returned On': item.return_date ? new Date(item.return_date).toLocaleDateString('en-IN') : '—',
      'Fee Collected (₹)': item.fee_applicable ? Number(item.fee_amount || 0) : 0,
      'Fee Status': item.fee_applicable ? 'Collected' : 'No Fee',
      'Status': item.status
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Reference Books');
    XLSX.writeFile(wb, `reference_books_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Reference Books
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Separate holiday / weekend reference book issues (e.g. Saturday to Monday) with optional fee checkmark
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
            onClick={handleOpenIssueModal}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Issue Reference Book</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-blue-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Currently Issued</span>
          </div>
          <div className="text-2xl font-black text-blue-950 mt-1">{issuedCount.toLocaleString()}</div>
          <div className="text-[10px] text-blue-600/80 font-medium mt-0.5">Reference books with students</div>
        </div>

        <div className="bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Returned</span>
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">{returnedCount.toLocaleString()}</div>
          <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Submitted back after holiday</div>
        </div>

        <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Fee Collected</span>
          </div>
          <div className="text-2xl font-black text-amber-900 mt-1">₹{totalFeeCollected.toLocaleString()}</div>
          <div className="text-[10px] text-amber-600 font-medium mt-0.5">From checked reference issues</div>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 text-xs font-semibold">
          {['Issued', 'Returned', 'All'].map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                statusTab === tab
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by book title, number, student name, or PIN..."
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

      {/* Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4 w-14">S.No</th>
                <th className="py-3 px-4">Reference Book</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Issue Date</th>
                <th className="py-3 px-4">Due / Return Date</th>
                <th className="py-3 px-4">Fee</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500">
                    Loading reference book records...
                  </td>
                </tr>
              ) : filteredLoans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-zinc-500">
                    No reference book records found.
                  </td>
                </tr>
              ) : (
                filteredLoans.map((item, idx) => (
                  <tr key={item.id || item._id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900">{item.book_title}</div>
                      {item.book_number && (
                        <div className="text-[11px] font-mono text-blue-700">Book No: #{item.book_number}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900">{item.patron_name}</div>
                      <div className="text-[11px] font-mono text-zinc-500">
                        PIN: {item.patron_id} • {item.department || 'General'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-zinc-600">
                      {item.issue_date ? new Date(item.issue_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td className="py-3 px-4 text-zinc-700 font-medium">
                      {item.due_date ? new Date(item.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      {item.return_date && (
                        <div className="text-[11px] text-emerald-700">
                          Returned: {new Date(item.return_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {item.fee_applicable ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          ₹{Number(item.fee_amount || 0).toLocaleString()} (Collected)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-100 text-zinc-600">
                          No Fee
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          item.status === 'Returned'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {item.status !== 'Returned' && (
                          <button
                            type="button"
                            onClick={() => handleReturn(item)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Return
                          </button>
                        )}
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

      {/* Issue Reference Book Modal */}
      {isIssueModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookCopy className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-zinc-900">Issue Reference Book (Holiday / Weekend)</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsIssueModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssueSubmit} className="p-5 space-y-4 text-xs">
              {/* Student Lookup */}
              <div className="relative space-y-1.5">
                <label className="block font-semibold text-zinc-700">Student (SDMS Search) *</label>
                {selectedStudent ? (
                  <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-xl flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-blue-950 flex items-center gap-2 flex-wrap">
                        <span>{selectedStudent.name}</span>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 border border-blue-200">
                          PIN: {selectedStudent.pin_no || selectedStudent.rollNo}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-600 mt-0.5">
                        {selectedStudent.department || 'General'}
                        {selectedStudent.year ? ` • ${selectedStudent.year}` : ''}
                        {selectedStudent.semester ? ` • ${selectedStudent.semester}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        Verified SDMS
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudent(null);
                          setStudentQuery('');
                        }}
                        className="p-1 text-blue-700 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => handleStudentSearch(e.target.value)}
                      placeholder="Search by student PIN or name..."
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                    {isSearchingStudent && <div className="text-[11px] text-zinc-400">Searching SDMS...</div>}
                    {studentSearchError && <div className="text-[11px] text-rose-600">{studentSearchError}</div>}
                    {studentResults.length > 0 && (
                      <div className="max-h-44 overflow-y-auto border border-blue-200 rounded-xl divide-y divide-zinc-100 bg-white shadow-md">
                        {studentResults.map(st => {
                          const pin = st.pin_no || st.rollNo;
                          return (
                            <button
                              key={pin}
                              type="button"
                              onClick={() => {
                                setSelectedStudent(st);
                                setStudentResults([]);
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-blue-50 cursor-pointer flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-zinc-900 truncate">{st.name}</div>
                                <div className="text-[11px] text-zinc-500 font-mono truncate">
                                  {pin} • {st.department || 'General'}
                                  {st.year ? ` • ${st.year}` : ''}
                                </div>
                              </div>
                              <span className="text-[11px] font-bold text-blue-600 shrink-0">Select Student</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Book Lookup or Manual Entry */}
              <div className="space-y-1.5">
                <label className="block font-semibold text-zinc-700">Reference Book *</label>
                {selectedBook ? (
                  <div className="p-2.5 bg-emerald-50/50 border border-emerald-200 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="font-bold text-zinc-900">{selectedBook.title}</div>
                      <div className="text-[11px] text-zinc-600 font-mono">
                        #{selectedBook.accession} • {selectedBook.author}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBook(null);
                        setBookQuery('');
                      }}
                      className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={bookQuery}
                      onChange={(e) => setBookQuery(e.target.value)}
                      placeholder="Search catalog by book title or number..."
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                    {matchingCatalogBooks.length > 0 && (
                      <div className="max-h-36 overflow-y-auto border border-zinc-200 rounded-xl divide-y divide-zinc-100 bg-white">
                        {matchingCatalogBooks.map(b => (
                          <button
                            key={b.id || b._id}
                            type="button"
                            onClick={() => {
                              setSelectedBook(b);
                              setBookQuery('');
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-blue-50 cursor-pointer flex items-center justify-between"
                          >
                            <div className="truncate pr-2">
                              <div className="font-semibold text-zinc-900 truncate">{b.title}</div>
                              <div className="text-[11px] text-zinc-500 font-mono">#{b.accession} • {b.author}</div>
                            </div>
                            <span className="text-[11px] font-bold text-blue-600 shrink-0">Select</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <input
                        type="text"
                        value={manualBookTitle}
                        onChange={(e) => setManualBookTitle(e.target.value)}
                        placeholder="Or enter title manually"
                        className="col-span-2 px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                      <input
                        type="text"
                        value={manualBookNumber}
                        onChange={(e) => setManualBookNumber(e.target.value)}
                        placeholder="Book No"
                        className="px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Holiday Dates: Issue Date (e.g. Saturday) & Return Date (e.g. Monday) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>Issue Date</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setIssueDate(val);
                      setDueDate(getNextMondayOrHolidayDue(val));
                    }}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Return / Due Date</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={issueDate}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Fee Checkmark Option */}
              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={feeApplicable}
                    onChange={(e) => setFeeApplicable(e.target.checked)}
                    className="w-4 h-4 rounded border-amber-400 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                  <span className="font-bold text-zinc-900">
                    Collect Fee from Student
                  </span>
                </label>
                <p className="text-[11px] text-zinc-500 pl-6.5">
                  {feeApplicable
                    ? 'Fee checkmark enabled — enter the fee amount below to collect from the student.'
                    : 'Unchecked — no fee will be collected from this student.'}
                </p>

                {feeApplicable && (
                  <div className="pl-6.5">
                    <label className="block font-semibold text-zinc-700 mb-1">Fee Amount (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      placeholder="e.g. 50"
                      className="w-full sm:w-44 px-3 py-2 border border-amber-300 rounded-xl bg-white text-zinc-900 font-semibold focus:outline-none focus:border-blue-600"
                    />
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsIssueModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Issuing...' : 'Issue Reference Book'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

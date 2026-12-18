import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  Download,
  Building2,
  GraduationCap,
  Users
} from 'lucide-react';

const getPatronType = (loan) => {
  const type = String(loan?.patronType || loan?.patron_type || loan?.memberType || '').trim().toLowerCase();
  if (type === 'faculty') return 'faculty';
  const patronId = String(loan?.patronId || loan?.patron_id || '').trim();
  if (/^\d{1,7}$/.test(patronId)) return 'faculty';
  if (type === 'student') return 'student';
  return /^\d+$/.test(patronId) ? 'faculty' : 'student';
};

const isReturnedLoan = (loan) =>
  String(loan?.status || '').trim().toLowerCase() === 'returned' ||
  Boolean(loan?.return_date || loan?.returnDate || loan?.returned_at || loan?.returnedAt || loan?.returned_date);

export default function ReportsView({
  loans = [],
  fines = [],
  libraries = [],
  currentUser = null
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const [selectedLibraryId, setSelectedLibraryId] = useState(() =>
    !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : ''
  );
  const [reportTab, setReportTab] = useState('students'); // 'students' | 'books'
  const [memberFilter, setMemberFilter] = useState('student'); // 'student' | 'faculty' | 'all'
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Scope loans to selected library
  const scopedLoans = useMemo(() => {
    const activeLib = !isSuperadmin ? (currentUser?.library_id || selectedLibraryId) : selectedLibraryId;
    return loans.filter(l => {
      if (activeLib) {
        const lLib = String(l?.library_id?._id || l?.library_id?.id || l?.library_id || '');
        if (lLib && lLib !== String(activeLib)) return false;
      }
      if (memberFilter !== 'all' && getPatronType(l) !== memberFilter) return false;
      if (dateFrom || dateTo) {
        const rawDate = l.issue_date || l.issueDate || l.created_at;
        const d = rawDate ? new Date(rawDate) : null;
        if (d && !Number.isNaN(d.getTime())) {
          const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          if (dateFrom && iso < dateFrom) return false;
          if (dateTo && iso > dateTo) return false;
        }
      }
      return true;
    });
  }, [loans, isSuperadmin, currentUser?.library_id, selectedLibraryId, memberFilter, dateFrom, dateTo]);

  // Core Report Metrics
  const studentLoansAll = useMemo(
    () => scopedLoans.filter(l => getPatronType(l) === 'student'),
    [scopedLoans]
  );
  const totalTakenCount = scopedLoans.length;
  const returnedCount = scopedLoans.filter(isReturnedLoan).length;
  const currentlyCarryingCount = totalTakenCount - returnedCount;
  const overdueCount = scopedLoans.filter(l => {
    if (isReturnedLoan(l)) return false;
    if (String(l.status || '').toLowerCase() === 'overdue') return true;
    const due = new Date(l.due_date || l.dueDate || '');
    return !Number.isNaN(due.getTime()) && due < new Date();
  }).length;

  const studentTakenCount = studentLoansAll.length;
  const studentReturnedCount = studentLoansAll.filter(isReturnedLoan).length;

  // Student/Member-wise aggregated summary
  const memberSummaries = useMemo(() => {
    const map = new Map();
    scopedLoans.forEach(loan => {
      const pid = String(loan.patronId || loan.patron_id || '').trim();
      const name = loan.patronName || loan.patron_name || 'Member';
      const key = pid ? `${getPatronType(loan)}:${pid.toLowerCase()}` : name.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          patronId: pid || '—',
          patronName: name,
          patronType: getPatronType(loan),
          department: loan.department || 'General',
          taken: 0,
          carrying: 0,
          returned: 0,
          overdue: 0,
          fineAmount: 0
        });
      }
      const entry = map.get(key);
      entry.taken += 1;
      if (isReturnedLoan(loan)) {
        entry.returned += 1;
      } else {
        entry.carrying += 1;
        const due = new Date(loan.due_date || loan.dueDate || '');
        if (String(loan.status || '').toLowerCase() === 'overdue' || (!Number.isNaN(due.getTime()) && due < new Date())) {
          entry.overdue += 1;
        }
      }
    });

    // Attach fines
    fines.forEach(f => {
      const pid = String(f.patronId || f.patron_id || '').trim().toLowerCase();
      if (!pid) return;
      for (const entry of map.values()) {
        if (entry.patronId.toLowerCase() === pid) {
          entry.fineAmount += Number(f.amount || 0);
        }
      }
    });

    const q = searchTerm.trim().toLowerCase();
    return Array.from(map.values())
      .filter(m =>
        !q ||
        m.patronName.toLowerCase().includes(q) ||
        m.patronId.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q)
      )
      .sort((a, b) => b.taken - a.taken || a.patronName.localeCompare(b.patronName));
  }, [scopedLoans, fines, searchTerm]);

  const filteredCirculationRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedLoans.filter(l => {
      if (!q) return true;
      return (
        String(l.bookTitle || l.book_title || '').toLowerCase().includes(q) ||
        String(l.accession || l.bookBarcode || '').toLowerCase().includes(q) ||
        String(l.patronName || l.patron_name || '').toLowerCase().includes(q) ||
        String(l.patronId || l.patron_id || '').toLowerCase().includes(q) ||
        String(l.department || '').toLowerCase().includes(q)
      );
    });
  }, [scopedLoans, searchTerm]);

  const formatDate = (raw) => {
    if (!raw) return '—';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const handleExportExcel = () => {
    const rows = reportTab === 'students'
      ? memberSummaries.map(m => ({
          'Member Name': m.patronName,
          'Member Type': m.patronType === 'faculty' ? 'Staff' : 'Student',
          'Roll No / Employee ID': m.patronId,
          'Department': m.department,
          'Books Taken': m.taken,
          'Currently Carrying': m.carrying,
          'Books Returned': m.returned,
          'Overdue': m.overdue,
          'Total Fines (INR)': m.fineAmount
        }))
      : filteredCirculationRows.map(l => ({
          'Book Title': l.bookTitle || l.book_title || '',
          'Book No': l.accession || l.bookBarcode || '',
          'Member Name': l.patronName || l.patron_name || '',
          'Member Type': getPatronType(l) === 'faculty' ? 'Staff' : 'Student',
          'Roll No / Employee ID': l.patronId || l.patron_id || '',
          'Department': l.department || 'General',
          'Issue Date': l.issueDateFormatted || formatDate(l.issue_date || l.issueDate),
          'Due Date': l.dueDateFormatted || formatDate(l.due_date || l.dueDate),
          'Return Date': isReturnedLoan(l) ? (l.returnDateFormatted || formatDate(l.return_date || l.returnDate)) : 'Currently Carrying',
          'Status': isReturnedLoan(l) ? 'Returned' : (l.status || 'Borrowed')
        }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Library Report');
    XLSX.writeFile(wb, `library_report_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Library Reports
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Total books in catalog, books taken by students, and return summary
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSuperadmin && libraries.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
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
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards: Books Taken, Books Returned, Overdue Books */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">

        <div className="bg-white border border-blue-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5 text-blue-600" />
            <span>Books Taken</span>
          </div>
          <div className="text-2xl font-extrabold text-blue-900 mt-1">
            {totalTakenCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-blue-700 mt-1">
            {currentlyCarryingCount.toLocaleString()} currently carrying ({studentTakenCount.toLocaleString()} by students)
          </div>
        </div>

        <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Books Returned</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-900 mt-1">
            {returnedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-700 mt-1">
            {studentReturnedCount.toLocaleString()} returned by students
          </div>
        </div>

        <div className="bg-white border border-rose-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            <span>Overdue Books</span>
          </div>
          <div className="text-2xl font-extrabold text-rose-800 mt-1">
            {overdueCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-rose-700 mt-1">
            Pending returns past due date
          </div>
        </div>
      </div>

      {/* Filters & Report View Switcher */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* View Tabs */}
          <div className="inline-flex items-center gap-1 bg-zinc-100 p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setReportTab('students')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                reportTab === 'students' ? 'bg-blue-600 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Student-wise Summary ({memberSummaries.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setReportTab('books')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                reportTab === 'books' ? 'bg-blue-600 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Detailed Issue &amp; Return Log ({filteredCirculationRows.length})</span>
            </button>
          </div>

          {/* Member Type Filter */}
          <div className="inline-flex items-center gap-1 border border-zinc-200 rounded-xl p-0.5 bg-zinc-50 self-start">
            {[
              { value: 'student', label: 'Students' },
              { value: 'faculty', label: 'Staff' },
              { value: 'all', label: 'All' }
            ].map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setMemberFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  memberFilter === opt.value ? 'bg-blue-600 text-white shadow-xs' : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search & Date Range */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by student name, PIN, book title, or department..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-200 rounded-xl text-zinc-900 bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <span>From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs bg-white"
            />
            <span>To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 border border-zinc-200 rounded-xl text-xs bg-white"
            />
          </div>
        </div>

        {/* Report Table */}
        {reportTab === 'students' ? (
          memberSummaries.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No borrowing records match the current filter.
            </div>
          ) : (
            <div className="border border-zinc-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4 font-semibold">Member Name</th>
                    <th className="py-3 px-4 font-semibold">ID / Roll No</th>
                    <th className="py-3 px-4 font-semibold">Department</th>
                    <th className="py-3 px-4 font-semibold text-center">Books Taken</th>
                    <th className="py-3 px-4 font-semibold text-center">Carrying</th>
                    <th className="py-3 px-4 font-semibold text-center">Returned</th>
                    <th className="py-3 px-4 font-semibold text-center">Overdue</th>
                    <th className="py-3 px-4 font-semibold text-right">Fines</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {memberSummaries.map((m, idx) => (
                    <tr key={`${m.patronId}-${idx}`} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4 font-semibold text-zinc-900">{m.patronName}</td>
                      <td className="py-3 px-4 font-mono font-bold text-blue-700">
                        {m.patronType === 'faculty' ? 'Emp ID' : 'Roll No'}: {m.patronId}
                      </td>
                      <td className="py-3 px-4 text-zinc-600">{m.department}</td>
                      <td className="py-3 px-4 text-center font-bold text-zinc-900">{m.taken}</td>
                      <td className="py-3 px-4 text-center font-semibold text-blue-700">{m.carrying}</td>
                      <td className="py-3 px-4 text-center font-semibold text-emerald-700">{m.returned}</td>
                      <td className="py-3 px-4 text-center font-semibold text-rose-700">{m.overdue}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-zinc-800">
                        ₹{m.fineAmount.toFixed(0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          filteredCirculationRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              No circulation records match the current filter.
            </div>
          ) : (
            <div className="border border-zinc-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4 font-semibold">Book Title &amp; No</th>
                    <th className="py-3 px-4 font-semibold">Member &amp; ID</th>
                    <th className="py-3 px-4 font-semibold">Department</th>
                    <th className="py-3 px-4 font-semibold">Issue Date</th>
                    <th className="py-3 px-4 font-semibold">Due Date</th>
                    <th className="py-3 px-4 font-semibold">Return Date</th>
                    <th className="py-3 px-4 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredCirculationRows.map((l, idx) => {
                    const returned = isReturnedLoan(l);
                    const pType = getPatronType(l);
                    return (
                      <tr key={l.id || l._id || idx} className="hover:bg-zinc-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-zinc-900">{l.bookTitle || l.book_title}</div>
                          <div className="text-[11px] font-mono text-zinc-500">#{l.accession || l.bookBarcode || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-zinc-900">{l.patronName || l.patron_name}</div>
                          <div className="text-[11px] font-mono text-blue-700">
                            {pType === 'faculty' ? 'Employee ID' : 'Roll No'}: {l.patronId || l.patron_id}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-zinc-600">{l.department || 'General'}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-zinc-700">
                          {l.issueDateFormatted || formatDate(l.issue_date || l.issueDate)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-zinc-700">
                          {l.dueDateFormatted || formatDate(l.due_date || l.dueDate)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px]">
                          {returned ? (
                            <span className="text-emerald-700 font-semibold">
                              {l.returnDateFormatted || formatDate(l.return_date || l.returnDate)}
                            </span>
                          ) : (
                            <span className="text-blue-600">Currently Carrying</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              returned
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {returned ? 'Returned' : (l.status || 'Borrowed')}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}

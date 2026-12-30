import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { 
  BookOpen, Search, Plus, ArrowLeftRight, Edit3, 
  Trash2, MapPin, List, LayoutGrid, X, Check, Download,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight
} from 'lucide-react';

const normalizeSearchText = value => String(value || '').trim().toLowerCase().replace(/^#\s*/, '').replace(/[\s\-_.]/g, '');
const searchMatchRank = (value, query) => {
  const normalizedValue = normalizeSearchText(value);
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedValue || !normalizedQuery) return Number.POSITIVE_INFINITY;
  if (normalizedValue === normalizedQuery) return 0;
  if (normalizedValue.startsWith(normalizedQuery)) return 1;
  return normalizedValue.includes(normalizedQuery) ? 2 : Number.POSITIVE_INFINITY;
};

export default function AllBooksView({
  books = [],
  loans = [],
  libraries = [],
  currentUser = null,
  onUpdateBook,
  onDeleteBook,
  onSelectIssue,
  onRefresh,
  onNavigate,
  onToast
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const lockedLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLibrary, setSelectedLibrary] = useState(() => lockedLibraryId || 'All');
  const effectiveLibrary = lockedLibraryId || selectedLibrary;

  useEffect(() => {
    if (lockedLibraryId) {
      setSelectedLibrary(lockedLibraryId);
    }
  }, [lockedLibraryId]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeTab, setActiveTab] = useState('available'); // 'available' | 'total' | 'issued'
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [editingBook, setEditingBook] = useState(null);
  const [viewingCopiesBook, setViewingCopiesBook] = useState(null);
  const activeLoans = useMemo(() => loans.filter(loan =>
    loan &&
    String(loan.status || '').trim().toLowerCase() !== 'returned' &&
    !(loan.return_date || loan.returnDate || loan.returned_at || loan.returnedAt || loan.returned_date)
  ), [loans]);

  // Dynamic Pagination State (dynamically changeable count)
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);
  const handlePageChange = (page) => {
    setCurrentPage(page);
    onRefresh?.();
  };
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    onRefresh?.();
  };

  // Reset to first section whenever search filter, library, category, tab, or page size changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedLibrary, selectedCategory, activeTab, pageSize]);

  const libraryOptions = useMemo(() => {
    const map = new Map();
    (Array.isArray(libraries) ? libraries : []).forEach(lib => {
      const id = String(lib.id || lib._id || '').trim();
      if (!id) return;
      map.set(id, {
        id,
        name: lib.name || lib.code || 'Library',
        code: lib.code || ''
      });
    });
    books.forEach(book => {
      const id = String(book.library_id || '').trim();
      if (id && !map.has(id)) {
        map.set(id, {
          id,
          name: book.library_name || book.library_code || 'Library',
          code: book.library_code || ''
        });
      }
    });
    return Array.from(map.values());
  }, [libraries, books]);

  const getBookLibraryId = (book) =>
    String(book?.library_id?._id || book?.library_id?.id || book?.library_id || '').trim();

  const matchesSelectedLibrary = (book) => {
    if (effectiveLibrary === 'All') return true;
    if (getBookLibraryId(book) === effectiveLibrary) return true;
    const selectedLibObj = libraryOptions.find(l => l.id === effectiveLibrary);
    if (selectedLibObj) {
      const bCode = String(book?.library_code || '').trim().toUpperCase();
      const bName = String(book?.library_name || '').trim().toLowerCase();
      if (selectedLibObj.code && bCode && bCode === selectedLibObj.code.toUpperCase()) return true;
      if (selectedLibObj.name && bName && bName === selectedLibObj.name.toLowerCase()) return true;
    }
    return false;
  };

  const libraryScopedBooks = useMemo(
    () => books.filter(matchesSelectedLibrary),
    [books, effectiveLibrary]
  );

  const [dynamicCategories, setDynamicCategories] = useState(['All']);

  useEffect(() => {
    try {
      const saved = effectiveLibrary === 'All' ? localStorage.getItem('lm_categories') : null;
      const savedList = saved ? JSON.parse(saved).map(c => typeof c === 'string' ? c : c.name) : [];
      const bookCats = libraryScopedBooks.map(b => b.category).filter(Boolean);
      const uniqueCats = ['All', ...new Set([...savedList, ...bookCats])];
      setDynamicCategories(uniqueCats);
      if (selectedCategory !== 'All' && !uniqueCats.includes(selectedCategory)) {
        setSelectedCategory('All');
      }
    } catch {
      const bookCats = libraryScopedBooks.map(b => b.category).filter(Boolean);
      const uniqueCats = ['All', ...new Set(bookCats)];
      setDynamicCategories(uniqueCats);
      if (selectedCategory !== 'All' && !uniqueCats.includes(selectedCategory)) {
        setSelectedCategory('All');
      }
    }
  }, [libraryScopedBooks, effectiveLibrary]);

  // Fast single-pass summary calculation with useMemo (scoped to selected library)
  const { totalCopies, availableCopies } = useMemo(() => {
    let tot = 0;
    let avail = 0;
    for (let i = 0; i < libraryScopedBooks.length; i++) {
      const b = libraryScopedBooks[i];
      const t = b.total !== undefined ? Number(b.total) : (Number(b.total_copies) || 1);
      tot += t;
      avail += b.available !== undefined && b.available !== null ? Number(b.available) : t;
    }
    return { totalCopies: tot, availableCopies: avail };
  }, [libraryScopedBooks]);

  const libraryScopedIssuedCount = useMemo(() => {
    if (effectiveLibrary === 'All') return activeLoans.length;
    const bookById = new Map();
    const bookByTitle = new Map();
    for (let i = 0; i < books.length; i++) {
      const book = books[i];
      const bid = String(book.id || book._id || '');
      if (bid) bookById.set(bid, book);
      const btitle = String(book.title || '').trim().toLowerCase();
      if (btitle && !bookByTitle.has(btitle)) bookByTitle.set(btitle, book);
    }
    let count = 0;
    for (let i = 0; i < activeLoans.length; i++) {
      const loan = activeLoans[i];
      const linkedBook =
        bookById.get(String(loan.bookId || loan.book_id || '')) ||
        bookByTitle.get(String(loan.bookTitle || loan.book_title || '').trim().toLowerCase());
      if (getBookLibraryId(linkedBook) === effectiveLibrary || String(loan.library_id || '') === effectiveLibrary) {
        count++;
      }
    }
    return count;
  }, [activeLoans, books, effectiveLibrary]);

  const formatAccessionRange = (acc) => {
    if (!acc) return '—';
    const str = String(acc).trim();
    if (str.includes('-')) {
      return str.split('-').map(s => s.trim()).join(' – ');
    }
    return str;
  };

  // Filtered books for Total Books catalog tab (memoized to load by parts without re-filtering)
  const filteredBooks = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    const cleanNum = q.replace(/^[#\s]+/, '').replace(/[\s\-_]/g, '');
    const rankedBooks = books.map((book, index) => {
      const copyIdentifiers = (book.copies_detail || []).flatMap(copy => [
        copy.accession, copy.barcode, copy.serial_no
      ]);
      const identifierValues = [
        book.accession, book.barcode, book.titleId, book.title_id, ...copyIdentifiers
      ];
      const textValues = [book.title, book.author, book.shelf, book.isbn];
      const allValues = [...identifierValues, ...textValues];
      const matchLib = matchesSelectedLibrary(book);
      const matchCat = selectedCategory === 'All' || book.category === selectedCategory;
      const matchQuery = !q || allValues.some(value =>
        String(value || '').toLowerCase().includes(q) ||
        (cleanNum && normalizeSearchText(value).includes(cleanNum))
      );
      const identifierRank = Math.min(...identifierValues.map(value => searchMatchRank(value, q)));
      const textRank = Math.min(...textValues.map(value => searchMatchRank(value, q)));
      return {
        book,
        index,
        matches: matchLib && matchCat && matchQuery,
        rank: Math.min(identifierRank, Number.isFinite(textRank) ? textRank + 3 : textRank)
      };
    });
    return rankedBooks
      .filter(item => item.matches)
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(item => item.book);
  }, [books, effectiveLibrary, selectedCategory, searchTerm]);

  // Flat list of available copies (only computed when activeTab === 'available' for fast loading)
  const availableCopiesList = useMemo(() => {
    if (activeTab !== 'available') return [];

    const q = searchTerm.toLowerCase().trim();
    const cleanNum = q.replace(/^[#\s]+/, '').replace(/[\s\-_]/g, '');
    const result = [];

    for (let i = 0; i < books.length; i++) {
      const book = books[i];
      const availCount = book.available !== undefined ? Number(book.available) : (Number(book.total) || 1);
      if (availCount <= 0) continue;

      const matchLib = matchesSelectedLibrary(book);
      if (!matchLib) continue;

      const matchCat = selectedCategory === 'All' || book.category === selectedCategory;
      if (!matchCat) continue;

      const copiesCount = book.total !== undefined ? Number(book.total) : (Number(book.total_copies) || 1);

      const copiesList = Array.isArray(book.copies_detail) && book.copies_detail.length > 0
        ? book.copies_detail
        : Array.from({ length: copiesCount }, (_, idx) => ({
            copy_number: idx + 1,
            serial_no: `SN${(book.category_code || (book.category || 'GEN').slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '')}${idx + 1}`,
            accession: `${book.accession || 'AC'}${idx + 1}`,
            barcode: `${book.barcode || 'BC'}${idx + 1}`,
            status: idx < availCount ? 'Available' : 'Issued'
          }));

      for (let j = 0; j < copiesList.length; j++) {
        const cp = copiesList[j];
        if (cp.status && String(cp.status).trim().toLowerCase() !== 'available') continue;

        const item = {
          id: `${book.id || book._id}-cp-${cp.copy_number || j + 1}`,
          book,
          copy_number: cp.copy_number || j + 1,
          accession: cp.accession || String(cp.copy_number || j + 1),
          barcode: cp.barcode || cp.serial_no || '',
          serial_no: cp.serial_no || '',
          titleId: book.titleId || book.title_id || '',
          shelf: book.shelf || 'Central Stack',
          category: book.category || 'General',
          title: book.title || '',
          author: book.author || 'Institutional Author',
          publisher: book.publisher || '',
          isbn: book.isbn || ''
        };

        if (q) {
          const normQuery = normalizeSearchText(q);
          const searchableFields = [
            item.title,
            item.author,
            item.publisher,
            item.isbn,
            item.titleId,
            item.accession,
            item.barcode,
            item.serial_no,
            item.shelf,
            item.category
          ];
          const matches =
            searchableFields.some(val =>
              String(val || '').toLowerCase().includes(q) ||
              (normQuery && normalizeSearchText(val).includes(normQuery))
            ) ||
            String(item.copy_number) === q;
          if (!matches) continue;
        }

        const codeRank = Math.min(
          searchMatchRank(item.accession, q),
          searchMatchRank(item.barcode, q),
          searchMatchRank(item.serial_no, q),
          searchMatchRank(item.titleId, q)
        );
        const titleRank = Math.min(
          searchMatchRank(item.title, q),
          searchMatchRank(item.author, q)
        );
        result.push({
          item,
          rank: Math.min(codeRank, Number.isFinite(titleRank) ? titleRank + 3 : titleRank)
        });
      }
    }

    if (!q) return result.map(entry => entry.item);
    return result
      .sort((a, b) => a.rank - b.rank ||
        String(a.item.accession).localeCompare(String(b.item.accession), undefined, { numeric: true }))
      .map(entry => entry.item);
  }, [books, effectiveLibrary, selectedCategory, searchTerm, activeTab]);

  const filteredIssuedLoans = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    const rankedLoans = activeLoans.map((loan, index) => {
      const linkedBook = books.find(book =>
        String(book.id || book._id || '') === String(loan.bookId || loan.book_id || '')
      ) || books.find(book =>
        String(book.title || '').trim().toLowerCase() === String(loan.bookTitle || loan.book_title || '').trim().toLowerCase()
      );
      const matchesLibrary = effectiveLibrary === 'All' || getBookLibraryId(linkedBook) === effectiveLibrary || String(loan.library_id || '') === effectiveLibrary;
      const matchesCategory = selectedCategory === 'All' || (linkedBook?.category || 'General') === selectedCategory;
      const codeValues = [loan.accession, loan.bookBarcode, loan.book_barcode];
      const textValues = [
        loan.bookTitle, loan.book_title,
        loan.patronName, loan.patron_name, loan.patronId, loan.patron_id,
        loan.department, linkedBook?.author, linkedBook?.shelf, linkedBook?.category
      ];
      const identifierRank = Math.min(...codeValues.map(value => searchMatchRank(value, q)));
      const textRank = Math.min(...textValues.map(value => searchMatchRank(value, q)));
      const rank = !q
        ? 0
        : identifierRank === 0 || textRank === 0
          ? 0
          : Number.isFinite(identifierRank)
            ? identifierRank + 1
            : Number.isFinite(textRank)
              ? textRank + 2
              : Number.POSITIVE_INFINITY;
      return { loan, index, matches: matchesLibrary && matchesCategory && Number.isFinite(rank), rank };
    });
    return rankedLoans
      .filter(item => item.matches)
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .map(item => item.loan);
  }, [activeLoans, books, searchTerm, effectiveLibrary, selectedCategory]);

  // Dynamic Pagination Calculations
  const currentItemsCount = activeTab === 'available'
    ? availableCopiesList.length
    : activeTab === 'issued' ? filteredIssuedLoans.length : filteredBooks.length;
  const totalPages = Math.max(1, Math.ceil(currentItemsCount / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startItem = currentItemsCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, currentItemsCount);

  // Paginated Slices for Loading by Section
  const paginatedAvailableCopies = availableCopiesList.slice((safePage - 1) * pageSize, safePage * pageSize);
  const paginatedIssuedLoans = filteredIssuedLoans.slice((safePage - 1) * pageSize, safePage * pageSize);
  const paginatedTotalBooks = filteredBooks.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleEditSubmit = (e) => {
    e.preventDefault();
    if (!editingBook) return;
    onUpdateBook(editingBook);
    setEditingBook(null);
    if (onToast) onToast(`Updated details for "${editingBook.title}"`, 'success');
  };

  const handleExportAllBooksExcel = () => {
    const rows = libraryScopedBooks.map((b, idx) => {
      const total = b.total !== undefined && !Number.isNaN(Number(b.total))
        ? Number(b.total)
        : (Array.isArray(b.copies_detail) ? b.copies_detail.length : 1);
      const avail = b.available !== undefined && !Number.isNaN(Number(b.available))
        ? Number(b.available)
        : total;
      return {
        'S.No': idx + 1,
        'Book Title': b.title || '',
        'Author': b.author || '',
        'Book Number / Accession': b.accession || '',
        'Category': b.category || 'General',
        'Shelf & Rack': b.shelf || 'Central Stack',
        'Publisher': b.publisher || '',
        'Edition': b.edition || '',
        'ISBN': b.isbn || '',
        'Total Copies': total,
        'Available Copies': avail,
        'Issued Copies': Math.max(0, total - avail)
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 7 }, { wch: 40 }, { wch: 26 }, { wch: 20 }, { wch: 16 },
      { wch: 18 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 13 }, { wch: 15 }, { wch: 13 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'All Books');
    XLSX.writeFile(wb, `all_books_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Main Heading Only */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            All Books
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Complete central library catalogue, real-time availability on shelf, and sequential copy serial tracking
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportAllBooksExcel}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            onClick={() => onNavigate('book_creation')}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Book</span>
          </button>
        </div>
      </div>

      {/* KPI Cards: Total Books, Issued Books, Available Copies */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div
          onClick={() => handleTabChange('total')}
          className={`bg-white border rounded-2xl p-4 shadow-xs cursor-pointer transition-all ${
            activeTab === 'total'
              ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30'
              : 'border-blue-200/80 hover:border-blue-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider">Total Books</div>
          <div className="text-2xl font-black text-blue-950 mt-1">
            {totalCopies.toLocaleString()} <span className="text-xs font-semibold text-slate-500">Books</span>
          </div>
          <div className="text-[10px] text-blue-600/80 font-medium mt-0.5">
            {libraryScopedBooks.length.toLocaleString()} unique titles registered
          </div>
        </div>

        <div
          onClick={() => handleTabChange('issued')}
          className={`bg-white border rounded-2xl p-4 shadow-xs cursor-pointer transition-all ${
            activeTab === 'issued'
              ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30'
              : 'border-amber-200/80 hover:border-amber-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">Issued Books</div>
          <div className="text-2xl font-black text-amber-800 mt-1">
            {libraryScopedIssuedCount.toLocaleString()} <span className="text-xs font-semibold text-slate-500">Issued</span>
          </div>
          <div className="text-[10px] text-amber-600 font-medium mt-0.5">
            Currently borrowed by students &amp; staff
          </div>
        </div>

        <div
          onClick={() => handleTabChange('available')}
          className={`bg-white border rounded-2xl p-4 shadow-xs cursor-pointer transition-all ${
            activeTab === 'available'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30'
              : 'border-emerald-200/80 hover:border-emerald-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">Available Copies</div>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {availableCopies.toLocaleString()} <span className="text-xs font-semibold text-slate-500">Copies</span>
          </div>
          <div className="text-[10px] text-emerald-600 font-medium mt-0.5">
            Ready on shelf for checkout
          </div>
        </div>
      </div>

      {/* Inventory tabs */}
      <div className="flex items-center gap-6 border-b border-zinc-200">
        <button
          type="button"
          onClick={() => handleTabChange('available')}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 border-b-2 cursor-pointer ${
            activeTab === 'available'
              ? 'border-emerald-600 text-emerald-700 font-bold'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <span>Available Copies</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
            activeTab === 'available' ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-600'
          }`}>
            {availableCopies.toLocaleString()}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('issued')}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 border-b-2 cursor-pointer ${
            activeTab === 'issued'
              ? 'border-amber-600 text-amber-700 font-bold'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <span>Issued Books</span>
          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
            activeTab === 'issued' ? 'bg-amber-100 text-amber-800' : 'bg-zinc-100 text-zinc-600'
          }`}>
            {filteredIssuedLoans.length.toLocaleString()}
          </span>
        </button>
      </div>

      {/* Flat Toolbar: Search, Filters & View Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Aligned Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={activeTab === 'issued'
                ? 'Search issued books by title, book number, borrower, or member ID...'
                : 'Search books by title, author, Title ID, book number, or shelf...'}
              className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-blue-600 transition-colors"
            />
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Library Dropdown Filter */}
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span className="hidden sm:inline">Library:</span>
              {lockedLibraryId ? (
                <span
                  className="px-2.5 py-1.5 border border-blue-200 rounded-lg text-xs font-semibold text-blue-800 bg-blue-50/70 max-w-[220px] truncate"
                  title="Restricted to your assigned library"
                >
                  {(() => {
                    const lib = libraryOptions.find(l => l.id === lockedLibraryId);
                    if (lib) return lib.code ? `${lib.name} (${lib.code})` : lib.name;
                    if (currentUser?.library_name) return currentUser.library_code ? `${currentUser.library_name} (${currentUser.library_code})` : currentUser.library_name;
                    return 'Assigned Library';
                  })()}
                </span>
              ) : (
                <select
                  value={selectedLibrary}
                  onChange={(e) => setSelectedLibrary(e.target.value)}
                  className="px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer max-w-[220px]"
                  title="Filter by library"
                >
                  <option value="All">All Libraries</option>
                  {libraryOptions.map(lib => (
                    <option key={lib.id} value={lib.id}>
                      {lib.code ? `${lib.name} (${lib.code})` : lib.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Category Dropdown Filter */}
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span className="hidden sm:inline">Category:</span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer max-w-[220px]"
                title="Filter by category"
              >
                {dynamicCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Dynamic Page Size Selector in Toolbar */}
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span className="hidden sm:inline">Per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                  onRefresh?.();
                }}
                className="px-2 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
                title="Change items per page"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            {activeTab !== 'issued' && (
              <div className="flex items-center border border-zinc-200 rounded-lg p-0.5">
                <button
                  onClick={() => setViewMode('table')}
                  className={`p-1 rounded-md transition-colors ${
                    viewMode === 'table' ? 'bg-blue-50 text-blue-700' : 'text-zinc-400 hover:text-zinc-600'
                  }`}
                  title="Table View"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1 rounded-md transition-colors ${
                    viewMode === 'grid' ? 'bg-blue-50 text-blue-700' : 'text-zinc-400 hover:text-zinc-600'
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Main Data View According to Active Tab */}
      {activeTab === 'available' ? (
        // ============================================================
        // 1. AVAILABLE COPIES TABLE (TAB 1)
        // ============================================================
        availableCopiesList.length === 0 ? (
          <div className="py-16 text-center border-t border-b border-zinc-200">
            <p className="text-xs text-zinc-500">No available copies currently match your search or filter.</p>
            <button
              onClick={() => { setSearchTerm(''); setSelectedLibrary(lockedLibraryId || 'All'); setSelectedCategory('All'); }}
              className="mt-2 text-xs font-medium text-zinc-900 underline"
            >
              Clear Filters
            </button>
          </div>
        ) : viewMode === 'table' ? (
          <div className="border-t border-b border-zinc-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/50 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-3">Book Title & Author</th>
                  <th className="py-3 px-3">Book Number</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Shelf & Rack</th>
                  <th className="py-3 px-3 text-center">Available / Total Copies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {paginatedAvailableCopies.map((cp, idx) => {
                  const copiesCount = cp.book?.total !== undefined ? Number(cp.book.total) : (Number(cp.book?.total_copies) || 1);
                  const availCount = cp.book?.available !== undefined && cp.book?.available !== null ? Number(cp.book.available) : copiesCount;
                  const isAvailable = availCount > 0;
                  const percent = copiesCount > 0 ? Math.round((availCount / copiesCount) * 100) : 0;

                  return (
                  <tr key={`${cp.id || idx}`} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-zinc-900">{cp.title}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{cp.author}</span>
                        {(cp.titleId || cp.book?.titleId || cp.book?.title_id) && (
                          <>
                            <span>•</span>
                            <span className="font-mono text-blue-700 font-semibold bg-blue-50 px-1 rounded text-[10px]">
                              Title ID: {cp.titleId || cp.book?.titleId || cp.book?.title_id}
                            </span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono">
                      <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs">
                        #{cp.accession || cp.copy_number}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-zinc-600">
                      <span className="px-2 py-0.5 rounded text-[11px] bg-zinc-100 text-zinc-700 font-medium border border-zinc-200">
                        {cp.category}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-zinc-600">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-zinc-400" />
                        <span>{cp.shelf}</span>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <span className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                        isAvailable
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        Available: {availCount} / Total: {copiesCount}
                      </span>
                      <span className="text-[10px] text-zinc-400 block mt-0.5">
                        {isAvailable ? `${percent}% on shelf` : 'All issued'}
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {paginatedAvailableCopies.map((cp, idx) => (
              <div
                key={`${cp.id || idx}`}
                className="p-4 border border-zinc-200 rounded-lg hover:border-zinc-400 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-mono text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200 text-xs">
                      #{cp.accession || cp.copy_number}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Available on Shelf
                    </span>
                  </div>

                  <h3 className="font-semibold text-sm text-zinc-900 line-clamp-1">{cp.title}</h3>
                  <p className="text-xs text-zinc-400 line-clamp-1 mt-0.5">{cp.author}</p>

                  <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{cp.category}</span>
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-zinc-400" />
                      {cp.shelf}
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-end">
                  <button
                    onClick={() => onSelectIssue({ ...cp.book, accession: cp.accession, selectedCopy: cp })}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-medium inline-flex items-center gap-1 shadow-xs"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Issue</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : activeTab === 'issued' ? (
        filteredIssuedLoans.length === 0 ? (
          <div className="py-16 text-center border-t border-b border-zinc-200">
            <p className="text-xs text-zinc-500">No issued books currently match your search or filter.</p>
            <button
              onClick={() => { setSearchTerm(''); setSelectedLibrary(lockedLibraryId || 'All'); setSelectedCategory('All'); }}
              className="mt-2 text-xs font-medium text-zinc-900 underline"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="border-t border-b border-zinc-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/50 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-3">Book Title</th>
                  <th className="py-3 px-3">Book Number</th>
                  <th className="py-3 px-3">Borrower</th>
                  <th className="py-3 px-3">Issue Date</th>
                  <th className="py-3 px-3">Due Date</th>
                  <th className="py-3 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {paginatedIssuedLoans.map((loan, idx) => {
                  const dueDate = loan.dueDateFormatted || loan.dueDate || loan.due_date || '';
                  const isOverdue = String(loan.status || '').toLowerCase() === 'overdue';
                  return (
                    <tr key={loan.id || loan._id || `${loan.patronId || loan.patron_id}-${loan.accession || idx}`} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-zinc-900">{loan.bookTitle || loan.book_title || 'Unknown book'}</div>
                        <div className="text-[11px] text-zinc-500">{loan.author || ''}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-zinc-700">
                        {formatAccessionRange(loan.accession || loan.bookBarcode || loan.book_barcode)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-zinc-800">{loan.patronName || loan.patron_name || 'Unknown borrower'}</div>
                        <div className="text-[11px] text-zinc-500">{loan.patronId || loan.patron_id || ''}</div>
                      </td>
                      <td className="py-3 px-3 text-zinc-600">{loan.issueDateFormatted || loan.issueDate || loan.issue_date || loan.issuedAt || '—'}</td>
                      <td className="py-3 px-3 text-zinc-600">{dueDate || '—'}</td>
                      <td className="py-3 px-3 text-center">
                        <span className={`inline-flex px-2 py-1 rounded-full text-[10px] font-semibold ${
                          isOverdue ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
                        }`}>
                          {isOverdue ? 'Overdue' : 'Issued'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        // ============================================================
        // 2. TOTAL BOOKS CATALOG TABLE (TAB 2)
        // ============================================================
        filteredBooks.length === 0 ? (
          <div className="py-16 text-center border-t border-b border-zinc-200">
            <p className="text-xs text-zinc-500">No books found matching your search or filters.</p>
            <button
              onClick={() => { setSearchTerm(''); setSelectedLibrary(lockedLibraryId || 'All'); setSelectedCategory('All'); }}
              className="mt-2 text-xs font-medium text-zinc-900 underline"
            >
              Clear Filters
            </button>
          </div>
        ) : viewMode === 'table' ? (
          <div className="border-t border-b border-zinc-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/50 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider">
                  <th className="py-3 px-3">Title & Author</th>
                  <th className="py-3 px-3">Accession Range</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Shelf & Rack</th>
                  <th className="py-3 px-3 text-center">Available / Total Copies</th>
                  <th className="py-3 px-3">Serial Numbers</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {paginatedTotalBooks.map((book, idx) => {
                  const copiesCount = book.total !== undefined ? book.total : (book.total_copies || 1);
                  const availCount = book.available !== undefined ? book.available : copiesCount;
                  const isAvailable = availCount > 0;
                  const percent = Math.round((availCount / copiesCount) * 100);

                  const copiesList = Array.isArray(book.copies_detail) && book.copies_detail.length > 0
                    ? book.copies_detail
                    : Array.from({ length: copiesCount }, (_, i) => ({
                        copy_number: i + 1,
                        serial_no: `SN${(book.category_code || (book.category || 'GEN').slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '')}${i + 1}`,
                        accession: `${book.accession || 'AC'}${i + 1}`,
                        barcode: `${book.barcode || 'BC'}${i + 1}`,
                        status: i < availCount ? 'Available' : 'Issued'
                      }));

                  return (
                    <tr key={`${book.id || book._id || 'b'}-${idx}`} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-zinc-900">{book.title}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{book.author}</span>
                          {(book.titleId || book.title_id) && (
                            <>
                              <span>•</span>
                              <span className="font-mono text-blue-700 font-semibold bg-blue-50 px-1 rounded text-[10px]">
                                Title ID: {book.titleId || book.title_id}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <div className="font-medium text-zinc-800">{formatAccessionRange(book.accession)}</div>
                        {book.barcode && <div className="text-[10px] text-zinc-400">{book.barcode}</div>}
                      </td>

                      <td className="py-3 px-3 text-zinc-600">
                        <span className="px-2 py-0.5 rounded text-[11px] bg-zinc-100 text-zinc-700 font-medium border border-zinc-200">
                          {book.category}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-zinc-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-zinc-400" />
                          <span>{book.shelf}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                          isAvailable
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          Available: {availCount} / Total: {copiesCount}
                        </span>
                        <span className="text-[10px] text-zinc-400 block mt-0.5">
                          {isAvailable ? `${percent}% on shelf` : 'All issued'}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1 max-w-xs items-center">
                          {copiesList.slice(0, 3).map((cp, cIdx) => (
                            <span key={cIdx} className="font-mono text-[10px] bg-blue-50 text-blue-800 px-1.5 py-0.5 rounded border border-blue-200 font-medium">
                              {cp.serial_no}
                            </span>
                          ))}
                          {copiesList.length > 3 && (
                            <button
                              onClick={() => setViewingCopiesBook({ ...book, copies_detail: copiesList })}
                              className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold px-1 py-0.5 hover:underline"
                            >
                              +{copiesList.length - 3} more
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setViewingCopiesBook({ ...book, copies_detail: copiesList })}
                            className="px-2 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded text-[11px] font-medium transition-colors"
                            title="View Copies"
                          >
                            Copies
                          </button>

                          {isAvailable ? (
                            <button
                              onClick={() => onSelectIssue(book)}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-medium transition-colors flex items-center gap-1 shadow-xs"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              <span>Issue</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-400 px-2 py-1">Issued</span>
                          )}

                          <button
                            onClick={() => setEditingBook({ ...book })}
                            className="p-1 text-zinc-400 hover:text-zinc-800 transition-colors"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => {
                              if (window.confirm(`Delete "${book.title}" from catalog?`)) {
                                onDeleteBook(book.id || book._id);
                              }
                            }}
                            className="p-1 text-zinc-400 hover:text-rose-600 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {paginatedTotalBooks.map((book, idx) => {
              const isAvailable = (book.available || 0) > 0;
              return (
                <div
                  key={`${book.id || book._id || idx}`}
                  className="p-4 border border-zinc-200 rounded-lg hover:border-zinc-400 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-mono text-zinc-400 text-[10px]">{formatAccessionRange(book.accession)}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                        isAvailable
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        Available: {book.available ?? 0} / Total: {book.total ?? 1}
                      </span>
                    </div>

                    <h3 className="font-semibold text-sm text-zinc-900 line-clamp-1">{book.title}</h3>
                    <p className="text-xs text-zinc-400 line-clamp-1 mt-0.5">{book.author}</p>

                    <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                      <span>{book.category}</span>
                      <span>{book.shelf}</span>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-end gap-1.5">
                    {isAvailable && (
                      <button
                        onClick={() => onSelectIssue(book)}
                        className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white rounded text-[11px] font-medium"
                      >
                        Issue
                      </button>
                    )}
                    <button
                      onClick={() => setEditingBook({ ...book })}
                      className="p-1 text-zinc-400 hover:text-zinc-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Dynamic Pagination Bar (Load by Sections & Changable Count) */}
      {currentItemsCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 pb-2 border-t border-zinc-200 text-xs">
          {/* Left: Item range count & dynamic rows per page selector */}
          <div className="flex items-center gap-4 flex-wrap">
            <span className="text-zinc-500 font-medium">
              Showing <strong className="text-zinc-900 font-semibold">{startItem}</strong> to <strong className="text-zinc-900 font-semibold">{endItem}</strong> of <strong className="text-zinc-900 font-semibold">{currentItemsCount}</strong> {activeTab === 'available' ? 'Available Copies' : activeTab === 'issued' ? 'Issued Books' : 'Books'}
            </span>

            <div className="flex items-center gap-1.5 text-zinc-500">
              <span>Section size:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
                title="Change items per page"
              >
                <option value={10}>10 per page</option>
                <option value={15}>15 per page</option>
                <option value={25}>25 per page</option>
                <option value={50}>50 per page</option>
                <option value={100}>100 per page</option>
              </select>
            </div>
          </div>

          {/* Right: Page navigation buttons & Page X of Y */}
          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            <span className="text-zinc-500 mr-1.5 text-[11px]">
              Page <strong className="text-zinc-800">{safePage}</strong> of <strong className="text-zinc-800">{totalPages}</strong>
            </span>

            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => handlePageChange(1)}
              className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="First Section"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => handlePageChange(Math.max(safePage - 1, 1))}
              className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Previous Section"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            {/* Numerical Section / Page Buttons */}
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(p => p === 1 || p === totalPages || (p >= safePage - 2 && p <= safePage + 2))
                .reduce((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) {
                    acc.push(`ellipsis-${p}`);
                  }
                  acc.push(p);
                  return acc;
                }, [])
                .map((item) => {
                  if (typeof item === 'string') {
                    return <span key={item} className="px-1 text-zinc-400 select-none">...</span>;
                  }
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handlePageChange(item)}
                      className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        item === safePage
                          ? 'bg-blue-600 text-white'
                          : 'border border-zinc-200 text-zinc-700 hover:bg-blue-50'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
            </div>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => handlePageChange(Math.min(safePage + 1, totalPages))}
              className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Next Section"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => handlePageChange(totalPages)}
              className="p-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Last Section"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Edit Book Modal */}
      {editingBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-zinc-200 shadow-md max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h3 className="font-bold text-sm text-zinc-900">Edit Book Record</h3>
              <button onClick={() => setEditingBook(null)} className="text-zinc-400 hover:text-zinc-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-700 font-medium mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editingBook.title}
                  onChange={(e) => setEditingBook({ ...editingBook, title: e.target.value })}
                  className="w-full px-3 py-1.5 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <div>
                <label className="block text-zinc-700 font-medium mb-1">Author</label>
                <input
                  type="text"
                  required
                  value={editingBook.author}
                  onChange={(e) => setEditingBook({ ...editingBook, author: e.target.value })}
                  className="w-full px-3 py-1.5 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-700 font-medium mb-1">Shelf Rack</label>
                  <input
                    type="text"
                    value={editingBook.shelf}
                    onChange={(e) => setEditingBook({ ...editingBook, shelf: e.target.value })}
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-zinc-700 font-medium mb-1">Total Copies</label>
                  <input
                    type="number"
                    min="1"
                    value={editingBook.total}
                    onChange={(e) => {
                      const newTotal = Number(e.target.value);
                      const issued = editingBook.total - editingBook.available;
                      setEditingBook({
                        ...editingBook,
                        total: newTotal,
                        available: Math.max(newTotal - issued, 0)
                      });
                    }}
                    className="w-full px-3 py-1.5 border border-zinc-200 rounded-lg text-zinc-900 focus:outline-none focus:border-zinc-900"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBook(null)}
                  className="px-3 py-1.5 border border-zinc-200 rounded-lg text-zinc-600 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* COPIES INSPECTION MODAL */}
      {/* ============================================================ */}
      {viewingCopiesBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl border border-zinc-200 shadow-md max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div>
                <h3 className="font-bold text-sm text-zinc-900">{viewingCopiesBook.title}</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Accession #{viewingCopiesBook.accession} • {viewingCopiesBook.copies_detail?.length || viewingCopiesBook.total} Physical Copies
                </p>
              </div>
              <button
                onClick={() => setViewingCopiesBook(null)}
                className="text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-lg">
              {(viewingCopiesBook.copies_detail || []).map((cp) => (
                <div key={cp.copy_number || cp.serial_no} className="p-3 flex items-center justify-between text-xs hover:bg-zinc-50/50">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                      #{cp.copy_number}
                    </span>
                    <div>
                      <div className="font-mono font-bold text-zinc-900">{cp.serial_no}</div>
                      <div className="text-[10px] text-zinc-400">Accession: {cp.accession} • Barcode: {cp.barcode}</div>
                    </div>
                  </div>

                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    cp.status === 'Available'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}>
                    {cp.status || 'Available'}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-zinc-100 flex items-center justify-between text-xs">
              <span className="text-[11px] text-zinc-500">
                Location: <strong>{viewingCopiesBook.shelf || 'Central Stack'}</strong>
              </span>
              <button
                onClick={() => setViewingCopiesBook(null)}
                className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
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

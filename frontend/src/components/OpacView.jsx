import React, { useState, useMemo, useDeferredValue } from 'react';
import {
  Search,
  BookOpen,
  CheckCircle2,
  XCircle,
  MapPin,
  Building2,
  User,
  X
} from 'lucide-react';

const getBookLibraryId = (book) => {
  if (!book) return '';
  if (typeof book.library_id === 'string') return book.library_id;
  if (book.library_id && typeof book.library_id === 'object') {
    return String(book.library_id._id || book.library_id.id || '');
  }
  return '';
};

export default function OpacView({
  books = [],
  libraries = [],
  currentUser = null
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const lockedLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';

  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearch = useDeferredValue(searchTerm);
  const [selectedLibrary, setSelectedLibrary] = useState(() => lockedLibraryId || 'All');
  const [availabilityFilter, setAvailabilityFilter] = useState('all'); // 'all' | 'available' | 'unavailable'
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const effectiveLibrary = lockedLibraryId || selectedLibrary;

  const libraryOptions = useMemo(() => {
    return (Array.isArray(libraries) ? libraries : [])
      .map(lib => ({
        id: String(lib.id || lib._id || ''),
        name: lib.name || '',
        code: lib.code || ''
      }))
      .filter(l => l.id && l.name);
  }, [libraries]);

  const scopedBooks = useMemo(() => {
    if (effectiveLibrary === 'All') return books;
    const selectedLibObj = libraryOptions.find(l => l.id === effectiveLibrary);
    return books.filter(b => {
      if (getBookLibraryId(b) === effectiveLibrary) return true;
      if (selectedLibObj) {
        const bCode = String(b?.library_code || '').trim().toUpperCase();
        const bName = String(b?.library_name || '').trim().toLowerCase();
        if (selectedLibObj.code && bCode && bCode === selectedLibObj.code.toUpperCase()) return true;
        if (selectedLibObj.name && bName && bName === selectedLibObj.name.toLowerCase()) return true;
      }
      return false;
    });
  }, [books, effectiveLibrary, libraryOptions]);

  const categories = useMemo(() => {
    const set = new Set();
    scopedBooks.forEach(b => {
      if (b?.category) set.add(b.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [scopedBooks]);

  // Group by Title + Author (+ Library) so OPAC clearly shows total & available copies per book
  const opacCatalog = useMemo(() => {
    const map = new Map();
    scopedBooks.forEach(b => {
      if (!b) return;
      const title = String(b.title || 'Untitled').trim();
      const author = String(b.author || 'Unknown Author').trim();
      const libId = getBookLibraryId(b) || String(b.library_code || '');
      const key = `${title.toLowerCase()}||${author.toLowerCase()}||${libId}`;

      const total = b.total !== undefined && !Number.isNaN(Number(b.total))
        ? Number(b.total)
        : (Array.isArray(b.copies_detail) ? b.copies_detail.length : 1);
      const available = b.available !== undefined && !Number.isNaN(Number(b.available))
        ? Number(b.available)
        : total;

      if (!map.has(key)) {
        map.set(key, {
          key,
          title,
          author,
          secondAuthor: b.second_author || '',
          category: b.category || 'General',
          shelf: b.shelf || 'Central Stack',
          isbn: b.isbn || '',
          publisher: b.publisher || '',
          edition: b.edition || '',
          callNo: b.call_no || '',
          language: b.language || '',
          accessionTokens: [],
          libraryName: b.library_name || '',
          libraryCode: b.library_code || '',
          total: 0,
          available: 0
        });
      }
      const entry = map.get(key);
      entry.total += total;
      entry.available += available;
      if (!entry.isbn && b.isbn) entry.isbn = b.isbn;
      if (!entry.secondAuthor && b.second_author) entry.secondAuthor = b.second_author;
      if (!entry.callNo && b.call_no) entry.callNo = b.call_no;
      if (b.accession) entry.accessionTokens.push(String(b.accession));
      if (b.barcode) entry.accessionTokens.push(String(b.barcode));
      if (Array.isArray(b.copies_detail)) {
        b.copies_detail.forEach(cp => {
          if (cp?.accession) entry.accessionTokens.push(String(cp.accession));
          if (cp?.barcode) entry.accessionTokens.push(String(cp.barcode));
          if (cp?.serial_no) entry.accessionTokens.push(String(cp.serial_no));
        });
      }
      if (entry.shelf === 'Central Stack' && b.shelf && b.shelf !== 'Central Stack') entry.shelf = b.shelf;
    });
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [scopedBooks]);

  const filteredResults = useMemo(() => {
    const rawQ = deferredSearch.trim().toLowerCase();
    const normalize = (val) => String(val || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const tokens = rawQ.split(/[\s,.;:/\-_]+/).map(t => t.replace(/[^a-z0-9]/g, '')).filter(Boolean);
    const normFull = normalize(rawQ);

    return opacCatalog.filter(item => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (availabilityFilter === 'available' && item.available <= 0) return false;
      if (availabilityFilter === 'unavailable' && item.available > 0) return false;
      if (!rawQ) return true;

      const haystackRaw = `${item.title} ${item.author} ${item.secondAuthor} ${item.publisher} ${item.isbn} ${item.category} ${item.shelf} ${item.callNo} ${item.edition} ${item.language} ${item.accessionTokens.join(' ')}`.toLowerCase();
      if (haystackRaw.includes(rawQ)) return true;

      const haystackNorm = normalize(haystackRaw);
      if (normFull && haystackNorm.includes(normFull)) return true;

      if (tokens.length > 0 && tokens.every(tok => haystackNorm.includes(tok))) return true;
      return false;
    });
  }, [opacCatalog, deferredSearch, selectedCategory, availabilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedResults = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredResults.slice(start, start + pageSize);
  }, [filteredResults, safePage]);

  const availableTitlesCount = useMemo(
    () => opacCatalog.filter(i => i.available > 0).length,
    [opacCatalog]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            OPAC — Online Public Access Catalog
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Search by book title or author name to check live availability and shelf location
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
            {opacCatalog.length.toLocaleString()} Titles
          </span>
          <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
            {availableTitlesCount.toLocaleString()} Available
          </span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-600" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search by book title, author name, ISBN, or subject..."
              className="w-full pl-10 pr-9 py-2.5 border border-zinc-200 rounded-xl text-sm text-zinc-900 bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!lockedLibraryId && libraryOptions.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-zinc-400" />
                <select
                  value={selectedLibrary}
                  onChange={(e) => {
                    setSelectedLibrary(e.target.value);
                    setPage(1);
                  }}
                  className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  <option value="All">All Libraries</option>
                  {libraryOptions.map(lib => (
                    <option key={lib.id} value={lib.id}>
                      {lib.code ? `${lib.name} (${lib.code})` : lib.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer max-w-[180px]"
            >
              {categories.map(cat => (
                <option key={cat} value={cat}>
                  {cat === 'All' ? 'All Categories' : cat}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-0.5 text-xs font-semibold">
              {[
                { id: 'all', label: 'All' },
                { id: 'available', label: 'Available' },
                { id: 'unavailable', label: 'Not Available' }
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAvailabilityFilter(opt.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                    availabilityFilter === opt.id
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4">Book Title</th>
                <th className="py-3 px-4">Author</th>
                {!lockedLibraryId && <th className="py-3 px-4">Library</th>}
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Shelf / Rack</th>
                <th className="py-3 px-4 text-center">Copies</th>
                <th className="py-3 px-4 text-right">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs">
              {paginatedResults.length === 0 ? (
                <tr>
                  <td colSpan={lockedLibraryId ? 6 : 7} className="py-10 text-center text-zinc-500">
                    No matching books found. Try another book title or author name.
                  </td>
                </tr>
              ) : (
                paginatedResults.map(item => {
                  const isAvailable = item.available > 0;
                  return (
                    <tr key={item.key} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-900 flex items-center gap-2">
                          <BookOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{item.title}</span>
                        </div>
                        {(item.isbn || item.publisher) && (
                          <div className="text-[11px] text-zinc-400 mt-0.5 pl-5.5">
                            {item.publisher}{item.publisher && item.isbn ? ' • ' : ''}{item.isbn ? `ISBN: ${item.isbn}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-zinc-700 font-medium">
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>{item.author}</span>
                        </div>
                      </td>
                      {!lockedLibraryId && (
                        <td className="py-3 px-4 text-zinc-600 font-medium">
                          {item.libraryName ? (item.libraryCode ? `${item.libraryName} (${item.libraryCode})` : item.libraryName) : (item.libraryCode || 'Central')}
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-medium">
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-zinc-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>{item.shelf}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-semibold text-zinc-800">
                        {item.available} / {item.total}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAvailable ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Available ({item.available})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Not Available</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-zinc-200 bg-zinc-50/50 flex items-center justify-between text-xs text-zinc-600">
            <span>
              Showing {((safePage - 1) * pageSize) + 1}–{Math.min(safePage * pageSize, filteredResults.length)} of {filteredResults.length.toLocaleString()} titles
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-zinc-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="font-semibold">Page {safePage} of {totalPages}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-zinc-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

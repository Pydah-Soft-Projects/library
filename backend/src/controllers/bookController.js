const mongoose = require('mongoose');
const zlib = require('zlib');
const Book = require('../models/Book');
const Loan = require('../models/Loan');
const Category = require('../models/Category');
const Library = require('../models/Library');
const { logAudit } = require('../services/auditService');

const BOOKS_CACHE_TTL_MS = 5 * 60 * 1000;
const booksCache = new Map();
const inFlightBooksFetches = new Map();

function invalidateBooksCache() {
  booksCache.clear();
}

function sendCachedPayload(req, res, entry) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Vary', 'Accept-Encoding');
  if (acceptEncoding.includes('gzip') && entry.payloadGzip) {
    res.setHeader('Content-Encoding', 'gzip');
    return res.send(entry.payloadGzip);
  }
  return res.send(entry.payloadJson);
}

function formatBooksWithLoans(books, activeLoans) {
  const normalizeCopyCode = value => String(value || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
  const borrowedCopyIndexesByBook = new Map();
  const borrowedLoanIdsByBook = new Map();
  const copiesByBook = new Map(books.map(book => [book._id.toString(), book.copies_detail || []]));

  activeLoans.forEach(loan => {
    const bookId = loan.book_id?.toString();
    if (!bookId) return;
    const individualCodes = [loan.accession, loan.book_barcode]
      .filter(code => code && !/^\s*\d+\s*[-–]\s*\d+\s*$/.test(String(code)))
      .map(normalizeCopyCode)
      .filter(Boolean);
    if (individualCodes.length === 0) return;
    const loanIds = borrowedLoanIdsByBook.get(bookId) || new Set();
    loanIds.add(loan._id.toString());
    borrowedLoanIdsByBook.set(bookId, loanIds);
    const copies = copiesByBook.get(bookId) || [];
    if (copies.length === 0) return;
    const identifiersForCopy = copy => [copy.accession, copy.barcode, copy.serial_no].map(normalizeCopyCode);
    const accessionCode = individualCodes[0];
    const barcodeCode = individualCodes[1] || '';
    let matchedCopyIndex = copies.findIndex(copy =>
      normalizeCopyCode(copy.accession) === accessionCode
    );
    if (matchedCopyIndex < 0) {
      matchedCopyIndex = copies.findIndex(copy => identifiersForCopy(copy).includes(accessionCode));
    }
    if (matchedCopyIndex < 0 && barcodeCode) {
      matchedCopyIndex = copies.findIndex(copy => identifiersForCopy(copy).includes(barcodeCode));
    }
    if (matchedCopyIndex < 0) return;
    const borrowedIndexes = borrowedCopyIndexesByBook.get(bookId) || new Set();
    borrowedIndexes.add(matchedCopyIndex);
    borrowedCopyIndexesByBook.set(bookId, borrowedIndexes);
  });

  let totalCopies = 0;
  let availableCopies = 0;

  const formattedBooks = books.map(b => {
    const total = Number(b.total || b.copies_detail?.length || 1);
    const borrowedIndexes = borrowedCopyIndexesByBook.get(b._id.toString()) || new Set();
    const hasCopyRecords = Array.isArray(b.copies_detail) && b.copies_detail.length > 0;
    const copiesDetail = hasCopyRecords
      ? b.copies_detail.map((copy, index) => {
          const isBorrowed = borrowedIndexes.has(index);
          return {
            ...copy,
            status: isBorrowed
              ? 'Borrowed'
              : ['Lost', 'Damaged'].includes(String(copy.status || '').trim())
              ? copy.status
              : 'Available'
          };
        })
      : b.copies_detail || [];
    const matchedBorrowedCount = hasCopyRecords
      ? borrowedIndexes.size
      : (borrowedLoanIdsByBook.get(b._id.toString()) || new Set()).size;
    const available = Math.max(0, total - matchedBorrowedCount);

    totalCopies += total;
    availableCopies += available;

    return {
      id: b._id.toString(),
      _id: b._id.toString(),
      title: b.title,
      title_id: b.title_id || b.titleId || '',
      titleId: b.title_id || b.titleId || '',
      author: b.author,
      isbn: b.isbn,
      category: b.category,
      category_code: b.category_code,
      accession: b.accession,
      barcode: b.barcode,
      shelf: b.shelf,
      total: b.total,
      available,
      publisher: b.publisher,
      edition: b.edition,
      library_id: b.library_id ? b.library_id.toString() : null,
      library_name: b.library_name || '',
      library_code: b.library_code || '',
      copies_detail: copiesDetail
    };
  });

  return {
    formattedBooks,
    totalTitles: formattedBooks.length,
    totalCopies,
    availableCopies
  };
}

async function buildUnfilteredBooksEntry(effectiveLibId) {
  const query = {};
  if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
    query.library_id = effectiveLibId;
  }

  const loanQuery = {
    status: { $ne: 'Returned' },
    return_date: null,
    ...(query.library_id ? { library_id: query.library_id } : {})
  };

  const [books, activeLoans] = await Promise.all([
    Book.find(query).sort({ created_at: -1 }).lean(),
    Loan.find(loanQuery).select('book_id accession book_barcode').lean()
  ]);

  const { formattedBooks, totalTitles, totalCopies, availableCopies } = formatBooksWithLoans(books, activeLoans);

  const responseObj = {
    total: formattedBooks.length,
    page: 1,
    limit: formattedBooks.length,
    totalPages: 1,
    stats: {
      totalTitles,
      totalCopies,
      availableCopies
    },
    books: formattedBooks
  };

  const payloadJson = JSON.stringify(responseObj);
  const payloadGzip = zlib.gzipSync(Buffer.from(payloadJson, 'utf8'));
  return {
    payloadJson,
    payloadGzip,
    expiresAt: Date.now() + BOOKS_CACHE_TTL_MS
  };
}

async function getOrLoadCachedBooksEntry(effectiveLibId) {
  const cacheKey = effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId) ? String(effectiveLibId) : 'ALL';
  const existing = booksCache.get(cacheKey);
  if (existing && existing.expiresAt > Date.now()) {
    return existing;
  }

  let promise = inFlightBooksFetches.get(cacheKey);
  if (!promise) {
    promise = buildUnfilteredBooksEntry(effectiveLibId)
      .then(entry => {
        booksCache.set(cacheKey, entry);
        inFlightBooksFetches.delete(cacheKey);
        return entry;
      })
      .catch(err => {
        inFlightBooksFetches.delete(cacheKey);
        throw err;
      });
    inFlightBooksFetches.set(cacheKey, promise);
  }
  return promise;
}

async function warmBooksCache() {
  try {
    const libs = await Library.find({}).select('_id').lean();
    await getOrLoadCachedBooksEntry(null);
    await Promise.all(libs.map(lib => getOrLoadCachedBooksEntry(lib._id.toString())));
  } catch (err) {
    console.warn('Books cache warmup skipped:', err.message);
  }
}

async function getBooks(req, res) {
  try {
    const { q, category, available_only, page, limit, library_id } = req.query || {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    const isPaginated = page !== undefined || limit !== undefined;
    const isUnfilteredCatalog = !q && (!category || category === 'All') && available_only !== 'true' && !isPaginated;

    if (isUnfilteredCatalog) {
      const entry = await getOrLoadCachedBooksEntry(effectiveLibId);
      return sendCachedPayload(req, res, entry);
    }

    const query = {};
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      query.library_id = effectiveLibId;
    }

    if (category && category !== 'All') {
      query.category = { $regex: new RegExp(`^${category}$`, 'i') };
    }

    if (q) {
      const term = q.trim();
      query.$or = [
        { title: { $regex: term, $options: 'i' } },
        { author: { $regex: term, $options: 'i' } },
        { title_id: { $regex: term, $options: 'i' } },
        { titleId: { $regex: term, $options: 'i' } },
        { accession: { $regex: term, $options: 'i' } },
        { barcode: { $regex: term, $options: 'i' } },
        { shelf: { $regex: term, $options: 'i' } },
        { isbn: { $regex: term, $options: 'i' } }
      ];
    }

    if (available_only === 'true') {
      query.available = { $gt: 0 };
    }

    let pageNum = 1;
    let limitNum = 50;
    let bookQuery = Book.find(query).sort({ created_at: -1 });
    if (isPaginated) {
      pageNum = Math.max(1, parseInt(page) || 1);
      limitNum = Math.max(1, Math.min(parseInt(limit) || 50, 200));
      bookQuery = bookQuery.skip((pageNum - 1) * limitNum).limit(limitNum);
    }

    const loanQuery = {
      status: { $ne: 'Returned' },
      return_date: null,
      ...(query.library_id ? { library_id: query.library_id } : {})
    };

    const [stats, totalMatching, books, activeLoans] = await Promise.all([
      Book.aggregate([
        ...(query.library_id ? [{ $match: { library_id: new mongoose.Types.ObjectId(query.library_id) } }] : []),
        {
          $group: {
            _id: null,
            totalTitles: { $sum: 1 },
            totalCopies: { $sum: { $ifNull: ['$total', 1] } },
            availableCopies: { $sum: { $ifNull: ['$available', '$total'] } }
          }
        }
      ]),
      Book.countDocuments(query),
      bookQuery.lean(),
      Loan.find(loanQuery).select('book_id accession book_barcode').lean()
    ]);

    const overallStats = stats[0] || { totalTitles: 0, totalCopies: 0, availableCopies: 0 };
    if (!isPaginated) {
      limitNum = totalMatching;
    }

    const { formattedBooks } = formatBooksWithLoans(books, activeLoans);

    res.json({
      total: totalMatching,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.max(1, Math.ceil(totalMatching / (limitNum || 1))),
      stats: {
        totalTitles: overallStats.totalTitles,
        totalCopies: overallStats.totalCopies,
        availableCopies: overallStats.availableCopies
      },
      books: formattedBooks
    });
  } catch (err) {
    console.error('Error in getBooks:', err);
    res.status(500).json({ error: 'Failed to retrieve books from database' });
  }
}

async function getBookById(req, res) {
  try {
    const { id } = req.params;
    let book = null;
    try {
      book = await Book.findById(id).lean();
    } catch (_) {}

    if (!book) {
      book = await Book.findOne({
        $or: [{ accession: id }, { barcode: id }]
      }).lean();
    }

    if (!book) {
      return res.status(404).json({ error: 'Book record not found' });
    }

    res.json({
      book: {
        id: book._id.toString(),
        ...book
      }
    });
  } catch (err) {
    console.error('Error in getBookById:', err);
    res.status(500).json({ error: 'Failed to find book' });
  }
}


async function getLatestAccessionSerial(libraryId = null) {
  try {
    const filter = libraryId && mongoose.Types.ObjectId.isValid(libraryId)
      ? { library_id: libraryId }
      : { library_id: null };
    const books = await Book.find(filter, 'accession barcode copies_detail').lean();
    let max = 0;
    books.forEach(b => {
      if (Array.isArray(b.copies_detail)) {
        b.copies_detail.forEach(c => {
          const n1 = parseInt(String(c.accession || '').replace(/[^0-9]/g, ''), 10);
          if (!isNaN(n1) && n1 > max) max = n1;
          const n2 = parseInt(String(c.serial_no || '').replace(/[^0-9]/g, ''), 10);
          if (!isNaN(n2) && n2 > max) max = n2;
        });
      }
      const n1 = parseInt(String(b.accession || '').replace(/[^0-9]/g, ''), 10);
      if (!isNaN(n1) && n1 > max) max = n1;
      const n2 = parseInt(String(b.barcode || '').replace(/[^0-9]/g, ''), 10);
      if (!isNaN(n2) && n2 > max) max = n2;
    });
    return max;
  } catch (e) {
    return 0;
  }
}

async function getLatestSerialEndpoint(req, res) {
  try {
    const libId = req.query?.library_id || req.user?.library_id || null;
    const latest = await getLatestAccessionSerial(libId);
    res.json({ latest_serial: latest, next_serial: latest + 1 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function createBook(req, res) {
  try {
    const { 
      title, 
      author, 
      isbn, 
      title_id,
      titleId,
      category, 
      category_code, 
      accession, 
      barcode, 
      shelf, 
      total, 
      available, 
      publisher, 
      edition,
      accession_date,
      call_no,
      source,
      purchaser_name,
      invoice_no,
      bill_date,
      second_author,
      language,
      pages,
      cost,
      withdraw_no,
      remarks,
      copies_detail,
      library_id
    } = req.body || {};

    if (!title || !author) {
      return res.status(400).json({ error: 'Book title and author are required' });
    }

    const effectiveLibId = library_id || req.user?.library_id || null;
    let resolvedLib = null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      resolvedLib = await Library.findById(effectiveLibId).lean();
    }
    const targetLibObjectId = resolvedLib ? resolvedLib._id : null;

    // Ensure legacy global accession_1 unique index is migrated to per-library unique
    try {
      await Book.collection.dropIndex('accession_1').catch(() => {});
      await Book.syncIndexes().catch(() => {});
    } catch {}

    const copies = Math.max(1, parseInt(total, 10) || 1);
    const catCode = (category_code || (category || 'GEN').slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'GEN';

    // Auto-generate sequential copy IDs and serial numbers continuing from max existing serial
    let finalCopiesDetail = [];
    if (Array.isArray(copies_detail) && copies_detail.length > 0) {
      finalCopiesDetail = copies_detail;
    } else {
      const latestSerial = await getLatestAccessionSerial(targetLibObjectId);
      for (let i = 1; i <= copies; i++) {
        const serialStr = String(latestSerial + i);
        finalCopiesDetail.push({
          copy_number: i,
          serial_no: serialStr,
          accession: serialStr,
          barcode: serialStr,
          status: 'Available'
        });
      }
    }

    const firstCopyAcc = finalCopiesDetail[0]?.accession || '1';
    const lastCopyAcc = finalCopiesDetail[finalCopiesDetail.length - 1]?.accession || firstCopyAcc;
    const finalAccession = accession || (copies > 1 ? `${firstCopyAcc} - ${lastCopyAcc}` : firstCopyAcc);
    const finalBarcode = barcode || firstCopyAcc;

    const newBook = await Book.create({
      title: title.trim(),
      author: author.trim(),
      isbn: isbn ? isbn.trim() : '',
      title_id: String(title_id || titleId || '').trim(),
      category: category || 'General',
      category_code: catCode,
      accession: finalAccession,
      barcode: finalBarcode,
      shelf: shelf ? shelf.trim() : 'Central Stack',
      total: finalCopiesDetail.length,
      available: available !== undefined ? parseInt(available, 10) : finalCopiesDetail.length,
      publisher: publisher ? publisher.trim() : 'Institutional Press',
      edition: edition ? edition.trim() : 'Standard Edition',
      accession_date: accession_date ? String(accession_date).trim() : '',
      call_no: call_no ? String(call_no).trim() : '',
      source: source ? String(source).trim() : '',
      purchaser_name: purchaser_name ? String(purchaser_name).trim() : '',
      invoice_no: invoice_no ? String(invoice_no).trim() : '',
      bill_date: bill_date ? String(bill_date).trim() : '',
      second_author: second_author ? String(second_author).trim() : '',
      language: language ? String(language).trim() : '',
      pages: pages ? String(pages).trim() : '',
      cost: Number(cost) || 0,
      withdraw_no: withdraw_no ? String(withdraw_no).trim() : '',
      remarks: remarks ? String(remarks).trim() : '',
      library_id: resolvedLib ? resolvedLib._id : null,
      library_name: resolvedLib ? resolvedLib.name : '',
      library_code: resolvedLib ? resolvedLib.code : '',
      copies_detail: finalCopiesDetail
    });

    logAudit({
      actor_id: req.user?.userId || 'STAFF',
      action_key: 'catalog.create',
      target_resource: `BOOK:${newBook._id.toString()}`,
      payload: { 
        title: newBook.title, 
        accession: newBook.accession, 
        copies: finalCopiesDetail.length, 
        serial_numbers: finalCopiesDetail.map(c => c.serial_no) 
      }
    });

    invalidateBooksCache();
    res.status(201).json({
      message: `Book created with ${finalCopiesDetail.length} sequential copies and serial numbers`,
      book: {
        id: newBook._id.toString(),
        ...newBook.toObject()
      }
    });
  } catch (err) {
    console.error('Error creating book in MongoDB:', err);
    res.status(500).json({ error: 'Failed to create book: ' + err.message });
  }
}

async function bulkCreateBooks(req, res) {
  try {
    const { books, library_id } = req.body || {};
    if (!Array.isArray(books) || books.length === 0) {
      return res.status(400).json({ error: 'Array of books is required' });
    }

    const effectiveLibId = library_id || req.user?.library_id || null;
    let resolvedLib = null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      resolvedLib = await Library.findById(effectiveLibId).lean();
    }
    const targetLibObjectId = resolvedLib ? resolvedLib._id : null;

    // Ensure any legacy global unique index on accession alone is dropped
    try {
      const existingIndexes = await Book.collection.indexes();
      for (const idx of existingIndexes) {
        if (idx.unique && idx.key && idx.key.accession === 1 && Object.keys(idx.key).length === 1) {
          await Book.collection.dropIndex(idx.name).catch(() => {});
        }
      }
      await Book.syncIndexes().catch(() => {});
    } catch {}

    const bulkOps = [];
    const importedAccessions = [];
    const seenBatchAccessions = new Set();
    const errors = [];
    let currentLatestSerial = await getLatestAccessionSerial(targetLibObjectId);

    for (let index = 0; index < books.length; index++) {
      const item = books[index];
      const title = (item.title || item.titleName || item['title Name'] || '').trim();
      const author = (item.author || item.authorName || item['authorName'] || 'BPB Publication').trim();

      if (!title) {
        errors.push({ index, error: 'Missing book title' });
        continue;
      }

      // Category is strictly optional - defaults to 'General'
      const rawCategory = (item.category || item.categoryName || item['Category Name'] || '').trim();
      const category = rawCategory || 'General';
      const catCode = (item.category_code || category.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'GEN';
      
      const copies = Math.max(1, parseInt(item.total || item.copies || item.quantity || (item.copies_detail ? item.copies_detail.length : 1), 10));

      let finalCopiesDetail = [];
      if (Array.isArray(item.copies_detail) && item.copies_detail.length > 0) {
        finalCopiesDetail = item.copies_detail.map((c, i) => {
          const acc = String(c.accession || c.serial_no || (++currentLatestSerial)).trim();
          const num = parseInt(acc.replace(/[^0-9]/g, ''), 10);
          if (!isNaN(num) && num > currentLatestSerial) currentLatestSerial = num;
          return {
            copy_number: c.copy_number || i + 1,
            serial_no: String(c.serial_no || acc),
            accession: acc,
            barcode: String(c.barcode || acc),
            status: c.status || 'Available'
          };
        });
      } else {
        for (let i = 1; i <= copies; i++) {
          const serial = String(++currentLatestSerial);
          finalCopiesDetail.push({
            copy_number: i,
            serial_no: serial,
            accession: serial,
            barcode: serial,
            status: 'Available'
          });
        }
      }

      const firstAcc = finalCopiesDetail[0]?.accession || String(currentLatestSerial);
      const lastAcc = finalCopiesDetail[finalCopiesDetail.length - 1]?.accession || firstAcc;
      let baseAcc = String(item.accession || (finalCopiesDetail.length > 1 ? `${firstAcc} - ${lastAcc}` : firstAcc)).trim();
      if (!baseAcc || seenBatchAccessions.has(baseAcc)) {
        do {
          currentLatestSerial += 1;
          baseAcc = String(currentLatestSerial);
        } while (seenBatchAccessions.has(baseAcc));
      }
      seenBatchAccessions.add(baseAcc);
      const baseBarcode = String(item.barcode || firstAcc).trim();

      const bookDoc = {
        title,
        author,
        isbn: (item.isbn || item['ClassificationNumber'] || '').trim(),
        title_id: String(item.title_id || item.titleId || '').trim(),
        category,
        category_code: catCode,
        accession: baseAcc,
        barcode: baseBarcode,
        shelf: (item.shelf || item.almWsId || item['Alm WS.ID'] || item['Place Of Publication'] || 'Central Stack').trim() || 'Central Stack',
        total: finalCopiesDetail.length,
        available: item.available !== undefined ? parseInt(item.available, 10) : finalCopiesDetail.length,
        publisher: (item.publisher || item.publisherName || item['publisher Name'] || 'BPB Publication').trim() || 'BPB Publication',
        edition: (item.edition || item.year || item['Year Of Publication'] || 'Standard Edition').trim() || 'Standard Edition',
        library_id: targetLibObjectId,
        library_name: resolvedLib ? resolvedLib.name : '',
        library_code: resolvedLib ? resolvedLib.code : '',
        copies_detail: finalCopiesDetail
      };

      importedAccessions.push(baseAcc);
      bulkOps.push({
        updateOne: {
          filter: { accession: baseAcc, library_id: targetLibObjectId },
          update: { $set: bookDoc },
          upsert: true
        }
      });
    }

    // Execute in fast batches of 500
    const BATCH_SIZE = 500;
    for (let i = 0; i < bulkOps.length; i += BATCH_SIZE) {
      const chunk = bulkOps.slice(i, i + BATCH_SIZE);
      try {
        await Book.bulkWrite(chunk, { ordered: false });
      } catch (err) {
        console.error('Error in bulkWrite batch:', err.message);
        if (err.writeErrors && Array.isArray(err.writeErrors)) {
          err.writeErrors.forEach(we => {
            errors.push({ index: i + we.index, error: we.errmsg || we.message });
          });
        } else {
          errors.push({ batch: i, error: err.message });
        }
      }
    }

    // Fetch saved documents from MongoDB so all IDs and library fields are exact
    const uniqueAccessions = [...new Set(importedAccessions)];
    const savedDocs = uniqueAccessions.length > 0
      ? await Book.find({ library_id: targetLibObjectId, accession: { $in: uniqueAccessions } }).lean()
      : [];

    const createdBooks = savedDocs.map(b => ({
      id: b._id.toString(),
      _id: b._id.toString(),
      title: b.title,
      title_id: b.title_id || '',
      titleId: b.title_id || '',
      author: b.author,
      isbn: b.isbn || '',
      category: b.category || 'General',
      category_code: b.category_code || 'GEN',
      accession: b.accession,
      barcode: b.barcode,
      shelf: b.shelf,
      total: b.total,
      available: b.available,
      publisher: b.publisher,
      edition: b.edition,
      library_id: b.library_id ? b.library_id.toString() : null,
      library_name: b.library_name || '',
      library_code: b.library_code || '',
      copies_detail: b.copies_detail || []
    }));

    logAudit({
      actor_id: req.user?.userId || 'STAFF',
      action_key: 'catalog.bulk_import',
      target_resource: 'BOOKS',
      payload: { 
        imported_count: createdBooks.length, 
        error_count: errors.length,
        titles: createdBooks.map(b => b.title)
      }
    });

    invalidateBooksCache();
    res.status(201).json({
      message: `Successfully imported ${createdBooks.length} books into the catalog`,
      imported_count: createdBooks.length,
      books: createdBooks,
      errors
    });
  } catch (err) {
    console.error('Error in bulkCreateBooks:', err);
    res.status(500).json({ error: 'Failed to bulk import books: ' + err.message });
  }
}

async function updateBook(req, res) {
  try {
    const { id } = req.params;
    const updated = await Book.findByIdAndUpdate(id, req.body, { new: true });
    if (!updated) {
      return res.status(404).json({ error: 'Book not found' });
    }
    invalidateBooksCache();
    res.json({ message: 'Book updated successfully', book: updated });
  } catch (err) {
    console.error('Error updating book:', err);
    res.status(500).json({ error: 'Failed to update book' });
  }
}

async function deleteBook(req, res) {
  try {
    const { id } = req.params;
    const deleted = await Book.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Book not found' });
    }
    invalidateBooksCache();
    res.json({ message: 'Book deleted successfully' });
  } catch (err) {
    console.error('Error deleting book:', err);
    res.status(500).json({ error: 'Failed to delete book' });
  }
}

async function getCategories(req, res) {
  try {
    const categories = await Category.find().sort({ name: 1 }).lean();
    res.json({ total: categories.length, categories });
  } catch (err) {
    console.error('Error fetching categories:', err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
}

async function createCategory(req, res) {
  try {
    const { name, code, description } = req.body || {};
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Category name is required' });
    }
    const cleanName = name.trim();
    const cleanCode = (code || cleanName.slice(0, 3)).trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'GEN';

    const existing = await Category.findOne({ name: cleanName });
    if (existing) {
      return res.status(409).json({ error: `Category "${cleanName}" already exists` });
    }

    const cat = await Category.create({
      name: cleanName,
      code: cleanCode,
      description: description ? description.trim() : ''
    });

    res.status(201).json({ message: 'Category created successfully', category: cat });
  } catch (err) {
    console.error('Error creating category:', err);
    res.status(500).json({ error: 'Failed to create category: ' + err.message });
  }
}

async function updateCategory(req, res) {
  try {
    const { id } = req.params;
    const { name, code, description } = req.body || {};
    const updated = await Category.findByIdAndUpdate(
      id,
      {
        ...(name ? { name: name.trim() } : {}),
        ...(code ? { code: code.trim().toUpperCase() } : {}),
        ...(description !== undefined ? { description: description.trim() } : {})
      },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ error: 'Category not found' });
    }
    res.json({ message: 'Category updated successfully', category: updated });
  } catch (err) {
    console.error('Error updating category:', err);
    res.status(500).json({ error: 'Failed to update category: ' + err.message });
  }
}

async function deleteCategory(req, res) {
  try {
    const { id } = req.params;
    await Category.findByIdAndDelete(id);
    res.json({ message: 'Category deleted successfully' });
  } catch (err) {
    console.error('Error deleting category:', err);
    res.status(500).json({ error: 'Failed to delete category' });
  }
}

module.exports = {
  getBooks,
  getBookById,
  createBook,
  bulkCreateBooks,
  updateBook,
  deleteBook,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getLatestSerialEndpoint,
  invalidateBooksCache,
  warmBooksCache
};

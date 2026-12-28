const mongoose = require('mongoose');
const ReferenceBookLoan = require('../models/ReferenceBookLoan');
const Library = require('../models/Library');

const formatItem = (doc) => ({
  ...doc,
  id: doc._id.toString(),
  _id: doc._id.toString(),
  book_id: doc.book_id ? doc.book_id.toString() : null,
  library_id: doc.library_id ? doc.library_id.toString() : null
});

async function getReferenceBookLoans(req, res) {
  try {
    const { library_id, status, q } = req.query || {};
    const query = {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      query.library_id = effectiveLibId;
    }
    if (status && ['Issued', 'Returned'].includes(status)) {
      query.status = status;
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { book_title: rx },
        { book_number: rx },
        { patron_id: rx },
        { patron_name: rx },
        { department: rx }
      ];
    }

    const items = await ReferenceBookLoan.find(query).sort({ created_at: -1 }).lean();
    res.json({
      total: items.length,
      referenceLoans: items.map(formatItem)
    });
  } catch (err) {
    console.error('Error fetching reference book loans:', err);
    res.status(500).json({ error: 'Failed to load reference book records' });
  }
}

async function issueReferenceBook(req, res) {
  try {
    const {
      book_id,
      book_title,
      book_number,
      patron_id,
      patron_name,
      department,
      library_id,
      issue_date,
      due_date,
      fee_applicable,
      fee_amount,
      notes
    } = req.body || {};

    if (!book_title || !String(book_title).trim()) {
      return res.status(400).json({ error: 'Book title is required.' });
    }
    if (!patron_id || !String(patron_id).trim()) {
      return res.status(400).json({ error: 'Student ID / PIN is required.' });
    }
    if (!patron_name || !String(patron_name).trim()) {
      return res.status(400).json({ error: 'Student name is required.' });
    }
    if (!due_date) {
      return res.status(400).json({ error: 'Return / due date is required.' });
    }

    const effectiveLibId = library_id || req.user?.library_id || null;
    let resolvedLib = null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      resolvedLib = await Library.findById(effectiveLibId).lean();
    }

    const parsedIssue = issue_date ? new Date(`${String(issue_date).split('T')[0]}T12:00:00`) : new Date();
    const parsedDue = new Date(`${String(due_date).split('T')[0]}T12:00:00`);
    const isFeeChecked = Boolean(fee_applicable);
    const finalFee = isFeeChecked ? Math.max(0, Number(fee_amount) || 0) : 0;

    const created = await ReferenceBookLoan.create({
      book_id: book_id && mongoose.Types.ObjectId.isValid(book_id) ? book_id : null,
      book_title: String(book_title).trim(),
      book_number: String(book_number || '').trim(),
      patron_id: String(patron_id).trim(),
      patron_name: String(patron_name).trim(),
      department: String(department || 'General').trim(),
      library_id: resolvedLib ? resolvedLib._id : null,
      library_name: resolvedLib ? resolvedLib.name : '',
      library_code: resolvedLib ? resolvedLib.code : '',
      issue_date: !isNaN(parsedIssue.getTime()) ? parsedIssue : new Date(),
      due_date: !isNaN(parsedDue.getTime()) ? parsedDue : new Date(),
      status: 'Issued',
      fee_applicable: isFeeChecked,
      fee_amount: finalFee,
      notes: String(notes || '').trim()
    });

    res.status(201).json({
      message: 'Reference book issued successfully.',
      referenceLoan: formatItem(created.toObject())
    });
  } catch (err) {
    console.error('Error issuing reference book:', err);
    res.status(500).json({ error: 'Failed to issue reference book: ' + err.message });
  }
}

async function returnReferenceBook(req, res) {
  try {
    const { id } = req.params;
    const { return_date } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid reference book loan ID' });
    }
    const record = await ReferenceBookLoan.findById(id);
    if (!record) {
      return res.status(404).json({ error: 'Reference book record not found' });
    }
    const parsedReturn = return_date ? new Date(`${String(return_date).split('T')[0]}T12:00:00`) : new Date();
    record.status = 'Returned';
    record.return_date = !isNaN(parsedReturn.getTime()) ? parsedReturn : new Date();
    await record.save();

    res.json({
      message: 'Reference book marked as returned.',
      referenceLoan: formatItem(record.toObject())
    });
  } catch (err) {
    console.error('Error returning reference book:', err);
    res.status(500).json({ error: 'Failed to return reference book: ' + err.message });
  }
}

async function deleteReferenceBookLoan(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid reference book loan ID' });
    }
    const deleted = await ReferenceBookLoan.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Reference book record not found' });
    }
    res.json({ message: 'Reference book record deleted.' });
  } catch (err) {
    console.error('Error deleting reference book loan:', err);
    res.status(500).json({ error: 'Failed to delete reference book record: ' + err.message });
  }
}

module.exports = {
  getReferenceBookLoans,
  issueReferenceBook,
  returnReferenceBook,
  deleteReferenceBookLoan
};

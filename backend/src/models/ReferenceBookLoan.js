const mongoose = require('mongoose');

const referenceBookLoanSchema = new mongoose.Schema(
  {
    book_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book',
      default: null
    },
    book_title: {
      type: String,
      required: true,
      trim: true
    },
    book_number: {
      type: String,
      default: '',
      trim: true
    },
    patron_id: {
      type: String,
      required: true,
      trim: true
    },
    patron_name: {
      type: String,
      required: true,
      trim: true
    },
    department: {
      type: String,
      default: 'General',
      trim: true
    },
    library_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Library',
      default: null
    },
    library_name: {
      type: String,
      default: '',
      trim: true
    },
    library_code: {
      type: String,
      default: '',
      trim: true
    },
    issue_date: {
      type: Date,
      default: Date.now
    },
    due_date: {
      type: Date,
      required: true
    },
    return_date: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ['Issued', 'Returned'],
      default: 'Issued'
    },
    fee_applicable: {
      type: Boolean,
      default: false
    },
    fee_amount: {
      type: Number,
      default: 0,
      min: 0
    },
    notes: {
      type: String,
      default: '',
      trim: true
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

referenceBookLoanSchema.set('toJSON', { virtuals: true });
referenceBookLoanSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('ReferenceBookLoan', referenceBookLoanSchema);

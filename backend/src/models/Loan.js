const mongoose = require('mongoose');

const loanSchema = new mongoose.Schema(
  {
    book_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Book'
    },
    book_title: {
      type: String,
      required: true,
      trim: true
    },
    book_barcode: {
      type: String,
      trim: true
    },
    accession: {
      type: String,
      trim: true
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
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
      default: 'General'
    },
    library_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Library',
      default: null
    },
    college_code: {
      type: String,
      default: '',
      trim: true
    },
    staff_id: {
      type: String,
      default: 'ADMIN'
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
      enum: ['Borrowed', 'Returned', 'Overdue', 'Active'],
      default: 'Borrowed'
    },
    renewals_count: {
      type: Number,
      default: 0
    },
    collect_fine: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

loanSchema.index({ status: 1, return_date: 1 });
loanSchema.index({ library_id: 1, status: 1, return_date: 1 });

loanSchema.set('toJSON', { virtuals: true });
loanSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Loan', loanSchema);

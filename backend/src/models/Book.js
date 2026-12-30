const mongoose = require('mongoose');

const bookSchema = new mongoose.Schema(
  {
    title: { 
      type: String, 
      required: true, 
      trim: true 
    },
    author: { 
      type: String, 
      required: true, 
      trim: true 
    },
    isbn: { 
      type: String, 
      trim: true, 
      default: '' 
    },
    title_id: {
      type: String,
      trim: true,
      default: ''
    },
    titleId: {
      type: String,
      trim: true,
      default: ''
    },
    category: { 
      type: String, 
      default: 'General' 
    },
    accession: { 
      type: String, 
      required: true, 
      trim: true 
    },
    barcode: { 
      type: String, 
      required: true, 
      trim: true 
    },
    shelf: { 
      type: String, 
      default: 'Central Stack' 
    },
    total: { 
      type: Number, 
      default: 5 
    },
    available: { 
      type: Number, 
      default: 5 
    },
    publisher: { 
      type: String, 
      default: 'Institutional Press' 
    },
    edition: { 
      type: String, 
      default: 'Standard Edition' 
    },
    accession_date: {
      type: String,
      default: '',
      trim: true
    },
    call_no: {
      type: String,
      default: '',
      trim: true
    },
    source: {
      type: String,
      default: '',
      trim: true
    },
    purchaser_name: {
      type: String,
      default: '',
      trim: true
    },
    invoice_no: {
      type: String,
      default: '',
      trim: true
    },
    bill_date: {
      type: String,
      default: '',
      trim: true
    },
    second_author: {
      type: String,
      default: '',
      trim: true
    },
    language: {
      type: String,
      default: '',
      trim: true
    },
    pages: {
      type: String,
      default: '',
      trim: true
    },
    cost: {
      type: Number,
      default: 0
    },
    withdraw_no: {
      type: String,
      default: '',
      trim: true
    },
    remarks: {
      type: String,
      default: '',
      trim: true
    },
    category_code: {
      type: String,
      default: 'GEN'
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
    // Sequential copies with unique serial number and barcode for every copy
    copies_detail: [
      {
        copy_number: { type: Number },
        serial_no: { type: String, trim: true },
        barcode: { type: String, trim: true },
        accession: { type: String, trim: true },
        status: { type: String, default: 'Available' }
      }
    ]
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

bookSchema.index({ accession: 1, library_id: 1 }, { unique: true });
bookSchema.index({ created_at: -1 });
bookSchema.index({ library_id: 1, created_at: -1 });

bookSchema.set('toJSON', { virtuals: true });
bookSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Book', bookSchema);

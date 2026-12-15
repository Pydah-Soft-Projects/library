const mongoose = require('mongoose');

const mappedStaffSchema = new mongoose.Schema({
  emp_no: { type: String, required: true, trim: true },
  full_name: { type: String, required: true, trim: true },
  department: { type: String, default: 'General', trim: true },
  role: { type: String, default: 'Librarian', trim: true }
}, { _id: false });

const librarySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  assigned_programs: {
    type: [String],
    required: true,
    validate: {
      validator: (arr) => Array.isArray(arr) && arr.length > 0,
      message: 'At least one program/course must be assigned to the library.'
    }
  },
  mapped_branches: { type: [String], default: [] },
  mapped_staff: { type: [mappedStaffSchema], default: [] },
  location: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true },
  is_active: { type: Boolean, default: true },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});

librarySchema.pre('save', function (next) {
  this.updated_at = new Date();
  next();
});

module.exports = mongoose.model('Library', librarySchema);

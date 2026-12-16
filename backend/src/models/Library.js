const mongoose = require('mongoose');

const mappedCollegeSchema = new mongoose.Schema({
  id: { type: Number, required: true },
  code: { type: String, required: true, trim: true }
}, { _id: false });

const mappedStaffSchema = new mongoose.Schema({
  emp_no: { type: String, required: true, trim: true },
  full_name: { type: String, required: true, trim: true },
  department: { type: String, default: 'General', trim: true },
  role: { type: String, default: 'Librarian', trim: true }
}, { _id: false });

const librarySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    mapped_colleges: { type: [mappedCollegeSchema], default: [] },
    mapped_staff: { type: [mappedStaffSchema], default: [] },
    description: { type: String, default: '', trim: true },
    is_active: { type: Boolean, default: true }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

module.exports = mongoose.model('Library', librarySchema);

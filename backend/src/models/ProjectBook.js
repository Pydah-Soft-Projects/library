const mongoose = require('mongoose');

const projectBookSchema = new mongoose.Schema(
  {
    course: {
      type: String,
      required: true,
      enum: ['M.Pharmacy', 'PharmD', 'B.Tech', 'Degree'],
      trim: true
    },
    year_sem: {
      type: String,
      required: true,
      enum: ['4-1', '4-2', '5th Year', '5th Sem', '6th Sem', '3rd Year'],
      trim: true
    },
    student_id: {
      type: String,
      required: true,
      trim: true
    },
    student_name: {
      type: String,
      required: true,
      trim: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    guide_name: {
      type: String,
      required: true,
      trim: true
    },
    fee: {
      type: Number,
      default: 0,
      min: 0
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
    }
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
  }
);

projectBookSchema.set('toJSON', { virtuals: true });
projectBookSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('ProjectBook', projectBookSchema);

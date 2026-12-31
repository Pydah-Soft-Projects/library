const Setting = require('../models/Setting');
const { logAudit } = require('../services/auditService');

const DEFAULT_SETTINGS = {
  key: 'system_settings',
  default_loan_days: 30,
  daily_fine_rate: 5.0,
  max_books_quota: 4,
  max_renewals: 2,
  library_name: 'Central Campus Academic Library',
  desk_email: 'circulation@college.edu.in',
  operating_hours: '08:30 AM – 08:00 PM (Mon – Sat)',
  fine_free_periods: [],
  library_fine_rates: [],
  updated_by: 'Superadmin'
};

async function getSettings(req, res) {
  try {
    // Strictly prevent browser or intermediary caching
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Surrogate-Control': 'no-store'
    });

    let settings = await Setting.findOne({ key: 'system_settings' }).lean();
    if (!settings) {
      settings = await Setting.create(DEFAULT_SETTINGS);
      settings = settings.toObject();
    }
    res.json({
      settings: {
        id: settings._id ? settings._id.toString() : 'system_settings',
        ...settings
      }
    });
  } catch (err) {
    console.error('Error fetching system settings:', err);
    res.status(500).json({ error: 'Failed to retrieve system settings' });
  }
}

async function updateSettings(req, res) {
  try {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });

    const updateData = {
      default_loan_days: req.body.default_loan_days !== undefined && !isNaN(Number(req.body.default_loan_days)) 
        ? Number(req.body.default_loan_days) 
        : 30,
      daily_fine_rate: req.body.daily_fine_rate !== undefined && !isNaN(Number(req.body.daily_fine_rate)) 
        ? Number(req.body.daily_fine_rate) 
        : 5.0,
      max_books_quota: req.body.max_books_quota !== undefined && !isNaN(Number(req.body.max_books_quota)) 
        ? Number(req.body.max_books_quota) 
        : 4,
      max_renewals: req.body.max_renewals !== undefined && !isNaN(Number(req.body.max_renewals)) 
        ? Number(req.body.max_renewals) 
        : 2,
      library_name: (req.body.library_name || '').trim() || DEFAULT_SETTINGS.library_name,
      desk_email: (req.body.desk_email || '').trim() || DEFAULT_SETTINGS.desk_email,
      operating_hours: (req.body.operating_hours || '').trim() || DEFAULT_SETTINGS.operating_hours,
      updated_by: req.user?.fullName || req.user?.username || 'Superadmin',
      updated_at: new Date()
    };

    if (Array.isArray(req.body.fine_free_periods)) {
      updateData.fine_free_periods = req.body.fine_free_periods
        .filter(p => p && p.from_date && p.to_date)
        .map(p => ({
          from_date: String(p.from_date).slice(0, 10),
          to_date: String(p.to_date).slice(0, 10),
          description: String(p.description || '').trim(),
          created_at: p.created_at || new Date()
        }));
    }

    if (Array.isArray(req.body.library_fine_rates)) {
      updateData.library_fine_rates = req.body.library_fine_rates
        .filter(r => r && r.library_id && !isNaN(Number(r.daily_fine_rate)))
        .map(r => ({
          library_id: String(r.library_id).trim(),
          library_name: String(r.library_name || '').trim(),
          library_code: String(r.library_code || '').trim(),
          daily_fine_rate: Math.max(0, Number(r.daily_fine_rate))
        }));
    }

    const updated = await Setting.findOneAndUpdate(
      { key: 'system_settings' },
      { $set: updateData },
      { new: true, upsert: true }
    ).lean();

    logAudit({
      actor_id: req.user?.userId || 'ADMIN',
      action_key: 'system.settings_update',
      target_resource: 'SETTINGS',
      payload: updateData
    });

    res.json({
      message: 'System settings successfully updated and saved in database.',
      settings: {
        id: updated._id ? updated._id.toString() : 'system_settings',
        ...updated
      }
    });
  } catch (err) {
    console.error('Error updating system settings:', err);
    res.status(500).json({ error: 'Failed to update system settings: ' + err.message });
  }
}

async function addFineFreePeriod(req, res) {
  try {
    const from_date = String(req.body?.from_date || '').slice(0, 10).trim();
    const to_date = String(req.body?.to_date || '').slice(0, 10).trim();
    const description = String(req.body?.description || '').trim();

    if (!from_date || !to_date) {
      return res.status(400).json({ error: 'From date and To date are required.' });
    }
    if (to_date < from_date) {
      return res.status(400).json({ error: 'To date must be on or after From date.' });
    }
    if (!description) {
      return res.status(400).json({ error: 'Description / reason is required.' });
    }

    const updated = await Setting.findOneAndUpdate(
      { key: 'system_settings' },
      {
        $setOnInsert: { ...DEFAULT_SETTINGS },
        $push: {
          fine_free_periods: {
            from_date,
            to_date,
            description,
            created_at: new Date()
          }
        },
        $set: {
          updated_by: req.user?.fullName || req.user?.username || 'Librarian',
          updated_at: new Date()
        }
      },
      { new: true, upsert: true }
    ).lean();

    logAudit({
      actor_id: req.user?.userId || 'ADMIN',
      action_key: 'system.fine_free_period_add',
      target_resource: 'SETTINGS',
      payload: { from_date, to_date, description }
    });

    res.json({
      message: `Fine-free period (${from_date} to ${to_date}) saved.`,
      settings: {
        id: updated._id ? updated._id.toString() : 'system_settings',
        ...updated
      }
    });
  } catch (err) {
    console.error('Error adding fine-free period:', err);
    res.status(500).json({ error: 'Failed to save fine-free period: ' + err.message });
  }
}

async function deleteFineFreePeriod(req, res) {
  try {
    const { periodId } = req.params;
    const updated = await Setting.findOneAndUpdate(
      { key: 'system_settings' },
      {
        $pull: { fine_free_periods: { _id: periodId } },
        $set: {
          updated_by: req.user?.fullName || req.user?.username || 'Librarian',
          updated_at: new Date()
        }
      },
      { new: true }
    ).lean();

    logAudit({
      actor_id: req.user?.userId || 'ADMIN',
      action_key: 'system.fine_free_period_delete',
      target_resource: 'SETTINGS',
      payload: { periodId }
    });

    res.json({
      message: 'Fine-free period removed.',
      settings: updated
        ? { id: updated._id ? updated._id.toString() : 'system_settings', ...updated }
        : DEFAULT_SETTINGS
    });
  } catch (err) {
    console.error('Error deleting fine-free period:', err);
    res.status(500).json({ error: 'Failed to remove fine-free period: ' + err.message });
  }
}

module.exports = {
  getSettings,
  updateSettings,
  addFineFreePeriod,
  deleteFineFreePeriod,
  DEFAULT_SETTINGS
};

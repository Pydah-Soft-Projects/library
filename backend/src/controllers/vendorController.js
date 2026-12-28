const mongoose = require('mongoose');
const Vendor = require('../models/Vendor');
const Library = require('../models/Library');

const formatVendor = (v) => ({
  ...v,
  id: v._id.toString(),
  _id: v._id.toString(),
  library_id: v.library_id ? v.library_id.toString() : null,
  purchases: (v.purchases || []).map(p => ({
    ...p,
    id: p._id ? p._id.toString() : undefined,
    _id: p._id ? p._id.toString() : undefined
  }))
});

async function getVendors(req, res) {
  try {
    const { library_id, q } = req.query || {};
    const query = {};
    const effectiveLibId = library_id || req.user?.library_id || null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      query.library_id = effectiveLibId;
    }
    if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { vendor_name: rx },
        { contact_person: rx },
        { phone: rx },
        { email: rx },
        { 'purchases.product_name': rx }
      ];
    }

    const vendors = await Vendor.find(query).sort({ created_at: -1 }).lean();
    res.json({
      total: vendors.length,
      vendors: vendors.map(formatVendor)
    });
  } catch (err) {
    console.error('Error fetching vendors:', err);
    res.status(500).json({ error: 'Failed to load vendors' });
  }
}

async function createVendor(req, res) {
  try {
    const {
      vendor_name,
      contact_person,
      phone,
      email,
      address,
      gst_number,
      library_id,
      initial_purchase
    } = req.body || {};

    if (!vendor_name || !String(vendor_name).trim()) {
      return res.status(400).json({ error: 'Vendor Name is required.' });
    }

    const effectiveLibId = library_id || req.user?.library_id || null;
    let resolvedLib = null;
    if (effectiveLibId && mongoose.Types.ObjectId.isValid(effectiveLibId)) {
      resolvedLib = await Library.findById(effectiveLibId).lean();
    }

    const purchases = [];
    if (initial_purchase && String(initial_purchase.product_name || '').trim()) {
      purchases.push({
        product_name: String(initial_purchase.product_name).trim(),
        quantity: Math.max(1, Number(initial_purchase.quantity) || 1),
        cost: Math.max(0, Number(initial_purchase.cost) || 0),
        purchase_date: initial_purchase.purchase_date ? new Date(initial_purchase.purchase_date) : new Date(),
        invoice_no: String(initial_purchase.invoice_no || '').trim(),
        notes: String(initial_purchase.notes || '').trim()
      });
    }

    const created = await Vendor.create({
      vendor_name: String(vendor_name).trim(),
      contact_person: String(contact_person || '').trim(),
      phone: String(phone || '').trim(),
      email: String(email || '').trim(),
      address: String(address || '').trim(),
      gst_number: String(gst_number || '').trim(),
      purchases,
      library_id: resolvedLib ? resolvedLib._id : null,
      library_name: resolvedLib ? resolvedLib.name : '',
      library_code: resolvedLib ? resolvedLib.code : ''
    });

    res.status(201).json({
      message: 'Vendor added successfully.',
      vendor: formatVendor(created.toObject())
    });
  } catch (err) {
    console.error('Error creating vendor:', err);
    res.status(500).json({ error: 'Failed to create vendor: ' + err.message });
  }
}

async function updateVendor(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid vendor ID' });
    }
    const existing = await Vendor.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Vendor not found' });
    }

    const { vendor_name, contact_person, phone, email, address, gst_number } = req.body || {};
    if (vendor_name !== undefined && String(vendor_name).trim()) {
      existing.vendor_name = String(vendor_name).trim();
    }
    if (contact_person !== undefined) existing.contact_person = String(contact_person).trim();
    if (phone !== undefined) existing.phone = String(phone).trim();
    if (email !== undefined) existing.email = String(email).trim();
    if (address !== undefined) existing.address = String(address).trim();
    if (gst_number !== undefined) existing.gst_number = String(gst_number).trim();

    await existing.save();
    res.json({
      message: 'Vendor updated successfully.',
      vendor: formatVendor(existing.toObject())
    });
  } catch (err) {
    console.error('Error updating vendor:', err);
    res.status(500).json({ error: 'Failed to update vendor: ' + err.message });
  }
}

async function deleteVendor(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid vendor ID' });
    }
    const deleted = await Vendor.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Vendor not found' });
    }
    res.json({ message: 'Vendor deleted successfully.' });
  } catch (err) {
    console.error('Error deleting vendor:', err);
    res.status(500).json({ error: 'Failed to delete vendor: ' + err.message });
  }
}

async function addVendorPurchase(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid vendor ID' });
    }
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ error: 'Vendor not found' });
    }

    const { product_name, quantity, cost, purchase_date, invoice_no, notes } = req.body || {};
    if (!product_name || !String(product_name).trim()) {
      return res.status(400).json({ error: 'Product name is required.' });
    }

    vendor.purchases.unshift({
      product_name: String(product_name).trim(),
      quantity: Math.max(1, Number(quantity) || 1),
      cost: Math.max(0, Number(cost) || 0),
      purchase_date: purchase_date ? new Date(purchase_date) : new Date(),
      invoice_no: String(invoice_no || '').trim(),
      notes: String(notes || '').trim()
    });

    await vendor.save();
    res.status(201).json({
      message: 'Purchase record added successfully.',
      vendor: formatVendor(vendor.toObject())
    });
  } catch (err) {
    console.error('Error adding vendor purchase:', err);
    res.status(500).json({ error: 'Failed to add purchase record: ' + err.message });
  }
}

async function deleteVendorPurchase(req, res) {
  try {
    const { id, purchaseId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid vendor ID' });
    }
    const vendor = await Vendor.findById(id);
    if (!vendor) {
      return res.status(404).json({ error: 'Vendor not found' });
    }

    vendor.purchases = vendor.purchases.filter(
      p => String(p._id) !== String(purchaseId)
    );
    await vendor.save();
    res.json({
      message: 'Purchase record deleted.',
      vendor: formatVendor(vendor.toObject())
    });
  } catch (err) {
    console.error('Error deleting vendor purchase:', err);
    res.status(500).json({ error: 'Failed to delete purchase record: ' + err.message });
  }
}

module.exports = {
  getVendors,
  createVendor,
  updateVendor,
  deleteVendor,
  addVendorPurchase,
  deleteVendorPurchase
};

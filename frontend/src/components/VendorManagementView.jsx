import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Store,
  Plus,
  Search,
  Edit3,
  Trash2,
  Download,
  X,
  Check,
  Package,
  IndianRupee,
  Phone,
  Mail,
  MapPin,
  Building2,
  ShoppingBag
} from 'lucide-react';
import { apiUrl } from '../utils/basePath';

export default function VendorManagementView({
  currentUser = null,
  libraries = [],
  onToast
}) {
  const isSuperadmin = (currentUser?.role || '').toLowerCase() === 'superadmin';
  const lockedLibraryId = !isSuperadmin && currentUser?.library_id ? String(currentUser.library_id) : '';

  const [vendors, setVendors] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLibraryId, setSelectedLibraryId] = useState(() => lockedLibraryId || '');

  // Vendor Add/Edit Modal
  const [isVendorModalOpen, setIsVendorModalOpen] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [vendorForm, setVendorForm] = useState({
    vendor_name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    gst_number: '',
    library_id: lockedLibraryId || '',
    product_name: '',
    quantity: '1',
    cost: '',
    purchase_date: new Date().toISOString().split('T')[0],
    invoice_no: ''
  });

  // Purchases Drawer/Modal for a specific Vendor
  const [selectedVendorForPurchases, setSelectedVendorForPurchases] = useState(null);
  const [purchaseForm, setPurchaseForm] = useState({
    product_name: '',
    quantity: '1',
    cost: '',
    purchase_date: new Date().toISOString().split('T')[0],
    invoice_no: '',
    notes: ''
  });

  const activeLibraryId = lockedLibraryId || selectedLibraryId;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const fetchVendors = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (activeLibraryId) params.set('library_id', activeLibraryId);
      const res = await fetch(apiUrl(`/api/vendors?${params.toString()}`));
      const data = await res.json();
      if (res.ok && Array.isArray(data.vendors)) {
        setVendors(data.vendors);
      } else {
        setVendors([]);
      }
    } catch {
      if (onToastRef.current) onToastRef.current('Failed to load vendors.', 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [activeLibraryId]);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const handleOpenAddVendor = () => {
    setEditingVendorId(null);
    setVendorForm({
      vendor_name: '',
      contact_person: '',
      phone: '',
      email: '',
      address: '',
      gst_number: '',
      library_id: activeLibraryId || '',
      product_name: '',
      quantity: '1',
      cost: '',
      purchase_date: new Date().toISOString().split('T')[0],
      invoice_no: ''
    });
    setIsVendorModalOpen(true);
  };

  const handleOpenEditVendor = (vendor) => {
    setEditingVendorId(vendor.id || vendor._id);
    setVendorForm({
      vendor_name: vendor.vendor_name || '',
      contact_person: vendor.contact_person || '',
      phone: vendor.phone || '',
      email: vendor.email || '',
      address: vendor.address || '',
      gst_number: vendor.gst_number || '',
      library_id: vendor.library_id || activeLibraryId || '',
      product_name: '',
      quantity: '1',
      cost: '',
      purchase_date: new Date().toISOString().split('T')[0],
      invoice_no: ''
    });
    setIsVendorModalOpen(true);
  };

  const handleSaveVendor = async (e) => {
    e.preventDefault();
    if (!vendorForm.vendor_name.trim()) {
      if (onToast) onToast('Vendor name is required.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingVendorId ? apiUrl(`/api/vendors/${editingVendorId}`) : apiUrl('/api/vendors');
      const method = editingVendorId ? 'PUT' : 'POST';
      const payload = {
        vendor_name: vendorForm.vendor_name,
        contact_person: vendorForm.contact_person,
        phone: vendorForm.phone,
        email: vendorForm.email,
        address: vendorForm.address,
        gst_number: vendorForm.gst_number,
        library_id: lockedLibraryId || vendorForm.library_id || activeLibraryId || null
      };
      if (!editingVendorId && vendorForm.product_name.trim()) {
        payload.initial_purchase = {
          product_name: vendorForm.product_name,
          quantity: Number(vendorForm.quantity) || 1,
          cost: Number(vendorForm.cost) || 0,
          purchase_date: vendorForm.purchase_date,
          invoice_no: vendorForm.invoice_no
        };
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save vendor');

      if (editingVendorId) {
        setVendors(prev => prev.map(v => ((v.id || v._id) === editingVendorId ? data.vendor : v)));
        if (onToast) onToast('Vendor updated successfully.', 'success');
      } else {
        setVendors(prev => [data.vendor, ...prev]);
        if (onToast) onToast('Vendor added successfully.', 'success');
      }
      setIsVendorModalOpen(false);
    } catch (err) {
      if (onToast) onToast(err.message || 'Failed to save vendor.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteVendor = async (vendor) => {
    const id = vendor.id || vendor._id;
    if (!window.confirm(`Delete vendor "${vendor.vendor_name}" and all its purchase records?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/vendors/${id}`), { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete vendor');
      setVendors(prev => prev.filter(v => (v.id || v._id) !== id));
      if (selectedVendorForPurchases && (selectedVendorForPurchases.id || selectedVendorForPurchases._id) === id) {
        setSelectedVendorForPurchases(null);
      }
      if (onToast) onToast('Vendor deleted.', 'info');
    } catch (err) {
      if (onToast) onToast(err.message || 'Delete failed.', 'danger');
    }
  };

  const handleAddPurchase = async (e) => {
    e.preventDefault();
    if (!selectedVendorForPurchases) return;
    if (!purchaseForm.product_name.trim()) {
      if (onToast) onToast('Product name is required.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const vendorId = selectedVendorForPurchases.id || selectedVendorForPurchases._id;
      const res = await fetch(apiUrl(`/api/vendors/${vendorId}/purchases`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_name: purchaseForm.product_name,
          quantity: Number(purchaseForm.quantity) || 1,
          cost: Number(purchaseForm.cost) || 0,
          purchase_date: purchaseForm.purchase_date,
          invoice_no: purchaseForm.invoice_no,
          notes: purchaseForm.notes
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add purchase');

      setVendors(prev => prev.map(v => ((v.id || v._id) === vendorId ? data.vendor : v)));
      setSelectedVendorForPurchases(data.vendor);
      setPurchaseForm({
        product_name: '',
        quantity: '1',
        cost: '',
        purchase_date: new Date().toISOString().split('T')[0],
        invoice_no: '',
        notes: ''
      });
      if (onToast) onToast('Purchase added successfully.', 'success');
    } catch (err) {
      if (onToast) onToast(err.message || 'Failed to add purchase.', 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeletePurchase = async (purchaseId) => {
    if (!selectedVendorForPurchases) return;
    const vendorId = selectedVendorForPurchases.id || selectedVendorForPurchases._id;
    try {
      const res = await fetch(apiUrl(`/api/vendors/${vendorId}/purchases/${purchaseId}`), {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete purchase');
      setVendors(prev => prev.map(v => ((v.id || v._id) === vendorId ? data.vendor : v)));
      setSelectedVendorForPurchases(data.vendor);
      if (onToast) onToast('Purchase record removed.', 'info');
    } catch (err) {
      if (onToast) onToast(err.message || 'Failed to remove purchase.', 'danger');
    }
  };

  const filteredVendors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(v =>
      String(v.vendor_name || '').toLowerCase().includes(q) ||
      String(v.contact_person || '').toLowerCase().includes(q) ||
      String(v.phone || '').toLowerCase().includes(q) ||
      String(v.email || '').toLowerCase().includes(q) ||
      (v.purchases || []).some(p => String(p.product_name || '').toLowerCase().includes(q))
    );
  }, [vendors, searchTerm]);

  const { totalVendorsCount, totalProductsCount, totalPurchaseCost } = useMemo(() => {
    let prodCount = 0;
    let costSum = 0;
    vendors.forEach(v => {
      (v.purchases || []).forEach(p => {
        prodCount += 1;
        costSum += Number(p.cost || 0);
      });
    });
    return {
      totalVendorsCount: vendors.length,
      totalProductsCount: prodCount,
      totalPurchaseCost: costSum
    };
  }, [vendors]);

  const handleExportExcel = () => {
    const rows = [];
    filteredVendors.forEach((v, idx) => {
      const purchases = v.purchases || [];
      if (purchases.length === 0) {
        rows.push({
          'S.No': idx + 1,
          'Vendor Name': v.vendor_name,
          'Contact Person': v.contact_person || '',
          'Phone': v.phone || '',
          'Email': v.email || '',
          'Product Purchased': '—',
          'Quantity': 0,
          'Cost (₹)': 0,
          'Invoice No': '',
          'Purchase Date': ''
        });
      } else {
        purchases.forEach(p => {
          rows.push({
            'S.No': idx + 1,
            'Vendor Name': v.vendor_name,
            'Contact Person': v.contact_person || '',
            'Phone': v.phone || '',
            'Email': v.email || '',
            'Product Purchased': p.product_name,
            'Quantity': Number(p.quantity || 1),
            'Cost (₹)': Number(p.cost || 0),
            'Invoice No': p.invoice_no || '',
            'Purchase Date': p.purchase_date ? new Date(p.purchase_date).toLocaleDateString('en-IN') : ''
          });
        });
      }
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vendors');
    XLSX.writeFile(wb, `vendor_management_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
            Vendor Management
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Manage library vendors, purchased products, and total procurement cost
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSuperadmin && libraries.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-zinc-400" />
              <select
                value={selectedLibraryId}
                onChange={(e) => setSelectedLibraryId(e.target.value)}
                className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-800 bg-white focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                <option value="">All Libraries</option>
                {libraries.map(lib => (
                  <option key={lib.id || lib._id} value={lib.id || lib._id}>
                    {lib.name} ({lib.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddVendor}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Vendor</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-blue-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5" />
            <span>Total Vendors</span>
          </div>
          <div className="text-2xl font-black text-blue-950 mt-1">{totalVendorsCount.toLocaleString()}</div>
          <div className="text-[10px] text-blue-600/80 font-medium mt-0.5">Registered suppliers &amp; publishers</div>
        </div>

        <div className="bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5" />
            <span>Products Purchased</span>
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">{totalProductsCount.toLocaleString()}</div>
          <div className="text-[10px] text-emerald-600 font-medium mt-0.5">Purchase orders recorded</div>
        </div>

        <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
            <IndianRupee className="w-3.5 h-3.5" />
            <span>Total Purchase Cost</span>
          </div>
          <div className="text-2xl font-black text-amber-900 mt-1">₹{totalPurchaseCost.toLocaleString()}</div>
          <div className="text-[10px] text-amber-600 font-medium mt-0.5">Cumulative vendor spend</div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-3.5 shadow-2xs">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by vendor name, contact, phone, or purchased product..."
            className="w-full pl-9 pr-8 py-2 border border-zinc-200 rounded-xl text-xs text-zinc-900 bg-white focus:outline-none focus:border-blue-600"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Vendors Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4 w-14">S.No</th>
                <th className="py-3 px-4">Vendor Details</th>
                <th className="py-3 px-4">Contact Info</th>
                <th className="py-3 px-4">Products Purchased</th>
                <th className="py-3 px-4">Total Cost</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-zinc-500">
                    Loading vendors...
                  </td>
                </tr>
              ) : filteredVendors.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-zinc-500">
                    No vendors added yet. Click "Add Vendor" to register a vendor.
                  </td>
                </tr>
              ) : (
                filteredVendors.map((vendor, idx) => {
                  const purchases = vendor.purchases || [];
                  const vendorSpend = purchases.reduce((sum, p) => sum + Number(p.cost || 0), 0);
                  const latestProduct = purchases[0]?.product_name;
                  return (
                    <tr key={vendor.id || vendor._id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4 font-mono text-zinc-500 font-semibold">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-zinc-900">{vendor.vendor_name}</div>
                        {vendor.contact_person && (
                          <div className="text-[11px] text-zinc-500 mt-0.5">Contact: {vendor.contact_person}</div>
                        )}
                        {vendor.address && (
                          <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[220px]">{vendor.address}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 space-y-0.5 text-[11px] text-zinc-600">
                        {vendor.phone && (
                          <div className="flex items-center gap-1">
                            <Phone className="w-3 h-3 text-zinc-400" />
                            <span>{vendor.phone}</span>
                          </div>
                        )}
                        {vendor.email && (
                          <div className="flex items-center gap-1">
                            <Mail className="w-3 h-3 text-zinc-400" />
                            <span>{vendor.email}</span>
                          </div>
                        )}
                        {vendor.gst_number && (
                          <div className="font-mono text-[10px] text-zinc-400">GST: {vendor.gst_number}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-zinc-800">
                          {purchases.length} {purchases.length === 1 ? 'Product' : 'Products'}
                        </div>
                        {latestProduct && (
                          <div className="text-[11px] text-zinc-500 truncate max-w-[220px]">
                            Latest: {latestProduct}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-700">
                        ₹{vendorSpend.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedVendorForPurchases(vendor)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            <span>Purchases</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditVendor(vendor)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                            title="Edit Vendor"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVendor(vendor)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete Vendor"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Vendor Modal */}
      {isVendorModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-bold text-zinc-900">
                  {editingVendorId ? 'Edit Vendor Details' : 'Add Vendor'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsVendorModalOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVendor} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Vendor Name *</label>
                <input
                  type="text"
                  required
                  value={vendorForm.vendor_name}
                  onChange={(e) => setVendorForm(prev => ({ ...prev, vendor_name: e.target.value }))}
                  placeholder="e.g. Sri Venkateswara Book House"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={vendorForm.contact_person}
                    onChange={(e) => setVendorForm(prev => ({ ...prev, contact_person: e.target.value }))}
                    placeholder="Contact person name"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={vendorForm.phone}
                    onChange={(e) => setVendorForm(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={vendorForm.email}
                    onChange={(e) => setVendorForm(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="vendor@example.com"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700 mb-1">GST / Reg Number</label>
                  <input
                    type="text"
                    value={vendorForm.gst_number}
                    onChange={(e) => setVendorForm(prev => ({ ...prev, gst_number: e.target.value }))}
                    placeholder="Optional"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Address</label>
                <input
                  type="text"
                  value={vendorForm.address}
                  onChange={(e) => setVendorForm(prev => ({ ...prev, address: e.target.value }))}
                  placeholder="Enter vendor address"
                  className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                />
              </div>

              {!editingVendorId && (
                <div className="pt-3 border-t border-zinc-200 space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                    Initial Product Purchase (Optional)
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Product Purchased</label>
                    <input
                      type="text"
                      value={vendorForm.product_name}
                      onChange={(e) => setVendorForm(prev => ({ ...prev, product_name: e.target.value }))}
                      placeholder="e.g. Pharmacology Textbooks / Barcode Scanner"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-semibold text-zinc-700 mb-1">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={vendorForm.quantity}
                        onChange={(e) => setVendorForm(prev => ({ ...prev, quantity: e.target.value }))}
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 mb-1">Cost (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={vendorForm.cost}
                        onChange={(e) => setVendorForm(prev => ({ ...prev, cost: e.target.value }))}
                        placeholder="0"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700 mb-1">Invoice No</label>
                      <input
                        type="text"
                        value={vendorForm.invoice_no}
                        onChange={(e) => setVendorForm(prev => ({ ...prev, invoice_no: e.target.value }))}
                        placeholder="INV-001"
                        className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsVendorModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 rounded-xl font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : editingVendorId ? 'Update Vendor' : 'Save Vendor'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Vendor Purchases Modal */}
      {selectedVendorForPurchases && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-blue-600" />
                  <span>{selectedVendorForPurchases.vendor_name} — Purchases</span>
                </h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Add products purchased from this vendor and track costs
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVendorForPurchases(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Add Purchase Form */}
              <form onSubmit={handleAddPurchase} className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-3 text-xs">
                <div className="font-bold text-zinc-800">Add New Purchase</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-zinc-700 mb-1">Product Name *</label>
                    <input
                      type="text"
                      required
                      value={purchaseForm.product_name}
                      onChange={(e) => setPurchaseForm(prev => ({ ...prev, product_name: e.target.value }))}
                      placeholder="e.g. Reference Books / Shelves / Labels"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Cost (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={purchaseForm.cost}
                      onChange={(e) => setPurchaseForm(prev => ({ ...prev, cost: e.target.value }))}
                      placeholder="e.g. 12500"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      value={purchaseForm.quantity}
                      onChange={(e) => setPurchaseForm(prev => ({ ...prev, quantity: e.target.value }))}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Purchase Date</label>
                    <input
                      type="date"
                      value={purchaseForm.purchase_date}
                      onChange={(e) => setPurchaseForm(prev => ({ ...prev, purchase_date: e.target.value }))}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700 mb-1">Invoice No</label>
                    <input
                      type="text"
                      value={purchaseForm.invoice_no}
                      onChange={(e) => setPurchaseForm(prev => ({ ...prev, invoice_no: e.target.value }))}
                      placeholder="Optional"
                      className="w-full px-3 py-2 border border-zinc-200 rounded-lg bg-white text-zinc-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isSaving ? 'Adding...' : 'Add Purchase'}</span>
                  </button>
                </div>
              </form>

              {/* Purchases List */}
              <div className="border border-zinc-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-500">
                      <th className="py-2.5 px-3">Product Purchased</th>
                      <th className="py-2.5 px-3 text-center">Qty</th>
                      <th className="py-2.5 px-3">Cost</th>
                      <th className="py-2.5 px-3">Date / Invoice</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {(selectedVendorForPurchases.purchases || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-zinc-500">
                          No products purchased from this vendor yet.
                        </td>
                      </tr>
                    ) : (
                      (selectedVendorForPurchases.purchases || []).map(p => (
                        <tr key={p.id || p._id}>
                          <td className="py-2.5 px-3 font-semibold text-zinc-900">{p.product_name}</td>
                          <td className="py-2.5 px-3 text-center font-mono">{p.quantity || 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">₹{Number(p.cost || 0).toLocaleString()}</td>
                          <td className="py-2.5 px-3 text-zinc-500">
                            {p.purchase_date ? new Date(p.purchase_date).toLocaleDateString('en-IN') : '—'}
                            {p.invoice_no ? ` • ${p.invoice_no}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeletePurchase(p.id || p._id)}
                              className="p-1 rounded-md text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

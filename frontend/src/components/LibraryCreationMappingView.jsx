import { apiUrl } from '../utils/basePath';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  GitBranch,
  Search,
  ArrowRight,
  Save,
  RefreshCw,
  School,
  Lock
} from 'lucide-react';

export default function LibraryCreationMappingView({ authToken, onToast }) {
  const [activeTab, setActiveTab] = useState('creation'); // 'creation' | 'mapping'
  const [libraries, setLibraries] = useState([]);
  const [colleges, setColleges] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Tab 1: Library Creation / Edit Form State
  const [editingId, setEditingId] = useState(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [formDescription, setFormDescription] = useState('');
  const [formActive, setFormActive] = useState(true);

  // Tab 2: Library Mapping State (Dropdown + College Checkboxes -> Saved View)
  const [selectedLibraryId, setSelectedLibraryId] = useState('');
  const [mappedColleges, setMappedColleges] = useState([]);
  const [collegeSearch, setCollegeSearch] = useState('');

  const authHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
  }), [authToken]);

  const fetchLibrariesAndColleges = useCallback(async () => {
    setIsLoading(true);
    try {
      const [libRes, colRes] = await Promise.all([
        fetch(apiUrl('/api/libraries'), { headers: authHeaders() }),
        fetch(apiUrl('/api/libraries/colleges'), { headers: authHeaders() })
      ]);
      const libData = await libRes.json();
      const colData = await colRes.json();

      const libs = Array.isArray(libData?.libraries) ? libData.libraries : [];
      setLibraries(libs);
      setColleges(Array.isArray(colData?.colleges) ? colData.colleges : []);

      if (libs.length > 0 && !selectedLibraryId) {
        setSelectedLibraryId(libs[0].id);
      }
    } catch (err) {
      onToast?.(`Failed to load libraries: ${err.message}`, 'danger');
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders, onToast, selectedLibraryId]);

  useEffect(() => {
    fetchLibrariesAndColleges();
  }, [fetchLibrariesAndColleges]);

  const selectedLibrary = useMemo(
    () => libraries.find(l => l.id === selectedLibraryId) || null,
    [libraries, selectedLibraryId]
  );

  // Sync checkbox selection when selected library changes
  useEffect(() => {
    if (selectedLibrary) {
      setMappedColleges(Array.isArray(selectedLibrary.mapped_colleges) ? selectedLibrary.mapped_colleges : []);
    } else {
      setMappedColleges([]);
    }
  }, [selectedLibrary]);

  // Map of collegeId -> { libraryId, libraryName } to enforce 1 college = max 1 library
  const collegeOwnerMap = useMemo(() => {
    const map = new Map();
    libraries.forEach(lib => {
      (lib.mapped_colleges || []).forEach(col => {
        map.set(Number(col.id), { libraryId: lib.id, libraryName: lib.name });
      });
    });
    return map;
  }, [libraries]);

  const handleNameChange = (val) => {
    setFormName(val);
  };

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormCode('');
    setCodeManuallyEdited(false);
    setFormDescription('');
    setFormActive(true);
  };

  const handleStartEdit = (lib) => {
    setEditingId(lib.id);
    setFormName(lib.name || '');
    setFormCode(lib.code || '');
    setCodeManuallyEdited(true);
    setFormDescription(lib.description || '');
    setFormActive(lib.is_active !== false);
  };

  const handleSubmitLibrary = async (e) => {
    e.preventDefault();
    if (!formName.trim() || !formCode.trim()) {
      onToast?.('Please enter both Library Name and Library Code.', 'danger');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingId ? apiUrl(`/api/libraries/${editingId}`) : apiUrl('/api/libraries');
      const method = editingId ? 'PUT' : 'POST';
      const payload = {
        name: formName.trim(),
        description: formDescription.trim(),
        is_active: formActive
      };
      if (!editingId) {
        payload.code = formCode.trim().toUpperCase();
      }
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok) {
        onToast?.(data.error || 'Failed to save library.', 'danger');
        return;
      }

      onToast?.(data.message || 'Library saved successfully.', 'success');
      if (data.library?.id) {
        setSelectedLibraryId(data.library.id);
      }
      resetForm();
      await fetchLibrariesAndColleges();
    } catch (err) {
      onToast?.(`Error saving library: ${err.message}`, 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLibrary = async (lib) => {
    if (!window.confirm(`Delete library "${lib.name}" (${lib.code})?`)) return;
    try {
      const res = await fetch(apiUrl(`/api/libraries/${lib.id}`), {
        method: 'DELETE',
        headers: authHeaders()
      });
      const data = await res.json();
      if (!res.ok) {
        onToast?.(data.error || 'Failed to delete library.', 'danger');
        return;
      }
      onToast?.(data.message || 'Library deleted.', 'info');
      if (selectedLibraryId === lib.id) {
        setSelectedLibraryId('');
      }
      if (editingId === lib.id) {
        resetForm();
      }
      await fetchLibrariesAndColleges();
    } catch (err) {
      onToast?.(`Error deleting library: ${err.message}`, 'danger');
    }
  };

  const toggleCollegeMapping = (college) => {
    const colId = Number(college.id);
    const owner = collegeOwnerMap.get(colId);
    if (owner && owner.libraryId !== selectedLibraryId) {
      onToast?.(`"${college.code || college.name}" is already linked to "${owner.libraryName}".`, 'danger');
      return;
    }

    setMappedColleges(prev => {
      const exists = prev.some(c => Number(c.id) === colId);
      if (exists) {
        return prev.filter(c => Number(c.id) !== colId);
      }
      return [...prev, { id: colId, code: String(college.code || college.id).trim() }];
    });
  };

  const handleSaveMapping = async () => {
    if (!selectedLibrary) return;
    setIsSaving(true);
    try {
      const payloadColleges = mappedColleges.map(c => ({
        id: Number(c.id),
        code: String(c.code || c.id).trim()
      }));
      const res = await fetch(apiUrl(`/api/libraries/${selectedLibrary.id}`), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          mapped_colleges: payloadColleges
        })
      });
      const data = await res.json();
      if (!res.ok) {
        onToast?.(data.error || 'Failed to save mapping.', 'danger');
        return;
      }
      onToast?.(`College mapping saved for "${selectedLibrary.name}".`, 'success');
      await fetchLibrariesAndColleges();
    } catch (err) {
      onToast?.(`Error saving mapping: ${err.message}`, 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const openMappingForLibrary = (libId) => {
    setSelectedLibraryId(libId);
    setActiveTab('mapping');
  };

  const filteredColleges = colleges.filter(c => {
    const q = collegeSearch.trim().toLowerCase();
    if (!q) return true;
    return (c.name || '').toLowerCase().includes(q) || (c.code || '').toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* Page Header & Tabs */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b"
        style={{ borderColor: 'var(--border)' }}
      >
        <div>
          <h1
            className="text-2xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Library Creation &amp; Mapping
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Create libraries and map each to its colleges from SDMS
          </p>
        </div>

        {/* Two Sub-Tabs */}
        <div
          className="inline-flex p-1 rounded-xl border self-start sm:self-auto"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('creation')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'creation' ? 'shadow-xs' : 'hover:opacity-80'
            }`}
            style={
              activeTab === 'creation'
                ? { backgroundColor: 'var(--primary)', color: '#ffffff' }
                : { color: 'var(--text-secondary)' }
            }
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Library Creation</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mapping')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'mapping' ? 'shadow-xs' : 'hover:opacity-80'
            }`}
            style={
              activeTab === 'mapping'
                ? { backgroundColor: 'var(--primary)', color: '#ffffff' }
                : { color: 'var(--text-secondary)' }
            }
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Library Mapping</span>
          </button>
        </div>
      </div>

      {/* TAB 1: LIBRARY CREATION */}
      {activeTab === 'creation' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Creation Form */}
          <form
            onSubmit={handleSubmitLibrary}
            className="lg:col-span-5 rounded-2xl border p-5 space-y-4 shadow-2xs"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center gap-2">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white"
                  style={{ backgroundColor: 'var(--primary)' }}
                >
                  {editingId ? <Edit3 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </div>
                <div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    {editingId ? 'Edit Library' : 'Create New Library'}
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Register a library, then map colleges in the second tab
                  </p>
                </div>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium px-2.5 py-1 rounded-lg border cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {/* Library Name */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Library Name *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Engineering Library"
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              />
            </div>

            {/* Library Code */}
            <div className="space-y-1">
              <label className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                <span>Library Code *</span>
                {editingId && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium normal-case opacity-75">
                    <Lock className="w-3 h-3" />
                    Locked
                  </span>
                )}
              </label>
              <input
                type="text"
                required
                value={formCode}
                disabled={Boolean(editingId)}
                readOnly={Boolean(editingId)}
                onChange={(e) => {
                  if (editingId) return;
                  setCodeManuallyEdited(true);
                  setFormCode(e.target.value.toUpperCase());
                }}
                placeholder="e.g. ENGG"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono uppercase focus:outline-none ${
                  editingId ? 'opacity-65 cursor-not-allowed' : ''
                }`}
                style={{
                  backgroundColor: editingId ? 'var(--background)' : 'var(--surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)'
                }}
              />
            </div>

            {/* Status */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Status
              </label>
              <button
                type="button"
                onClick={() => setFormActive(!formActive)}
                className="w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between cursor-pointer"
                style={{
                  backgroundColor: 'var(--background)',
                  borderColor: 'var(--border)',
                  color: formActive ? 'var(--success)' : 'var(--text-muted)'
                }}
              >
                <span>{formActive ? 'Active Library' : 'Inactive'}</span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: formActive ? 'var(--success)' : 'var(--text-muted)' }}
                />
              </button>
            </div>

            {/* Description */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Description
              </label>
              <textarea
                rows={3}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Optional notes about this library..."
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              />
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2.5 px-4 rounded-xl text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer hover:opacity-90 disabled:opacity-50 shadow-xs"
              style={{ backgroundColor: 'var(--primary)' }}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : editingId ? 'Update Library' : 'Create Library'}</span>
            </button>
          </form>

          {/* Created Libraries List */}
          <div
            className="lg:col-span-7 rounded-2xl border overflow-hidden shadow-2xs"
            style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Configured Libraries ({libraries.length})
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Manage libraries and open Mapping to assign SDMS colleges
                </p>
              </div>
              <button
                type="button"
                onClick={fetchLibrariesAndColleges}
                className="p-2 rounded-lg border cursor-pointer hover:opacity-80"
                style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                title="Refresh libraries"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {libraries.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Building2 className="w-8 h-8 mx-auto opacity-40" style={{ color: 'var(--text-muted)' }} />
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  No libraries created yet
                </p>
                <p className="text-[11px] max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
                  Create your first library on the left, then map it to SDMS colleges in the <strong>Library Mapping</strong> tab.
                </p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {libraries.map((lib) => (
                  <div
                    key={lib.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
                          {lib.name}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border"
                          style={{
                            backgroundColor: 'var(--background)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {lib.code}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{
                            backgroundColor: lib.is_active !== false ? 'var(--primary-light)' : 'var(--background)',
                            color: lib.is_active !== false ? 'var(--primary)' : 'var(--text-muted)'
                          }}
                        >
                          {lib.is_active !== false ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      {lib.description && (
                        <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                          {lib.description}
                        </p>
                      )}

                      <div className="flex items-center gap-3 text-[11px] flex-wrap" style={{ color: 'var(--text-secondary)' }}>
                        <span className="inline-flex items-center gap-1">
                          <School className="w-3 h-3" /> {(lib.mapped_colleges || []).length} colleges mapped
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openMappingForLibrary(lib.id)}
                        className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer hover:opacity-80"
                        style={{
                          borderColor: 'var(--primary)',
                          color: 'var(--primary)',
                          backgroundColor: 'var(--primary-light)'
                        }}
                      >
                        <span>Mapping</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEdit(lib)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                        title="Edit Library"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLibrary(lib)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--border)', color: 'var(--danger)' }}
                        title="Delete Library"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIBRARY MAPPING (LEFT: DROPDOWN + CHECKBOXES | RIGHT: SAVED MAPPINGS) */}
      {activeTab === 'mapping' && (
        <div>
          {libraries.length === 0 ? (
            <div
              className="rounded-2xl border p-10 text-center space-y-3"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <Building2 className="w-8 h-8 mx-auto opacity-40" style={{ color: 'var(--text-muted)' }} />
              <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                No Libraries Available to Map
              </h2>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
                First create a library in the <strong>Library Creation</strong> tab, then return here to map SDMS colleges.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('creation')}
                className="px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--primary)' }}
              >
                Go to Library Creation
              </button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* LEFT SIDE: Library Dropdown + SDMS Colleges Checkboxes + Save */}
              <div
                className="lg:col-span-5 rounded-2xl border p-5 space-y-4 shadow-2xs"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div className="pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Map Colleges to Library
                  </h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Each college can only be linked to one library
                  </p>
                </div>

                {/* Library Dropdown */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                    Select Library *
                  </label>
                  <select
                    value={selectedLibraryId}
                    onChange={(e) => setSelectedLibraryId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {libraries.map((lib) => (
                      <option key={lib.id} value={lib.id}>
                        {lib.name} ({lib.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Colleges Checkboxes */}
                {selectedLibrary && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                        Available SDMS Colleges
                      </label>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}
                      >
                        {mappedColleges.length} Selected
                      </span>
                    </div>

                    {/* Search Colleges */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        value={collegeSearch}
                        onChange={(e) => setCollegeSearch(e.target.value)}
                        placeholder="Search colleges..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                      />
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                      {filteredColleges.length === 0 ? (
                        <div className="p-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          {colleges.length === 0
                            ? 'No colleges available from SDMS.'
                            : `No colleges found matching "${collegeSearch}".`}
                        </div>
                      ) : (
                        filteredColleges.map((col) => {
                          const colId = Number(col.id);
                          const isChecked = mappedColleges.some(m => Number(m.id) === colId);
                          const owner = collegeOwnerMap.get(colId);
                          const isLockedToOther = Boolean(owner && owner.libraryId !== selectedLibraryId);

                          return (
                            <label
                              key={col.id}
                              className={`px-3 py-2.5 flex items-center justify-between gap-2.5 select-none ${
                                isLockedToOther ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer hover:opacity-90'
                              }`}
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isLockedToOther}
                                  onChange={() => toggleCollegeMapping(col)}
                                  className="w-4 h-4 rounded cursor-pointer accent-amber-600 disabled:cursor-not-allowed shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                    {col.name}
                                  </div>
                                  {col.code && (
                                    <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                      Code: {col.code}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {isLockedToOther && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium shrink-0 border"
                                  style={{
                                    backgroundColor: 'var(--background)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-muted)'
                                  }}
                                  title={`Already linked to ${owner.libraryName}`}
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                  <span className="truncate max-w-[110px]">{owner.libraryName}</span>
                                </span>
                              )}
                            </label>
                          );
                        })
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleSaveMapping}
                      disabled={isSaving || !selectedLibrary}
                      className="w-full py-2.5 px-4 rounded-xl text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer hover:opacity-90 disabled:opacity-50 shadow-xs"
                      style={{ backgroundColor: 'var(--primary)' }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Save Mapping'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* RIGHT SIDE: Saved Library-College Mappings */}
              <div
                className="lg:col-span-7 rounded-2xl border overflow-hidden shadow-2xs"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div
                  className="px-5 py-3.5 border-b flex items-center justify-between"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2">
                    <School className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                    <div>
                      <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        Saved Library &amp; College Mappings
                      </h2>
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Click any library to edit its mapped colleges on the left
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={fetchLibrariesAndColleges}
                    className="p-2 rounded-lg border cursor-pointer hover:opacity-80"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                    title="Refresh mappings"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                  {libraries.map((lib) => {
                    const isSelected = lib.id === selectedLibraryId;
                    const savedCols = Array.isArray(lib.mapped_colleges) ? lib.mapped_colleges : [];
                    return (
                      <div
                        key={lib.id}
                        onClick={() => setSelectedLibraryId(lib.id)}
                        className="p-4 space-y-2.5 cursor-pointer transition-colors"
                        style={{
                          borderColor: 'var(--border)',
                          backgroundColor: isSelected ? 'var(--primary-light)' : 'transparent'
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>
                              {lib.name}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border"
                              style={{
                                backgroundColor: 'var(--surface)',
                                borderColor: 'var(--border)',
                                color: 'var(--text-secondary)'
                              }}
                            >
                              {lib.code}
                            </span>
                          </div>
                          <span
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{
                              backgroundColor: 'var(--surface)',
                              color: 'var(--primary)'
                            }}
                          >
                            {savedCols.length} {savedCols.length === 1 ? 'College' : 'Colleges'}
                          </span>
                        </div>

                        {savedCols.length === 0 ? (
                          <p className="text-xs italic" style={{ color: 'var(--text-muted)' }}>
                            No colleges mapped yet. Select colleges on the left and click Save Mapping.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {savedCols.map((col) => {
                              const matched = colleges.find(c => Number(c.id) === Number(col.id));
                              return (
                                <span
                                  key={col.id}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold font-mono"
                                  style={{
                                    backgroundColor: 'var(--surface)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--text-primary)'
                                  }}
                                  title={matched?.name || col.code}
                                >
                                  <School className="w-3 h-3 shrink-0" style={{ color: 'var(--primary)' }} />
                                  <span>{col.code || matched?.code || col.id}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

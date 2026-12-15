import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  GitBranch,
  Users,
  ShieldCheck,
  Search,
  Check,
  X,
  ArrowRight,
  Lock,
  Save,
  MapPin,
  GraduationCap,
  RefreshCw
} from 'lucide-react';

export default function LibraryCreationMappingView({ authToken, onToast }) {
  const [activeTab, setActiveTab] = useState('creation'); // 'creation' | 'mapping'
  const [libraries, setLibraries] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Library Creation / Edit Form State
  const [editingId, setEditingId] = useState(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [formPrograms, setFormPrograms] = useState([]);
  const [customProgramInput, setCustomProgramInput] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formActive, setFormActive] = useState(true);

  // Library Mapping Tab State
  const [selectedLibraryId, setSelectedLibraryId] = useState('');
  const [scopedData, setScopedData] = useState({
    available_branches: [],
    scoped_students: [],
    assigned_programs: []
  });
  const [isLoadingScoped, setIsLoadingScoped] = useState(false);
  const [mappedBranches, setMappedBranches] = useState([]);
  const [customBranchInput, setCustomBranchInput] = useState('');
  const [mappedStaff, setMappedStaff] = useState([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [hrmsEmployees, setHrmsEmployees] = useState([]);
  const [isSearchingStaff, setIsSearchingStaff] = useState(false);

  const authHeaders = useCallback(() => ({
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
  }), [authToken]);

  const fetchLibrariesAndPrograms = useCallback(async () => {
    setIsLoading(true);
    try {
      const [libRes, progRes] = await Promise.all([
        fetch('/api/libraries', { headers: authHeaders() }),
        fetch('/api/libraries/programs', { headers: authHeaders() })
      ]);
      const libData = await libRes.json();
      const progData = await progRes.json();

      const libs = Array.isArray(libData?.libraries) ? libData.libraries : [];
      setLibraries(libs);
      setPrograms(Array.isArray(progData?.programs) ? progData.programs : []);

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
    fetchLibrariesAndPrograms();
  }, [fetchLibrariesAndPrograms]);

  const selectedLibrary = libraries.find(l => l.id === selectedLibraryId) || null;

  // Load strictly scoped data when selected library changes in Mapping tab
  const fetchScopedData = useCallback(async (libId) => {
    if (!libId) return;
    setIsLoadingScoped(true);
    try {
      const res = await fetch(`/api/libraries/${libId}/scoped-data`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok) {
        setScopedData({
          available_branches: Array.isArray(data.available_branches) ? data.available_branches : [],
          scoped_students: Array.isArray(data.scoped_students) ? data.scoped_students : [],
          assigned_programs: Array.isArray(data.assigned_programs) ? data.assigned_programs : []
        });
      }
    } catch {
      setScopedData({ available_branches: [], scoped_students: [], assigned_programs: [] });
    } finally {
      setIsLoadingScoped(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (selectedLibrary) {
      setMappedBranches(Array.isArray(selectedLibrary.mapped_branches) ? selectedLibrary.mapped_branches : []);
      setMappedStaff(Array.isArray(selectedLibrary.mapped_staff) ? selectedLibrary.mapped_staff : []);
      fetchScopedData(selectedLibrary.id);
    } else {
      setMappedBranches([]);
      setMappedStaff([]);
    }
  }, [selectedLibrary, fetchScopedData]);

  // Search HRMS employees for Staff Mapping
  useEffect(() => {
    if (activeTab !== 'mapping') return;
    const timer = setTimeout(async () => {
      setIsSearchingStaff(true);
      try {
        const res = await fetch(`/api/hrms/employees?search=${encodeURIComponent(staffSearch)}&limit=20`, {
          headers: authHeaders()
        });
        const data = await res.json();
        setHrmsEmployees(Array.isArray(data?.employees) ? data.employees : []);
      } catch {
        setHrmsEmployees([]);
      } finally {
        setIsSearchingStaff(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [activeTab, staffSearch, authHeaders]);

  const handleNameChange = (val) => {
    setFormName(val);
    if (!codeManuallyEdited && !editingId) {
      const suggested = val
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 14);
      setFormCode(suggested ? `LIB-${suggested}` : '');
    }
  };

  const toggleProgramSelection = (progName) => {
    setFormPrograms(prev =>
      prev.includes(progName) ? prev.filter(p => p !== progName) : [...prev, progName]
    );
  };

  const handleAddCustomProgram = () => {
    const clean = customProgramInput.trim();
    if (!clean) return;
    if (!formPrograms.some(p => p.toLowerCase() === clean.toLowerCase())) {
      setFormPrograms(prev => [...prev, clean]);
    }
    if (!programs.some(p => p.name.toLowerCase() === clean.toLowerCase())) {
      setPrograms(prev => [...prev, { name: clean, code: clean.toUpperCase(), branches: [], source: 'Custom' }]);
    }
    setCustomProgramInput('');
  };

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormCode('');
    setCodeManuallyEdited(false);
    setFormPrograms([]);
    setCustomProgramInput('');
    setFormLocation('');
    setFormDescription('');
    setFormActive(true);
  };

  const handleStartEdit = (lib) => {
    setEditingId(lib.id);
    setFormName(lib.name || '');
    setFormCode(lib.code || '');
    setCodeManuallyEdited(true);
    setFormPrograms(Array.isArray(lib.assigned_programs) ? lib.assigned_programs : []);
    setFormLocation(lib.location || '');
    setFormDescription(lib.description || '');
    setFormActive(lib.is_active !== false);
  };

  const handleSubmitLibrary = async (e) => {
    e.preventDefault();
    if (!formName.trim() || !formCode.trim()) {
      onToast?.('Please enter both Library Name and Library Code.', 'danger');
      return;
    }
    if (formPrograms.length === 0) {
      onToast?.('Assign at least one course/program (e.g., B.Tech or Pharmacy) to this library.', 'danger');
      return;
    }

    setIsSaving(true);
    try {
      const url = editingId ? `/api/libraries/${editingId}` : '/api/libraries';
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({
          name: formName.trim(),
          code: formCode.trim().toUpperCase(),
          assigned_programs: formPrograms,
          location: formLocation.trim(),
          description: formDescription.trim(),
          is_active: formActive
        })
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
      await fetchLibrariesAndPrograms();
    } catch (err) {
      onToast?.(`Error saving library: ${err.message}`, 'danger');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLibrary = async (lib) => {
    if (!window.confirm(`Delete library "${lib.name}" (${lib.code})?`)) return;
    try {
      const res = await fetch(`/api/libraries/${lib.id}`, {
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
      await fetchLibrariesAndPrograms();
    } catch (err) {
      onToast?.(`Error deleting library: ${err.message}`, 'danger');
    }
  };

  const toggleBranchMapping = (branchName) => {
    setMappedBranches(prev =>
      prev.includes(branchName) ? prev.filter(b => b !== branchName) : [...prev, branchName]
    );
  };

  const handleAddCustomBranch = () => {
    const clean = customBranchInput.trim();
    if (!clean) return;
    if (!scopedData.available_branches.includes(clean)) {
      setScopedData(prev => ({
        ...prev,
        available_branches: [...prev.available_branches, clean]
      }));
    }
    if (!mappedBranches.includes(clean)) {
      setMappedBranches(prev => [...prev, clean]);
    }
    setCustomBranchInput('');
  };

  const toggleStaffMapping = (emp) => {
    const empNo = String(emp.emp_no || '').trim();
    if (!empNo) return;
    setMappedStaff(prev => {
      const exists = prev.some(s => s.emp_no === empNo);
      if (exists) {
        return prev.filter(s => s.emp_no !== empNo);
      }
      return [
        ...prev,
        {
          emp_no: empNo,
          full_name: emp.employee_name || emp.full_name || 'Staff',
          department: emp.department || 'General',
          role: emp.role || 'Librarian'
        }
      ];
    });
  };

  const handleSaveMapping = async () => {
    if (!selectedLibrary) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/libraries/${selectedLibrary.id}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          mapped_branches: mappedBranches,
          mapped_staff: mappedStaff
        })
      });
      const data = await res.json();
      if (!res.ok) {
        onToast?.(data.error || 'Failed to save mapping.', 'danger');
        return;
      }
      onToast?.(`Mapping saved for "${selectedLibrary.name}".`, 'success');
      await fetchLibrariesAndPrograms();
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
            Create program-isolated libraries (e.g., B.Tech Only, Pharmacy Only) and map branches &amp; staff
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
                    Assign a strict course/program scope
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
                placeholder="e.g. B.Tech Central Library or Pharmacy Library"
                className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              />
            </div>

            {/* Library Code */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Library Code *
              </label>
              <input
                type="text"
                required
                value={formCode}
                onChange={(e) => {
                  setCodeManuallyEdited(true);
                  setFormCode(e.target.value.toUpperCase());
                }}
                placeholder="e.g. LIB-BTECH"
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono uppercase focus:outline-none"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              />
            </div>

            {/* Assigned Course / Program Scope */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                  Assigned Program Scope *
                </label>
                <span className="text-[10px] font-medium flex items-center gap-1" style={{ color: 'var(--primary)' }}>
                  <Lock className="w-3 h-3" /> Strict Isolation
                </span>
              </div>
              <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                Select which program(s) this library can see (e.g., assign <strong>B.Tech</strong> so it sees only B.Tech, or <strong>Pharmacy</strong> so it sees only Pharmacy).
              </p>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {programs.map((prog) => {
                  const selected = formPrograms.includes(prog.name);
                  return (
                    <button
                      key={prog.name}
                      type="button"
                      onClick={() => toggleProgramSelection(prog.name)}
                      className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                      style={
                        selected
                          ? { backgroundColor: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary)' }
                          : { backgroundColor: 'var(--background)', color: 'var(--text-secondary)', borderColor: 'var(--border)' }
                      }
                    >
                      {selected && <Check className="w-3 h-3" />}
                      <span>{prog.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Add custom program if not listed */}
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={customProgramInput}
                  onChange={(e) => setCustomProgramInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomProgram();
                    }
                  }}
                  placeholder="Or add custom program (e.g. B.Tech, Pharmacy)"
                  className="flex-1 px-3 py-1.5 rounded-lg border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
                />
                <button
                  type="button"
                  onClick={handleAddCustomProgram}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer hover:opacity-80"
                  style={{ borderColor: 'var(--primary)', color: 'var(--primary)', backgroundColor: 'var(--primary-light)' }}
                >
                  Add
                </button>
              </div>
            </div>

            {/* Location & Description */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                  Location / Block
                </label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="e.g. Engineering Block"
                  className="w-full px-3 py-2 rounded-xl border text-xs focus:outline-none"
                  style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                />
              </div>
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
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Description
              </label>
              <textarea
                rows={2}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Optional notes about collection scope or access..."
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
                  Each library is strictly isolated to its assigned program(s)
                </p>
              </div>
              <button
                type="button"
                onClick={fetchLibrariesAndPrograms}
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
                  Create your first library on the left — for example, assign one to <strong>B.Tech</strong> and another to <strong>Pharmacy</strong>.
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

                      {/* Strict Program Scope Badges */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-medium flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                          <Lock className="w-3 h-3" /> Sees Only:
                        </span>
                        {(lib.assigned_programs || []).map((prog) => (
                          <span
                            key={prog}
                            className="px-2 py-0.5 rounded-md text-[11px] font-semibold"
                            style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}
                          >
                            {prog}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] flex-wrap" style={{ color: 'var(--text-secondary)' }}>
                        {lib.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {lib.location}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="w-3 h-3" /> {(lib.mapped_branches || []).length} branches mapped
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" /> {(lib.mapped_staff || []).length} staff mapped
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

      {/* TAB 2: LIBRARY MAPPING */}
      {activeTab === 'mapping' && (
        <div className="space-y-4">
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
                First create a library in the <strong>Library Creation</strong> tab (e.g., B.Tech Library or Pharmacy Library), then return here to map branches and staff.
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
            <>
              {/* Library Selector Bar */}
              <div
                className="rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold mr-1" style={{ color: 'var(--text-secondary)' }}>
                    Select Library:
                  </span>
                  {libraries.map((lib) => {
                    const active = lib.id === selectedLibraryId;
                    return (
                      <button
                        key={lib.id}
                        type="button"
                        onClick={() => setSelectedLibraryId(lib.id)}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary)' }
                            : { backgroundColor: 'var(--background)', color: 'var(--text-primary)', borderColor: 'var(--border)' }
                        }
                      >
                        <span>{lib.name}</span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[10px]"
                          style={
                            active
                              ? { backgroundColor: 'rgba(255,255,255,0.2)', color: '#ffffff' }
                              : { backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }
                          }
                        >
                          {(lib.assigned_programs || []).join(', ')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleSaveMapping}
                  disabled={isSaving || !selectedLibrary}
                  className="px-4 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-2 self-start md:self-auto cursor-pointer hover:opacity-90 disabled:opacity-50 shadow-xs"
                  style={{ backgroundColor: 'var(--primary)' }}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Mapping'}</span>
                </button>
              </div>

              {/* Strict Scope Isolation Banner */}
              {selectedLibrary && (
                <div
                  className="rounded-xl border px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
                  style={{ backgroundColor: 'var(--primary-light)', borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-2.5 text-xs">
                    <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} />
                    <span style={{ color: 'var(--text-primary)' }}>
                      <strong>{selectedLibrary.name}</strong> is strictly scoped to{' '}
                      <strong style={{ color: 'var(--primary)' }}>
                        {(selectedLibrary.assigned_programs || []).join(', ')}
                      </strong>{' '}
                      only. Other programs are excluded from this library view.
                    </span>
                  </div>
                  {isLoadingScoped && (
                    <span className="text-[11px] font-medium" style={{ color: 'var(--primary)' }}>
                      Syncing scoped data...
                    </span>
                  )}
                </div>
              )}

              {/* Mapping Panels: Branches (Scoped) & Staff */}
              {selectedLibrary && (
                <div className="grid lg:grid-cols-2 gap-5">
                  {/* Left: Scoped Branch / Department Mapping */}
                  <div
                    className="rounded-2xl border p-5 space-y-4"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex items-center gap-2">
                        <GitBranch className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                        <div>
                          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            Program Branches Mapping
                          </h3>
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            Showing only branches under {(selectedLibrary.assigned_programs || []).join(', ')}
                          </p>
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}
                      >
                        {mappedBranches.length} Selected
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {scopedData.available_branches.length === 0 ? (
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          No branches found for {(selectedLibrary.assigned_programs || []).join(', ')}. Add one below.
                        </p>
                      ) : (
                        scopedData.available_branches.map((branch) => {
                          const isMapped = mappedBranches.includes(branch);
                          return (
                            <button
                              key={branch}
                              type="button"
                              onClick={() => toggleBranchMapping(branch)}
                              className="px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                              style={
                                isMapped
                                  ? { backgroundColor: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary)' }
                                  : { backgroundColor: 'var(--background)', color: 'var(--text-secondary)', borderColor: 'var(--border)' }
                              }
                            >
                              {isMapped && <Check className="w-3 h-3" />}
                              <span>{branch}</span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Add branch under this program */}
                    <div className="flex gap-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                      <input
                        type="text"
                        value={customBranchInput}
                        onChange={(e) => setCustomBranchInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomBranch();
                          }
                        }}
                        placeholder={`Add branch under ${(selectedLibrary.assigned_programs || [])[0] || 'program'}...`}
                        className="flex-1 px-3 py-1.5 rounded-xl border text-xs focus:outline-none"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomBranch}
                        className="px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer hover:opacity-80"
                        style={{ borderColor: 'var(--primary)', color: 'var(--primary)', backgroundColor: 'var(--primary-light)' }}
                      >
                        Add Branch
                      </button>
                    </div>

                    {/* Scoped Students Preview */}
                    <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                          <GraduationCap className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} />
                          <span>Visible Students Preview ({(selectedLibrary.assigned_programs || []).join(', ')} Only)</span>
                        </span>
                        <span className="text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
                          {scopedData.scoped_students.length} shown
                        </span>
                      </div>
                      {scopedData.scoped_students.length === 0 ? (
                        <p className="text-[11px] py-2" style={{ color: 'var(--text-muted)' }}>
                          No matching SDMS student records found for this program scope.
                        </p>
                      ) : (
                        <div className="max-h-44 overflow-y-auto divide-y rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                          {scopedData.scoped_students.map((stu) => (
                            <div
                              key={stu.id}
                              className="px-3 py-2 flex items-center justify-between text-xs"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                  {stu.name}
                                </div>
                                <div className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                  {stu.pin_no} • {stu.branch_name}
                                </div>
                              </div>
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-semibold shrink-0"
                                style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}
                              >
                                {stu.course_name}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Staff / Librarian Mapping */}
                  <div
                    className="rounded-2xl border p-5 space-y-4"
                    style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4" style={{ color: 'var(--primary)' }} />
                        <div>
                          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            Assigned Library Staff
                          </h3>
                          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            Map HRMS staff/librarians to manage {selectedLibrary.name}
                          </p>
                        </div>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}
                      >
                        {mappedStaff.length} Assigned
                      </span>
                    </div>

                    {/* Currently Mapped Staff Chips */}
                    {mappedStaff.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {mappedStaff.map((st) => (
                          <span
                            key={st.emp_no}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--primary-light)',
                              borderColor: 'var(--border)',
                              color: 'var(--primary)'
                            }}
                          >
                            <span>{st.full_name}</span>
                            <span className="text-[10px] font-mono opacity-75">#{st.emp_no}</span>
                            <button
                              type="button"
                              onClick={() => toggleStaffMapping(st)}
                              className="hover:opacity-70 cursor-pointer"
                              title="Remove staff"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Search HRMS Staff */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        value={staffSearch}
                        onChange={(e) => setStaffSearch(e.target.value)}
                        placeholder="Search HRMS staff by name or employee ID..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none"
                        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                      />
                    </div>

                    <div className="max-h-64 overflow-y-auto divide-y rounded-xl border" style={{ borderColor: 'var(--border)' }}>
                      {isSearchingStaff ? (
                        <div className="p-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          Searching HRMS directory...
                        </div>
                      ) : hrmsEmployees.length === 0 ? (
                        <div className="p-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          No HRMS staff found matching "{staffSearch}".
                        </div>
                      ) : (
                        hrmsEmployees.map((emp) => {
                          const isAssigned = mappedStaff.some(s => s.emp_no === String(emp.emp_no).trim());
                          return (
                            <div
                              key={emp.emp_no}
                              className="px-3 py-2.5 flex items-center justify-between gap-2"
                              style={{ borderColor: 'var(--border)' }}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                                  {emp.employee_name || emp.full_name}
                                </div>
                                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                  #{emp.emp_no} • {emp.department || 'General'} • {emp.role || 'Staff'}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleStaffMapping(emp)}
                                className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                                style={
                                  isAssigned
                                    ? { backgroundColor: 'var(--primary)', color: '#ffffff', borderColor: 'var(--primary)' }
                                    : { backgroundColor: 'var(--background)', color: 'var(--text-secondary)', borderColor: 'var(--border)' }
                                }
                              >
                                {isAssigned ? 'Mapped' : 'Map'}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

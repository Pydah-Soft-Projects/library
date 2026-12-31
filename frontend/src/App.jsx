import React, { useState, useEffect } from 'react';
import { BASE_PATH, withBasePath, stripBasePath, apiUrl } from './utils/basePath';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import LoginView from './components/LoginView';
import LandingView from './components/LandingView';
import JwtModal from './components/JwtModal';

// 6 Core Minimalist Page Views
import DashboardView from './components/DashboardView';
import OpacView from './components/OpacView';
import ProjectBooksView from './components/ProjectBooksView';
import ReferenceBooksView from './components/ReferenceBooksView';
import BookCreationView from './components/BookCreationView';
import AllBooksView from './components/AllBooksView';
import BookIssuesReturnsView from './components/BookIssuesReturnsView';
import StudentsDirectoryView from './components/StudentsDirectoryView';
import ReportsView from './components/ReportsView';
import StudentHistoryView from './components/StudentHistoryView';
import VendorManagementView from './components/VendorManagementView';
import UserManagementView from './components/UserManagementView';
import LibraryCreationMappingView from './components/LibraryCreationMappingView';
import SettingsView from './components/SettingsView';

// Modals & Footer
import { UpiModal, WaiveModal } from './components/UpiModal';
import Footer from './components/Footer';
import { X, ShieldAlert } from 'lucide-react';

const INITIAL_LOANS = [];
const INITIAL_FINES = [];
const INITIAL_STUDENTS = [];
const INITIAL_RESERVATIONS = [];

// Early URL cleanup: purge any hash and route unauthenticated users directly to /login (preserve incoming SSO token)
if (typeof window !== 'undefined') {
  try {
    const hasSsoToken = new URLSearchParams(window.location.search).has('token');
    const token = localStorage.getItem('lm_jwt_token');
    const cleanPathname = stripBasePath(window.location.pathname);
    if (!hasSsoToken) {
      if (!token) {
        if (cleanPathname !== '/login' || window.location.hash) {
          window.history.replaceState(null, '', withBasePath('/login'));
        }
      } else if (window.location.hash) {
        const cleanSegment = window.location.hash.replace(/^#\/?/, '').split('/')[0].toLowerCase().trim();
        const VALID = ['dashboard', 'book_creation', 'all_books', 'book_issues_returns', 'user_management', 'settings'];
        const target = cleanSegment && VALID.includes(cleanSegment) ? `/${cleanSegment}` : '/dashboard';
        window.history.replaceState(null, '', withBasePath(target));
      }
    }
  } catch {}
}

export default function App() {
  // Enforce Clean Standard Theme and purge any legacy mock data from LocalStorage
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.removeItem('lm_theme');

    try {
      ['lm_students', 'lm_loans', 'lm_fines', 'lm_reservations'].forEach(key => {
        const raw = localStorage.getItem(key);
        if (raw && (raw.includes('Priya') || raw.includes('Rahul') || raw.includes('STU-2023-CS042') || raw.includes('STU-2024-ME019') || raw.includes('Ananya') || raw.includes('Karthik'))) {
          localStorage.removeItem(key);
        }
      });
      const rawBooks = localStorage.getItem('lm_books');
      if (rawBooks && (rawBooks.includes('Grewal') || rawBooks.includes('Silberschatz') || rawBooks.includes('Korth') || rawBooks.includes('Robbins') || rawBooks.includes('Proakis') || rawBooks.includes('Higher Engineering'))) {
        localStorage.removeItem('lm_books');
      }
    } catch {}
  }, []);

  const [authToken, setAuthToken] = useState(() => localStorage.getItem('lm_jwt_token') || null);
  const [authMethod, setAuthMethod] = useState(() => localStorage.getItem('lm_auth_method') || null);
  const [isSsoLoading, setIsSsoLoading] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).has('token');
    } catch {
      return false;
    }
  });
  const [unauthView, setUnauthView] = useState(() => (stripBasePath(window.location.pathname) === '/login' ? 'login' : 'landing'));
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_jwt_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isJwtModalOpen, setIsJwtModalOpen] = useState(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [roles, setRoles] = useState([]);
  const [currentRole, setCurrentRole] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_jwt_user');
      if (saved) {
        const u = JSON.parse(saved);
        return u.role || 'Superadmin';
      }
    } catch {}
    return 'Superadmin';
  });

  const VALID_TABS = ['dashboard', 'opac', 'book_creation', 'all_books', 'project_books', 'book_issues_returns', 'student_issues_returns', 'staff_issues_returns', 'reference_books', 'students', 'reports', 'vendor_management', 'user_management', 'library_management', 'settings'];

  const getCleanPath = (pathname) => {
    const stripped = stripBasePath(pathname);
    const segment = (stripped || '').replace(/^\/+/, '').split('/')[0].toLowerCase().trim();
    return VALID_TABS.includes(segment) ? segment : null;
  };

  const getInitialTab = () => {
    try {
      // Clear any legacy hash from previous sessions
      if (window.location.hash) {
        const hashSegment = window.location.hash.replace(/^#\/?/, '').split('/')[0].toLowerCase().trim();
        if (VALID_TABS.includes(hashSegment)) {
          window.history.replaceState(null, '', withBasePath(`/${hashSegment}`));
          return hashSegment;
        }
      }

      // Check current pathname (e.g. /dashboard or /user_management)
      const pathSegment = getCleanPath(window.location.pathname);
      if (pathSegment) return pathSegment;

      const savedTab = localStorage.getItem('lm_current_tab');
      if (savedTab && VALID_TABS.includes(savedTab)) {
        return savedTab;
      }
    } catch {}
    return 'dashboard';
  };

  const [currentTab, setCurrentTab] = useState(getInitialTab);
  const [hrmsUsersCount, setHrmsUsersCount] = useState(1);
  const [libraries, setLibraries] = useState([]);

  useEffect(() => {
    fetch(apiUrl('/api/libraries'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.libraries)) {
          setLibraries(data.libraries);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch(apiUrl('/api/roles/assignments'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.users)) {
          setHrmsUsersCount(data.users.length);
        } else if (data && data.assignments) {
          setHrmsUsersCount(Object.keys(data.assignments).length);
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Synchronize URL pathname without '#' and handle unauthenticated navigation (landing / login)
  useEffect(() => {
    if (isSsoLoading) return;
    if (!authToken) {
      const targetPath = withBasePath(unauthView === 'login' ? '/login' : '/');
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.replaceState(null, '', targetPath);
      }
    } else if (currentTab) {
      const targetPath = withBasePath(`/${currentTab}`);
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.replaceState(null, '', targetPath);
      }
      try {
        localStorage.setItem('lm_current_tab', currentTab);
      } catch {}
    }
  }, [authToken, currentTab, unauthView, isSsoLoading]);

  // Control Universal Portal Switcher visibility & session (only visible for CRM SSO sessions on authenticated routes)
  useEffect(() => {
    let cancelled = false;
    const syncSwitcher = () => {
      if (cancelled) return;
      const path = stripBasePath(window.location.pathname || '').toLowerCase();
      const isPublicOrAuthRoute = path === '/' || path === '/login' || path === '/sso-login';
      const isSsoSession = authMethod === 'sso' || localStorage.getItem('lm_auth_method') === 'sso';
      const el = document.querySelector('pydah-portal-switcher');

      if (!authToken || !isSsoSession || isPublicOrAuthRoute) {
        if (el) el.style.display = 'none';
        if (window.PydahPortalSwitcher?.setSession) {
          window.PydahPortalSwitcher.setSession({ token: null, user: null, currentPortal: 'library-management' });
        }
        return;
      }

      if (el) el.style.display = '';
      if (window.PydahPortalSwitcher?.setSession) {
        window.PydahPortalSwitcher.setSession({
          token: authToken,
          user: currentUser,
          currentPortal: 'library-management'
        });
      }
    };

    syncSwitcher();
    const timer = setTimeout(syncSwitcher, 400);
    if (typeof customElements !== 'undefined' && customElements.whenDefined) {
      customElements.whenDefined('pydah-portal-switcher').then(syncSwitcher).catch(() => {});
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authToken, authMethod, currentUser, currentTab, unauthView]);

  // Listen to browser Back and Forward navigation without hash
  useEffect(() => {
    const handlePopState = () => {
      if (!authToken) {
        if (stripBasePath(window.location.pathname) === '/login') {
          setUnauthView('login');
        } else {
          setUnauthView('landing');
        }
        return;
      }
      const matched = getCleanPath(window.location.pathname);
      if (matched && matched !== currentTab) {
        setCurrentTab(matched);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authToken, currentTab, unauthView]);

  const [currentStudentId, setCurrentStudentId] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_jwt_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (u.patron_id) return u.patron_id;
      }
    } catch {}
    return '';
  });

  // Books state loaded live from MongoDB Atlas backend
  const [books, setBooks] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_books');
      if (saved) {
        const list = JSON.parse(saved);
        if (Array.isArray(list)) {
          return list.map(b => ({
            ...b,
            accession: String(b.accession || '').replace(/[\s\-_]/g, ''),
            barcode: String(b.barcode || '').replace(/[\s\-_]/g, ''),
            copies_detail: Array.isArray(b.copies_detail)
              ? b.copies_detail.map(cp => ({
                  ...cp,
                  serial_no: String(cp.serial_no || '').replace(/[\s\-_]/g, ''),
                  accession: String(cp.accession || '').replace(/[\s\-_]/g, ''),
                  barcode: String(cp.barcode || '').replace(/[\s\-_]/g, '')
                }))
              : b.copies_detail
          }));
        }
      }
    } catch {}
    return [];
  });

  const [loans, setLoans] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_loans');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const seen = new Set();
          return parsed.filter(l => {
            const key = String(l.id || l._id || `${l.accession}-${l.patronId}-${l.issueDateFormatted || l.issue_date}`);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
      }
      return [];
    } catch {
      return [];
    }
  });

  const [fines, setFines] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_fines');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [students, setStudents] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_students');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [reservations, setReservations] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_reservations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Fetch all dynamic roles from MongoDB Atlas backend
  useEffect(() => {
    fetch(apiUrl('/api/roles'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.roles)) {
          setRoles(data.roles);
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Fetch all registered patrons/users live from MongoDB Atlas backend
  useEffect(() => {
    fetch(apiUrl('/api/users'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.users)) {
          setStudents(data.users);
          try { localStorage.setItem('lm_students', JSON.stringify(data.users)); } catch {}
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Sync books live from MongoDB Atlas backend without any keyword filtering
  useEffect(() => {
    const isSuper = (currentUser?.role || '').toLowerCase() === 'superadmin';
    const libParam = !isSuper && currentUser?.library_id ? `?library_id=${encodeURIComponent(currentUser.library_id)}` : '';
    fetch(apiUrl(`/api/books${libParam}`))
      .then(res => res.json())
      .then(data => {
        if (data && data.books && Array.isArray(data.books)) {
          const loadedBooks = data.books.map(b => {
            const copyCount = b.total !== undefined ? b.total : (b.total_copies || 1);
            const catCode = (b.category_code || (b.category || 'GEN').slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'GEN';
            const cleanAcc = String(b.accession || b.accession_no || `AC${b.id}`).trim();
            const cleanBar = String(b.barcode || `BC${b.id}`).trim();

            // Ensure copies_detail has valid serial numbers and copies count
            let copiesDetail = [];
            if (Array.isArray(b.copies_detail) && b.copies_detail.length > 0) {
              copiesDetail = b.copies_detail.map((cp, idx) => ({
                ...cp,
                copy_number: cp.copy_number || idx + 1,
                serial_no: String(cp.serial_no || `SN${catCode}${idx + 1}`).trim(),
                accession: String(cp.accession || `${cleanAcc.split('-')[0].trim()}${idx + 1}`).trim(),
                barcode: String(cp.barcode || `${cleanBar}${idx + 1}`).trim(),
                status: cp.status || 'Available'
              }));
            } else {
              copiesDetail = Array.from({ length: copyCount }, (_, idx) => ({
                copy_number: idx + 1,
                serial_no: `SN${catCode}${idx + 1}`,
                accession: `${cleanAcc.split('-')[0].trim()}${idx + 1}`,
                barcode: `${cleanBar}${idx + 1}`,
                status: idx < (b.available !== undefined ? b.available : copyCount) ? 'Available' : 'Issued'
              }));
            }

            return {
              id: b.id || b._id,
              _id: b.id || b._id,
              title: b.title,
              author: b.author,
              isbn: b.isbn,
              category: b.category,
              category_code: catCode,
              accession: cleanAcc,
              barcode: cleanBar,
              shelf: b.shelf || b.shelf_location || 'Central Stack',
              total: copyCount,
              available: b.available !== undefined ? b.available : (b.available_copies !== undefined ? b.available_copies : copyCount),
              publisher: b.publisher,
              edition: b.edition,
              library_id: b.library_id || null,
              library_name: b.library_name || '',
              library_code: b.library_code || '',
              copies_detail: copiesDetail
            };
          });

          setBooks(loadedBooks);
          setTimeout(() => {
            try { localStorage.setItem('lm_books', JSON.stringify(loadedBooks)); } catch {}
          }, 0);
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  useEffect(() => {
    try { localStorage.setItem('lm_loans', JSON.stringify(loans)); } catch {}
  }, [loans]);

  useEffect(() => {
    try { localStorage.setItem('lm_fines', JSON.stringify(fines)); } catch {}
  }, [fines]);

  useEffect(() => {
    try { localStorage.setItem('lm_students', JSON.stringify(students)); } catch {}
  }, [students]);

  useEffect(() => {
    try { localStorage.setItem('lm_reservations', JSON.stringify(reservations)); } catch {}
  }, [reservations]);

  // Sync active circulation loans live from MongoDB Atlas backend
  useEffect(() => {
    const isSuper = (currentUser?.role || '').toLowerCase() === 'superadmin';
    const libParam = !isSuper && currentUser?.library_id ? `?library_id=${encodeURIComponent(currentUser.library_id)}` : '';
    fetch(apiUrl(`/api/circulation/loans${libParam}`))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.loans)) {
          const seen = new Set();
          const deduped = data.loans.filter(l => {
            const key = String(l.id || l._id || `${l.accession}-${l.patronId}-${l.issueDateFormatted || l.issue_date}`);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          setLoans(deduped);
          try { localStorage.setItem('lm_loans', JSON.stringify(deduped)); } catch {}
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Sync fine ledgers live from MongoDB Atlas backend
  useEffect(() => {
    fetch(apiUrl('/api/fines'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.fines)) {
          setFines(data.fines);
          try { localStorage.setItem('lm_fines', JSON.stringify(data.fines)); } catch {}
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Sync hold reservations live from MongoDB Atlas backend
  useEffect(() => {
    fetch(apiUrl('/api/circulation/reservations'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.reservations)) {
          setReservations(data.reservations);
          try { localStorage.setItem('lm_reservations', JSON.stringify(data.reservations)); } catch {}
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  // Sync security audit trails live from MongoDB Atlas backend
  useEffect(() => {
    fetch(apiUrl('/api/audit-logs'))
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.logs) && data.logs.length > 0) {
          setAuditLogs(data.logs.map(l => ({
            id: l.id,
            time: l.timestamp ? new Date(l.timestamp).toLocaleTimeString('en-IN') : 'Recent',
            text: `${(l.action_key || 'SYSTEM').toUpperCase()}: ${l.target_resource || ''} ${l.payload ? JSON.stringify(l.payload) : ''}`
          })));
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);

  const [auditLogs, setAuditLogs] = useState([
    { id: 1, time: '12:00:00', text: 'SYSTEM ONLINE: Node.js Express REST API connected to MongoDB Atlas. Live patron catalog ready.' }
  ]);

  const [selectedFineForUpi, setSelectedFineForUpi] = useState(null);
  const [selectedFineForWaive, setSelectedFineForWaive] = useState(null);
  const [prefilledBookForIssue, setPrefilledBookForIssue] = useState(null);

  // Live System Settings (Collegiate Lending Guidelines from database)
  const [systemSettings, setSystemSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('lm_system_settings');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      default_loan_days: 30,
      daily_fine_rate: 5.0,
      max_books_quota: 4,
      max_renewals: 2
    };
  });

  useEffect(() => {
    fetch(apiUrl('/api/settings'), { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (data && data.settings) {
          setSystemSettings(data.settings);
          try {
            localStorage.setItem('lm_system_settings', JSON.stringify(data.settings));
          } catch {}
        }
      })
      .catch(() => {});
  }, [currentUser?.library_id, currentUser?.role]);
  const [toasts, setToasts] = useState([]);

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const addToast = (message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const addAuditLog = (text) => {
    const time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setAuditLogs(prev => [{ id: Date.now(), time, text }, ...prev]);
  };

  // JWT Login Success Handler
  const handleLoginSuccess = (token, user, method = 'direct') => {
    setAuthToken(token);
    setAuthMethod(method);
    setCurrentUser(user);
    localStorage.setItem('lm_jwt_token', token);
    localStorage.setItem('lm_jwt_user', JSON.stringify(user));
    localStorage.setItem('lm_auth_method', method);

    setCurrentRole(user.role || 'Superadmin');
    setCurrentTab(getInitialTab());

    if (user.patron_id) {
      setCurrentStudentId(user.patron_id);
      setStudents(prev => {
        const exists = prev.some(s => s.id === user.patron_id || s.rollNo === user.patron_id || s.email === user.email);
        if (!exists) {
          const newPatron = {
            id: user.patron_id,
            name: user.full_name,
            rollNo: user.patron_id,
            email: user.email,
            department: user.department || 'Computer Science & Engineering',
            year: '1st Year',
            status: user.status || 'Active',
            borrowedCount: 0,
            fineBalance: 0
          };
          const next = [...prev, newPatron];
          try { localStorage.setItem('lm_students', JSON.stringify(next)); } catch {}
          return next;
        }
        return prev;
      });
    }

    const nextTab = currentTab && VALID_TABS.includes(currentTab) ? currentTab : 'dashboard';
    setCurrentTab(nextTab);
    window.history.replaceState(null, '', withBasePath(`/${nextTab}`));

    addToast(`Welcome, ${user.full_name}! Signed in successfully. JWT verified.`, 'success');
    addAuditLog(`JWT AUTH: "${user.full_name}" (${user.patron_id || user.email}) authenticated. Role: ${user.role}.`);
  };

  // JWT Logout Handler
  const handleLogout = (showToast = true) => {
    const currentAuthMethod = authMethod || localStorage.getItem('lm_auth_method');
    setAuthToken(null);
    setAuthMethod(null);
    setCurrentUser(null);
    localStorage.removeItem('lm_jwt_token');
    localStorage.removeItem('lm_jwt_user');
    localStorage.removeItem('lm_auth_method');
    localStorage.removeItem('pydah_authorized_portals');

    const el = document.querySelector('pydah-portal-switcher');
    if (el) el.style.display = 'none';
    if (window.PydahPortalSwitcher?.setSession) {
      window.PydahPortalSwitcher.setSession({ token: null, user: null, currentPortal: 'library-management' });
    }

    addAuditLog(`JWT AUTH: Session terminated. JWT Bearer token cleared.`);

    if (showToast && currentAuthMethod === 'sso') {
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const crmUrl = import.meta.env.VITE_CRM_URL || (isLocal ? 'http://localhost:5173' : window.location.origin);
      window.location.href = crmUrl;
      return;
    }

    setUnauthView('login');
    window.history.replaceState(null, '', withBasePath('/login'));
    if (showToast) {
      addToast('Logged out of institutional session. JWT invalidated.', 'info');
    }
  };

  // Handle incoming CRM SSO ?token= on mount or verify existing JWT
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const ssoToken = urlParams.get('token');
    const encodedPortals = urlParams.get('pydah_portals');

    if (ssoToken) {
      // Clear any stale local session first before exchanging SSO token
      localStorage.removeItem('lm_jwt_token');
      localStorage.removeItem('lm_jwt_user');
      localStorage.removeItem('lm_auth_method');
      setAuthToken(null);
      setCurrentUser(null);

      if (encodedPortals) {
        try {
          const decodedPortals = JSON.parse(atob(encodedPortals));
          if (Array.isArray(decodedPortals)) {
            localStorage.setItem('pydah_authorized_portals', JSON.stringify(decodedPortals));
          }
        } catch {}
      }

      fetch(apiUrl('/api/auth/sso-login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encryptedToken: ssoToken })
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.token || !data.user) {
            throw new Error(data.error || 'CRM SSO authentication failed.');
          }
          handleLoginSuccess(data.token, data.user, 'sso');
        })
        .catch((err) => {
          addToast(err.message || 'CRM SSO login failed. Please sign in manually.', 'danger');
          setUnauthView('login');
          window.history.replaceState(null, '', withBasePath('/login'));
        })
        .finally(() => {
          setIsSsoLoading(false);
        });
      return;
    }

    const token = localStorage.getItem('lm_jwt_token');
    if (token) {
      fetch(apiUrl('/api/auth/verify'), {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (!data.valid) {
            handleLogout(false);
          } else {
            fetch(apiUrl('/api/auth/me'), {
              headers: { 'Authorization': `Bearer ${token}` }
            })
              .then(r => r.ok ? r.json() : null)
              .then(meData => {
                if (meData?.user) {
                  setCurrentUser(meData.user);
                  setCurrentRole(meData.user.role || 'Superadmin');
                  try { localStorage.setItem('lm_jwt_user', JSON.stringify(meData.user)); } catch {}
                }
              })
              .catch(() => {});
          }
        })
        .catch(() => {
          // Retain session if offline
        });
    }
  }, []);

  // Student specific data with reliable fallback to currentUser
  const currentStudent = (Array.isArray(students) && students.find(s => 
    s && (
      s.id === currentStudentId || 
      s.rollNo === currentStudentId ||
      (currentUser && (s.email === currentUser.email || s.name === currentUser.full_name))
    )
  )) || (currentUser ? {
    id: currentUser.patron_id || `EMP-${currentUser.id}`,
    name: currentUser.full_name,
    rollNo: currentUser.patron_id || `EMP-${currentUser.id}`,
    email: currentUser.email,
    department: currentUser.department || 'Library Administration',
    status: 'Active',
    borrowedCount: 0,
    fineBalance: 0
  } : (Array.isArray(students) && students[0]) || {
    id: 'GUEST',
    name: 'Guest Patron',
    rollNo: 'GUEST',
    email: 'guest@campo.co.in',
    department: 'General',
    status: 'Active',
    borrowedCount: 0,
    fineBalance: 0
  });

  const studentIdVal = currentStudent?.id || '';
  const studentRollVal = currentStudent?.rollNo || studentIdVal;

  const studentLoans = (Array.isArray(loans) && studentIdVal) 
    ? loans.filter(l => l && (l.patronId === studentIdVal || l.patronId === studentRollVal)) 
    : [];
  const studentFines = (Array.isArray(fines) && studentIdVal) 
    ? fines.filter(f => f && (f.patronId === studentIdVal || f.patronId === studentRollVal)) 
    : [];
  const studentHasOverdue = studentLoans.some(l => l && l.status === 'Overdue') || studentFines.some(f => f && f.status === 'Unpaid');
  const studentFineAmount = studentFines.filter(f => f && f.status === 'Unpaid').reduce((sum, f) => sum + Number(f.amount || 0), 0);

  // Overall counts for badges
  const activeLoansCount = Array.isArray(loans) ? loans.filter(l => l && l.status !== 'Returned').length : 0;
  const overdueFinesCount = Array.isArray(loans) ? loans.filter(l => l && l.status === 'Overdue').length : 0;
  const totalPendingFines = Array.isArray(fines) ? fines.filter(f => f && f.status === 'Unpaid').reduce((sum, f) => sum + Number(f.amount || 0), 0) : 0;

  // Compute effective permissions for currently authenticated user / persona
  const isSuperadmin = (currentRole || '').toLowerCase() === 'superadmin' || 
                       (currentUser?.role || '').toLowerCase() === 'superadmin';
  const hasCustomPerms = Boolean(currentUser?.custom_permissions);

  const matchedRole = roles.find(r => 
    (r.name || r.id || '').toLowerCase() === (currentRole || currentUser?.role || '').toLowerCase()
  );

  const effectivePermissions = isSuperadmin
    ? ['dashboard', 'opac', 'book_creation', 'all_books', 'book_categories', 'project_books', 'book_issues_returns', 'student_issues_returns', 'staff_issues_returns', 'reference_books', 'students', 'reports', 'student_history', 'vendor_management', 'user_management', 'library_management', 'settings']
    : hasCustomPerms
      ? (Array.isArray(currentUser?.permissions) ? [...currentUser.permissions] : [])
      : (() => {
          const base = Array.isArray(currentUser?.permissions) && currentUser.permissions.length > 0
            ? [...currentUser.permissions]
            : [...(matchedRole?.page_privileges || matchedRole?.permissions || ['dashboard', 'all_books'])];
          if (!base.includes('opac')) {
            base.push('opac');
          }
          if ((base.includes('book_creation') || base.includes('all_books')) && !base.includes('project_books')) {
            base.push('project_books');
          }
          if ((base.includes('book_issues_returns') || base.includes('all_books')) && !base.includes('reference_books')) {
            base.push('reference_books');
          }
          if ((base.includes('book_issues_returns') || base.includes('user_management')) && !base.includes('students')) {
            base.push('students');
          }
          if ((base.includes('dashboard') || base.includes('book_issues_returns')) && !base.includes('reports')) {
            base.push('reports');
          }
          if ((base.includes('dashboard') || base.includes('book_issues_returns') || base.includes('reports')) && !base.includes('student_history')) {
            base.push('student_history');
          }
          if ((base.includes('book_creation') || base.includes('all_books')) && !base.includes('vendor_management')) {
            base.push('vendor_management');
          }
          return base;
        })();

  const hasPagePrivilege = (pageId) => {
    if (isSuperadmin) return true;
    if (effectivePermissions.includes(pageId)) return true;
    if (!hasCustomPerms) {
      if (pageId === 'book_categories') return effectivePermissions.includes('book_creation');
      if (pageId === 'student_issues_returns' || pageId === 'staff_issues_returns') return effectivePermissions.includes('book_issues_returns');
    }
    return false;
  };

  // Automatically redirect user if currentTab is outside their permitted page privileges
  useEffect(() => {
    if (!isSuperadmin && effectivePermissions.length > 0) {
      const baseTab = currentTab === 'admin_dashboard' || currentTab === 'student_dashboard' ? 'dashboard'
        : currentTab === 'admin_books' || currentTab === 'admin_in_library' || currentTab === 'student_catalog' ? 'all_books'
        : currentTab === 'book_categories' ? 'book_creation'
        : currentTab === 'student_issues_returns' || currentTab === 'staff_issues_returns' || currentTab === 'admin_circulation' || currentTab === 'admin_checked_out' || currentTab === 'admin_fines' || currentTab === 'student_my_books' || currentTab === 'student_my_fines' ? 'book_issues_returns'
        : currentTab === 'admin_students' || currentTab === 'admin_permissions' || currentTab === 'admin_logs' || currentTab === 'student_profile' ? 'user_management'
        : currentTab;

      if (!effectivePermissions.includes(baseTab)) {
        setCurrentTab(effectivePermissions[0]);
      }
    }
  }, [currentTab, effectivePermissions, isSuperadmin]);

  // Issue Book (Circulation Desk) - Handles both object payload and individual parameters
  const handleIssueBook = async (barcodeOrPayload, patronIdParam, customDueDateStr = null, patronObj = null) => {
    // Multi-book issue support
    if (barcodeOrPayload && typeof barcodeOrPayload === 'object' && Array.isArray(barcodeOrPayload.books) && barcodeOrPayload.books.length > 0) {
      const booksList = barcodeOrPayload.books;
      const patronId = barcodeOrPayload.patronId || barcodeOrPayload.studentPin || barcodeOrPayload.rollNo;
      const patronType = barcodeOrPayload.patronType || 'student';
      const dueDateParam = barcodeOrPayload.manualDueDate || barcodeOrPayload.dueDate;
      const finalPatronName = barcodeOrPayload.patronName || `Patron #${patronId}`;
      const finalDept = barcodeOrPayload.department || 'General';

      try {
        const res = await fetch(apiUrl('/api/circulation/issue'), {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
          },
          body: JSON.stringify({ 
            barcodes: booksList.map(b => b.selectedCopy?.barcode || b.selectedCopy?.accession || b.barcode || b.accession),
            patron_id: patronId, 
            patron_type: patronType,
            patron_name: finalPatronName,
            department: finalDept,
            library_id: barcodeOrPayload.library_id || (!isSuperadmin ? currentUser?.library_id : null) || null,
            issue_date: barcodeOrPayload.issueDate || null,
            due_date: dueDateParam,
            loan_days: barcodeOrPayload.durationDays,
            collect_fine: barcodeOrPayload.collect_fine !== false
          })
        });
        const data = await res.json();
        if (!res.ok) {
          addToast(data.error || 'Failed to issue books.', 'danger');
          return null;
        }

        const newLoans = data.loans || (data.loan ? [data.loan] : []);
        setLoans(prev => {
          const newIds = new Set(newLoans.map(l => String(l.id || l._id)));
          const cleanPrev = prev.filter(l => !newIds.has(String(l.id || l._id)));
          return [...newLoans, ...cleanPrev];
        });

        // Decrement stock for each issued book
        setBooks(prev => {
          const issuedByBook = new Map();
          booksList.forEach(issuedBook => {
            const bookId = String(issuedBook.id || issuedBook._id || '');
            const copyNumber = String(issuedBook.selectedCopy?.accession || issuedBook.accession || '').toLowerCase();
            if (!bookId) return;
            const entry = issuedByBook.get(bookId) || { count: 0, copyNumbers: new Set() };
            entry.count += 1;
            entry.copyNumbers.add(copyNumber);
            issuedByBook.set(bookId, entry);
          });
          return prev.map(b => {
            const entry = issuedByBook.get(String(b.id || b._id || ''));
            if (!entry) return b;
            const copiesDetail = Array.isArray(b.copies_detail)
              ? b.copies_detail.map(copy =>
                  entry.copyNumbers.has(String(copy.accession || '').toLowerCase()) ||
                  entry.copyNumbers.has(String(copy.barcode || '').toLowerCase())
                    ? { ...copy, status: 'Borrowed' }
                    : copy
                )
              : b.copies_detail;
            return {
              ...b,
              available: Math.max(Number(b.available ?? b.total ?? 1) - entry.count, 0),
              ...(copiesDetail ? { copies_detail: copiesDetail } : {})
            };
          });
        });

        // Increment student borrowed count
        if (patronType === 'student') {
          setStudents(prev => prev.map(s => {
            if (s.id === patronId || s.rollNo === patronId || s.pin_no === patronId) {
              return { ...s, borrowedCount: (s.borrowedCount || 0) + booksList.length };
            }
            return s;
          }));
        }

        addToast(data.message || `Successfully issued ${booksList.length} books to ${finalPatronName}.`, 'success');
        return data;
      } catch (err) {
        addToast('Failed to issue books: ' + err.message, 'danger');
        return null;
      }
    }

    let barcode = barcodeOrPayload;
    let patronId = patronIdParam;
    let dueDateParam = customDueDateStr;
    let patron = patronObj;

    if (barcodeOrPayload && typeof barcodeOrPayload === 'object' && !Array.isArray(barcodeOrPayload)) {
      barcode = barcodeOrPayload.bookBarcode || barcodeOrPayload.barcode || barcodeOrPayload.accession;
      patronId = barcodeOrPayload.patronId || barcodeOrPayload.studentPin || barcodeOrPayload.rollNo;
      dueDateParam = barcodeOrPayload.manualDueDate || barcodeOrPayload.dueDate || barcodeOrPayload.customDueDateStr;
      if (barcodeOrPayload.patronName) {
        patron = {
          id: patronId,
          name: barcodeOrPayload.patronName,
          pin_no: patronId,
          rollNo: patronId,
          department: barcodeOrPayload.department || 'General'
        };
      }
    }

    const cleanId = String(patronId || '').trim().toLowerCase();
    if (!patron) {
      patron = students.find(s => 
        (s.id && String(s.id).toLowerCase() === cleanId) || 
        (s.rollNo && String(s.rollNo).toLowerCase() === cleanId) ||
        (s.pin_no && String(s.pin_no).toLowerCase() === cleanId) ||
        (s.name && String(s.name).toLowerCase() === cleanId) ||
        (s.email && String(s.email).toLowerCase() === cleanId)
      );
    }

    if (patron && patron.status === 'Frozen') {
      addToast(`Cannot issue: Patron account for ${patron.name} (${patron.rollNo || patron.id}) is FROZEN. Resolve overdue penalties first.`, 'danger');
      return;
    }

    const cleanBarcode = String(barcode || '').trim().toLowerCase();
    const targetBook = books.find(b => 
      (b.barcode && String(b.barcode).toLowerCase() === cleanBarcode) || 
      (b.accession && String(b.accession).toLowerCase() === cleanBarcode) ||
      (b.id && String(b.id) === String(barcode)) ||
      (b._id && String(b._id) === String(barcode)) ||
      (b.title && String(b.title).toLowerCase() === cleanBarcode)
    );

    const getBookAvail = (b) => {
      if (!b) return 0;
      if (b.available !== undefined && b.available !== null && !isNaN(Number(b.available))) return Number(b.available);
      if (Array.isArray(b.copies_detail) && b.copies_detail.length > 0) {
        return b.copies_detail.filter(c => !c.status || c.status.toLowerCase() === 'available').length;
      }
      return Number(b.total || b.copies || 1);
    };

    const bookAvail = getBookAvail(targetBook);
    if (!targetBook || bookAvail <= 0) {
      addToast(`Cannot issue: Zero available copies in stock for "${targetBook?.title || barcode}"`, 'danger');
      return;
    }

    const finalPatronId = patron?.pin_no || patron?.rollNo || patron?.id || patronId || 'STUDENT';
    const finalPatronName = patron?.name || `Patron #${finalPatronId}`;
    const finalDept = patron?.department || 'General';

    let backendLoan = null;
    try {
      const res = await fetch(apiUrl('/api/circulation/issue'), {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ 
          barcode: targetBook.barcode || targetBook.accession || barcode, 
          patron_id: finalPatronId, 
          patron_type: barcodeOrPayload?.patronType || 'student',
          patron_name: finalPatronName,
          department: finalDept,
          due_date: dueDateParam 
        })
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data.error || 'Failed to issue book.', 'danger');
        return;
      }
      if (data.loan) {
        backendLoan = data.loan;
      }
    } catch {
      // Local sync fallback
    }

    // Decrement available copies
    setBooks(prev => prev.map(b => {
      if (b.id === targetBook.id || b.barcode === targetBook.barcode || b.accession === targetBook.accession) {
        const curAvail = getBookAvail(b);
        return { ...b, available: Math.max(curAvail - 1, 0) };
      }
      return b;
    }));

    // Increment student borrowed count
    if (patron) {
      setStudents(prev => prev.map(s => {
        if (s.id === patron.id || s.rollNo === patron.rollNo || s.pin_no === patron.pin_no) {
          return { ...s, borrowedCount: (s.borrowedCount || 0) + 1 };
        }
        return s;
      }));
    }

    let dueDateStr = dueDateParam;
    if (!dueDateStr) {
      const due = new Date();
      due.setDate(due.getDate() + (systemSettings?.default_loan_days || 30));
      dueDateStr = due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    // Build the resolved loan - strictly ONE object, no duplicate!
    const resolvedLoan = backendLoan ? {
      ...backendLoan,
      id: backendLoan.id || backendLoan._id || `loan-${Date.now()}`,
      bookTitle: backendLoan.bookTitle || targetBook.title,
      bookBarcode: backendLoan.bookBarcode || targetBook.barcode || targetBook.accession,
      accession: backendLoan.accession || targetBook.accession,
      patronName: backendLoan.patronName || finalPatronName,
      patronId: backendLoan.patronId || finalPatronId,
      department: backendLoan.department || finalDept,
      issueDateFormatted: backendLoan.issueDateFormatted || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      dueDateFormatted: backendLoan.dueDateFormatted || dueDateStr,
      status: backendLoan.status || 'Borrowed',
      renewalsCount: backendLoan.renewalsCount || 0
    } : {
      id: `loan-${Date.now()}`,
      bookTitle: targetBook.title,
      bookBarcode: targetBook.barcode || targetBook.accession,
      accession: targetBook.accession,
      patronName: finalPatronName,
      patronId: finalPatronId,
      department: finalDept,
      issueDateFormatted: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      dueDateFormatted: dueDateStr,
      status: 'Borrowed',
      renewalsCount: 0
    };

    // Single atomic update with strict deduplication
    setLoans(prev => {
      const filtered = prev.filter(l => {
        if (resolvedLoan.id && String(l.id) === String(resolvedLoan.id)) return false;
        if (resolvedLoan._id && String(l._id || l.id) === String(resolvedLoan._id)) return false;
        if (resolvedLoan.accession && l.accession === resolvedLoan.accession && l.status !== 'Returned') {
          return false;
        }
        return true;
      });
      const updated = [resolvedLoan, ...filtered];
      try { localStorage.setItem('lm_loans', JSON.stringify(updated)); } catch {}
      return updated;
    });

    addToast(`Book "${targetBook.title}" issued to ${finalPatronName}! Due Date: ${dueDateStr}`, 'success');
    addAuditLog(`ISSUE: "${targetBook.title}" [${targetBook.accession}] issued to ${finalPatronName} (${finalPatronId}). Due Date: ${dueDateStr}`);
  };

  // Return Book (Circulation Desk) - Matches by Loan ID or Barcode
  const handleReturnBook = async (barcodeOrId, customReturnDate = null) => {
    const cleanParam = String(barcodeOrId || '').trim().toLowerCase();
    const targetLoan = loans.find(l => 
      l.status !== 'Returned' && (
        (l.id && String(l.id).toLowerCase() === cleanParam) ||
        (l._id && String(l._id).toLowerCase() === cleanParam) ||
        (l.bookBarcode && String(l.bookBarcode).toLowerCase() === cleanParam) ||
        (l.accession && String(l.accession).toLowerCase() === cleanParam)
      )
    );

    if (!targetLoan) {
      addToast(`No active loan found for record [${barcodeOrId}]`, 'danger');
      return;
    }

    const targetBook = books.find(b => 
      (b.barcode && b.barcode === targetLoan.bookBarcode) || 
      (b.accession && b.accession === targetLoan.accession) ||
      (b.title && b.title === targetLoan.bookTitle)
    );

    const barcodeForApi = targetLoan.bookBarcode || targetLoan.accession || targetBook?.barcode || targetBook?.accession || barcodeOrId;

    let apiReturnDate = null;
    try {
      const res = await fetch(apiUrl('/api/circulation/return'), {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({
          barcode: barcodeForApi,
          borrow_id: targetLoan._id || targetLoan.id,
          ...(customReturnDate ? { return_date: customReturnDate } : {})
        })
      });
      const data = await res.json();
      if (data.fine) {
        setFines(prev => [data.fine, ...prev]);
      }
      if (data.loan?.returnDate) {
        apiReturnDate = data.loan.returnDate;
      }
    } catch {
      // Local sync fallback
    }

    if (targetBook) {
      setBooks(prev => prev.map(b => {
        if (b.id === targetBook.id || b.barcode === targetBook.barcode || b.accession === targetBook.accession) {
          const curAvail = Number(b.available !== undefined ? b.available : 0);
          const maxTotal = Number(b.total || b.copies || curAvail + 1);
          return { ...b, available: Math.min(curAvail + 1, maxTotal) };
        }
        return b;
      }));
    }

    // Decrement student borrowedCount
    setStudents(prev => prev.map(s => {
      if (s.id === targetLoan.patronId || s.rollNo === targetLoan.patronId || s.pin_no === targetLoan.patronId) {
        return { ...s, borrowedCount: Math.max((s.borrowedCount || 1) - 1, 0) };
      }
      return s;
    }));

    const now = apiReturnDate
      ? new Date(apiReturnDate)
      : (customReturnDate ? new Date(customReturnDate) : new Date());
    const retDateFormatted = now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

    setLoans(prev => {
      const updated = prev.map(l => {
        const isMatch = (l.id && targetLoan.id && String(l.id) === String(targetLoan.id)) ||
                        (l._id && targetLoan._id && String(l._id) === String(targetLoan._id)) ||
                        (l.id && targetLoan._id && String(l.id) === String(targetLoan._id)) ||
                        (l._id && targetLoan.id && String(l._id) === String(targetLoan.id)) ||
                        (l.accession && l.accession === targetLoan.accession && l.status !== 'Returned');
        if (isMatch) {
          return { 
            ...l, 
            status: 'Returned',
            return_date: now.toISOString(),
            returnDate: now.toISOString(),
            returnDateFormatted: retDateFormatted
          };
        }
        return l;
      });
      try { localStorage.setItem('lm_loans', JSON.stringify(updated)); } catch {}
      return updated;
    });

    addToast(`Book "${targetLoan.bookTitle}" returned to stock. Reshelve at: ${targetBook?.shelf || 'Central Stack'}`, 'success');
    addAuditLog(`RETURN: "${targetLoan.bookTitle}" returned by ${targetLoan.patronName} on ${retDateFormatted}. Copy restored to shelf.`);
  };

  const handleManualReturnBook = async manualReturn => {
    const response = await fetch(apiUrl('/api/circulation/manual-return'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        barcode: manualReturn.barcode,
        accession: manualReturn.accession,
        patron_id: manualReturn.patronId,
        patron_type: manualReturn.patronType,
        patron_name: manualReturn.patronName,
        department: manualReturn.department,
        issue_date: manualReturn.issueDate,
        due_date: manualReturn.dueDate
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Manual return failed.');
    if (!data.loan || !data.book) throw new Error('Manual return response was incomplete.');

    setLoans(prev => {
      const updated = [data.loan, ...prev.filter(loan => String(loan.id || loan._id) !== String(data.loan.id))];
      try { localStorage.setItem('lm_loans', JSON.stringify(updated)); } catch {}
      return updated;
    });
    setBooks(prev => prev.map(book => {
      const isSameBook = String(book.id || book._id) === String(data.book.id) ||
        book.accession === data.book.accession ||
        book.barcode === data.book.barcode;
      return isSameBook
        ? {
            ...book,
            available: data.book.available,
            total: data.book.total,
            copies_detail: data.book.copies_detail || book.copies_detail
          }
        : book;
    }));
    addToast(`"${data.loan.bookTitle}" recorded as returned by ${data.loan.patronName}.`, 'success');
    return data.loan;
  };

  // Real Loan Renewal (+15 Days Extension)
  const handleRenewLoan = (loan) => {
    const currentRenewals = loan.renewalsCount || 0;
    if (currentRenewals >= 2) {
      addToast(`Renewal quota reached (Max 2 renewals allowed for "${loan.bookTitle}"). Please return book to desk.`, 'danger');
      return;
    }

    const patron = students.find(s => s.id === loan.patronId || s.rollNo === loan.patronId);
    if (patron && patron.status === 'Frozen') {
      addToast('Cannot renew: Patron account has an active hold or overdue penalty.', 'danger');
      return;
    }

    const currentDue = new Date(loan.dueDateFormatted || Date.now());
    const validCurrentDue = isNaN(currentDue.getTime()) ? new Date() : currentDue;
    validCurrentDue.setDate(validCurrentDue.getDate() + 15);
    const newDueDateStr = validCurrentDue.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

    try {
      fetch(apiUrl('/api/circulation/renew'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ loan_id: loan.id, barcode: loan.bookBarcode || loan.accession })
      }).catch(() => {});
    } catch {}

    setLoans(prev => prev.map(l => {
      if (l.id === loan.id) {
        return {
          ...l,
          dueDateFormatted: newDueDateStr,
          status: 'Borrowed',
          renewalsCount: currentRenewals + 1
        };
      }
      return l;
    }));

    addToast(`Renewal approved (+15 Days) for "${loan.bookTitle}"! New Due Date: ${newDueDateStr}`, 'success');
    addAuditLog(`RENEWAL: Extended loan on "${loan.bookTitle}" for ${loan.patronName}. New Due: ${newDueDateStr} (Renewal #${currentRenewals + 1}).`);
  };

  // Book Reservation & Hold Management (Persisted in MongoDB)
  const handleReserveBook = async (book) => {
    const existing = reservations.find(r => (r.bookId === book.id || r.bookId === book._id) && r.studentId === currentStudent.id);
    if (existing) {
      addToast(`You already have an active hold on "${book.title}".`, 'info');
      return;
    }

    try {
      const res = await fetch(apiUrl('/api/circulation/reserve'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({
          book_id: book.id || book._id,
          book_title: book.title,
          book_accession: book.accession,
          student_id: currentStudent.id,
          student_name: currentStudent.name,
          shelf_location: book.shelf || 'Central Stack'
        })
      });
      const data = await res.json();
      if (res.ok && data.reservation) {
        setReservations(prev => [data.reservation, ...prev]);
        addToast(data.message || `Hold confirmed for "${book.title}"!`, 'success');
      } else {
        addToast(data.error || 'Failed to place reservation.', 'danger');
      }
    } catch {
      // Local fallback
    }
  };

  const handleCancelReservation = (reservationId) => {
    const target = reservations.find(r => r.id === reservationId);
    setReservations(prev => prev.filter(r => r.id !== reservationId));
    try {
      fetch(apiUrl(`/api/circulation/reservations/${reservationId}`), {
        method: 'DELETE',
        headers: { ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}) }
      }).catch(() => {});
    } catch {}
    addToast(`Hold reservation on "${target?.bookTitle || 'Book'}" has been released.`, 'info');
    addAuditLog(`HOLD RELEASED: Cancelled hold for ${target?.studentName} on "${target?.bookTitle}".`);
  };

  // Student Account Freeze Toggle (Admin)
  const handleToggleFreeze = (student) => {
    const nextStatus = student.status === 'Active' ? 'Frozen' : 'Active';
    setStudents(prev => prev.map(s => {
      if (s.id === student.id || s.rollNo === student.rollNo) {
        return { ...s, status: nextStatus };
      }
      return s;
    }));

    // Persist status change to MongoDB Atlas backend
    try {
      fetch(apiUrl(`/api/users/${student.id}`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ status: nextStatus })
      }).catch(() => {});
    } catch {}

    addToast(
      nextStatus === 'Frozen'
        ? `Account for ${student.name} (${student.rollNo || student.id}) is now FROZEN. Borrowing privileges suspended.`
        : `Account for ${student.name} (${student.rollNo || student.id}) is ACTIVE. Privileges restored.`,
      nextStatus === 'Frozen' ? 'danger' : 'success'
    );
    addAuditLog(`PATRON GOVERNANCE: ${student.name} (${student.rollNo || student.id}) account status set to ${nextStatus}.`);
  };

  // Register New Student Patron (Admin)
  const handleAddStudent = async (newStudent) => {
    setStudents(prev => [newStudent, ...prev]);
    addToast(`Student patron ${newStudent.name} (${newStudent.rollNo}) registered successfully! Default password is 'student123'.`, 'success');
    addAuditLog(`PATRON ONBOARDING: Registered ${newStudent.name} [${newStudent.rollNo}], Dept: ${newStudent.department}.`);

    // Sync to backend auth database so they can immediately log in
    try {
      await fetch(apiUrl('/api/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: newStudent.name,
          email: newStudent.email || '',
          password: 'student123',
          department: newStudent.department,
          phone: newStudent.phone,
          patron_id: newStudent.rollNo
        })
      });
    } catch {
      // offline fallback
    }
  };

  // Update Student Profile (Patron Self-Service)
  const handleUpdateProfile = (updatedStudent) => {
    setStudents(prev => prev.map(s => {
      if (s.id === updatedStudent.id || s.rollNo === updatedStudent.rollNo) {
        return { ...s, ...updatedStudent };
      }
      return s;
    }));
    setCurrentUser(prev => ({ ...prev, ...updatedStudent }));
    addAuditLog(`PATRON PROFILE: Updated contact details/avatar for ${updatedStudent.name} (${updatedStudent.id || updatedStudent.rollNo}).`);
  };

  // Add Book (Create Book) via MongoDB REST API
  const handleAddBook = async (newBook) => {
    const bookPayload = {
      ...newBook,
      library_id: newBook.library_id || (!isSuperadmin ? currentUser?.library_id : null) || null
    };
    try {
      const res = await fetch(apiUrl('/api/books'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify(bookPayload)
      });
      const data = await res.json();
      if (data.book) {
        setBooks(prev => [data.book, ...prev]);
        addToast(`Book "${data.book.title}" created successfully!`, 'success');
      } else {
        setBooks(prev => [newBook, ...prev]);
        addToast(`Book "${newBook.title}" created!`, 'success');
      }
    } catch {
      setBooks(prev => [newBook, ...prev]);
      addToast(`Book "${newBook.title}" created!`, 'success');
    }
    addAuditLog(`CREATE BOOK: "${newBook.title}" [${newBook.accession}].`);
  };

  // Bulk Add Books (Excel Upload) via MongoDB REST API (chunked to avoid payload/timeout limits)
  const handleBulkAddBooks = async (booksArray, libraryIdOverride = null) => {
    const effectiveLibId = libraryIdOverride || (!isSuperadmin ? currentUser?.library_id : null) || null;
    const CHUNK_SIZE = 500;
    const allSavedBooks = [];
    const allErrors = [];

    try {
      for (let i = 0; i < booksArray.length; i += CHUNK_SIZE) {
        const chunk = booksArray.slice(i, i + CHUNK_SIZE);
        const res = await fetch(apiUrl('/api/books/bulk'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
          },
          body: JSON.stringify({ books: chunk, library_id: effectiveLibId })
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Bulk upload failed (HTTP ${res.status})`);
        }
        if (Array.isArray(data.books)) {
          allSavedBooks.push(...data.books);
        }
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          allErrors.push(...data.errors);
        }
      }

      setBooks(prev => {
        const importedIds = new Set(allSavedBooks.map(b => String(b.id || b._id || '')));
        const remaining = prev.filter(b => !importedIds.has(String(b.id || b._id || '')));
        return [...allSavedBooks, ...remaining];
      });
      await refreshBooksAndLoans().catch(() => {});
      addToast(`Successfully imported ${allSavedBooks.length} books!`, 'success');
      if (allErrors.length > 0) {
        addToast(`${allErrors.length} rows had issues: ${allErrors[0]?.error || 'Check server logs'}`, 'danger');
      }
      addAuditLog(`EXCEL BULK IMPORT: Uploaded ${allSavedBooks.length} books from spreadsheet.`);
      return { success: true, count: allSavedBooks.length };
    } catch (err) {
      console.error('Bulk upload error:', err);
      addToast(`Bulk upload failed: ${err.message}`, 'danger');
      return { success: false, count: allSavedBooks.length, error: err.message };
    }
  };

  const refreshBooksAndLoans = async () => {
    try {
      const libParam = !isSuperadmin && currentUser?.library_id ? `?library_id=${encodeURIComponent(currentUser.library_id)}` : '';
      const [booksResponse, loansResponse] = await Promise.all([
        fetch(apiUrl(`/api/books${libParam}`)),
        fetch(apiUrl(`/api/circulation/loans${libParam}`))
      ]);
      if (!booksResponse.ok || !loansResponse.ok) {
        throw new Error('Could not reload the latest books and circulation data.');
      }

      const [booksData, loansData] = await Promise.all([
        booksResponse.json(),
        loansResponse.json()
      ]);
      if (Array.isArray(booksData.books)) {
        const freshBooks = booksData.books.map(book => ({
          ...book,
          id: book.id || book._id,
          _id: book._id || book.id
        }));
        setBooks(freshBooks);
      }
      if (Array.isArray(loansData.loans)) {
        const seen = new Set();
        const freshLoans = loansData.loans.filter(loan => {
          const key = String(loan.id || loan._id || `${loan.accession}-${loan.patronId}-${loan.issue_date}`);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setLoans(freshLoans);
      }
    } catch (error) {
      console.error('Failed to refresh catalog data during pagination:', error);
      addToast(error.message || 'Failed to reload the latest catalog data.', 'danger');
    }
  };

  // Bulk Import Circulations (Issues & Returns Spreadsheet) via REST API
  const handleBulkImportCirculations = async (circulationsArray) => {
    try {
      const res = await fetch(apiUrl('/api/circulation/bulk'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ circulations: circulationsArray })
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.loans)) {
        setLoans(prev => [...data.loans, ...prev]);
        addToast(`Successfully imported ${data.loans.length} circulation records!`, 'success');
        addAuditLog(`BULK CIRCULATION IMPORT: Uploaded ${data.loans.length} loan records.`);
        return { success: true, count: data.loans.length };
      } else {
        throw new Error(data.error || 'Bulk circulation import failed');
      }
    } catch (err) {
      console.error('Bulk circulation import failed:', err);
      throw err;
    }
  };

  // Update Book via MongoDB REST API
  const handleUpdateBook = async (updatedBook) => {
    const bookId = updatedBook.id || updatedBook._id;
    try {
      await fetch(apiUrl(`/api/books/${bookId}`), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify(updatedBook)
      });
    } catch {}
    setBooks(prev => prev.map(b => (b.id === bookId || b._id === bookId) ? updatedBook : b));
    addToast(`Book "${updatedBook.title}" updated.`, 'success');
    addAuditLog(`UPDATE BOOK: "${updatedBook.title}".`);
  };

  // Delete Book via MongoDB REST API
  const handleDeleteBook = async (bookId) => {
    const target = books.find(b => b.id === bookId || b._id === bookId);
    try {
      await fetch(apiUrl(`/api/books/${bookId}`), {
        method: 'DELETE',
        headers: { ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {}) }
      });
    } catch {}
    setBooks(prev => prev.filter(b => b.id !== bookId && b._id !== bookId));
    addToast(`Book "${target?.title || 'Book'}" deleted from active catalog.`, 'info');
    addAuditLog(`DELETE BOOK: "${target?.title}" [${target?.accession}].`);
  };

  // Settle Fine via Cash
  const handleCollectCash = (fine) => {
    // Settle fine dynamically in MongoDB Atlas
    try {
      fetch(apiUrl(`/api/fines/${fine.id}/collect`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ payment_method: 'Cash' })
      }).catch(() => {});
    } catch {}

    setFines(prev => prev.map(f => {
      if (f.id === fine.id) {
        return { ...f, status: 'Paid', method: 'Cash (Desk Receipt)', paid_at: new Date().toISOString() };
      }
      return f;
    }));

    // Unfreeze student
    setStudents(prev => prev.map(s => {
      if (s.id === fine.patronId || s.rollNo === fine.patronId) {
        return { ...s, fineBalance: 0, status: 'Active' };
      }
      return s;
    }));

    // Update loan status if overdue
    setLoans(prev => prev.map(l => {
      if (l.patronId === fine.patronId && l.status === 'Overdue') {
        return { ...l, status: 'Borrowed' };
      }
      return l;
    }));

    addToast(`Cash payment of ₹${Number(fine.amount).toFixed(2)} received from ${fine.patronName}. Account unheld!`, 'success');
    addAuditLog(`FINE SETTLEMENT: ₹${Number(fine.amount).toFixed(2)} collected via CASH for ${fine.patronName}. Account unheld.`);
  };

  // Settle Fine via UPI
  const handleConfirmUpi = (fine) => {
    // Settle fine dynamically in MongoDB Atlas
    try {
      fetch(apiUrl(`/api/fines/${fine.id}/collect`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ payment_method: 'UPI Online (GPay/PhonePe)' })
      }).catch(() => {});
    } catch {}

    setFines(prev => prev.map(f => {
      if (f.id === fine.id) {
        return { ...f, status: 'Paid', method: 'UPI Online (GPay/PhonePe)', paid_at: new Date().toISOString() };
      }
      return f;
    }));

    setStudents(prev => prev.map(s => {
      if (s.id === fine.patronId || s.rollNo === fine.patronId) {
        return { ...s, fineBalance: 0, status: 'Active' };
      }
      return s;
    }));

    setLoans(prev => prev.map(l => {
      if (l.patronId === fine.patronId && l.status === 'Overdue') {
        return { ...l, status: 'Borrowed' };
      }
      return l;
    }));

    addToast(`UPI Payment of ₹${Number(fine.amount).toFixed(2)} confirmed! Instant digital receipt generated. Account unheld!`, 'success');
    addAuditLog(`UPI SETTLEMENT: ₹${Number(fine.amount).toFixed(2)} paid via UPI for ${fine.patronName}. Verified online.`);
  };

  // Waive Fine
  const handleConfirmWaive = (fine, reason) => {
    // Waive fine dynamically in MongoDB Atlas
    try {
      fetch(apiUrl(`/api/fines/${fine.id}/waive`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { 'Authorization': `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify({ waiver_reason: reason })
      }).catch(() => {});
    } catch {}

    setFines(prev => prev.map(f => {
      if (f.id === fine.id) {
        return { ...f, status: 'Waived', waiver_reason: reason, paid_at: new Date().toISOString() };
      }
      return f;
    }));

    setStudents(prev => prev.map(s => {
      if (s.id === fine.patronId || s.rollNo === fine.patronId) {
        return { ...s, fineBalance: 0, status: 'Active' };
      }
      return s;
    }));

    setLoans(prev => prev.map(l => {
      if (l.patronId === fine.patronId && l.status === 'Overdue') {
        return { ...l, status: 'Borrowed' };
      }
      return l;
    }));

    addToast(`Fine of ₹${Number(fine.amount).toFixed(2)} officially waived. Reason: "${reason}". Account restored!`, 'info');
    addAuditLog(`FINE WAIVER: ₹${Number(fine.amount).toFixed(2)} waived for ${fine.patronName}. Reason: ${reason}.`);
  };

  // SSO Token Exchange Loading Screen
  if (isSsoLoading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 font-sans"
        style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}
      >
        <div
          className="border rounded-2xl shadow-sm p-8 max-w-sm w-full text-center space-y-3"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-amber-600 border-t-transparent animate-spin" />
          <h2 className="text-base font-bold">Signing in via Pydah CRM</h2>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Verifying your institutional single sign-on session...
          </p>
        </div>
      </div>
    );
  }

  // Unauthenticated Patron / Staff: Render Landing Page or JWT Login Screen
  if (!authToken) {
    return (
      <div>
        {unauthView === 'login' ? (
          <LoginView
            onLoginSuccess={handleLoginSuccess}
            onToast={addToast}
            onBack={() => {
              setUnauthView('landing');
              window.history.pushState(null, '', withBasePath('/'));
            }}
          />
        ) : (
          <LandingView
            onNavigateToLogin={() => {
              setUnauthView('login');
              window.history.pushState(null, '', withBasePath('/login'));
            }}
          />
        )}
        {/* Floating System Notifications */}
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-auto">
          {toasts.map(t => (
            <div
              key={t.id}
              onClick={() => removeToast(t.id)}
              className={`pointer-events-auto p-3.5 rounded-2xl border text-xs font-semibold shadow-md bg-white flex items-center justify-between gap-3 animate-in slide-in-from-right duration-200 cursor-pointer ${
                t.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : t.type === 'danger'
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <span className="text-sm shrink-0">{t.type === 'success' ? '✅' : t.type === 'danger' ? '⚠️' : 'ℹ️'}</span>
                <span className="leading-snug break-words">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeToast(t.id);
                }}
                className="p-1 rounded-lg hover:bg-black/10 text-current opacity-60 hover:opacity-100 transition-opacity shrink-0"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex font-sans transition-colors duration-200" style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}>
      {/* Minimal Collapsible Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentRole={currentRole}
        setCurrentRole={setCurrentRole}
        roles={roles}
        currentUser={currentUser}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        booksCount={books.length}
        activeLoansCount={activeLoansCount}
        overdueFinesCount={overdueFinesCount}
        onLogout={() => handleLogout(true)}
        onToast={addToast}
      />

      {/* Main Workspace Area */}
      <div 
        className={`flex-1 flex flex-col min-h-screen transition-all duration-200 ease-in-out ${
          isSidebarCollapsed ? 'pl-20' : 'pl-64'
        }`}
        style={{ backgroundColor: 'var(--background)', color: 'var(--text-primary)' }}
      >
        {/* Dynamic Main Views - Flat, Minimalist & Full-Width */}
        <main className="flex-1 p-6 sm:p-8 w-full">
          {/* 1. Dashboard */}
          {hasPagePrivilege('dashboard') && (currentTab === 'dashboard' || currentTab === 'admin_dashboard' || currentTab === 'student_dashboard') && (
            <DashboardView
              books={books}
              loans={loans}
              fines={fines}
              students={students}
              auditLogs={auditLogs}
              hrmsUsersCount={hrmsUsersCount}
              onNavigate={setCurrentTab}
              onOpenReturns={() => setCurrentTab('admin_fines')}
              onOpenUpiModal={(fine) => setSelectedFineForUpi(fine)}
              onOpenWaiveModal={(fine) => setSelectedFineForWaive(fine)}
            />
          )}

          {/* 2. Create Book / Book Category */}
          {((currentTab === 'book_creation' && hasPagePrivilege('book_creation')) || (currentTab === 'book_categories' && hasPagePrivilege('book_categories'))) && (
            <BookCreationView
              books={books}
              currentUser={currentUser}
              libraries={libraries}
              initialTab={currentTab === 'book_categories' ? 'categories' : 'catalog'}
              onAddBook={handleAddBook}
              onUpdateBook={handleUpdateBook}
              onDeleteBook={handleDeleteBook}
              onBulkAddBooks={handleBulkAddBooks}
              onNavigate={setCurrentTab}
              onToast={addToast}
            />
          )}

          {/* 3. All Books Catalog */}
          {hasPagePrivilege('all_books') && (currentTab === 'all_books' || currentTab === 'admin_books' || currentTab === 'admin_in_library' || currentTab === 'student_catalog') && (
            <AllBooksView
              books={books}
              loans={loans}
              libraries={libraries}
              currentUser={currentUser}
              onRefresh={refreshBooksAndLoans}
              onUpdateBook={handleUpdateBook}
              onDeleteBook={handleDeleteBook}
              onSelectIssue={(book) => {
                setPrefilledBookForIssue(book);
                setCurrentTab('book_issues_returns');
                addToast(`Selected "${book.title}" [${book.accession}] for checkout at Circulation Desk.`, 'info');
              }}
              onNavigate={setCurrentTab}
              onToast={addToast}
            />
          )}

          {/* 4. Book Issues & Returns (All / Students Only / Staff Only) */}
          {((currentTab === 'student_issues_returns' && hasPagePrivilege('student_issues_returns')) ||
            (currentTab === 'staff_issues_returns' && hasPagePrivilege('staff_issues_returns')) ||
            ((currentTab === 'book_issues_returns' || currentTab === 'admin_circulation' || currentTab === 'admin_checked_out' || currentTab === 'admin_fines' || currentTab === 'student_my_books' || currentTab === 'student_my_fines') && hasPagePrivilege('book_issues_returns'))) && (
            <BookIssuesReturnsView
              books={books}
              loans={loans}
              fines={fines}
              students={students}
              auditLogs={auditLogs}
              systemSettings={systemSettings}
              onUpdateSystemSettings={setSystemSettings}
              currentUser={currentUser}
              libraries={libraries}
              lockedMemberType={currentTab === 'student_issues_returns' ? 'student' : currentTab === 'staff_issues_returns' ? 'faculty' : null}
              onBulkImportCirculations={handleBulkImportCirculations}
              onIssueBook={handleIssueBook}
              onReturnBook={handleReturnBook}
              onManualReturnBook={handleManualReturnBook}
              onRenewLoan={handleRenewLoan}
              onCollectCash={handleCollectCash}
              onOpenUpiModal={(fine) => setSelectedFineForUpi(fine)}
              onOpenWaiveModal={(fine) => setSelectedFineForWaive(fine)}
              prefilledBook={prefilledBookForIssue}
              onClearPrefilled={() => setPrefilledBookForIssue(null)}
              initialSection={currentTab === 'admin_checked_out' ? 'loans' : currentTab === 'admin_fines' ? 'return' : null}
              onToast={addToast}
            />
          )}

          {/* 4b. Students Directory (College-Scoped) */}
          {hasPagePrivilege('students') && currentTab === 'students' && (
            <StudentsDirectoryView
              currentUser={currentUser}
              libraries={libraries}
              loans={loans}
              fines={fines}
              authToken={authToken}
              onToast={addToast}
            />
          )}

          {/* 4c. Library Reports */}
          {hasPagePrivilege('reports') && currentTab === 'reports' && (
            <ReportsView
              books={books}
              loans={loans}
              fines={fines}
              libraries={libraries}
              currentUser={currentUser}
            />
          )}

          {/* 4c2. Student Book History */}
          {hasPagePrivilege('student_history') && currentTab === 'student_history' && (
            <StudentHistoryView
              loans={loans}
              fines={fines}
              systemSettings={systemSettings}
              currentUser={currentUser}
              authToken={authToken}
            />
          )}

          {/* 4d. OPAC (Online Public Access Catalog) */}
          {hasPagePrivilege('opac') && currentTab === 'opac' && (
            <OpacView
              books={books}
              libraries={libraries}
              currentUser={currentUser}
            />
          )}

          {/* 4e. Project Books (M.Pharmacy 4-1 / 4-2 & PharmD 5th Year) */}
          {hasPagePrivilege('project_books') && currentTab === 'project_books' && (
            <ProjectBooksView
              currentUser={currentUser}
              libraries={libraries}
              onToast={addToast}
            />
          )}

          {/* 4f. Vendor Management */}
          {hasPagePrivilege('vendor_management') && currentTab === 'vendor_management' && (
            <VendorManagementView
              currentUser={currentUser}
              libraries={libraries}
              onToast={addToast}
            />
          )}

          {/* 4g. Reference Books (Holiday / Weekend Issues) */}
          {hasPagePrivilege('reference_books') && currentTab === 'reference_books' && (
            <ReferenceBooksView
              books={books}
              libraries={libraries}
              currentUser={currentUser}
              onToast={addToast}
            />
          )}

          {/* 5. User Management */}
          {hasPagePrivilege('user_management') && (currentTab === 'user_management' || currentTab === 'admin_students' || currentTab === 'admin_permissions' || currentTab === 'admin_logs' || currentTab === 'student_profile') && (
            <UserManagementView
              students={students}
              loans={loans}
              fines={fines}
              currentUser={currentUser}
              libraries={libraries}
              onAddStudent={handleAddStudent}
              onToggleFreeze={handleToggleFreeze}
              onToast={addToast}
            />
          )}

          {/* 6. Library Creation & Mapping */}
          {hasPagePrivilege('library_management') && currentTab === 'library_management' && (
            <LibraryCreationMappingView
              authToken={authToken}
              onToast={addToast}
            />
          )}

          {/* 7. Settings */}
          {hasPagePrivilege('settings') && currentTab === 'settings' && (
            <SettingsView
              authToken={authToken}
              currentUser={currentUser}
              libraries={libraries}
              onUpdateSystemSettings={setSystemSettings}
              onToast={addToast}
            />
          )}

          {/* Access Restricted Notice if user tries to view an unauthorized tab */}
          {!hasPagePrivilege(
            currentTab === 'admin_dashboard' || currentTab === 'student_dashboard' ? 'dashboard'
            : currentTab === 'admin_books' || currentTab === 'admin_in_library' || currentTab === 'student_catalog' ? 'all_books'
            : currentTab === 'student_issues_returns' || currentTab === 'staff_issues_returns' || currentTab === 'admin_circulation' || currentTab === 'admin_checked_out' || currentTab === 'admin_fines' || currentTab === 'student_my_books' || currentTab === 'student_my_fines' ? 'book_issues_returns'
            : currentTab === 'admin_students' || currentTab === 'admin_permissions' || currentTab === 'admin_logs' || currentTab === 'student_profile' ? 'user_management'
            : currentTab
          ) && (
            <div className="flex flex-col items-center justify-center p-12 text-center bg-zinc-50 border border-zinc-200/90 rounded-2xl space-y-4 my-8">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shadow-xs">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-zinc-900 tracking-tight">Access Restricted</h2>
                <p className="text-xs text-zinc-500 max-w-sm leading-relaxed">
                  Your institutional account does not have privilege to access this view. Privileges are managed by your System Superadmin.
                </p>
              </div>
              {effectivePermissions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCurrentTab(effectivePermissions[0])}
                  className="px-4 py-2 bg-zinc-900 text-white rounded-xl text-xs font-semibold hover:bg-zinc-800 transition-colors shadow-xs"
                >
                  Return to Allowed Workspace
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Interactive UPI QR Modal */}
      <UpiModal
        isOpen={!!selectedFineForUpi}
        onClose={() => setSelectedFineForUpi(null)}
        fine={selectedFineForUpi}
        onConfirmPayment={handleConfirmUpi}
      />

      {/* Fine Waiver Modal */}
      <WaiveModal
        isOpen={!!selectedFineForWaive}
        onClose={() => setSelectedFineForWaive(null)}
        fine={selectedFineForWaive}
        onConfirmWaive={handleConfirmWaive}
      />

      {/* JWT Token Inspector Modal */}
      <JwtModal
        isOpen={isJwtModalOpen}
        onClose={() => setIsJwtModalOpen(false)}
        token={authToken}
        user={currentUser}
      />

      {/* Floating System Notifications */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-auto">
        {toasts.map(t => (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            className={`pointer-events-auto p-3.5 rounded-2xl border text-xs font-semibold shadow-md bg-white flex items-center justify-between gap-3 animate-in slide-in-from-right duration-200 cursor-pointer ${
              t.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : t.type === 'danger'
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="text-sm shrink-0">{t.type === 'success' ? '✅' : t.type === 'danger' ? '⚠️' : 'ℹ️'}</span>
              <span className="leading-snug break-words">{t.message}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeToast(t.id);
              }}
              className="p-1 rounded-lg hover:bg-black/10 text-current opacity-60 hover:opacity-100 transition-opacity shrink-0"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

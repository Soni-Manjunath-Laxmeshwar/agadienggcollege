import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard, Images, Building2, BookOpen, Users, Landmark,
  Megaphone, Calendar, Image as ImageIcon, Briefcase, MessageSquareQuote,
  Mail, Settings, UserCog, BookMarked, Lock, LogOut, AlertCircle,
  CheckCircle2, RefreshCw, Trash2, Save, PlusCircle, Menu, X
} from 'lucide-react';
import CrudModule from '../components/admin/CrudModule';

const AUTH_STORAGE_KEY = 'sksvmacet_admin_auth';

function encodeBasicAuth(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'slider', label: 'Home Slider', icon: Images },
  { id: 'departments', label: 'Departments', icon: Building2 },
  { id: 'courses', label: 'Courses', icon: BookOpen },
  { id: 'faculty', label: 'Faculty', icon: Users },
  { id: 'facilities', label: 'Facilities', icon: Landmark },
  { id: 'announcements', label: 'News & Announcements', icon: Megaphone },
  { id: 'events', label: 'Events', icon: Calendar },
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'placements', label: 'Placements', icon: Briefcase },
  { id: 'testimonials', label: 'Testimonials', icon: MessageSquareQuote },
  { id: 'enquiries', label: 'Enquiries', icon: Mail },
  { id: 'library', label: 'Library & Reservations', icon: BookMarked },
  { id: 'settings', label: 'Site Settings', icon: Settings },
  { id: 'users', label: 'Admin Users', icon: UserCog }
];

export default function AdminPage() {
  const [authToken, setAuthToken] = useState(() => sessionStorage.getItem(AUTH_STORAGE_KEY) || '');
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [adminUser, setAdminUser] = useState(null);

  const [activeSection, setActiveSection] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [message, setMessage] = useState(null);

  // Shared lookup & custom tab states
  const [dashboard, setDashboard] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [loadingTab, setLoadingTab] = useState(false);

  const [settingsForm, setSettingsForm] = useState({
    admissions_note: '',
    total_students: '',
    alumni_count: '',
    years_of_excellence: '',
    placement_rate: '',
    highest_package: '',
    contact_address: '',
    contact_phone: '',
    contact_email: '',
    google_maps_embed_url: '',
    facebook_url: '',
    instagram_url: '',
    youtube_url: '',
    linkedin_url: ''
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [userForm, setUserForm] = useState({
    username: '',
    full_name: '',
    role: 'Admin',
    password: ''
  });
  const [facilitiesSubTab, setFacilitiesSubTab] = useState('campus');

  const notify = useCallback((type, text) => {
    setMessage({ type, text });
  }, []);

  const handleLogout = useCallback((errorMsg = '') => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setAuthToken('');
    setAdminUser(null);
    setMessage(null);
    if (errorMsg) setLoginError(errorMsg);
  }, []);

  const authFetch = useCallback(async (url, options = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Basic ${authToken}`
      }
    });
    const data = await res.json();
    if (res.status === 401 || res.status === 403 || res.status === 503) {
      handleLogout(data.error || 'Session expired. Please sign in again.');
      return null;
    }
    return { ok: res.ok, data };
  }, [authToken, handleLogout]);

  const loadDashboardAndLookups = useCallback(async () => {
    if (!authToken) return;
    const [dashRes, deptRes] = await Promise.all([
      authFetch('/api/admin/dashboard'),
      fetch('/api/departments').then((r) => r.json()).catch(() => ({ success: false }))
    ]);
    if (dashRes?.ok && dashRes.data.success) {
      setDashboard(dashRes.data.data);
    }
    if (deptRes?.success) {
      setDepartments(deptRes.data || []);
    }
  }, [authToken, authFetch]);

  const loadInquiries = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await authFetch('/api/inquiries');
      if (res?.ok && res.data.success) setInquiries(res.data.data || []);
    } finally {
      setLoadingTab(false);
    }
  }, [authFetch]);

  const loadReservations = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await authFetch('/api/library/reservations');
      if (res?.ok && res.data.success) setReservations(res.data.data || []);
    } finally {
      setLoadingTab(false);
    }
  }, [authFetch]);

  const loadSettings = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await fetch('/api/settings').then((r) => r.json());
      if (res.success && res.data) {
        setSettingsForm((prev) => ({ ...prev, ...res.data }));
      }
    } finally {
      setLoadingTab(false);
    }
  }, []);

  const loadAdminUsers = useCallback(async () => {
    setLoadingTab(true);
    try {
      const res = await authFetch('/api/admin/users');
      if (res?.ok && res.data.success) setAdminUsers(res.data.data || []);
    } finally {
      setLoadingTab(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authToken) return;
    authFetch('/api/admin/login').then((res) => {
      if (res?.ok && res.data.success) setAdminUser(res.data.user || null);
    });
    loadDashboardAndLookups();
    loadInquiries();
  }, [authToken, authFetch, loadDashboardAndLookups, loadInquiries]);

  useEffect(() => {
    if (!authToken) return;
    setMessage(null);
    if (activeSection === 'dashboard') loadDashboardAndLookups();
    if (activeSection === 'enquiries') loadInquiries();
    if (activeSection === 'library') loadReservations();
    if (activeSection === 'settings') loadSettings();
    if (activeSection === 'users') loadAdminUsers();
  }, [activeSection, authToken, loadDashboardAndLookups, loadInquiries, loadReservations, loadSettings, loadAdminUsers]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const token = encodeBasicAuth(loginForm.username.trim(), loginForm.password);
      const res = await fetch('/api/admin/login', {
        headers: { Authorization: `Basic ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        sessionStorage.setItem(AUTH_STORAGE_KEY, token);
        setAuthToken(token);
        setAdminUser(data.user || null);
        setLoginForm({ username: '', password: '' });
      } else {
        setLoginError(data.error || 'Invalid username or password.');
      }
    } catch (err) {
      setLoginError(err.message || 'Unable to verify credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleInquiryStatus = async (id, status) => {
    const res = await authFetch(`/api/inquiries/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (res?.ok && res.data.success) {
      notify('success', `Enquiry #${id} marked as ${status}.`);
      loadInquiries();
      loadDashboardAndLookups();
    }
  };

  const handleDeleteInquiry = async (id) => {
    if (!window.confirm('Delete this enquiry?')) return;
    const res = await authFetch(`/api/inquiries/${id}`, { method: 'DELETE' });
    if (res?.ok && res.data.success) {
      notify('success', 'Enquiry deleted.');
      loadInquiries();
      loadDashboardAndLookups();
    }
  };

  const handleReservationStatus = async (id, status) => {
    const res = await authFetch(`/api/library/reservations/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (res?.ok && res.data.success) {
      notify('success', `Reservation #${id} updated to ${status}.`);
      loadReservations();
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settingsForm)
      });
      if (res?.ok && res.data.success) {
        setSettingsForm((prev) => ({ ...prev, ...res.data.data }));
        notify('success', 'Site settings saved and applied across the portal.');
      } else if (res) {
        notify('error', res.data.error || 'Failed to save settings.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateAdminUser = async (e) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userForm)
    });
    if (res?.ok && res.data.success) {
      notify('success', `Admin user "${userForm.username}" created.`);
      setUserForm({ username: '', full_name: '', role: 'Admin', password: '' });
      loadAdminUsers();
      loadDashboardAndLookups();
    } else if (res) {
      notify('error', res.data.error || 'Could not create admin user.');
    }
  };

  const handleDeleteAdminUser = async (id) => {
    if (!window.confirm('Delete this admin account?')) return;
    const res = await authFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    if (res?.ok && res.data.success) {
      notify('success', 'Admin account deleted.');
      loadAdminUsers();
      loadDashboardAndLookups();
    } else if (res) {
      notify('error', res.data.error || 'Could not delete admin account.');
    }
  };

  const deptOptions = useMemo(
    () =>
      departments.length > 0
        ? departments.map((d) => ({ value: d.id, label: `${d.short_name} — ${d.name}` }))
        : [
            { value: 'cse', label: 'CSE — Computer Science & Engineering' },
            { value: 'aiml', label: 'AI & ML — Artificial Intelligence & ML' },
            { value: 'ece', label: 'ECE — Electronics & Communication' },
            { value: 'eee', label: 'EEE — Electrical & Electronics' },
            { value: 'civil', label: 'CV — Civil Engineering' },
            { value: 'mech', label: 'ME — Mechanical Engineering' },
            { value: 'ise', label: 'ISE — Information Science' },
            { value: 'basic-science', label: 'FYE — First Year Engineering' }
          ],
    [departments]
  );

  // Module configurations for CrudModule
  const moduleConfigs = useMemo(() => ({
    slider: {
      title: 'Home Slider',
      subtitle: 'Manage hero carousel slides shown on the college home page.',
      endpoint: '/api/hero-slides',
      submitLabel: 'Add Hero Slide',
      fields: [
        { name: 'title', label: 'Slide Headline', required: true, fullWidth: true, placeholder: 'e.g. Transforming Rural Youths into Global Technocrats' },
        { name: 'tag', label: 'Top Badge / Tag', placeholder: 'e.g. KEA CET: E167 • COMED-K: E099' },
        { name: 'sort_order', label: 'Display Order', type: 'number', defaultValue: 1 },
        { name: 'cta', label: 'Button Label', defaultValue: 'Explore Departments' },
        { name: 'cta_link', label: 'Button Link', defaultValue: '/departments', placeholder: '/departments or /events' },
        { name: 'bg_image', label: 'Background Image URL', type: 'url', fullWidth: true, placeholder: 'https://agadiengcollege.com/wp-content/uploads/...' },
        { name: 'subtitle', label: 'Slide Description', type: 'textarea', fullWidth: true }
      ],
      columns: [
        { key: 'sort_order', label: 'Order' },
        {
          key: 'title',
          label: 'Slide',
          render: (item) => (
            <div className="max-w-md">
              <div className="font-bold text-stone-900">{item.title}</div>
              <div className="text-[11px] text-stone-500 line-clamp-1">{item.subtitle}</div>
            </div>
          )
        },
        { key: 'cta', label: 'Button', render: (item) => <span className="font-mono text-[11px]">{item.cta} ({item.cta_link})</span> }
      ]
    },
    departments: {
      title: 'Departments',
      subtitle: 'Manage academic departments, HOD details, intake, and vision/mission.',
      endpoint: '/api/departments',
      submitLabel: 'Add Department',
      fields: [
        { name: 'id', label: 'Department Slug / ID', required: true, disableOnEdit: true, placeholder: 'e.g. cse, mech, robotics' },
        { name: 'short_name', label: 'Short Code', required: true, placeholder: 'e.g. CSE' },
        { name: 'name', label: 'Department Name', required: true, fullWidth: true, placeholder: 'e.g. Computer Science & Engineering' },
        { name: 'degree', label: 'Degree Awarded', required: true, defaultValue: 'B.E.', placeholder: 'B.E. in ...' },
        { name: 'established', label: 'Established Year', type: 'number', defaultValue: 2003 },
        { name: 'intake', label: 'Annual Intake', type: 'number', defaultValue: 60 },
        { name: 'duration', label: 'Duration', defaultValue: '4 Years' },
        { name: 'hod_name', label: 'HOD Name', placeholder: 'Dr. ...' },
        { name: 'hod_designation', label: 'HOD Designation', placeholder: 'Professor & HOD' },
        { name: 'hod_email', label: 'HOD Email', type: 'email' },
        { name: 'hod_phone', label: 'HOD Phone' },
        { name: 'banner_image', label: 'Banner Image URL', type: 'url', fullWidth: true },
        { name: 'about_text', label: 'About Department', type: 'textarea', fullWidth: true },
        { name: 'vision', label: 'Vision', type: 'textarea', rows: 2 },
        { name: 'mission', label: 'Mission', type: 'textarea', rows: 2 }
      ],
      columns: [
        { key: 'short_name', label: 'Code', render: (d) => <span className="font-mono font-bold text-[#2b1408]">{d.short_name}</span> },
        { key: 'name', label: 'Department', render: (d) => <div><div className="font-bold text-stone-900">{d.name}</div><div className="text-[11px] text-stone-500">{d.degree}</div></div> },
        { key: 'hod_name', label: 'HOD' },
        { key: 'intake', label: 'Intake', render: (d) => `${d.intake} Seats` }
      ]
    },
    courses: {
      title: 'Courses',
      subtitle: 'Manage undergraduate and postgraduate degree courses offered.',
      endpoint: '/api/courses',
      submitLabel: 'Add Course',
      fields: [
        { name: 'title', label: 'Course Title', required: true, placeholder: 'e.g. B.E. Computer Science & Engineering' },
        { name: 'code', label: 'Course Code', required: true, placeholder: 'e.g. CSE' },
        { name: 'department_id', label: 'Department', type: 'select', options: deptOptions, defaultValue: deptOptions[0]?.value || 'cse' },
        { name: 'degree', label: 'Degree Level', defaultValue: 'B.E.' },
        { name: 'duration', label: 'Duration', defaultValue: '4 Years' },
        { name: 'intake', label: 'Intake Seats', type: 'number', defaultValue: 60 },
        { name: 'eligibility', label: 'Eligibility Criteria', fullWidth: true, placeholder: 'II PUC / 10+2 with Physics & Maths, KCET / COMED-K' },
        { name: 'description', label: 'Course Overview', type: 'textarea', fullWidth: true }
      ],
      columns: [
        { key: 'code', label: 'Code', render: (c) => <span className="font-mono font-bold text-[#2b1408]">{c.code}</span> },
        { key: 'title', label: 'Course Title', render: (c) => <span className="font-bold text-stone-900">{c.title}</span> },
        { key: 'degree', label: 'Degree' },
        { key: 'duration', label: 'Duration' },
        { key: 'intake', label: 'Intake' }
      ]
    },
    faculty: {
      title: 'Faculty',
      subtitle: 'Add, edit, or remove teaching faculty across departments.',
      endpoint: '/api/faculty',
      submitLabel: 'Add Faculty Member',
      fields: [
        { name: 'name', label: 'Faculty Full Name', required: true, placeholder: 'e.g. Prof. Mahesh Patil' },
        { name: 'department_id', label: 'Department', type: 'select', required: true, options: deptOptions, defaultValue: deptOptions[0]?.value || 'cse' },
        { name: 'designation', label: 'Designation', required: true, placeholder: 'Assistant Professor' },
        { name: 'qualification', label: 'Qualification', placeholder: 'M.Tech, Ph.D' },
        { name: 'experience', label: 'Experience', placeholder: '10 Years' },
        { name: 'email', label: 'Email', type: 'email' },
        { name: 'phone', label: 'Phone' },
        { name: 'specialization', label: 'Specialization', placeholder: 'Machine Learning, Cloud Computing' },
        { name: 'photo', label: 'Photo URL', type: 'url', fullWidth: true }
      ],
      columns: [
        { key: 'name', label: 'Name', render: (f) => <div><div className="font-bold text-stone-900">{f.name}</div><div className="text-[11px] text-stone-500">{f.qualification}</div></div> },
        { key: 'department_id', label: 'Dept', render: (f) => <span className="uppercase font-mono font-bold">{f.department_id}</span> },
        { key: 'designation', label: 'Designation' },
        { key: 'email', label: 'Contact', render: (f) => <div><div>{f.email || '—'}</div><div className="text-[11px] text-stone-500">{f.phone}</div></div> }
      ]
    },
    facilities: {
      title: 'Campus Facilities',
      subtitle: 'Manage campus infrastructure such as library, hostels, auditorium, and sports complex.',
      endpoint: '/api/facilities',
      submitLabel: 'Add Facility',
      fields: [
        { name: 'name', label: 'Facility Name', required: true, placeholder: 'e.g. Central Auditorium' },
        { name: 'category', label: 'Category', defaultValue: 'Campus Facility', placeholder: 'Library, Hostel, Sports...' },
        { name: 'location', label: 'Location', placeholder: 'Main Block / South Campus' },
        { name: 'capacity', label: 'Capacity / Size', placeholder: 'e.g. 500 Seats' },
        { name: 'image', label: 'Image URL', type: 'url', fullWidth: true },
        { name: 'description', label: 'Description', type: 'textarea', fullWidth: true }
      ],
      columns: [
        { key: 'name', label: 'Facility', render: (f) => <span className="font-bold text-stone-900">{f.name}</span> },
        { key: 'category', label: 'Category' },
        { key: 'location', label: 'Location' },
        { key: 'capacity', label: 'Capacity' }
      ]
    },
    labs: {
      title: 'Department Laboratories',
      subtitle: 'Manage specialized department labs and equipment.',
      endpoint: '/api/labs',
      submitLabel: 'Add Laboratory',
      fields: [
        { name: 'department_id', label: 'Department', type: 'select', required: true, options: deptOptions, defaultValue: deptOptions[0]?.value || 'cse' },
        { name: 'name', label: 'Lab Name', required: true, placeholder: 'e.g. AI & Deep Learning Lab' },
        { name: 'equipment', label: 'Key Equipment / Software', fullWidth: true, placeholder: 'NVIDIA GPU Workstations, MATLAB...' },
        { name: 'image', label: 'Lab Image URL', type: 'url', fullWidth: true },
        { name: 'description', label: 'Description', type: 'textarea', fullWidth: true }
      ],
      columns: [
        { key: 'department_id', label: 'Dept', render: (l) => <span className="uppercase font-mono font-bold">{l.department_id}</span> },
        { key: 'name', label: 'Laboratory', render: (l) => <span className="font-bold text-stone-900">{l.name}</span> },
        { key: 'equipment', label: 'Equipment', render: (l) => <span className="line-clamp-2 max-w-xs">{l.equipment || '—'}</span> }
      ]
    },
    announcements: {
      title: 'News & Announcements',
      subtitle: 'Published circulars appear immediately in the Events & Documentation repository.',
      endpoint: '/api/announcements',
      submitLabel: 'Publish Document',
      fields: [
        { name: 'title', label: 'Document / Circular Title', required: true, fullWidth: true, placeholder: 'e.g. VTU Belagavi Revaluation Result Notification' },
        { name: 'category', label: 'Category', type: 'select', required: true, defaultValue: 'Admissions', options: ['Admissions', 'Examination', 'Academics', 'Tenders', 'Circulars'] },
        { name: 'date', label: 'Display Date', placeholder: 'e.g. Dec 16, 2026 (auto if empty)' },
        { name: 'document_url', label: 'Document URL / PDF', fullWidth: true, defaultValue: 'https://agadiengcollege.com/circular.pdf' },
        { name: 'details', label: 'Document Details', type: 'textarea', fullWidth: true },
        { name: 'is_new', label: 'Mark as New', type: 'checkbox', defaultValue: 1 },
        { name: 'is_urgent', label: 'Mark as Urgent Notice', type: 'checkbox', defaultValue: 0 }
      ],
      columns: [
        { key: 'title', label: 'Circular Title', render: (a) => <span className="font-bold text-stone-900">{a.title}</span> },
        { key: 'category', label: 'Category' },
        { key: 'date', label: 'Date' },
        {
          key: 'is_urgent',
          label: 'Flags',
          render: (a) => (
            <div className="flex gap-1">
              {Boolean(a.is_new) && <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">NEW</span>}
              {Boolean(a.is_urgent) && <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">URGENT</span>}
            </div>
          )
        }
      ]
    },
    events: {
      title: 'Events',
      subtitle: 'Events added here appear immediately in the homepage banner carousel.',
      endpoint: '/api/events',
      submitLabel: 'Save Event to Live Banner',
      fields: [
        { name: 'title', label: 'Event Title', required: true, fullWidth: true, placeholder: 'e.g. National Hackathon 2026' },
        { name: 'subtitle', label: 'Subtitle / Highlight', fullWidth: true, placeholder: 'e.g. 48-Hour Coding Challenge' },
        { name: 'category', label: 'Category', type: 'select', required: true, defaultValue: 'Tech Fest', options: ['Tech Fest', 'Conference', 'Placement', 'Workshop', 'Cultural'] },
        { name: 'event_date', label: 'Event Date', required: true, placeholder: 'e.g. April 10-11, 2026' },
        { name: 'venue', label: 'Venue', defaultValue: 'Campus Auditorium, SKSVMACET Laxmeshwar' },
        { name: 'organizer', label: 'Organizer', defaultValue: 'SKSVMACET' },
        { name: 'banner_image', label: 'Banner Image URL', type: 'url', fullWidth: true, defaultValue: 'https://agadiengcollege.com/wp-content/uploads/2026/07/Corporate-Day-Celebration-2026.jpg' },
        { name: 'registration_link', label: 'Registration Link', type: 'url', fullWidth: true, defaultValue: 'https://agadiengcollege.com/register' },
        { name: 'description', label: 'Description', type: 'textarea', fullWidth: true },
        { name: 'is_banner', label: 'Feature in Live Banner', type: 'checkbox', defaultValue: 1 },
        { name: 'is_featured', label: 'Highlight as Featured Event', type: 'checkbox', defaultValue: 1 }
      ],
      columns: [
        { key: 'title', label: 'Event', render: (ev) => <div><div className="font-bold text-stone-900">{ev.title}</div><div className="text-[11px] text-stone-500">{ev.venue}</div></div> },
        { key: 'category', label: 'Category' },
        { key: 'event_date', label: 'Date' }
      ]
    },
    gallery: {
      title: 'Gallery',
      subtitle: 'Manage campus photographs for events, labs, sports, and infrastructure.',
      endpoint: '/api/gallery',
      submitLabel: 'Add Photo to Gallery',
      fields: [
        { name: 'title', label: 'Photo Title', required: true, placeholder: 'e.g. Melanze Inauguration' },
        { name: 'category', label: 'Category', type: 'select', defaultValue: 'Campus', options: ['Campus', 'Laboratories', 'Events', 'Library', 'Sports', 'Placements'] },
        { name: 'image_url', label: 'Image URL', type: 'url', required: true, fullWidth: true, placeholder: 'https://...' },
        { name: 'caption', label: 'Caption', type: 'textarea', rows: 2, fullWidth: true }
      ],
      columns: [
        {
          key: 'image_url',
          label: 'Preview',
          render: (g) => <img src={g.image_url} alt={g.title} className="w-16 h-11 object-cover rounded border border-stone-200 bg-stone-100" />
        },
        { key: 'title', label: 'Title', render: (g) => <div><div className="font-bold text-stone-900">{g.title}</div><div className="text-[11px] text-stone-500">{g.caption}</div></div> },
        { key: 'category', label: 'Category' }
      ]
    },
    placements: {
      title: 'Placements & Recruiters',
      subtitle: 'Manage recruiting companies, salary packages, and placement counts.',
      endpoint: '/api/recruiters',
      submitLabel: 'Add Recruiter',
      fields: [
        { name: 'name', label: 'Company Name', required: true, placeholder: 'e.g. Infosys' },
        { name: 'website_url', label: 'Company Website URL', type: 'url', required: true, placeholder: 'https://www.infosys.com' },
        { name: 'sector', label: 'Sector', defaultValue: 'IT & Software' },
        { name: 'tier', label: 'Tier', type: 'select', defaultValue: 'Tier-1', options: ['Tier-1', 'Core Engineering', 'Product', 'Startup / IT'] },
        { name: 'highest_package', label: 'Highest Package', placeholder: 'e.g. ₹8.50 LPA' },
        { name: 'avg_package', label: 'Average Package', placeholder: 'e.g. ₹4.50 LPA' },
        { name: 'placed_count', label: 'Students Placed', type: 'number', defaultValue: 10 },
        { name: 'logo_url', label: 'Logo URL', type: 'url' },
        { name: 'description', label: 'Hiring Profile', type: 'textarea', rows: 2, fullWidth: true }
      ],
      columns: [
        { key: 'name', label: 'Company', render: (r) => <span className="font-bold text-stone-900">{r.name}</span> },
        { key: 'sector', label: 'Sector' },
        { key: 'highest_package', label: 'Highest CTC', render: (r) => r.highest_package || '—' },
        { key: 'placed_count', label: 'Placed' }
      ]
    },
    testimonials: {
      title: 'Testimonials',
      subtitle: 'Manage student, alumni, and parent testimonials.',
      endpoint: '/api/testimonials',
      submitLabel: 'Add Testimonial',
      fields: [
        { name: 'name', label: 'Person Name', required: true, placeholder: 'e.g. Ananya Kulkarni' },
        { name: 'role', label: 'Designation / Company', placeholder: 'e.g. Software Engineer, Infosys' },
        { name: 'batch', label: 'Batch / Branch', placeholder: 'e.g. B.E. CSE (2024 Batch)' },
        { name: 'rating', label: 'Rating (1-5)', type: 'number', defaultValue: 5 },
        { name: 'photo_url', label: 'Photo URL (Optional)', type: 'url', fullWidth: true },
        { name: 'quote', label: 'Testimonial Quote', type: 'textarea', required: true, fullWidth: true }
      ],
      columns: [
        { key: 'name', label: 'Author', render: (t) => <div><div className="font-bold text-stone-900">{t.name}</div><div className="text-[11px] text-stone-500">{t.role} • {t.batch}</div></div> },
        { key: 'quote', label: 'Quote', render: (t) => <span className="line-clamp-2 max-w-md text-stone-600">{t.quote}</span> },
        { key: 'rating', label: 'Rating', render: (t) => `${t.rating || 5} ★` }
      ]
    },
    libraryBooks: {
      title: 'Library Catalog Books',
      subtitle: 'Add new textbooks or reference titles to the Central Library OPAC.',
      endpoint: '/api/library/books',
      submitLabel: 'Add Book to Catalog',
      fields: [
        { name: 'title', label: 'Book Title', required: true },
        { name: 'author', label: 'Author(s)', required: true },
        { name: 'isbn', label: 'ISBN' },
        { name: 'department', label: 'Department', defaultValue: 'Computer Science & Engineering' },
        { name: 'category', label: 'Category', defaultValue: 'Textbook' },
        { name: 'copies_total', label: 'Total Copies', type: 'number', defaultValue: 5 },
        { name: 'copies_available', label: 'Available Copies', type: 'number', defaultValue: 5 },
        { name: 'shelf_location', label: 'Shelf Location', defaultValue: 'Central Stack' }
      ],
      columns: [
        { key: 'title', label: 'Title', render: (b) => <div><div className="font-bold text-stone-900">{b.title}</div><div className="text-[11px] text-stone-500">{b.author}</div></div> },
        { key: 'department', label: 'Department' },
        { key: 'copies_available', label: 'Copies', render: (b) => `${b.copies_available} / ${b.copies_total}` },
        { key: 'shelf_location', label: 'Shelf' }
      ]
    }
  }), [deptOptions]);

  if (!authToken) {
    return (
      <div className="bg-[#faf8f5] min-h-screen flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-lg overflow-hidden">
          <div className="bg-gradient-to-r from-[#1c0f08] via-[#2b1408] to-[#140c08] text-white p-6 border-b-4 border-yellow-500">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-yellow-500/20 text-yellow-300 text-xs font-bold uppercase tracking-wider mb-2 border border-yellow-500/30">
              <Lock className="w-3.5 h-3.5" />
              <span>Restricted Access</span>
            </div>
            <h1 className="text-2xl font-black font-serif">College Admin Login</h1>
            <p className="text-xs text-stone-300 mt-1">Sign in with your administrator credentials to manage portal content, enquiries, and settings.</p>
          </div>

          <form onSubmit={handleLogin} className="p-6 space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl text-xs font-semibold bg-red-50 text-red-800 border border-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Admin Username</label>
              <input
                type="text"
                required
                autoComplete="username"
                placeholder="Enter admin username"
                value={loginForm.username}
                onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter admin password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full px-6 py-2.5 bg-[#2b1408] hover:bg-[#3d1f0f] disabled:opacity-60 text-yellow-300 rounded-lg text-xs font-bold flex items-center justify-center gap-2 border border-yellow-500/40 shadow transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-yellow-400" />
              <span>{loginLoading ? 'Verifying...' : 'Sign In to College Admin'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-yellow-500/20">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-yellow-400 text-stone-950 flex items-center justify-center font-black shadow">
            <LayoutDashboard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black font-serif text-white tracking-wide">College Admin</div>
            <div className="text-[11px] text-yellow-300/80">SKSVMACET Portal</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-yellow-400 text-stone-950 font-black shadow'
                  : 'text-stone-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 ${isActive ? 'text-stone-950' : 'text-yellow-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'enquiries' && dashboard?.newInquiries > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isActive ? 'bg-[#2b1408] text-yellow-300' : 'bg-yellow-400/20 text-yellow-300'}`}>
                  {dashboard.newInquiries}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-yellow-500/20 space-y-2.5">
        <div className="text-[11px] text-stone-400 px-1">
          Signed in as <strong className="text-yellow-300">{adminUser?.username || 'Admin'}</strong>
        </div>
        <button
          type="button"
          onClick={() => handleLogout('')}
          className="w-full px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-2 border border-white/15 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="bg-[#faf8f5] min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-gradient-to-b from-[#140c08] via-[#221008] to-[#140c08] text-white border-r-2 border-yellow-500/40 flex-shrink-0">
        <div className="sticky top-12 h-[calc(100vh-3rem)]">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Top Bar & Drawer */}
      <div className="lg:hidden bg-[#140c08] text-white px-4 py-3 flex items-center justify-between border-b-2 border-yellow-500">
        <div className="flex items-center gap-2">
          <LayoutDashboard className="w-4 h-4 text-yellow-400" />
          <span className="font-bold text-sm font-serif">College Admin — {activeNavMeta.label}</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="p-1.5 rounded-lg bg-white/10 text-yellow-300"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>
      {mobileNavOpen && (
        <div className="lg:hidden bg-[#140c08] text-white border-b-2 border-yellow-500">
          {renderSidebarContent()}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0">
        <header className="bg-white border-b border-stone-200 px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-yellow-700">
              Administrative Control Hub
            </span>
            <h1 className="text-xl sm:text-2xl font-black font-serif text-stone-900">
              {activeNavMeta.label}
            </h1>
          </div>
          <span className="text-xs font-semibold bg-[#fbf1dc] text-[#2b1408] px-3 py-1.5 rounded-lg border border-yellow-400/60 self-start sm:self-auto">
            Admin Session Active
          </span>
        </header>

        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
          {message && (
            <div className={`p-4 rounded-xl text-xs font-semibold flex items-center justify-between gap-3 ${
              message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
            }`}>
              <div className="flex items-center gap-2">
                {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
                <span>{message.text}</span>
              </div>
              <button type="button" onClick={() => setMessage(null)} className="text-stone-400 hover:text-stone-700">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 1. DASHBOARD */}
          {activeSection === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Hero Slides', count: dashboard?.heroSlides ?? '—', target: 'slider', icon: Images },
                  { label: 'Departments', count: dashboard?.departments ?? '—', target: 'departments', icon: Building2 },
                  { label: 'Courses', count: dashboard?.courses ?? '—', target: 'courses', icon: BookOpen },
                  { label: 'Faculty Members', count: dashboard?.faculty ?? '—', target: 'faculty', icon: Users },
                  { label: 'Facilities & Labs', count: (dashboard?.facilities ?? 0) + (dashboard?.labs ?? 0), target: 'facilities', icon: Landmark },
                  { label: 'News & Circulars', count: dashboard?.announcements ?? '—', target: 'announcements', icon: Megaphone },
                  { label: 'Events', count: dashboard?.events ?? '—', target: 'events', icon: Calendar },
                  { label: 'Gallery Photos', count: dashboard?.gallery ?? '—', target: 'gallery', icon: ImageIcon },
                  { label: 'Recruiters', count: dashboard?.recruiters ?? '—', target: 'placements', icon: Briefcase },
                  { label: 'Testimonials', count: dashboard?.testimonials ?? '—', target: 'testimonials', icon: MessageSquareQuote },
                  { label: 'Student Enquiries', count: dashboard?.inquiries ?? '—', target: 'enquiries', icon: Mail },
                  { label: 'Book Reservations', count: dashboard?.libraryReservations ?? '—', target: 'library', icon: BookMarked }
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={() => setActiveSection(card.target)}
                      className="text-left bg-white p-4 rounded-2xl border border-stone-200 hover:border-yellow-500 shadow-sm hover:shadow transition-all"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-stone-500">{card.label}</span>
                        <Icon className="w-4 h-4 text-yellow-600" />
                      </div>
                      <div className="text-2xl font-black font-mono text-[#2b1408]">{card.count}</div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-stone-900">Recent Student Enquiries</h2>
                  <button
                    type="button"
                    onClick={() => setActiveSection('enquiries')}
                    className="text-xs font-bold text-[#4a2511] hover:underline"
                  >
                    View All Enquiries →
                  </button>
                </div>
                {inquiries.length === 0 ? (
                  <p className="text-xs text-stone-400">No student enquiries recorded yet.</p>
                ) : (
                  <div className="divide-y divide-stone-100 text-xs">
                    {inquiries.slice(0, 5).map((inq) => (
                      <div key={inq.id} className="py-2.5 flex items-center justify-between gap-4">
                        <div>
                          <span className="font-bold text-stone-900">{inq.name}</span>
                          <span className="text-stone-400 mx-2">•</span>
                          <span className="text-stone-600">{inq.course_interested}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-yellow-50 text-[#2b1408] border border-yellow-200 font-semibold text-[11px]">
                          {inq.status || 'New'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. GENERIC CRUD MODULES */}
          {['slider', 'departments', 'courses', 'faculty', 'announcements', 'events', 'gallery', 'placements', 'testimonials'].includes(activeSection) && (
            <CrudModule
              {...moduleConfigs[activeSection]}
              idField={activeSection === 'departments' ? 'id' : 'id'}
              authToken={authToken}
              onAuthError={handleLogout}
              onNotify={notify}
              onDataChange={loadDashboardAndLookups}
            />
          )}

          {/* 3. FACILITIES & LABS */}
          {activeSection === 'facilities' && (
            <div className="space-y-4">
              <div className="flex gap-2 bg-white p-1.5 rounded-xl border border-stone-200 w-fit">
                <button
                  type="button"
                  onClick={() => setFacilitiesSubTab('campus')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold ${facilitiesSubTab === 'campus' ? 'bg-[#2b1408] text-yellow-300' : 'text-stone-600 hover:bg-stone-100'}`}
                >
                  Campus Facilities
                </button>
                <button
                  type="button"
                  onClick={() => setFacilitiesSubTab('labs')}
                  className={`px-4 py-2 rounded-lg text-xs font-bold ${facilitiesSubTab === 'labs' ? 'bg-[#2b1408] text-yellow-300' : 'text-stone-600 hover:bg-stone-100'}`}
                >
                  Department Laboratories
                </button>
              </div>
              <CrudModule
                {...(facilitiesSubTab === 'campus' ? moduleConfigs.facilities : moduleConfigs.labs)}
                authToken={authToken}
                onAuthError={handleLogout}
                onNotify={notify}
                onDataChange={loadDashboardAndLookups}
              />
            </div>
          )}

          {/* 4. ENQUIRIES */}
          {activeSection === 'enquiries' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
              <div className="flex justify-between items-center pb-4 border-b border-stone-200 mb-4">
                <h2 className="text-base font-bold text-stone-900">Student Admissions & Campus Enquiries ({inquiries.length})</h2>
                <button
                  type="button"
                  onClick={loadInquiries}
                  className="px-3 py-1.5 bg-[#faf8f5] hover:bg-stone-100 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-200"
                >
                  <RefreshCw className="w-3 h-3 text-yellow-600" />
                  <span>Refresh</span>
                </button>
              </div>

              {loadingTab ? (
                <div className="py-12 text-center text-xs text-stone-400">Loading enquiries...</div>
              ) : inquiries.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#faf8f5] text-stone-600 border-b border-stone-200 uppercase text-[10px]">
                      <tr>
                        <th className="p-3">ID</th>
                        <th className="p-3">Student</th>
                        <th className="p-3">Contact</th>
                        <th className="p-3">Program / Subject</th>
                        <th className="p-3">Message</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {inquiries.map((inq) => (
                        <tr key={inq.id} className="hover:bg-[#faf8f5]">
                          <td className="p-3 font-mono font-bold text-[#2b1408]">#{inq.id}</td>
                          <td className="p-3">
                            <div className="font-bold text-stone-900">{inq.name}</div>
                            <div className="text-[11px] text-stone-400 font-mono">
                              {inq.created_at ? new Date(inq.created_at).toLocaleDateString() : '—'}
                            </div>
                          </td>
                          <td className="p-3 space-y-0.5">
                            <div>{inq.email}</div>
                            {inq.phone && <div className="text-stone-500 font-mono text-[11px]">{inq.phone}</div>}
                          </td>
                          <td className="p-3">
                            <span className="bg-yellow-50 text-[#2b1408] px-2 py-0.5 rounded text-[11px] font-medium border border-yellow-200">
                              {inq.course_interested}
                            </span>
                          </td>
                          <td className="p-3 max-w-xs text-stone-600">{inq.message || '—'}</td>
                          <td className="p-3">
                            <select
                              value={inq.status || 'New'}
                              onChange={(e) => handleInquiryStatus(inq.id, e.target.value)}
                              className="px-2 py-1 rounded border border-stone-300 bg-white text-xs font-semibold"
                            >
                              <option value="New">New</option>
                              <option value="Contacted">Contacted</option>
                              <option value="Resolved">Resolved</option>
                            </select>
                          </td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteInquiry(inq.id)}
                              className="px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-stone-400">No enquiries submitted yet.</div>
              )}
            </div>
          )}

          {/* 5. LIBRARY & BOOK RESERVATIONS */}
          {activeSection === 'library' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
                <div className="flex justify-between items-center pb-4 border-b border-stone-200 mb-4">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">Student Book Reservations ({reservations.length})</h2>
                    <p className="text-xs text-stone-500">Reserved copies submitted via Koha OPAC (2KA USN students).</p>
                  </div>
                  <button
                    type="button"
                    onClick={loadReservations}
                    className="px-3 py-1.5 bg-[#faf8f5] hover:bg-stone-100 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-200"
                  >
                    <RefreshCw className="w-3 h-3 text-yellow-600" />
                    <span>Refresh</span>
                  </button>
                </div>

                {loadingTab ? (
                  <div className="py-10 text-center text-xs text-stone-400">Loading reservations...</div>
                ) : reservations.length === 0 ? (
                  <div className="py-10 text-center text-xs text-stone-400">No book copies reserved yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#faf8f5] text-stone-600 border-b border-stone-200 uppercase text-[10px]">
                        <tr>
                          <th className="p-3">ID</th>
                          <th className="p-3">Book Title & Shelf</th>
                          <th className="p-3">Student & USN</th>
                          <th className="p-3">Branch / Sem</th>
                          <th className="p-3">Date</th>
                          <th className="p-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {reservations.map((r) => (
                          <tr key={r.id} className="hover:bg-[#faf8f5]">
                            <td className="p-3 font-mono font-bold text-[#2b1408]">#{r.id}</td>
                            <td className="p-3">
                              <div className="font-bold text-stone-900">{r.book_title || `Book #${r.book_id}`}</div>
                              <div className="text-[11px] text-stone-500">{r.shelf_location || ''}</div>
                            </td>
                            <td className="p-3">
                              <div className="font-bold text-stone-900">{r.student_name}</div>
                              <div className="text-[11px] font-mono text-[#4a2511]">{r.usn} • {r.email}</div>
                            </td>
                            <td className="p-3">{r.branch} ({r.semester})</td>
                            <td className="p-3 font-mono text-stone-500">{r.request_date}</td>
                            <td className="p-3">
                              <select
                                value={r.status || 'Approved'}
                                onChange={(e) => handleReservationStatus(r.id, e.target.value)}
                                className="px-2 py-1 rounded border border-stone-300 bg-white text-xs font-semibold"
                              >
                                <option value="Approved">Approved</option>
                                <option value="Issued">Issued</option>
                                <option value="Returned">Returned</option>
                                <option value="Cancelled">Cancelled</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <CrudModule
                {...moduleConfigs.libraryBooks}
                authToken={authToken}
                onAuthError={handleLogout}
                onNotify={notify}
                onDataChange={loadDashboardAndLookups}
              />
            </div>
          )}

          {/* 6. SITE SETTINGS */}
          {activeSection === 'settings' && (
            <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 shadow-sm space-y-6">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Site Settings</h2>
                <p className="text-xs text-stone-500 mt-1">Configure campus statistics, admissions notice, contact details, map embed, and social links.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Admissions Notice Text</label>
                <textarea
                  rows={3}
                  value={settingsForm.admissions_note}
                  onChange={(e) => setSettingsForm({ ...settingsForm, admissions_note: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Total students (number)</label>
                  <input
                    type="text"
                    value={settingsForm.total_students}
                    onChange={(e) => setSettingsForm({ ...settingsForm, total_students: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Alumni (number)</label>
                  <input
                    type="text"
                    value={settingsForm.alumni_count}
                    onChange={(e) => setSettingsForm({ ...settingsForm, alumni_count: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Years of excellence (number)</label>
                  <input
                    type="text"
                    value={settingsForm.years_of_excellence}
                    onChange={(e) => setSettingsForm({ ...settingsForm, years_of_excellence: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Placement Rate</label>
                  <input
                    type="text"
                    value={settingsForm.placement_rate}
                    onChange={(e) => setSettingsForm({ ...settingsForm, placement_rate: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Highest Package</label>
                  <input
                    type="text"
                    value={settingsForm.highest_package}
                    onChange={(e) => setSettingsForm({ ...settingsForm, highest_package: e.target.value })}
                    className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-stone-200 space-y-4">
                <h3 className="text-sm font-bold text-stone-900">Contact</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Address</label>
                    <input
                      type="text"
                      value={settingsForm.contact_address}
                      onChange={(e) => setSettingsForm({ ...settingsForm, contact_address: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={settingsForm.contact_phone}
                      onChange={(e) => setSettingsForm({ ...settingsForm, contact_phone: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={settingsForm.contact_email}
                      onChange={(e) => setSettingsForm({ ...settingsForm, contact_email: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Google Maps embed URL (starts with https://www.google.com/maps)</label>
                    <input
                      type="url"
                      value={settingsForm.google_maps_embed_url}
                      onChange={(e) => setSettingsForm({ ...settingsForm, google_maps_embed_url: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-stone-200 space-y-4">
                <h3 className="text-sm font-bold text-stone-900">Social & Footer</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Facebook URL</label>
                    <input
                      type="url"
                      value={settingsForm.facebook_url}
                      onChange={(e) => setSettingsForm({ ...settingsForm, facebook_url: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Instagram URL</label>
                    <input
                      type="url"
                      value={settingsForm.instagram_url}
                      onChange={(e) => setSettingsForm({ ...settingsForm, instagram_url: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">YouTube URL</label>
                    <input
                      type="url"
                      value={settingsForm.youtube_url}
                      onChange={(e) => setSettingsForm({ ...settingsForm, youtube_url: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">LinkedIn URL</label>
                    <input
                      type="url"
                      value={settingsForm.linkedin_url}
                      onChange={(e) => setSettingsForm({ ...settingsForm, linkedin_url: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="px-6 py-2.5 bg-[#2b1408] hover:bg-[#3d1f0f] disabled:opacity-60 text-yellow-300 rounded-lg text-xs font-bold inline-flex items-center gap-2 border border-yellow-500/40 shadow"
              >
                <Save className="w-3.5 h-3.5 text-yellow-400" />
                <span>{savingSettings ? 'Saving Settings...' : 'Save Site Settings'}</span>
              </button>
            </form>
          )}

          {/* 7. ADMIN USERS */}
          {activeSection === 'users' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 shadow-sm">
                <h2 className="text-lg font-bold text-stone-900 mb-1">Create Admin User</h2>
                <p className="text-xs text-stone-500 mb-5">
                  Add additional administrator accounts for staff. Primary environment credentials remain active as Super Admin.
                </p>

                <form onSubmit={handleCreateAdminUser} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Username *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. registrar"
                      value={userForm.username}
                      onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Office Superintendent"
                      value={userForm.full_name}
                      onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Role</label>
                    <select
                      value={userForm.role}
                      onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    >
                      <option value="Admin">Admin</option>
                      <option value="Content Editor">Content Editor</option>
                      <option value="Librarian">Librarian</option>
                      <option value="Admissions Officer">Admissions Officer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Password (min 6 chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Enter strong password"
                      value={userForm.password}
                      onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                      className="w-full px-3.5 py-2 bg-[#faf8f5] border border-stone-300 rounded-lg text-xs focus:ring-2 focus:ring-yellow-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-[#2b1408] hover:bg-[#3d1f0f] text-yellow-300 rounded-lg text-xs font-bold inline-flex items-center gap-2 border border-yellow-500/40 shadow"
                    >
                      <PlusCircle className="w-3.5 h-3.5 text-yellow-400" />
                      <span>Create Admin Account</span>
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
                <h3 className="text-sm font-bold text-stone-900 mb-4">Registered Admin Users ({adminUsers.length})</h3>
                {adminUsers.length === 0 ? (
                  <p className="text-xs text-stone-400">No additional admin accounts created yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#faf8f5] text-stone-600 border-b border-stone-200 uppercase text-[10px]">
                        <tr>
                          <th className="p-3">Username</th>
                          <th className="p-3">Full Name</th>
                          <th className="p-3">Role</th>
                          <th className="p-3">Created</th>
                          <th className="p-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {adminUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-[#faf8f5]">
                            <td className="p-3 font-mono font-bold text-[#2b1408]">{u.username}</td>
                            <td className="p-3">{u.full_name || '—'}</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded bg-yellow-50 text-[#2b1408] border border-yellow-200 font-semibold text-[11px]">
                                {u.role}
                              </span>
                            </td>
                            <td className="p-3 font-mono text-stone-400">
                              {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteAdminUser(u.id)}
                                className="px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-semibold inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays, ChevronLeft, ChevronRight, Clock3, DoorOpen, LayoutDashboard,
  LogOut, Menu, Search, Settings, ShieldCheck, UserRound, Users, Building2, Crown,
  CheckCircle2, XCircle, CircleAlert, Plus, Trash2, Pencil, SlidersHorizontal,
  ClipboardList, GraduationCap, BarChart3, Sparkles, Mail, LockKeyhole, Eye,
  EyeOff, RefreshCw, CalendarCheck2, MapPin, Wifi, Monitor, Wind, Armchair,
  Check, X, Send, MessageSquare, ListChecks, Sun, Moon, ChevronDown, BellRing, Navigation, LocateFixed, Layers, RotateCcw, ArrowUp, ArrowDown, Footprints, Building, DoorClosed, Accessibility, Info, AlertTriangle, BookOpen
} from 'lucide-react';
import RoomImage from './RoomImage.jsx';
import ChatWidget from './ChatWidget.jsx';
import SuperAdminConsole from './SuperAdminConsole.jsx';
import DashboardAnalytics from './DashboardAnalytics.jsx';
import OnboardingGuide, { OnboardingGuideLibrary, getPageGuideForTab, getPageGuidesForRole } from './OnboardingGuide.jsx';
import { parseApiTimestamp, formatManilaTime, formatManilaDate, formatManilaDateTime, manilaTodayISO, manilaCurrentMinutes } from './utils/time.js';
import {
  RESERVATION_WINDOW_START_MINUTES,
  RESERVATION_WINDOW_END_MINUTES,
  RESERVATION_WINDOW_MESSAGE,
  RESERVATION_WINDOW_SYNC_ERROR,
  isWithinReservationWindow
} from '../shared/reservation-window.js';
import { elapsedUsageSeconds, isWithinApprovedUsageWindow } from '../shared/room-usage.js';
import { campusIntervalsOverlap } from '../shared/campus-calendar.js';
import { calculateCalendarPopupPosition } from './utils/calendar-popup.js';
import './styles.css';
import './calm-campus.css';

const API = import.meta.env.VITE_API_URL || '';
const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const emptyForm = {
  orgName:'',
  eventType:'Academic Lecture',
  date:'',
  startTime:'09:00 AM',
  endTime:'10:00 AM',
  attendees:20,
  purpose:''
};

async function api(path, options={}) {
  let token='';
  try{ token=localStorage.getItem('orgroom-session')||''; }catch{}
  const res = await fetch(`${API}${path}`, {
    cache:'no-store',
    headers:{
      'Content-Type':'application/json',
      ...(token?{Authorization:`Bearer ${token}`}:{ }),
      ...(options.headers||{})
    },
    ...options
  });
  const body = await res.json().catch(()=>({}));
  if(!res.ok) {
    if(res.status===401 && path!=='/api/auth/me'){ try{localStorage.removeItem('orgroom-session');}catch{} }
    const error = new Error(body.message || body.detail || 'Request failed.');
    error.status = res.status;
    error.data = body;
    throw error;
  }
  return body;
}

function initials(name='User'){
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0,2)
    .map(x=>x[0])
    .join('')
    .toUpperCase() || 'U';
}

function statusClass(status){
  return String(status||'').toLowerCase();
}

const hasAdminAccess = role => ['admin','super_admin'].includes(String(role||'').toLowerCase());
const isSuperAdmin = role => String(role||'').toLowerCase()==='super_admin';
const displayRole = role => isSuperAdmin(role)?'Super Admin':String(role||'').toLowerCase()==='admin'?'Admin':'Teacher';

function RoleIdentity({role}){
  const normalized=String(role||'teacher').toLowerCase();
  const superAdmin=normalized==='super_admin';
  const admin=normalized==='admin';
  const Icon=superAdmin?Crown:admin?ShieldCheck:GraduationCap;
  const label=displayRole(normalized);
  const description=superAdmin?'Highest system authority':admin?'Operational administrator':'Academic room requester';
  return <div className={`role-identity role-identity-${superAdmin?'super-admin':admin?'admin':'teacher'}`} aria-label={`Authenticated role: ${label}`}>
    <span className="role-identity-icon"><Icon size={21}/></span>
    <span className="role-identity-copy"><b>{label}</b><small>{description}</small></span>
  </div>;
}

function parseTime(v){
  const m=String(v||'').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);

  if(!m) return NaN;

  let h=+m[1];
  let min=+m[2];

  if(m[3].toUpperCase()==='PM'&&h!==12) h+=12;
  if(m[3].toUpperCase()==='AM'&&h===12) h=0;

  return h*60+min;
}

function localTodayISO(){ return manilaTodayISO(); }
function availabilityForRoom(
  room,
  {
    weekly = [],
    reservations = [],
    dateISO = localTodayISO(),
    now = new Date(),
    calendarIndicators = true
  } = {}
) {
  const name = String(room?.name || room?._displayName || '').toLowerCase();

  if (
    calendarIndicators &&
    name.includes('church')
  ) {
    return { key: 'available', status: 'AVAILABLE', intervals: [] };
  }

  if (room?.scheduleConfigured === false) {
    return { key: 'unavailable', status: 'SCHEDULE NOT CONFIGURED', intervals: [] };
  }

  const facilityStatus = String(room?.status || 'AVAILABLE').toUpperCase();

  if (
    ['MAINTENANCE', 'INACTIVE', 'CLOSED', 'DISABLED', 'UNAVAILABLE']
      .includes(facilityStatus)
  ) {
    return { key: 'unavailable', status: 'UNAVAILABLE', intervals: [] };
  }

  const dayName = new Date(`${dateISO}T12:00:00Z`)
    .toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: 'UTC'
    });

  const toMinutes = value => {
    const m = String(value || '')
      .trim()
      .match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);

    if (!m) return NaN;

    let h = Number(m[1]);
    const min = Number(m[2]);

    if (min > 59) return NaN;

    const ap = m[3]?.toUpperCase();

    if (ap) {
      if (h < 1 || h > 12) return NaN;
      if (ap === 'PM' && h !== 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
    }

    return h * 60 + min;
  };

  const intervals = [];

  // Only schedule and reservation periods inside the permitted
  // reservation window contribute to room availability indicators.
  const addWithinWindow = (start, end, status) => {
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start
    ) {
      return;
    }

    const clippedStart = Math.max(
      start,
      RESERVATION_WINDOW_START_MINUTES
    );

    const clippedEnd = Math.min(
      end,
      RESERVATION_WINDOW_END_MINUTES
    );

    if (clippedEnd > clippedStart) {
      intervals.push([clippedStart, clippedEnd, status]);
    }
  };

  (weekly || [])
    .filter(x =>
      Number(x.facilityId) === Number(room.id) &&
      x.dayOfWeek === dayName &&
      (!x.termStart || dateISO >= x.termStart) &&
      (!x.termEnd || dateISO <= x.termEnd)
    )
    .forEach(x => {
      addWithinWindow(
        toMinutes(x.startTime),
        toMinutes(x.endTime),
        'SCHEDULED'
      );
    });

  (reservations || [])
    .filter(x =>
      x.date === dateISO &&
      (x.status === 'APPROVED' || x.status === 'PENDING') &&
      (
        (x.facilityId && Number(x.facilityId) === Number(room.id)) ||
        (
          !x.facilityId &&
          String(x.roomName).toLowerCase() === String(room.name).toLowerCase() &&
          String(x.building).toLowerCase() === String(room.building).toLowerCase()
        )
      )
    )
    .forEach(x => {
      const parts = String(x.timeSlot || '')
        .split(/\s*(?:-|–|—|to)\s*/i);

      addWithinWindow(
        toMinutes(parts[0]),
        toMinutes(parts[1]),
        x.status
      );
    });

  const nowMinutes = manilaCurrentMinutes(now);

  const active = intervals.some(([a, b, status]) =>
    status === 'APPROVED' &&
    dateISO === localTodayISO() &&
    a <= nowMinutes &&
    nowMinutes < b
  );

  const pending = intervals.some(([, , status]) => status === 'PENDING');

  if (active) {
    return { key: 'unavailable', status: 'OCCUPIED', intervals };
  }

  if (pending || intervals.length) {
    return { key: 'limited', status: 'LIMITED', intervals };
  }

  return { key: 'available', status: 'AVAILABLE', intervals: [] };
}
function prettyDate(v){
  if(!v) return '';

  const d=new Date(`${v}T12:00:00Z`);

  return d.toLocaleDateString('en-US',{
    month:'short',
    day:'numeric',
    year:'numeric',
    timeZone:'UTC'
  });
}


/* ============================================================
   AUTHENTICATION
   ============================================================ */

function Auth({onLogin}){
  const [mode,setMode]=useState('login');
  const [step,setStep]=useState('form');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [code,setCode]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [info,setInfo]=useState('');
  const [resendBusy,setResendBusy]=useState(false);
  const submitLock=React.useRef(false);

  const reset=()=>{setStep('form');setCode('');setError('');setInfo('');};

  const resendCode=async()=>{
    setResendBusy(true);setError('');setInfo('');
    try{
      const r=await api('/api/auth/verification/resend',{method:'POST',body:JSON.stringify({email,purpose:'login'})});
      setInfo(r.message);
    }catch(e){setError(e.message);}
    finally{setResendBusy(false);}
  };

  const submit=async()=>{
    if(busy||submitLock.current)return;
    submitLock.current=true;
    setBusy(true);setError('');setInfo('');
    try{
      if(mode==='login'){
        if(step==='form'){
          const r=await api('/api/auth/login/request-code',{method:'POST',body:JSON.stringify({email,password})});
          if(r.verified&&r.user){try{localStorage.setItem('orgroom-session',r.token||'');}catch{}onLogin(r.user);return;}
          setStep('code');setInfo(r.message);
        }else{
          const r=await api('/api/auth/login/verify',{method:'POST',body:JSON.stringify({email,code})});
          try{localStorage.setItem('orgroom-session',r.token||'');}catch{}
          onLogin(r.user);
        }
      }else if(step==='form'){
        const r=await api('/api/auth/forgot-password/request-code',{method:'POST',body:JSON.stringify({email})});
        setStep('reset');setInfo(r.message);
      }else{
        await api('/api/auth/forgot-password/reset',{method:'POST',body:JSON.stringify({email,code,newPassword})});
        setMode('login');setStep('form');setPassword('');setNewPassword('');setCode('');setInfo('Password updated. You can sign in now.');
      }
    }catch(e){setError(e.message);}
    finally{submitLock.current=false;setBusy(false);}
  };

  const title=mode==='login'&&step==='code'?'Verify your email':mode==='login'?'Welcome Back':'Reset your password';
  return (
    <div className="auth-page">
      <div className="auth-art">
        <div className="brand brand-lg"><div className="brand-mark"><img src="/icons/orgroom.svg" alt="" aria-hidden="true"/></div><div><b>RÉROOM</b><span>Facility Reservation Platform</span></div></div>
        <div className="art-copy">
          <span className="eyebrow">CARD-MRI DEVELOPMENT INSTITUTE, INC.</span>
          <h1>Campus spaces,<br/><em>made easier to manage.</em></h1>
          <p>Find available rooms, check schedules, and manage reservations.</p>
        </div>
      </div>
      <div className="auth-card">
        <div className="mobile-brand brand"><div className="brand-mark"><img src="/icons/orgroom.svg" alt="" aria-hidden="true"/></div><div><b>RÉROOM</b><span>Facility Reservation Platform</span></div></div>
        <div className="auth-head">
          <span className="eyebrow">SECURE CAMPUS ACCESS</span>
          <h2>{title}</h2>
          <p>{mode==='login'&&step==='code'?'We sent a verification code to your email address. Enter it below to continue.':mode==='login'?'Sign in with your registered account to access the RÉROOM facility reservation portal.':'We will verify your email before changing the password.'}</p>
        </div>
        <form className="auth-action-form" onSubmit={e=>{e.preventDefault();if(!busy)submit();}}>
        {error&&<div className="alert danger"><CircleAlert/>{error}</div>}
        {info&&<div className="alert success"><CheckCircle2/>{info}</div>}
        {mode==='login'&&step==='form'&&(
          <div className="form-stack">
            <label>Email<input value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@cmdi.edu.ph" type="email" autoComplete="username" required/></label>
            <label>Password<div className="input-icon"><LockKeyhole/><input value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" type={show?'text':'password'} autoComplete="current-password" required/><button type="button" onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></label>
            <button type="button" className="link-button" onClick={()=>{setMode('forgot');reset();}}>Forgot password?</button>
          </div>
        )}
        {mode==='forgot'&&step==='form'&&<div className="form-stack"><label>Email<input value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@cmdi.edu.ph" type="email"/></label></div>}
        {mode==='login'&&step==='code'&&(
          <div className="form-stack">
            <label>Verification code<input className="code-input" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000" maxLength={6}/></label>
            <small>We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.</small>
            <button type="button" className="auth-link-button" disabled={resendBusy} onClick={resendCode}>{resendBusy?'Sending…':'Resend Code'}</button>
          </div>
        )}
        {mode==='forgot'&&step==='reset'&&(
          <div className="form-stack">
            <label>Verification code<input className="code-input" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000" maxLength={6}/></label>
            <label>New password<input value={newPassword} onChange={e=>setNewPassword(e.target.value)} type="password" placeholder="At least 8 characters" autoComplete="new-password"/></label>
          </div>
        )}
        <button type="submit" className="primary-btn auth-submit" disabled={busy}>{busy?'Please wait…':mode==='login'?(step==='code'?'Verify & Sign in':'Sign in'):(step==='reset'?'Reset password':'Send code')}<ChevronRight/></button>
        </form>
        <div className="auth-switch">{mode==='login'?<span>Accounts are created by authorized RÉROOM administrators.</span>:<>Back to <button type="button" onClick={()=>{setMode('login');reset();}}>Sign in</button></>}</div>
      </div>
    </div>
  );
}

/* ============================================================
   REUSABLE CONFIRMATION DIALOG
   ============================================================ */
function ConfirmationDialog({open,title,description,confirmLabel='CONFIRM',cancelLabel='CANCEL',severity='normal',loading=false,error='',onCancel,onConfirm}){
  const cancelRef=React.useRef(null);
  useEffect(()=>{
    if(!open) return;
    const previous=document.activeElement;
    const timer=setTimeout(()=>cancelRef.current?.focus(),0);
    const onKeyDown=e=>{
      if(e.key==='Escape'){e.preventDefault();if(!loading)onCancel();return;}
      if(e.key==='Tab'){
        const nodes=[cancelRef.current,document.getElementById('orgroom-confirm-confirm')].filter(Boolean);
        if(nodes.length<2)return;
        const index=nodes.indexOf(document.activeElement);
        if(e.shiftKey&&index<=0){e.preventDefault();nodes[nodes.length-1].focus();}
        else if(!e.shiftKey&&index===nodes.length-1){e.preventDefault();nodes[0].focus();}
      }
    };
    document.addEventListener('keydown',onKeyDown);
    return()=>{clearTimeout(timer);document.removeEventListener('keydown',onKeyDown);previous?.focus?.();};
  },[open,loading,onCancel]);
  if(!open)return null;
  return <div className="modal-backdrop confirmation-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!loading)onCancel();}}>
    <div className={`modal confirmation-modal ${severity==='danger'?'confirmation-danger':''}`} role="dialog" aria-modal="true" aria-labelledby="orgroom-confirm-title" aria-describedby="orgroom-confirm-description" onMouseDown={e=>e.stopPropagation()}>
      <div className={`confirmation-icon ${severity==='danger'?'danger':''}`} aria-hidden="true">{severity==='danger'?<AlertTriangle/>:<CircleAlert/>}</div>
      <div className="confirmation-copy"><h2 id="orgroom-confirm-title">{title}</h2><p id="orgroom-confirm-description">{description}</p>{error&&<div className="confirmation-error" role="alert"><CircleAlert/><span>{error}</span></div>}</div>
      <div className="confirmation-actions">
        <button ref={cancelRef} type="button" className="outline-btn" onClick={onCancel} disabled={loading}>{cancelLabel}</button>
        <button id="orgroom-confirm-confirm" type="button" className={severity==='danger'?'danger-btn':'primary-btn'} onClick={onConfirm} disabled={loading}>{loading?<><RefreshCw className="spin"/> Processing…</>:confirmLabel}</button>
      </div>
    </div>
  </div>;
}

/* ============================================================
   SIDEBAR
   ============================================================ */

function Sidebar({
  tab,
  setTab,
  user,
  onLogout,
  mobileOpen,
  setMobileOpen,
  sidebarCollapsed,
  setSidebarCollapsed
}){

  const items =
    hasAdminAccess(user.role)
      ? [
          ['home','Overview',LayoutDashboard],
          ['calendar','Calendar',CalendarDays],
          ['rooms','Available Rooms',DoorOpen],
          ['reservations','Reservations',ClipboardList],
          ['requests','Requests',ShieldCheck],
          ['person-finder','Person Finder',Users],
        ]
      : [
          ['home','Overview',LayoutDashboard],
          ['calendar','Calendar',CalendarDays],
          ['rooms','Available Rooms',DoorOpen],
          ['reservations','My reservations',ClipboardList],
          ['person-finder','Person Finder',Users],
        ];

  return (
    <aside className={`sidebar ${mobileOpen?'open':''} ${sidebarCollapsed?'collapsed':''}`}>

      <div className="side-brand brand">

        <div className="brand-mark">
          <img src="/icons/orgroom.svg" alt="" aria-hidden="true"/>
        </div>

        <div className="brand-copy">
          <b>RÉROOM</b>
          <span>Campus operations</span>
        </div>

        <button
          className="sidebar-collapse-btn"
          onClick={()=>setSidebarCollapsed(v=>!v)}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!sidebarCollapsed}
        >
          {sidebarCollapsed ? <ChevronRight/> : <ChevronLeft/>}
        </button>

        <button
          className="mobile-close"
          onClick={()=>setMobileOpen(false)}
        >
          <X/>
        </button>

      </div>


      <div className="side-label">
        Workspace
      </div>


      <nav data-guide-target="navigation">

        {items.map(([id,label,Icon])=>(
          <button
            key={id}
            data-guide-target={`nav-${id}`}
            className={tab===id?'active':''}
            title={sidebarCollapsed ? label : undefined}
            onClick={()=>{
              setTab(id);
              setMobileOpen(false);
            }}
          >
            <Icon/>
            <span>{label}</span>

            {id==='requests' && (
              <span className="nav-dot">
                !
              </span>
            )}

          </button>
        ))}

      </nav>


      <div className="side-spacer"/>


      <div
        className="side-profile"
        onClick={()=>{
          setTab('profile');
          setMobileOpen(false);
        }}
      >

        <div className="avatar">
          {initials(user.name)}
        </div>

        <div className="side-user">
          <b>{user.name}</b>
          <span>
            {displayRole(user.role)} · {user.org}
          </span>
        </div>

        <Settings/>

      </div>


      <button
        className="logout-btn"
        onClick={onLogout}
      >
        <LogOut/>
        <span>Sign out</span>
      </button>

    </aside>
  );
}


/* ============================================================
   ADMIN SIDEBAR
   ============================================================ */

/* ============================================================
   ANDROID / MOBILE NAVIGATION
   Keeps the full desktop navigation intact while providing a
   native-app-style bottom navigation on small Android screens.
   ============================================================ */

function MobileBottomNav({tab,setTab,user}){
  const items = isSuperAdmin(user.role)
    ? [
        ['home','Home',LayoutDashboard],
        ['schedule-maker','Schedule',CalendarDays],
        ['facility-management','Facilities',Building2],
        ['reservations','Records',ClipboardList],
        ['user-management','Accounts',Users],
        ['profile','Profile',UserRound]
      ]
    : hasAdminAccess(user.role)
    ? [
        ['home','Home',LayoutDashboard],
        ['requests','Requests',ShieldCheck],
        ['reservations','Reservations',ClipboardList],
        ['person-finder','Finder',Users],
        ['rooms','Rooms',DoorOpen],
        ['profile','Profile',UserRound]
      ]
    : [
        ['home','Home',LayoutDashboard],
        ['calendar','Calendar',CalendarDays],
        ['rooms','Rooms',DoorOpen],
        ['reservations','Reservations',ClipboardList],
        ['person-finder','Finder',Users],
        ['profile','Profile',UserRound]
      ];

  return (
    <nav className="mobile-bottom-nav" data-guide-target="navigation" style={{'--mobile-nav-count':items.length}} aria-label="Mobile navigation">
      {items.map(([id,label,Icon])=>(
        <button
          key={id}
          data-guide-target={`nav-${id}`}
          className={tab===id?'active':''}
          onClick={()=>setTab(id)}
          aria-label={label}
        >
          <span className="mobile-nav-icon">
            <Icon/>
            {id==='requests' && <i/>}
          </span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}


function AdminSidebar({
  tab,
  setTab,
  user,
  onLogout,
  mobileOpen,
  setMobileOpen,
  sidebarCollapsed,
  setSidebarCollapsed
}){

  const items=[
    ['home','Dashboard',LayoutDashboard],
    ['requests','Teacher requests',ShieldCheck],
    ['reservations','Reservations',ClipboardList],
    ['rooms','Room availability',DoorOpen],
    ['person-finder','Person Finder',Users],
    ['calendar','Room calendar',CalendarDays],
    ['room-usage','Room Usage Check',ShieldCheck],
  ];

  const pendingCount=0;

  return (
    <aside className={`sidebar admin-sidebar ${mobileOpen?'open':''} ${sidebarCollapsed?'collapsed':''}`}>

      <div className="admin-brand-block">
        <div className="side-brand brand">
          <div className="brand-mark admin-brand-mark">
            <img src="/icons/orgroom.svg" alt="" aria-hidden="true"/>
          </div>
          <div className="brand-copy">
            <b>RÉROOM</b>
            <span>Reservation operations</span>
          </div>
          <button
            className="sidebar-collapse-btn"
            onClick={()=>setSidebarCollapsed(v=>!v)}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
          >
            {sidebarCollapsed ? <ChevronRight/> : <ChevronLeft/>}
          </button>
          <button
            className="mobile-close"
            onClick={()=>setMobileOpen(false)}
          >
            <X/>
          </button>
        </div>

        <div className="admin-role-badge">
          <ShieldCheck/>
          <span>Administrator</span>
        </div>
      </div>

      <div className="side-label">Reservation operations</div>

      <nav data-guide-target="navigation">
        {items.map(([id,label,Icon])=>(
          <button
            key={id}
            data-guide-target={`nav-${id}`}
            className={tab===id?'active':''}
            title={sidebarCollapsed ? label : undefined}
            onClick={()=>{
              setTab(id);
              setMobileOpen(false);
            }}
          >
            <Icon/>
            <span>{label}</span>
            {id==='requests' && pendingCount>0 && (
              <span className="nav-dot">{pendingCount}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="admin-side-summary">
        <span>ADMIN WORKSPACE</span>
        <b>Reservation approval and monitoring.</b>
        <p>Review Teacher requests, monitor room usage, and coordinate daily operations.</p>
      </div>

      <div className="side-spacer"/>

      <div
        className="side-profile admin-side-profile"
        onClick={()=>{
          setTab('profile');
          setMobileOpen(false);
        }}
      >
        <div className="avatar">{initials(user.name)}</div>
        <div className="side-user">
          <b>{user.name}</b>
          <span>{displayRole(user.role)} · {user.org}</span>
        </div>
        <Settings/>
      </div>

      <button className="logout-btn" onClick={onLogout}>
        <LogOut/>
        <span>Sign out</span>
      </button>

    </aside>
  );
}


function SuperAdminSidebar({
  tab, setTab, user, onLogout, mobileOpen, setMobileOpen,
  sidebarCollapsed, setSidebarCollapsed
}) {
  const items = [
    ['home','System dashboard',LayoutDashboard],
    ['facility-management','Facility management',Building2],
    ['schedule-maker','Schedule Maker',CalendarDays],
    ['reservations','Reservation oversight',ClipboardList],
    ['user-management','Admin & Teacher accounts',Users],
    ['system-settings','System settings',Settings],
    ['audit-log','Audit logs',ClipboardList],
    ['person-finder','Person Finder',Users],
  ];
  return (
    <aside className={`sidebar admin-sidebar super-admin-sidebar ${mobileOpen?'open':''} ${sidebarCollapsed?'collapsed':''}`}>
      <div className="admin-brand-block">
        <div className="side-brand brand">
          <div className="brand-mark admin-brand-mark"><img src="/icons/orgroom.svg" alt="" aria-hidden="true"/></div>
          <div className="brand-copy"><b>RÉROOM</b><span>System management</span></div>
          <button className="sidebar-collapse-btn" onClick={()=>setSidebarCollapsed(v=>!v)} title={sidebarCollapsed?'Expand sidebar':'Collapse sidebar'} aria-label={sidebarCollapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!sidebarCollapsed}>{sidebarCollapsed?<ChevronRight/>:<ChevronLeft/>}</button>
          <button className="mobile-close" onClick={()=>setMobileOpen(false)}><X/></button>
        </div>
        <div className="admin-role-badge admin-role-badge-super"><Crown/><span>Super Administrator</span></div>
      </div>
      <div className="side-label">System & facility management</div>
      <nav data-guide-target="navigation">
        {items.map(([id,label,Icon])=>(
          <button key={id} data-guide-target={`nav-${id}`} className={tab===id?'active':''} title={sidebarCollapsed?label:undefined} onClick={()=>{setTab(id);setMobileOpen(false);}}>
            <Icon/><span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="admin-side-summary super-admin-side-summary">
        <span>SUPER ADMIN WORKSPACE</span>
        <b>System and facility management.</b>
        <p>Oversee facilities, schedules, accounts, configuration, and system activity.</p>
      </div>
      <div className="side-spacer"/>
      <div className="side-profile admin-side-profile" onClick={()=>{setTab('profile');setMobileOpen(false);}}>
        <div className="avatar">{initials(user.name)}</div>
        <div className="side-user"><b>{user.name}</b><span>Super Admin · {user.org}</span></div>
        <Settings/>
      </div>
      <button className="logout-btn" onClick={onLogout}><LogOut/><span>Sign out</span></button>
    </aside>
  );
}

/* ============================================================
   GLOBAL SMART SEARCH
   Uses the authenticated API and existing RÉROOM destinations.
   ============================================================ */
function HighlightMatch({ value='', query='' }) {
  const text=String(value ?? '');
  const terms=String(query||'').trim().split(/\s+/).filter(Boolean);
  if(!terms.length) return text;
  const escaped=terms.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const matcher=new RegExp(`(${escaped.join('|')})`,'ig');
  return text.split(matcher).map((part,index)=>
    terms.some(term=>part.toLowerCase()===term.toLowerCase())
      ? <mark className="global-search-highlight" key={`${part}-${index}`}>{part}</mark>
      : <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>
  );
}

function searchGroups(data={}){
  return [
    {key:'rooms',title:'ROOMS',items:data.rooms||[]},
    {key:'availableRooms',title:'AVAILABLE ROOMS',items:data.availableRooms||[]},
    {key:'people',title:'PEOPLE',items:data.people||[]},
    {key:'pages',title:'PAGES',items:data.pages||[]}
  ].filter(group=>group.items.length);
}

function SearchResultIcon({item}){
  if(item.type==='room') return <DoorOpen/>;
  if(item.type==='available_room') return <CheckCircle2/>;
  if(item.type==='person') return <UserRound/>;
  if(item.tab==='calendar') return <CalendarDays/>;
  if(item.tab==='reservations' || item.tab==='requests') return <ClipboardList/>;
  if(item.tab==='user-management') return <Users/>;
  if(item.tab==='profile') return <UserRound/>;
  return <LayoutDashboard/>;
}

function SearchResultRow({item,query,onSelect,active=false}){
  const availability=item.availabilityStatus;
  const availabilityLabel=availability==='AVAILABLE'?'Available now':availability==='OCCUPIED'?'Occupied':availability==='PENDING'?'Pending request':availability==='UNAVAILABLE'?'Unavailable':availability==='OUTSIDE_HOURS'?'Outside operating hours':availability==='UNKNOWN'?'Availability unverified':'';
  return (
    <button
      type="button"
      className={`global-search-result ${active?'active':''}`}
      role="option"
      aria-selected={active}
      onMouseDown={event=>event.preventDefault()}
      onClick={()=>onSelect(item)}
    >
      {(item.type==='room'||item.type==='available_room') ? (
        <RoomImage
          room={{
            id:item.id,
            name:item.roomName||item.title,
            building:item.building,
            type:item.facilityType,
            imageUrl:item.imageUrl
          }}
          className="global-search-room-image"
        />
      ) : (
        <span className={`global-search-result-icon ${item.type==='available_room'?'available':''}`}>
          <SearchResultIcon item={item}/>
        </span>
      )}
      <span className="global-search-result-copy">
        <b><HighlightMatch value={item.title} query={query}/></b>
        {item.description && <small><HighlightMatch value={item.description} query={query}/></small>}
      </span>
      <span className="global-search-result-meta">
        {availabilityLabel && <small className={`search-availability ${String(availability).toLowerCase()}`}>{availabilityLabel}</small>}
        {item.role && <small>{item.role}</small>}
        <span className="global-search-category">{item.type==='available_room'?'AVAILABLE':item.type==='room'?'ROOM':item.type==='person'?'PERSON':'PAGE'}</span>
      </span>
    </button>
  );
}

function SearchResultGroups({data,query,onSelect,activeIndex=-1}){
  const groups=searchGroups(data);
  let index=0;
  if(!groups.length) return <div className="global-search-empty"><Search/><span>No matching results found.</span></div>;
  return groups.map(group=>(
    <section className="global-search-group" key={group.key}>
      <div className="global-search-group-title">{group.title}<span>{group.items.length}</span></div>
      {group.items.map(item=>{
        const current=index++;
        return <SearchResultRow key={`${item.type}-${item.id||item.tab||item.title}`} item={item} query={query} onSelect={onSelect} active={current===activeIndex}/>;
      })}
    </section>
  ));
}

function GlobalSearch({user,onSelect,onSubmit}){
  const [query,setQuery]=useState('');
  const [results,setResults]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [open,setOpen]=useState(false);
  const [mobileOpen,setMobileOpen]=useState(false);
  const [activeIndex,setActiveIndex]=useState(-1);
  const wrapperRef=React.useRef(null);
  const inputRef=React.useRef(null);
  const requestSequence=React.useRef(0);
  const flatResults=React.useMemo(()=>searchGroups(results||{}).flatMap(group=>group.items),[results]);
  const trimmed=query.trim();

  useEffect(()=>{
    if(trimmed.length<2){
      setResults(null);setLoading(false);setError('');setActiveIndex(-1);
      return;
    }
    const sequence=++requestSequence.current;
    const controller=new AbortController();
    setLoading(true);setError('');setResults(null);setActiveIndex(-1);
    const timer=setTimeout(()=>{
      api(`/api/search?q=${encodeURIComponent(trimmed)}`,{signal:controller.signal})
        .then(data=>{if(sequence===requestSequence.current){setResults(data);setLoading(false);setError('');}})
        .catch(e=>{if(e.name!=='AbortError' && sequence===requestSequence.current){setResults(null);setLoading(false);setError(e.message||'Search is temporarily unavailable.');}});
    },300);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[trimmed]);

  useEffect(()=>{
    const handlePointerDown=event=>{
      if(wrapperRef.current && !wrapperRef.current.contains(event.target)){
        setOpen(false);setMobileOpen(false);setActiveIndex(-1);
      }
    };
    document.addEventListener('pointerdown',handlePointerDown);
    return ()=>document.removeEventListener('pointerdown',handlePointerDown);
  },[]);

  useEffect(()=>{
    if(mobileOpen) requestAnimationFrame(()=>inputRef.current?.focus());
  },[mobileOpen]);

  const choose=item=>{
    setOpen(false);setMobileOpen(false);setActiveIndex(-1);
    onSelect?.(item);
  };
  const submit=()=>{
    if(!trimmed)return;
    setOpen(false);setMobileOpen(false);setActiveIndex(-1);
    onSubmit?.(trimmed);
  };
  const clear=()=>{setQuery('');setResults(null);setError('');setOpen(false);setActiveIndex(-1);inputRef.current?.focus();};
  const handleKeyDown=event=>{
    if(event.key==='ArrowDown'){
      event.preventDefault();setOpen(true);
      if(flatResults.length)setActiveIndex(current=>current<0?0:(current+1)%flatResults.length);
    }else if(event.key==='ArrowUp'){
      event.preventDefault();setOpen(true);
      if(flatResults.length)setActiveIndex(current=>current<=0?flatResults.length-1:current-1);
    }else if(event.key==='Enter'){
      event.preventDefault();
      if(open && activeIndex>=0 && flatResults[activeIndex]) choose(flatResults[activeIndex]);
      else submit();
    }else if(event.key==='Escape'){
      setOpen(false);setMobileOpen(false);setActiveIndex(-1);
    }
  };
  const showPanel=open && trimmed.length>=2;
  const inputMarkup=(compact=false)=>(
    <div className={`global-search-field ${compact?'compact':''}`}>
      <Search aria-hidden="true"/>
      <input
        ref={inputRef}
        value={query}
        onChange={event=>{setQuery(event.target.value);setOpen(true);}}
        onFocus={()=>{if(trimmed.length>=2)setOpen(true);}}
        onKeyDown={handleKeyDown}
        placeholder="Search rooms, people, and availability..."
        aria-label="Search rooms, people, and availability"
        aria-autocomplete="list"
        aria-expanded={showPanel}
        autoComplete="off"
      />
      {query && <button type="button" className="global-search-clear" onClick={clear} aria-label="Clear search" title="Clear search"><X/></button>}
    </div>
  );
  const suggestionPanel=showPanel && (
    <div className="global-search-dropdown" role="listbox" aria-label="Search suggestions">
      <div className="global-search-dropdown-head"><span>SEARCH SUGGESTIONS</span>{loading&&<span className="global-search-loading"><i/> Searching</span>}</div>
      {loading ? <div className="global-search-message"><span className="global-search-spinner"/> Finding matching RÉROOM records…</div> : error ? <div className="global-search-message error">{error}</div> : results ? <SearchResultGroups data={results} query={trimmed} onSelect={choose} activeIndex={activeIndex}/> : null}
      {!loading && !error && results && <button type="button" className="global-search-all-results" onMouseDown={event=>event.preventDefault()} onClick={submit}>View all search results <ChevronRight/></button>}
    </div>
  );

  return (
    <div className="global-search" ref={wrapperRef}>
      <div className="global-search-desktop">{inputMarkup(false)}{!mobileOpen&&suggestionPanel}</div>
      <button type="button" className="global-search-mobile-toggle" aria-label="Open global search" title="Search" onClick={()=>{setMobileOpen(true);setOpen(true);}}><Search/></button>
      {mobileOpen && <div className="global-search-mobile-panel"><div className="global-search-mobile-head">{inputMarkup(true)}<button type="button" className="global-search-mobile-close" onClick={()=>{setMobileOpen(false);setOpen(false);}} aria-label="Close search"><X/></button></div>{suggestionPanel}</div>}
    </div>
  );
}

function PersonFinder({user,initialSearch=''}){
  const [query,setQuery]=useState(initialSearch||'');
  useEffect(()=>{if(initialSearch)setQuery(initialSearch);},[initialSearch]);
  const [people,setPeople]=useState([]);
  const [selected,setSelected]=useState(null);
  const [detail,setDetail]=useState(null);
  const [loading,setLoading]=useState(false);
  const [detailLoading,setDetailLoading]=useState(false);
  const [error,setError]=useState('');
  const detailRequestRef=useRef(0);

  useEffect(()=>{
    const trimmed=query.trim();
    if(trimmed.length<2){setPeople([]);setError('');setLoading(false);return;}
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      setLoading(true);setError('');
      api(`/api/person-finder/people?q=${encodeURIComponent(trimmed)}`,{signal:controller.signal})
        .then(data=>{setPeople(data.people||[]);setLoading(false);})
        .catch(err=>{if(err.name!=='AbortError'){setError(err.message||'Unable to search personnel.');setLoading(false);}});
    },280);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query]);

  const loadPerson=async(person,{silent=false}={})=>{
    if(!person)return;
    const requestId=++detailRequestRef.current;
    setSelected(person);
    if(!silent){setDetail(null);setDetailLoading(true);}
    setError('');
    try{
      const endpoint=person.scheduleOnly
        ? `/api/person-finder/schedule-teacher?name=${encodeURIComponent(person.name)}`
        : `/api/person-finder/people/${encodeURIComponent(person.id)}`;
      const result=await api(endpoint);
      if(requestId!==detailRequestRef.current)return;
      setDetail(result);
    }catch(err){
      if(requestId===detailRequestRef.current)setError(err.message||'Unable to load this person’s scheduled locations.');
    }finally{
      if(requestId===detailRequestRef.current)setDetailLoading(false);
    }
  };

  useEffect(()=>{
    if(!selected)return;
    const refresh=()=>loadPerson(selected,{silent:true});
    const timer=setInterval(refresh,20000);
    const onSystemChange=()=>refresh();
    window.addEventListener('reroom-system-change',onSystemChange);
    return()=>{clearInterval(timer);window.removeEventListener('reroom-system-change',onSystemChange);};
  },[selected?.id,selected?.name,selected?.scheduleOnly]);

  const clearSelection=()=>{detailRequestRef.current++;setSelected(null);setDetail(null);setDetailLoading(false);setError('');};
  const ReservationCard=({item})=>{
    const status=String(item.approvalStatus||'SCHEDULED').toUpperCase();
    const statusLabel=status==='APPROVED'?'APPROVED':status==='PENDING'?'PENDING':'RECURRING CLASS';
    return <article className={`pf-reservation-card ${item.scheduleType==='WEEKLY'?'weekly-schedule':''}`}>
      <div className="pf-reservation-date"><CalendarDays size={16}/><b>{formatManilaDate(`${item.date}T12:00:00+08:00`)}</b><span className={`campus-approval ${status.toLowerCase()}`}>{statusLabel}</span></div>
      <div className="pf-reservation-place"><MapPin size={17}/><div><b>{item.roomName||'Room not specified'}</b><span>{item.building||'Building not specified'}{item.floor?` · ${item.floor}`:''}</span></div></div>
      <div className="pf-reservation-time"><Clock3 size={15}/>{item.startTime||'Time not specified'} – {item.endTime||'Time not specified'}</div>
      {(item.activityName||item.purpose)&&<div className="pf-reservation-activity"><b>{item.activityName||item.purpose}</b>{item.activityDetails&&<small>{item.activityDetails}</small>}</div>}
      {item.scheduleType==='WEEKLY'&&<small className="pf-schedule-source">From the existing weekly room timetable</small>}
    </article>;
  };
  const groupByDate=items=>(items||[]).reduce((groups,item)=>{(groups[item.date] ||= []).push(item);return groups;},{});
  const previousGroups=groupByDate(detail?.previous);
  const upcomingGroups=groupByDate(detail?.upcoming);
  const renderGroups=(groups,items)=>Object.entries(groups).sort(([a],[b])=>a.localeCompare(b)).map(([date,dateItems])=>{
    const dayName=new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'Asia/Manila'}).format(new Date(`${date}T12:00:00+08:00`));
    return <section className="pf-date-group" key={date}>
      <div className="pf-date-group-heading"><b>{dayName}</b><span>{formatManilaDate(`${date}T12:00:00+08:00`)}</span><small>{dateItems.length} {dateItems.length===1?'schedule':'schedules'}</small></div>
      <div className="pf-upcoming-items">{dateItems.map(item=><ReservationCard key={`${item.scheduleType||'reservation'}-${item.id}`} item={item}/>)}</div>
    </section>;
  });

  return <div className="page person-finder-page">
    <div className="pf-privacy-note"><Info size={17}/><span>Person Finder shows <b>scheduled room locations only</b>. A timetable or approved reservation does not confirm physical presence.</span></div>
    <section className="pf-search-panel">
      <div className="pf-search-heading"><div className="pf-search-icon"><Users size={22}/></div><div><h2>Find a person</h2><p>Search active RÉROOM accounts and Teachers listed in existing weekly room schedules.</p></div></div>
      <label className="pf-search-box"><Search size={19}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search Teachers by name…" aria-label="Search Teachers by name"/><kbd>2+ characters</kbd></label>
      {loading&&<div className="pf-search-state"><span className="global-search-spinner"/> Searching accounts and weekly timetables…</div>}
      {error&&<div className="alert danger"><CircleAlert size={17}/>{error}</div>}
      {query.trim().length<2&&!selected&&<div className="pf-search-hint">Enter at least two characters to search registered accounts and schedule-only Teachers.</div>}
      {!loading&&query.trim().length>=2&&people.length===0&&!error&&<div className="pf-search-hint">No matching active account or weekly Teacher timetable found.</div>}
      {people.length>0&&<div className="pf-people-results">{people.map(person=>{
        const current=person.currentScheduledLocations||[];
        const currentSummary=current.length>1?'Multiple active scheduled locations':current.length?`${current[0].roomName||'Room not specified'} · ${current[0].building||'Building not specified'}`:'No current scheduled location';
        const currentTimes=current.map(item=>`${item.startTime||'Time not specified'} – ${item.endTime||'Time not specified'}`).filter(Boolean);
        const currentDates=[...new Set(current.map(item=>item.date).filter(Boolean))];
        return <button key={person.id} className={`pf-person-result ${selected?.id===person.id?'active':''}`} onClick={()=>loadPerson(person)}>
          <span className="pf-person-avatar">{initials(person.name)}</span>
          <span className="pf-person-copy"><b>{person.name}</b><small>{person.scheduleOnly?'Weekly timetable only · No RÉROOM account':`${displayRole(person.role)} · Existing RÉROOM account`}</small>
            <em className={current.length?'pf-person-current-active':'pf-person-current-empty'}><MapPin size={13}/><span>{currentSummary}</span></em>
            {current.length>0&&<small className="pf-person-current-time"><Clock3 size={12}/>{currentDates.length?`${currentDates.join(', ')} · `:''}{currentTimes.join(' / ')}</small>}
          </span><ChevronRight size={18}/>
        </button>;
      })}</div>}
    </section>

    {selected&&<>
      <section className="pf-profile-card">
        <span className="pf-person-avatar large">{initials(selected.name)}</span>
        <div><span className="eyebrow">{selected.scheduleOnly?'WEEKLY TIMETABLE RECORD':'PERSONNEL RECORD'}</span><h2>{detail?.person?.name||selected.name}</h2><p>{selected.scheduleOnly?'Teacher without a RÉROOM account':'Existing RÉROOM account'} · Scheduled location overview</p></div>
        <button className="outline-btn pf-clear-person" onClick={clearSelection}>Clear selection</button>
      </section>
      {detailLoading&&!detail&&<div className="pf-loading-panel"><span className="global-search-spinner"/> Loading actual schedule records…</div>}
      {detail&&<>
        <section className="pf-current-panel">
          <div className="pf-current-heading"><div><span className="eyebrow">CURRENT SCHEDULE</span><h3>Scheduled location</h3></div><span className="pf-live-label"><i/> Asia/Manila · Live schedule view</span></div>
          {detail.current.length===0
            ?<div className="pf-no-current"><MapPin size={21}/><div><b>No scheduled location at this time.</b><span>There is no active weekly timetable entry or approved reservation covering the current Asia/Manila time.</span></div></div>
            :<div className="pf-current-grid">{detail.current.map(item=><ReservationCard key={`${item.scheduleType||'reservation'}-${item.id}`} item={item}/>)}</div>}
          {detail.current.length>1&&<div className="pf-conflict-note"><AlertTriangle size={16}/> Multiple schedule records overlap the current time. All matching records are shown; no single location is assumed.</div>}
        </section>

        <div className="pf-timeline-grid">
          <section className="pf-timeline-section pf-previous-schedule">
            <div className="pf-section-heading"><div><span>PREVIOUS SCHEDULES — LAST 7 DAYS</span><small>Recurring timetable occurrences and permitted earlier reservation records</small></div><b>{(detail.previous||[]).length}</b></div>
            {detail.previous?.length?<div className="pf-upcoming-date-groups">{renderGroups(previousGroups,detail.previous)}</div>:<div className="pf-empty-inline">{detail.permissions?.canViewHistory?'No previous schedules were found within the last 7 days.':'No previous recurring timetable entries were found within the last 7 days.'}</div>}
          </section>

          <section className="pf-timeline-section pf-upcoming-schedule">
            <div className="pf-section-heading"><div><span>UPCOMING SCHEDULE — NEXT 7 DAYS</span><small>Recurring timetable entries and approved reservations · Asia/Manila</small></div><b>{(detail.upcoming||[]).length}</b></div>
            {detail.upcoming?.length?<div className="pf-upcoming-date-groups">{renderGroups(upcomingGroups,detail.upcoming)}</div>:<div className="pf-empty-inline">No upcoming schedules were found within the next 7 days.</div>}
          </section>
        </div>
        <p className="pf-timezone">Schedule records are sourced from RÉROOM weekly room timetables and approved reservations. They do not establish physical attendance.</p>
      </>}
    </>}
    {!selected&&<div className="pf-first-state"><UserRound size={25}/><b>Select a person to view scheduled locations</b><span>Search results include account holders and Teachers whose names exist only in weekly room schedules.</span></div>}
  </div>;
}

function SearchResultsPage({query,user,onSelect}){
  const [results,setResults]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');setResults(null);
    api(`/api/search?q=${encodeURIComponent(query||'')}`,{signal:controller.signal})
      .then(data=>{setResults(data);setLoading(false);})
      .catch(e=>{if(e.name!=='AbortError'){setError(e.message||'Unable to load search results.');setLoading(false);}});
    return ()=>controller.abort();
  },[query]);
  return (
    <div className="page global-search-results-page">
      <div className="page-heading"><div><span className="eyebrow">GLOBAL SEARCH</span><h2>Results for “{query}”</h2><p>Search results are limited to records and destinations you are allowed to access.</p></div></div>
      {loading ? <div className="global-search-page-state"><span className="global-search-spinner"/> Searching RÉROOM…</div> : error ? <div className="alert danger"><CircleAlert/>{error}</div> : results ? <div className="global-search-results-groups"><SearchResultGroups data={results} query={query} onSelect={onSelect}/></div> : null}
    </div>
  );
}

/* ============================================================
   TOPBAR
   ============================================================ */

function Topbar({
  title,
  subtitle,
  user,
  onMenu,
  onRefresh,
  loading,
  theme,
  onToggleTheme,
  notifications=[],
  unreadCount=0,
  onNotificationOpen,
  onNotificationClose,
  onMarkAllRead,
  notificationsOpen=false,
  onSearchSelect,
  onSearchSubmit
}){

  return (
    <header className={`topbar ${hasAdminAccess(user.role) ? 'admin-topbar' : ''}`}>

      <button
        className="menu-btn"
        onClick={onMenu}
      >
        <Menu/>
      </button>


      <div className="topbar-title">

        <h1>{title}</h1>
        <p>{subtitle}</p>

      </div>

      <GlobalSearch user={user} onSelect={onSearchSelect} onSubmit={onSearchSubmit}/>

      <div className="top-actions">

        <button
          className="theme-toggle"
          data-guide-target="theme-toggle"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun/> : <Moon/>}
        </button>

        <div className="notification-anchor">
          <button
            className={`icon-btn notification-btn ${notificationsOpen?'active':''}`}
            data-guide-target="notifications-button"
            onClick={onNotificationOpen}
            title={unreadCount ? `${unreadCount} unread notification${unreadCount===1?'':'s'}` : 'Notifications'}
            aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
            aria-expanded={notificationsOpen}
          >
            <BellRing/>
            {unreadCount>0 && <span className="notification-badge">{unreadCount>99?'99+':unreadCount}</span>}
          </button>
          {notificationsOpen && (
            <NotificationCenter
              notifications={notifications}
              unreadCount={unreadCount}
              onClose={onNotificationClose}
              onMarkAllRead={onMarkAllRead}
            />
          )}
        </div>

        <button
          className="icon-btn"
          onClick={onRefresh}
          title="Refresh"
        >
          <RefreshCw className={loading?'spin':''}/>
        </button>


        <div className="top-user">

          <div className="avatar">
            {initials(user.name)}
          </div>

          <div>
            <b>{user.name}</b>
            <span>{displayRole(user.role)}</span>
          </div>

        </div>

      </div>

    </header>
  );
}


/* ============================================================
   NOTIFICATIONS
   ============================================================ */

function NotificationCenter({notifications=[],unreadCount=0,onClose,onMarkAllRead}){
  const [markingAll,setMarkingAll]=useState(false);
  const markAll=async()=>{
    if(markingAll||unreadCount<=0)return;
    setMarkingAll(true);
    try{await onMarkAllRead?.();}
    finally{setMarkingAll(false);}
  };
  const navigate=async(notification)=>{
    if(notification.type!=='CHAT_MESSAGE'){
      try{ await api(`/api/notifications/${notification.id}/read`,{method:'POST'}); }catch{}
    }
    if(typeof onClose==='function') onClose(notification);
  };

  return (
    <div className="notification-panel" role="dialog" aria-label="Notifications">
      <div className="notification-panel-head">
        <div>
          <span className="eyebrow">RÉROOM</span>
          <h3>Notifications</h3>
          <p>{unreadCount ? `${unreadCount} unread notification${unreadCount===1?'':'s'}` : 'You are all caught up.'}</p>
        </div>
        <div className="notification-head-actions">
          <button type="button" className="notification-mark-all" onClick={markAll} disabled={markingAll||unreadCount<=0} aria-label="Mark all notifications as read" title={unreadCount>0?`Mark ${unreadCount} unread notifications as read`:'No unread notifications'}>{markingAll?'Marking…':unreadCount>0?'Mark all as read':'All notifications read'}</button>
          <button className="icon-btn notification-close" onClick={()=>onClose?.()} title="Close notifications" aria-label="Close notifications"><X/></button>
        </div>
      </div>
      <div className="notification-list">
        {!notifications.length ? (
          <div className="notification-empty"><BellRing/><b>No new notifications</b><span>Reservation and message activity will appear here.</span></div>
        ) : notifications.map(item=>(
          <button key={item.id} className={`notification-item ${item.isRead?'read':'unread'}`} onClick={()=>navigate(item)}>
            <span className={`notification-item-icon ${String(item.type||'').toLowerCase()}`}>
              {item.type==='RESERVATION_APPROVED'?<CheckCircle2/>:item.type==='RESERVATION_REJECTED'?<XCircle/>:item.type==='RESERVATION_CANCELLED'?<X/>:item.type==='RESERVATION_ENDING_5_MINUTES'?<AlertTriangle/>:item.type==='RESERVATION_ENDED'?<BellRing/>:item.type==='CHAT_MESSAGE'?<MessageSquare/>:<BellRing/>}
            </span>
            <span className="notification-item-copy">
              <span className="notification-item-title"><b>{item.title}</b>{!item.isRead&&<i/>}</span>
              <span>{item.message}</span>
              {(item.building||item.roomName) && <small>{item.building}{item.roomName?` · ${item.roomName}`:''}{item.date?` · ${prettyDate(item.date)}`:''}{item.timeSlot?` · ${item.timeSlot}`:''}</small>}
              {item.type==='CHAT_MESSAGE'&&<small>Open Teacher conversation</small>}
              <time>{notificationRelativeTime(item.createdAt)}</time>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function notificationRelativeTime(value){
  const timestamp=parseApiTimestamp(value);
  if(!timestamp) return '';
  const diff=Math.max(0,Date.now()-timestamp.getTime());
  const minutes=Math.floor(diff/60000);
  if(minutes<1) return 'Just now';
  if(minutes<60) return `${minutes}m ago`;
  const hours=Math.floor(minutes/60);
  if(hours<24) return `${hours}h ago`;
  const days=Math.floor(hours/24);
  if(days<7) return `${days}d ago`;
  return formatManilaDate(timestamp);
}

/* ============================================================
   STAT
   ============================================================ */

function Stat({
  icon:Icon,
  label,
  value,
  detail,
  tone=''
}){
  return (
    <div className={`stat-card ${tone}`}>

      <div className="stat-icon">
        <Icon/>
      </div>

      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>

    </div>
  );
}


/* ============================================================
   STATUS
   ============================================================ */

function Status({value}){
  return (
    <span className={`status ${statusClass(value)}`}>
      <i/>
      {value}
    </span>
  );
}

function roomCapacityLabel(room) {
  const isClassroom = String(room?.type || '').trim().toLowerCase() === 'classroom';
  if (isClassroom) return `${Number(room?.capacity) > 0 ? Number(room.capacity) : 55} students`;
  return room?.capacity != null ? `${Number(room.capacity)} people` : 'Capacity not listed';
}


/* ============================================================
   OVERVIEW
   ============================================================ */

function Overview({
  user,
  rooms,
  reservations,
  weekly = [],
  setTab
}) {
  const mine = hasAdminAccess(user.role)
    ? reservations
    : reservations.filter(r => r.userEmail === user.email);

  const count = status => mine.filter(r => String(r.status || '').toUpperCase() === status).length;
  const pending = count('PENDING');
  const approved = count('APPROVED');
  const rejected = count('REJECTED');
  const expired = count('EXPIRED');
  const total = mine.length;
  const statusTotal = Math.max(total, 1);
  const recent = [...mine].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    String(b.id || '').localeCompare(String(a.id || ''))
  ).slice(0, 5);

  return (
    <div className="page reference-dashboard">
      <div className="welcome reference-welcome" data-guide-target="dashboard-overview">
        <div>
          <span className="eyebrow">CAMPUS WORKSPACE</span>
          <h2>{`Good ${manilaCurrentMinutes() < 12*60 ? 'morning' : manilaCurrentMinutes() < 18*60 ? 'afternoon' : 'evening'}`}</h2>
          <p>Here is what is happening with your room requests.</p>
        </div>
        <button className="primary-btn" onClick={() => setTab('rooms')}>
          <Plus /> Reserve a room
        </button>
      </div>

      <div className="stats-grid reference-stats">
        <div className="stat-card reference-stat pending">
          <div className="stat-icon"><Clock3 /></div>
          <div><strong>{pending}</strong><span>Pending</span></div>
        </div>
        <div className="stat-card reference-stat approved">
          <div className="stat-icon"><CheckCircle2 /></div>
          <div><strong>{approved}</strong><span>Approved</span></div>
        </div>
        <div className="stat-card reference-stat rejected">
          <div className="stat-icon"><XCircle /></div>
          <div><strong>{rejected}</strong><span>Rejected</span></div>
        </div>
        <div className="stat-card reference-stat expired">
          <div className="stat-icon"><Info /></div>
          <div><strong>{expired}</strong><span>Expired</span></div>
        </div>
      </div>

      <div className="reference-dashboard-grid">
        <section className="panel reference-recent-panel">
          <div className="panel-head">
            <div><h3>Recent reservations</h3><p>Your latest room reservation activity</p></div>
            <button className="text-btn" onClick={() => setTab(hasAdminAccess(user.role) ? 'requests' : 'reservations')}>View all <ChevronRight /></button>
          </div>
          {recent.length ? (
            <div className="reference-table-wrap">
              <table className="reference-reservations-table">
                <thead><tr><th>Room</th><th>Activity</th><th>Schedule</th><th>Status</th></tr></thead>
                <tbody>
                  {recent.map(r => (
                    <tr key={r.id}>
                      <td><b>{r.roomName || r.name || 'Room'}</b><small>{r.building || 'Campus facility'}</small></td>
                      <td><b>{r.orgName || r.eventType || 'Reservation'}</b><small>{r.purpose || r.eventType || 'Room booking'}</small></td>
                      <td><b>{prettyDate(r.date)}</b><small>{r.timeSlot || 'Time not specified'}</small></td>
                      <td><Status value={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={ClipboardList} text="No reservations yet." action="Browse available rooms" onClick={() => setTab('rooms')} />
          )}
        </section>

        <div className="reference-side-panels">
          <section className="panel reference-quick-panel">
            <div className="panel-head"><div><h3>Quick actions</h3><p>Jump to common tasks</p></div><Sparkles /></div>
            <button className="reference-action" onClick={() => setTab('rooms')}><DoorOpen /><b>Browse available rooms</b><ChevronRight /></button>
            <button className="reference-action secondary" onClick={() => setTab('calendar')}><CalendarDays /><b>Open calendar</b><ChevronRight /></button>
          </section>

          <section className="panel reference-summary-panel">
            <div className="panel-head"><div><h3>Status summary</h3></div></div>
            <div className="reference-status-bar" aria-label="Reservation status distribution">
              <span className="approved" style={{width:`${approved / statusTotal * 100}%`}} />
              <span className="pending" style={{width:`${pending / statusTotal * 100}%`}} />
              <span className="rejected" style={{width:`${rejected / statusTotal * 100}%`}} />
              <span className="expired" style={{width:`${expired / statusTotal * 100}%`}} />
            </div>
            <div className="reference-status-list">
              <div><span><i className="approved" />Approved</span><b>{approved}</b></div>
              <div><span><i className="pending" />Pending</span><b>{pending}</b></div>
              <div><span><i className="rejected" />Rejected</span><b>{rejected}</b></div>
              <div><span><i className="expired" />Expired</span><b>{expired}</b></div>
            </div>
          </section>
        </div>
      </div>

      <DashboardAnalytics role={hasAdminAccess(user.role) ? 'ADMIN' : 'TEACHER'} rooms={rooms} reservations={mine} weekly={weekly} />
    </div>
  );
}

/* ============================================================
   ADMIN DASHBOARD
   ============================================================ */

function AdminDashboard({
  rooms,
  reservations,
  weekly,
  setTab,
  onRefresh,
  loading
}){

  const pending=reservations.filter(r=>r.status==='PENDING' && String(r.userRole||'TEACHER').toUpperCase()==='TEACHER');
  const approved=reservations.filter(r=>r.status==='APPROVED');
  const rejected=reservations.filter(r=>r.status==='REJECTED');
  const available=rooms.filter(r=>r.status==='AVAILABLE');
  const occupied=rooms.filter(r=>r.status!=='AVAILABLE');
  const today=manilaTodayISO();
  const todayReservations=reservations.filter(r=>r.date===today);

  return (
    <div className="page admin-page">

      <section className="admin-welcome admin-campus-welcome" data-guide-target="dashboard-overview">
        <div className="admin-welcome-copy">
          <span className="eyebrow">ADMINISTRATION</span>
          <h2>Reservation Approval and Monitoring</h2>
          <p>Manage Teacher reservation requests, review approvals, monitor room usage, and coordinate daily reservation operations.</p>
        </div>

        <div className="admin-header-actions">
          <button className="outline-btn" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={loading?'spin':''}/>
            Refresh data
          </button>
          <button className="primary-btn" onClick={()=>setTab('requests')}>
            <ShieldCheck/>
            Review Teacher requests
          </button>
        </div>
      </section>

      <div className="admin-stat-grid">
        <div className="admin-stat-card admin-stat-alert" onClick={()=>setTab('requests')}>
          <div className="admin-stat-icon"><ShieldCheck/></div>
          <div>
            <span>Pending Teacher requests</span>
            <strong>{pending.length}</strong>
            <small>Requires your review</small>
          </div>
          <ChevronRight/>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon"><CheckCircle2/></div>
          <div>
            <span>Approved reservations</span>
            <strong>{approved.length}</strong>
            <small>{todayReservations.length} scheduled today</small>
          </div>
        </div>

        <div className="admin-stat-card" onClick={()=>setTab('rooms')}>
          <div className="admin-stat-icon"><DoorOpen/></div>
          <div>
            <span>Available facilities</span>
            <strong>{available.length}</strong>
            <small>of {rooms.length} total rooms</small>
          </div>
          <ChevronRight/>
        </div>

        <div className="admin-stat-card">
          <div className="admin-stat-icon"><ClipboardList/></div>
          <div>
            <span>Total requests</span>
            <strong>{reservations.length}</strong>
            <small>{rejected.length} rejected</small>
          </div>
        </div>
      </div>

      <div className="admin-dashboard-grid">

        <section className="panel admin-panel admin-request-panel">
          <div className="admin-panel-head">
            <div>
              <span className="eyebrow">ACTION QUEUE</span>
              <h3>Teacher requests needing attention</h3>
              <p>Review the newest Teacher reservation requests first.</p>
            </div>
            <button className="text-btn" onClick={()=>setTab('requests')}>
              Open Teacher queue <ChevronRight/>
            </button>
          </div>

          {pending.slice(0,5).map(r=>(
            <div className="admin-request-row" key={r.id}>
              <div className="admin-request-icon"><ClipboardList/></div>
              <div className="admin-row-main">
                <b>{r.roomName}</b>
                <span>{r.userName} · {prettyDate(r.date)} · {r.timeSlot}</span>
              </div>
              <div className="admin-row-meta">
                <Status value={r.status}/>
              </div>
            </div>
          ))}

          {!pending.length && (
            <div className="admin-clear-state">
              <CheckCircle2/>
              <div>
                <b>No pending requests</b>
                <span>The admin queue is clear.</span>
              </div>
            </div>
          )}
        </section>

        <section className="panel admin-panel admin-actions-panel">
          <div className="admin-panel-head">
            <div>
              <span className="eyebrow">MANAGEMENT</span>
              <h3>Administrative tools</h3>
              <p>Jump directly to the areas you manage most.</p>
            </div>
          </div>

          <button className="admin-action-card" onClick={()=>setTab('rooms')}>
            <span className="admin-action-icon"><DoorOpen/></span>
            <span><b>Monitor room availability</b><small>{rooms.length} rooms in the system</small></span>
            <ChevronRight/>
          </button>

          <button className="admin-action-card" onClick={()=>setTab('reservations')}>
            <span className="admin-action-icon"><ClipboardList/></span>
            <span><b>Reservation monitoring</b><small>{reservations.length} reservation records</small></span>
            <ChevronRight/>
          </button>

          <button className="admin-action-card" onClick={()=>setTab('calendar')}>
            <span className="admin-action-icon"><CalendarDays/></span>
            <span><b>Room calendar</b><small>{weekly.length} scheduled entries loaded</small></span>
            <ChevronRight/>
          </button>
        </section>
      </div>

      <div className="admin-dashboard-grid admin-lower-grid">
        <section className="panel admin-panel">
          <div className="admin-panel-head">
            <div>
              <span className="eyebrow">FACILITY STATUS</span>
              <h3>Room availability</h3>
              <p>Current status of campus spaces.</p>
            </div>
            <button className="text-btn" onClick={()=>setTab('rooms')}>View facilities <ChevronRight/></button>
          </div>

          <div className="admin-room-grid">
            {rooms.slice(0,8).map(room=>(
              <div className="admin-room-status" key={room.id}>
                <div className="admin-room-status-icon"><DoorOpen/></div>
                <div>
                  <b>{room.name}</b>
                  <span>{room.building} · {roomCapacityLabel(room)}</span>
                </div>
                <Status value={room.status}/>
              </div>
            ))}
          </div>
        </section>

        <section className="panel admin-panel admin-activity-panel">
          <div className="admin-panel-head">
            <div>
              <span className="eyebrow">RECENT ACTIVITY</span>
              <h3>Latest reservations</h3>
              <p>Most recently submitted requests.</p>
            </div>
          </div>

          {reservations.slice(0,6).map(r=>(
            <div className="admin-activity-row" key={r.id}>
              <div className="admin-activity-dot"/>
              <div>
                <b>{r.roomName}</b>
                <span>{r.userName} · {prettyDate(r.date)}</span>
              </div>
              <Status value={r.status}/>
            </div>
          ))}

          {!reservations.length && (
            <div className="admin-clear-state">
              <ClipboardList/>
              <div>
                <b>No reservation activity</b>
                <span>New requests will appear here.</span>
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="admin-summary-strip">
        <div><span>Available</span><b>{available.length}</b></div>
        <div><span>In use / unavailable</span><b>{occupied.length}</b></div>
        <div><span>Today</span><b>{todayReservations.length}</b></div>
        <div><span>Pending</span><b>{pending.length}</b></div>
      </div>

      <DashboardAnalytics role="ADMIN" rooms={rooms} reservations={reservations} weekly={weekly} />

    </div>
  );
}


function SuperAdminDashboard({ rooms, reservations, weekly, setTab, onRefresh, loading }) {
  const approved = reservations.filter(row => row.status === 'APPROVED');
  const pending = reservations.filter(row => row.status === 'PENDING');
  const available = rooms.filter(row => String(row.status || '').toUpperCase() === 'AVAILABLE');
  const today = manilaTodayISO();
  const todayApproved = approved.filter(row => row.date === today);
  const recent = [...reservations].sort((a,b)=>String(b.submittedAt||b.date||'').localeCompare(String(a.submittedAt||a.date||''))).slice(0,6);
  return <div className="page admin-page super-admin-dashboard" data-guide-target="dashboard-overview">
    <section className="admin-welcome admin-campus-welcome sa-dashboard-welcome">
      <div className="admin-welcome-copy">
        <span className="eyebrow">SUPER ADMINISTRATION</span>
        <h2>System and Facility Management</h2>
        <p>Oversee the entire ORGROOM system, manage facilities and room configurations, control weekly schedules, and supervise administrative operations.</p>
      </div>
      <div className="admin-header-actions">
        <button className="outline-btn" onClick={onRefresh} disabled={loading}><RefreshCw className={loading?'spin':''}/>Refresh data</button>
        <button className="primary-btn" onClick={()=>setTab('schedule-maker')}><CalendarDays/>Open Schedule Maker</button>
      </div>
    </section>
    <div className="admin-stat-grid sa-dashboard-stat-grid">
      <button type="button" className="admin-stat-card" onClick={()=>setTab('facility-management')}><div className="admin-stat-icon"><Building2/></div><div><span>Facilities and rooms</span><strong>{rooms.length}</strong><small>{available.length} currently available</small></div><ChevronRight/></button>
      <button type="button" className="admin-stat-card" onClick={()=>setTab('reservations')}><div className="admin-stat-icon"><ClipboardList/></div><div><span>Reservation records</span><strong>{reservations.length}</strong><small>{approved.length} approved · {pending.length} pending</small></div><ChevronRight/></button>
      <button type="button" className="admin-stat-card" onClick={()=>setTab('schedule-maker')}><div className="admin-stat-icon"><CalendarDays/></div><div><span>Weekly schedule entries</span><strong>{weekly.length}</strong><small>Existing room schedules</small></div><ChevronRight/></button>
      <button type="button" className="admin-stat-card"><div className="admin-stat-icon"><CheckCircle2/></div><div><span>Approved today</span><strong>{todayApproved.length}</strong><small>Current database records</small></div></button>
    </div>
    <div className="admin-dashboard-grid">
      <section className="panel admin-panel admin-actions-panel">
        <div className="admin-panel-head"><div><span className="eyebrow">SYSTEM CONTROLS</span><h3>Management workspace</h3><p>Direct access to the Super Admin tools.</p></div></div>
        <button className="admin-action-card" onClick={()=>setTab('facility-management')}><span className="admin-action-icon"><Building2/></span><span><b>Facility and room management</b><small>Edit official room details and facility status.</small></span><ChevronRight/></button>
        <button className="admin-action-card" onClick={()=>setTab('schedule-maker')}><span className="admin-action-icon"><CalendarDays/></span><span><b>Schedule Maker</b><small>Create, edit, and deactivate weekly room schedules.</small></span><ChevronRight/></button>
        <button className="admin-action-card" onClick={()=>setTab('user-management')}><span className="admin-action-icon"><Users/></span><span><b>Admin and Teacher accounts</b><small>Manage administrative and teacher accounts.</small></span><ChevronRight/></button>
        <button className="admin-action-card" onClick={()=>setTab('system-settings')}><span className="admin-action-icon"><Settings/></span><span><b>System settings</b><small>Configure account capacity and reservation hours.</small></span><ChevronRight/></button>
        <button className="admin-action-card" onClick={()=>setTab('audit-log')}><span className="admin-action-icon"><ClipboardList/></span><span><b>Audit logs and monitoring</b><small>Review recorded system and administrative activity.</small></span><ChevronRight/></button>
      </section>
      <section className="panel admin-panel admin-activity-panel">
        <div className="admin-panel-head"><div><span className="eyebrow">SYSTEM OVERSIGHT</span><h3>Recent reservation activity</h3><p>Read-only view of the latest reservation records.</p></div><button className="text-btn" onClick={()=>setTab('reservations')}>All records <ChevronRight/></button></div>
        {recent.map(row=><div className="admin-activity-row" key={row.id}><div className="admin-activity-dot"/><div><b>{row.roomName}</b><span>{row.userName} · {prettyDate(row.date)} · {row.timeSlot}</span></div><Status value={row.status}/></div>)}
        {!recent.length&&<div className="admin-clear-state"><ClipboardList/><div><b>No reservation records</b><span>Existing reservations will appear here.</span></div></div>}
      </section>
    </div>
    <div className="admin-summary-strip"><div><span>Available facilities</span><b>{available.length}</b></div><div><span>Approved reservations</span><b>{approved.length}</b></div><div><span>Weekly schedules</span><b>{weekly.length}</b></div><div><span>Pending records for oversight</span><b>{pending.length}</b></div></div>
    <DashboardAnalytics role="SUPER_ADMIN" rooms={rooms} reservations={reservations} weekly={weekly} />
  </div>;
}

/* ============================================================
   ROOM / BUILDING DISPLAY NORMALIZATION
   Keeps the stored database values intact while normalizing
   obvious schedule naming variations for display.
   ============================================================ */

const ROOM_BUILDING_ORDER = [
  'School Building',
  'BDO Building',
  'Building A',
  'Building B',
  'TECHVOC Building',
  'SHS Bay 2 Building'
];

function cleanRoomText(value=''){
  return String(value || '')
    .replace(/\s+/g,' ')
    .replace(/\s*[-–—]\s*/g,' - ')
    .trim();
}

function normalizeBuildingName(building='', roomName=''){
  const value=cleanRoomText(building);
  const room=cleanRoomText(roomName);
  const source=`${value} ${room}`.trim();

  if(/^(school building|sch\.?\s*bldg\.?)/i.test(value) || /^(school building|sch\.?\s*bldg\.?)/i.test(room))
    return 'School Building';

  if(/^bdo\s*(building|bldg\.?)/i.test(value) || /^bdo\s*(building|bldg\.?)/i.test(room))
    return 'BDO Building';

  if(/^building\s*a\b/i.test(value) || /^building\s*a\b/i.test(room))
    return 'Building A';

  if(/^building\s*b\b/i.test(value) || /^building\s*b\b/i.test(room))
    return 'Building B';

  if(/^techvoc\s*(building)?/i.test(value) || /^techvoc\s*(building)?/i.test(room))
    return 'TECHVOC Building';

  if(/^shs\s*(bay\s*2\s*)?(campus|building)/i.test(value) || /^shs\s*(bay\s*2\s*)?(campus|building)/i.test(room))
    return 'SHS Bay 2 Building';

  if(/^wellness\s*room/i.test(value) || /^wellness\s*room/i.test(room))
    return 'Wellness Room';

  if(/^computer laboratory bay 2/i.test(value) || /^computer laboratory bay 2/i.test(room))
    return 'Computer Laboratory Bay 2';

  return value || room || 'Other Facilities';
}

function normalizeRoomName(name='', building=''){
  let value=cleanRoomText(name);
  const source=`${cleanRoomText(building)} ${value}`.trim();

  value=value
    .replace(/^school\s+building\s*/i,'')
    .replace(/^sch\.?\s*bldg\.?\s*/i,'')
    .replace(/^bdo\s+(?:building|bldg\.?)\s*/i,'')
    .replace(/^building\s+a\s*/i,'')
    .replace(/^building\s+b\s*/i,'')
    .replace(/^techvoc\s+building\s*/i,'')
    .replace(/^shs\s+bay\s*2\s+(?:campus|building)\s*/i,'')
    .replace(/^shs\s+(?:campus|building)\s*/i,'')
    .replace(/^computer\s+laboratory\s+bay\s*2\s*[-–—]?\s*/i,'')
    .replace(/^wellness\s+room\s*/i,'');

  value=value
    .replace(/^rm\.?\s*/i,'Room ')
    .replace(/^room\s*/i,'Room ')
    .replace(/\s+/g,' ')
    .trim();

  if(/^\d+$/.test(value)) value=`Room ${value}`;

  if(/^chemistry$/i.test(value)) value='Chemistry Laboratory';
  if(/^sch\.?\s*bldg\.?\s*[-–—]?\s*chemistry laboratory$/i.test(source)) value='Chemistry Laboratory';
  if(/^activity area$/i.test(value)) value='Activity Area';

  return value || cleanRoomText(name) || 'Unnamed Room';
}

function roomDisplayData(room){
  return {
    ...room,
    _displayBuilding:room.building,
    _displayName:room.name
  };
}

function isBuildingOnlyFacility(room){
  const building=normalizeBuildingName(room.building,room.name).toLowerCase();
  const name=normalizeRoomName(room.name,room.building).toLowerCase();
  const rawName=cleanRoomText(room.name).toLowerCase();
  const rawBuilding=cleanRoomText(room.building).toLowerCase();

  if(!rawName || !rawBuilding) return false;

  const looksLikeBuilding=/\b(building|bldg\.?|campus)\b/i.test(rawName) ||
    /^(school|bdo|techvoc|shs)\b/i.test(rawName);

  return looksLikeBuilding && (
    rawName===rawBuilding ||
    /^(school building|sch\.?\s*bldg\.?|bdo building|bdo bldg\.?|building a|building b|techvoc building|shs bay 2 building|shs campus)$/i.test(rawName)
  );
}

function naturalRoomSort(a,b){
  const an=a._displayName || a.name || '';
  const bn=b._displayName || b.name || '';
  const aNum=an.match(/\d+/);
  const bNum=bn.match(/\d+/);

  if(aNum && bNum && Number(aNum[0])!==Number(bNum[0]))
    return Number(aNum[0])-Number(bNum[0]);

  if(aNum && !bNum) return -1;
  if(!aNum && bNum) return 1;

  return an.localeCompare(bn,undefined,{numeric:true,sensitivity:'base'});
}

function buildingSort(a,b){
  const ai=ROOM_BUILDING_ORDER.indexOf(a);
  const bi=ROOM_BUILDING_ORDER.indexOf(b);

  if(ai!==-1 || bi!==-1){
    if(ai===-1) return 1;
    if(bi===-1) return -1;
    return ai-bi;
  }

  return a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
}

function groupRoomsByBuilding(rooms=[]){
  const groups=new Map();

  rooms
    .filter(room=>!isBuildingOnlyFacility(room))
    .map(room=>roomDisplayData(room))
    .forEach(room=>{
      if(!groups.has(room._displayBuilding))
        groups.set(room._displayBuilding,[]);

      groups.get(room._displayBuilding).push(room);
    });

  return [...groups.entries()]
    .sort((a,b)=>buildingSort(a[0],b[0]))
    .map(([building,items])=>[
      building,
      items.sort(naturalRoomSort)
    ]);
}

const SCHOOL_BUILDING_FLOOR_ORDER = ['Ground Floor', 'Second Floor', 'Third Floor', 'Floor not specified'];

function schoolBuildingFloor(room) {
  if (String(room.floor || '').trim()) return String(room.floor).trim();
  const name = String(room.name || '').trim();
  let match = name.match(/(?:School Building\s+)?Room\s+(\d+)/i);
  if (match) {
    const number = Number(match[1]);
    if (number >= 1 && number <= 6) return 'Ground Floor';
    if (number >= 7 && number <= 10) return 'Second Floor';
    if (number >= 11 && number <= 15) return 'Third Floor';
  }
  match = name.match(/Consultation Room\s*(\d+)/i);
  if (match) return Number(match[1]) <= 2 ? 'Ground Floor' : 'Second Floor';
  return 'Floor not specified';
}

function groupSchoolRoomsByFloor(rooms=[]) {
  const groups = new Map(SCHOOL_BUILDING_FLOOR_ORDER.map(floor => [floor, []]));
  rooms.forEach(room => {
    const floor = schoolBuildingFloor(room);
    if (!groups.has(floor)) groups.set(floor, []);
    groups.get(floor).push(room);
  });
  return [...groups.entries()]
    .filter(([, items]) => items.length)
    .map(([floor, items]) => [floor, items.sort(naturalRoomSort)]);
}

/* ============================================================
   ROOMS
   ============================================================ */

function Rooms({
  rooms,
  user,
  weekly,
  reservations,
  onBook,
  focusRoomId=null,
  focusRoomKey=0
}){
  const [q,setQ]=useState('');
  const [selectedBuilding,setSelectedBuilding]=useState('');
  const [type,setType]=useState('ALL');
  const [liveTick,setLiveTick]=useState(Date.now());
  const appliedFocusKey=React.useRef(0);

  useEffect(()=>{
    if(!focusRoomId || appliedFocusKey.current===focusRoomKey)return;
    const match=rooms.find(room=>Number(room.id)===Number(focusRoomId));
    if(!match)return;
    appliedFocusKey.current=focusRoomKey;
    setSelectedBuilding(String(match.building||''));
    setQ(String(match.name||''));
    setType('ALL');
  },[focusRoomId,focusRoomKey,rooms]);

  useEffect(()=>{
    const timer=setInterval(()=>setLiveTick(Date.now()),10000);
    return ()=>clearInterval(timer);
  },[]);

  const now=new Date(liveTick);
  const todayISO=localTodayISO();

  // Use the actual facility records returned by the existing API.
  // Keep database room names, building names, and IDs unchanged.
  const displayRooms=(rooms||[])
    .filter(room=>!isBuildingOnlyFacility(room))
    .map(room=>({
      ...room,
      _displayName:room.name,
      _displayBuilding:room.building,
      status:availabilityForRoom(room,{weekly,reservations,calendarIndicators:false}).status
    }));

  // Buildings are derived from existing facility records.
  // A building-only record can identify a building without creating a room card.
  const buildings=[...new Set((rooms||[]).map(room=>{
    const building=String(room.building||'');
    const name=String(room.name||'');
    return building || (isBuildingOnlyFacility(room)?name:'');
  }).filter(Boolean))].sort(buildingSort);

  const parseLiveMinutes=value=>{
    const match=String(value||'').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if(!match)return NaN;

    let hour=Number(match[1]);
    const minute=Number(match[2]);

    if(minute>59)return NaN;

    if(match[3]){
      const period=match[3].toUpperCase();

      if(hour<1||hour>12)return NaN;
      if(period==='PM'&&hour!==12)hour+=12;
      if(period==='AM'&&hour===12)hour=0;
    }

    return hour*60+minute;
  };

  const currentMinute=manilaCurrentMinutes(now);
  const currentDay=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',weekday:'long'}).format(now);

  const isAvailableNow=room=>{
    const facilityStatus=String(room.status||'AVAILABLE').toUpperCase();

    if(room.scheduleConfigured===false || facilityStatus==='SCHEDULE NOT CONFIGURED') return false;

    if(['MAINTENANCE','INACTIVE','CLOSED','DISABLED','UNAVAILABLE'].includes(facilityStatus))
      return false;

    const scheduled=(weekly||[]).some(item=>
      Number(item.facilityId)===Number(room.id) &&
      item.dayOfWeek===currentDay &&
      (!item.termStart||todayISO>=item.termStart) &&
      (!item.termEnd||todayISO<=item.termEnd) &&
      (()=>{
        const start=parseLiveMinutes(item.startTime);
        const end=parseLiveMinutes(item.endTime);

        return Number.isFinite(start)&&Number.isFinite(end)&&start<=currentMinute&&currentMinute<end;
      })()
    );

    if(scheduled)return false;

    const occupied=(reservations||[]).some(item=>
      item.date===todayISO &&
      (item.status==='APPROVED'||item.status==='PENDING') &&
      (
        (item.facilityId&&Number(item.facilityId)===Number(room.id)) ||
        (
          !item.facilityId &&
          String(item.roomName).toLowerCase()===String(room.name).toLowerCase() &&
          String(item.building).toLowerCase()===String(room.building).toLowerCase()
        )
      ) &&
      (()=>{
        const parts=String(item.timeSlot||'').split(/\s*(?:-|–|—|to)\s*/i);
        const start=parseLiveMinutes(parts[0]);
        const end=parseLiveMinutes(parts[1]);

        return Number.isFinite(start)&&Number.isFinite(end)&&start<=currentMinute&&currentMinute<end;
      })()
    );

    return !occupied;
  };

  const buildingRooms=selectedBuilding
    ? displayRooms.filter(room=>String(room.building||'')===selectedBuilding)
    : [];

  const types=[...new Set(buildingRooms.map(room=>room.type).filter(Boolean))]
    .sort((a,b)=>String(a).localeCompare(String(b)));

  const filteredRooms=buildingRooms.filter(room=>
    (type==='ALL'||room.type===type) &&
    `${room.name||''} ${room.building||''} ${room.type||''} ${room.description||''} ${room.floor||''} ${room.locationDescription||''}`
      .toLowerCase()
      .includes(q.toLowerCase())
  );

  const visibleBuildings=buildings.filter(buildingName=>
    !q ||
    buildingName.toLowerCase().includes(q.toLowerCase()) ||
    displayRooms.some(room=>
      String(room.building||'')===buildingName &&
      `${room.name||''} ${room.type||''}`.toLowerCase().includes(q.toLowerCase())
    )
  );

  const liveRooms=buildingRooms.filter(isAvailableNow)
    .sort((a,b)=>String(a.name||'').localeCompare(
      String(b.name||''),
      undefined,
      {numeric:true,sensitivity:'base'}
    ))
    .slice(0,6);

  useEffect(()=>{
    if(!focusRoomId||!selectedBuilding)return;

    const frame=window.requestAnimationFrame(()=>{
      window.requestAnimationFrame(()=>{
        document.getElementById(`orgroom-room-${focusRoomId}`)
          ?.scrollIntoView({behavior:'smooth',block:'center'});
      });
    });

    return ()=>window.cancelAnimationFrame(frame);
  },[focusRoomId,q,selectedBuilding,filteredRooms.length]);

  const selectBuilding=buildingName=>{
    setSelectedBuilding(buildingName);
    setQ('');
    setType('ALL');
  };

  return (
    <div className="page room-browser-page">

      <div className="page-heading" data-guide-target="rooms-heading">
        <div>
          <span className="eyebrow">FACILITIES</span>
          <h2>Available Rooms</h2>
          <p>
            {selectedBuilding
              ? 'Choose an actual room registered under this building.'
              : 'Select a campus building to view its registered rooms.'}
          </p>
        </div>

        <div className="result-count">
          {selectedBuilding
            ? `${filteredRooms.length} rooms`
            : `${visibleBuildings.length} buildings`}
        </div>
      </div>

      {!selectedBuilding ? (
        <>
          <div className="room-browser-toolbar" data-guide-target="rooms-search">
            <div className="search-box">
              <Search/>
              <input
                value={q}
                onChange={event=>setQ(event.target.value)}
                placeholder="Search buildings or registered rooms…"
                aria-label="Search buildings or rooms"
              />
            </div>
          </div>

          {visibleBuildings.length ? (
            <div className="building-picker-grid" data-guide-target="rooms-building-picker">
              {visibleBuildings.map(buildingName=>{
                const count=displayRooms.filter(
                  room=>String(room.building||'')===buildingName
                ).length;

                const available=displayRooms.filter(
                  room=>String(room.building||'')===buildingName&&isAvailableNow(room)
                ).length;

                return (
                  <button
                    type="button"
                    className="building-picker-card"
                    key={buildingName}
                    onClick={()=>selectBuilding(buildingName)}
                  >
                    <span className="building-picker-icon">
                      <Building2/>
                    </span>

                    <span className="building-picker-copy">
                      <strong>{buildingName}</strong>
                      <small>
                        {count} registered {count===1?'room':'rooms'}
                      </small>
                    </span>

                    <span className="building-picker-availability">
                      {available} available now
                    </span>

                    <ChevronRight/>
                  </button>
                );
              })}
            </div>
          ) : (
            <Empty
              icon={Building2}
              text="No buildings are registered in the facility records."
            />
          )}
        </>
      ) : (
        <>
          <div className="room-browser-toolbar room-browser-toolbar-selected" data-guide-target="rooms-search">

            <button
              type="button"
              className="room-back-button"
              onClick={()=>{
                setSelectedBuilding('');
                setQ('');
                setType('ALL');
              }}
            >
              <ChevronLeft/>
              All buildings
            </button>

            <div className="search-box">
              <Search/>
              <input
                value={q}
                onChange={event=>setQ(event.target.value)}
                placeholder={`Search rooms in ${selectedBuilding}…`}
                aria-label={`Search rooms in ${selectedBuilding}`}
              />
            </div>

            {types.length>0&&(
              <select
                value={type}
                onChange={event=>setType(event.target.value)}
                aria-label="Filter by room type"
              >
                <option value="ALL">All room types</option>
                {types.map(roomType=>(
                  <option key={roomType} value={roomType}>
                    {roomType}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="selected-building-banner">
            <span className="building-picker-icon">
              <Building2/>
            </span>

            <div>
              <span className="eyebrow">SELECTED BUILDING</span>
              <h3>{selectedBuilding}</h3>
              <p>
                {buildingRooms.length} registered {buildingRooms.length===1?'room':'rooms'} in this building
              </p>
            </div>
          </div>

          <section className="available-now-panel">
            <div className="available-now-head">
              <div>
                <span className="eyebrow">LIVE AVAILABILITY</span>
                <h3>Available right now</h3>
                <p>
                  Availability is calculated from the current room status,
                  recurring schedules, and active pending or approved reservations.
                </p>
              </div>

              <span className="live-indicator">
                <i/> Live
              </span>
            </div>

            {liveRooms.length ? (
              <div className="available-now-grid">
                {liveRooms.map(room=>(
                  <button
                    type="button"
                    className="available-now-card"
                    key={room.id}
                    onClick={()=>onBook(room)}
                  >
                    <RoomImage room={room} className="available-now-photo"/>

                    <span className="available-now-main">
                      <b>{room.name}</b>
                      <small>
                        {room.building}
                        {(String(room.type||'').trim().toLowerCase()==='classroom' || room.capacity!=null) ? ` · ${roomCapacityLabel(room)}` : ''}
                      </small>
                    </span>

                    <span className="available-now-status">Available</span>
                    <ChevronRight/>
                  </button>
                ))}
              </div>
            ) : (
              <div className="available-now-empty">
                <CircleAlert/>
                <span>
                  <b>No room is available right now.</b>
                  <small>
                    Check the room list or use the calendar to find another time.
                  </small>
                </span>
              </div>
            )}
          </section>

          {filteredRooms.length ? (
            selectedBuilding.toLowerCase() === 'school building' ? (
              <div className="school-floor-groups">
                {groupSchoolRoomsByFloor(filteredRooms).map(([floor, floorRooms]) => (
                  <section className="school-floor-section" key={floor}>
                    <div className="school-floor-heading">
                      <div><span className="eyebrow">SCHOOL BUILDING</span><h3>{floor}</h3></div>
                      <span>{floorRooms.length} {floorRooms.length === 1 ? 'facility' : 'facilities'}</span>
                    </div>
                    <div className="room-grid room-grid-with-images">
                      {floorRooms.map(room=>(
                        <RoomCard key={room.id} room={room} focused={Number(focusRoomId)===Number(room.id)} onBook={()=>onBook(room)}/>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <div className="room-grid room-grid-with-images">
                {filteredRooms.map(room=>(
                  <RoomCard key={room.id} room={room} focused={Number(focusRoomId)===Number(room.id)} onBook={()=>onBook(room)}/>
                ))}
              </div>
            )
          ) : (
            <Empty
              icon={Search}
              text={
                buildingRooms.length
                  ? 'No registered rooms match your search or filter.'
                  : 'No rooms are registered under this building yet.'
              }
            />
          )}
        </>
      )}
    </div>
  );
}


/* ============================================================
   ROOM CARD
   ============================================================ */

function RoomCard({room,onBook,focused=false}){
  const scheduleMissing = room.scheduleConfigured === false || room.status === 'SCHEDULE NOT CONFIGURED';
  const unavailable=scheduleMissing||room.status==='OCCUPIED'||room.status==='UNAVAILABLE';

  return (
    <article
      id={room.id!=null?`orgroom-room-${room.id}`:undefined}
      className={`room-card ${focused?'global-search-room-focused':''}`}
    >
      <RoomImage key={room.id} room={room} className="room-card-photo"/>

      <div className="room-body">
        <span className="room-building">
          <Building2/>
          {room.building}
        </span>
        {(room.floor || room.locationDescription) && <div className="room-location-details">{room.floor && <span>{room.floor}</span>}{room.locationDescription && <span><MapPin/>{room.locationDescription}</span>}</div>}

        <div className="room-card-title-row">
          <h3>{room.name}</h3>
          <Status value={room.status}/>
        </div>

        {room.description&&<p>{room.description}</p>}

        <div className="room-meta">
          {(room.capacity!=null || String(room.type||'').trim().toLowerCase()==='classroom')&&(
            <span><Users/>{roomCapacityLabel(room)}</span>
          )}

          {room.type&&(
            <span><Armchair/>{room.type}</span>
          )}
        </div>

        {!!(room.amenities||[]).length&&(
          <div className="amenities">
            {(room.amenities||[]).slice(0,4).map(amenity=>(
              <span key={amenity}>{amenity}</span>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        className="outline-btn full room-select-action"
        disabled={unavailable}
        onClick={onBook}
      >
        {scheduleMissing ? 'Schedule not configured' : room.status==='OCCUPIED'
          ? 'Currently occupied'
          : room.status==='UNAVAILABLE'
            ? 'Currently unavailable'
            : 'Reserve this room'}
        <ChevronRight/>
      </button>
    </article>
  );
}


/* ============================================================
   CAMPUS MAP / INDOOR NAVIGATION
   Geometry is intentionally a lightweight reconstruction of the
   supplied CMDI floor-plan references. Room identity still comes
   from the live facilities table; unknown rooms are not invented.
   ============================================================ */
/* ============================================================
   RESERVATION MODAL
   ============================================================ */

function ReservationModal({
  room,
  initialDate,
  initialTimeSlot,
  user,
  onClose,
  onCreated,
  onSelectRoom,
  requestConfirmation
}){

  const selectedSlotParts=String(initialTimeSlot||'').split(/\s*(?:-|–|—|to)\s*/i);
  const [form,setForm]=useState({
    ...emptyForm,
    date:initialDate || localTodayISO(),
    ...(selectedSlotParts.length>=2?{startTime:selectedSlotParts[0],endTime:selectedSlotParts[1]}:{}),
    orgName:user.org,
    eventType:'Academic Lecture',
    attendees:30
  });
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [duplicateConflicts,setDuplicateConflicts]=useState([]);
  const [roomRecommendations,setRoomRecommendations]=useState([]);
  const [capacityConfigurationRooms,setCapacityConfigurationRooms]=useState([]);
  const [recommendationLoading,setRecommendationLoading]=useState(false);
  const [recommendationError,setRecommendationError]=useState('');
  const isClassroom = String(room?.type || '').trim().toLowerCase() === 'classroom';
  const effectiveCapacity = room?.capacity == null ? null : Number(room.capacity);
  const [schedule,setSchedule]=useState({weekly:[],reservations:[]});
  const [scheduleSegments,setScheduleSegments]=useState([]);
  const [scheduleLoading,setScheduleLoading]=useState(false);
  const [scheduleError,setScheduleError]=useState('');
  const initialForm=useMemo(()=>({
    ...emptyForm,
    date:initialDate || localTodayISO(),
    ...(selectedSlotParts.length>=2?{startTime:selectedSlotParts[0],endTime:selectedSlotParts[1]}:{}),
    orgName:user.org,
    eventType:'Academic Lecture',
    attendees:30
  }),[user.org,user.role,initialDate,initialTimeSlot]);
  const isDirty=JSON.stringify(form)!==JSON.stringify(initialForm);
  const handleClose=()=>{
    if(!isDirty||!requestConfirmation){onClose();return;}
    requestConfirmation({
      title:'Discard your changes?',
      description:'Your unsaved reservation details will be lost if you leave this form.',
      confirmLabel:'DISCARD CHANGES',
      cancelLabel:'KEEP EDITING',
      severity:'danger',
      action:async()=>onClose()
    });
  };

  const set=(k,v)=>{
    setForm(f=>({...f,[k]:v}));
    if(duplicateConflicts.length) setDuplicateConflicts([]);
  };

  const parseScheduleTime=value=>{
    const text=String(value||'').trim();
    const m=text.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
    if(!m)return NaN;
    let hour=Number(m[1]);
    const minute=Number(m[2]);
    const ap=m[3]?.toUpperCase();
    if(minute>59)return NaN;
    if(ap){
      if(hour<1||hour>12)return NaN;
      if(ap==='PM'&&hour!==12)hour+=12;
      if(ap==='AM'&&hour===12)hour=0;
    }
    return hour*60+minute;
  };

  const toClock=minutes=>{
    const value=Math.max(0,Math.round(Number(minutes)||0));
    const h=Math.floor(value/60)%24;
    const m=value%60;
    const ap=h>=12?'PM':'AM';
    const hour=h%12||12;
    return `${String(hour).padStart(2,'0')}:${String(m).padStart(2,'0')} ${ap}`;
  };

  const dateLabel=form.date
    ? new Date(`${form.date}T12:00:00Z`).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})
    : 'Select a date';

  useEffect(() => {
  let cancelled = false;
  let firstLoad = true;
  let hasSuccessfulLoad = false;
  let refreshInFlight = false;

  if (!room?.id || !form.date) return;

  // A room/date change must not briefly reuse the previous room's gaps.
  setScheduleLoading(true);
  setScheduleError('');
  setSchedule({ weekly: [], reservations: [] });
  setScheduleSegments([]);

  const refreshSchedule = async () => {
    // Prevent overlapping 10-second polls from returning out of order.
    if (cancelled || refreshInFlight) return;
    refreshInFlight = true;

    try {
      const data = await api(
        `/api/room-schedule?facilityId=${encodeURIComponent(room.id)}&date=${encodeURIComponent(form.date)}`
      );

      if (cancelled) return;

      const serverWindowMatches =
        Number(data.operatingStart) === RESERVATION_WINDOW_START_MINUTES &&
        Number(data.operatingEnd) === RESERVATION_WINDOW_END_MINUTES;

      if (!serverWindowMatches) {
        setScheduleError(RESERVATION_WINDOW_SYNC_ERROR);
        return;
      }

      if (!Array.isArray(data.segments) || data.segments.length === 0) {
        throw new Error('The room schedule returned no availability segments.');
      }

      setSchedule({
        weekly: Array.isArray(data.weekly) ? data.weekly : [],
        reservations: Array.isArray(data.reservations) ? data.reservations : []
      });
      setScheduleSegments(data.segments);
      hasSuccessfulLoad = true;
      setScheduleError('');
    } catch (e) {
      if (cancelled) return;

      // A temporary polling/network failure must not erase valid recommendations
      // from the most recent successful schedule response. Only an initial load
      // failure leaves the recommendation panel in an error state.
      if (!hasSuccessfulLoad) {
        setScheduleError(e.message || 'Unable to refresh the room schedule.');
        setSchedule({ weekly: [], reservations: [] });
        setScheduleSegments([]);
      }
    } finally {
      refreshInFlight = false;
      if (!cancelled && firstLoad) setScheduleLoading(false);
      firstLoad = false;
    }
  };

  refreshSchedule();
  const timer = setInterval(refreshSchedule, 10000);

  return () => {
    cancelled = true;
    clearInterval(timer);
  };
}, [room?.id, form.date]);

  const scheduleBlocks=useMemo(()=>{
    const blocks=[];
    schedule.weekly.forEach(item=>{
      const start=parseScheduleTime(item.startTime),end=parseScheduleTime(item.endTime);
      if(Number.isFinite(start)&&Number.isFinite(end)&&end>start){
        blocks.push({start,end,status:'OCCUPIED',label:item.activityName||item.courseTitle||'Scheduled activity',detail:[item.courseCode,item.organizationName,item.instructor].filter(Boolean).join(' · ')});
      }
    });
    schedule.reservations.forEach(item=>{
      const parts=String(item.timeSlot||'').split(/\s*(?:-|–|—|to)\s*/i);
      const start=parseScheduleTime(parts[0]),end=parseScheduleTime(parts[1]);
      if(Number.isFinite(start)&&Number.isFinite(end)&&end>start){
        blocks.push({start,end,status:item.status==='PENDING'?'PENDING':'OCCUPIED',label:item.status==='PENDING'?'Pending reservation request':'Reserved',detail:item.purpose||item.eventType||''});
      }
    });
    blocks.sort((a,b)=>a.start-b.start||a.end-b.end);
    const merged=[];
    blocks.forEach(block=>{
      const last=merged[merged.length-1];
      if(last && block.start<last.end){
        last.end=Math.max(last.end,block.end);
        last.status=last.status==='OCCUPIED'||block.status==='OCCUPIED'?'OCCUPIED':'PENDING';
        last.label=last.status==='OCCUPIED'?'Occupied / scheduled':'Pending reservation request';
        last.detail=[last.detail,block.detail].filter(Boolean).join(' · ');
      }else merged.push({...block});
    });
    return merged;
  },[schedule]);

  const operatingStart = RESERVATION_WINDOW_START_MINUTES;
const operatingEnd = RESERVATION_WINDOW_END_MINUTES;

const requestedStart = parseScheduleTime(form.startTime);
const requestedEnd = parseScheduleTime(form.endTime);

const requestedDuration =
  Number.isFinite(requestedStart) &&
  Number.isFinite(requestedEnd) &&
  requestedEnd > requestedStart
    ? requestedEnd - requestedStart
    : 0;

const availability = useMemo(() => {
  if (
    !Number.isFinite(requestedStart) ||
    !Number.isFinite(requestedEnd) ||
    requestedEnd <= requestedStart
  ) {
    return {
      state: 'INVALID',
      message: 'Enter a valid start and end time to check availability.',
      conflict: null
    };
  }

  if (!isWithinReservationWindow(requestedStart, requestedEnd)) {
    return {
      state: 'UNAVAILABLE',
      message: RESERVATION_WINDOW_MESSAGE,
      conflict: {
        start: Math.max(operatingStart, requestedStart),
        end: Math.min(operatingEnd, requestedEnd)
      }
    };
  }

  if (scheduleLoading) {
    return {
      state: 'LOADING',
      message: 'Checking this room against the latest schedule…',
      conflict: null
    };
  }

  if (scheduleError) {
    return {
      state: 'UNKNOWN',
      message: 'Schedule could not be refreshed. Final submission will still perform the server availability check.',
      conflict: null
    };
  }

  const overlaps = (start, end) =>
    Number.isFinite(start) && Number.isFinite(end) &&
    requestedStart < end && start < requestedEnd;

  const weeklyConflict = schedule.weekly.find(item =>
    overlaps(parseScheduleTime(item.startTime), parseScheduleTime(item.endTime))
  );

  const activeRoomReservations = schedule.reservations.filter(item =>
    ['PENDING', 'APPROVED'].includes(String(item.status || '').toUpperCase()) &&
    overlaps(
      parseScheduleTime(String(item.timeSlot || '').split(/\\s*(?:-|–|—|to)\\s*/i)[0]),
      parseScheduleTime(String(item.timeSlot || '').split(/\\s*(?:-|–|—|to)\\s*/i)[1])
    )
  );

  const isOwnReservation = item =>
    Number(item.userId) === Number(user?.id) ||
    (!item.userId && String(item.userEmail || '').toLowerCase() === String(user?.email || '').toLowerCase());

  const otherRequesterConflict = activeRoomReservations.find(item => !isOwnReservation(item));
  const ownReservationConflict = String(user?.role || '').toLowerCase() === 'teacher'
    ? activeRoomReservations.find(isOwnReservation)
    : null;

  if (weeklyConflict || otherRequesterConflict) {
    const conflict = scheduleBlocks.find(block =>
      requestedStart < block.end && block.start < requestedEnd
    );
    return {
      state: 'UNAVAILABLE',
      message: weeklyConflict
        ? 'This room has a scheduled class during the selected time.'
        : `This room is ${otherRequesterConflict.status === 'PENDING' ? 'pending' : 'occupied'} during the selected time.`,
      conflict
    };
  }

  if (ownReservationConflict) {
    return {
      state: 'DUPLICATE',
      message: 'You already have an active reservation during this time. Review it before continuing.',
      conflict: ownReservationConflict
    };
  }

  const conflict = scheduleBlocks.find(block =>
    requestedStart < block.end &&
    block.start < requestedEnd
  );

  if (conflict) {
    return {
      state: 'UNAVAILABLE',
      message: `This room is ${conflict.status === 'PENDING' ? 'pending' : 'occupied'} from ${toClock(conflict.start)}–${toClock(conflict.end)}.`,
      conflict
    };
  }

  return {
    state: 'AVAILABLE',
    message: 'This time is available.',
    conflict: null
  };
}, [
  scheduleLoading,
  scheduleError,
  requestedStart,
  requestedEnd,
  scheduleBlocks,
  operatingStart,
  operatingEnd
]);
  const recommendations=useMemo(()=>{
    if(!Number.isFinite(requestedDuration)||requestedDuration<=0||scheduleLoading||scheduleError||!Array.isArray(scheduleSegments)||!scheduleSegments.length)return [];

    const today=manilaTodayISO();
    const currentMinute=manilaCurrentMinutes(new Date());
    const earliestAllowed=form.date===today?Math.max(operatingStart,currentMinute):operatingStart;
    const hasSelectedInterval=Number.isFinite(requestedStart)&&Number.isFinite(requestedEnd)&&requestedEnd>requestedStart;

    // Subtract only the selected interval from each available segment.
    // Do not discard a whole available segment just because it contains
    // the currently selected time; the remaining portions are valid options.
    const candidateGaps=scheduleSegments
      .filter(segment=>String(segment.status||'').toUpperCase()==='AVAILABLE')
      .flatMap(segment=>{
        const segmentStart=Number(segment.start);
        const segmentEnd=Number(segment.end);
        if(!Number.isFinite(segmentStart)||!Number.isFinite(segmentEnd))return [];

        const start=Math.max(segmentStart,earliestAllowed,operatingStart);
        const end=Math.min(segmentEnd,operatingEnd);
        if(end<=start)return [];

        if(!hasSelectedInterval||requestedEnd<=start||requestedStart>=end){
          return [{start,end,duration:end-start}];
        }

        const remaining=[];
        const beforeEnd=Math.min(end,requestedStart);
        if(beforeEnd>start)remaining.push({start,end:beforeEnd,duration:beforeEnd-start});

        const afterStart=Math.max(start,requestedEnd);
        if(end>afterStart)remaining.push({start:afterStart,end,duration:end-afterStart});
        return remaining;
      })
      .filter(gap=>gap.duration>=requestedDuration)
      .sort((a,b)=>a.start-b.start);

    return candidateGaps.slice(0,5);
  },[requestedDuration,scheduleSegments,scheduleLoading,scheduleError,requestedStart,requestedEnd,form.date,operatingStart,operatingEnd]);

  const useSuggestedTime=(item)=>{
    set('startTime',toClock(item.start));
    set('endTime',toClock(Math.min(item.start+requestedDuration,item.end)));
    setError('');
  };


  useEffect(()=>{
    if(String(user?.role||'').toLowerCase()!=='teacher') return;
    const students=Number(form.attendees);
    const [a,b]=[parseTime(form.startTime),parseTime(form.endTime)];
    if(!form.date || !Number.isInteger(students) || students<0 || !Number.isFinite(a) || !Number.isFinite(b) || b<=a){
      setRoomRecommendations([]);
      setCapacityConfigurationRooms([]);
      setRecommendationError('');
      return;
    }
    let cancelled=false;
    setRecommendationLoading(true);
    setRecommendationError('');
    const timeSlot=`${form.startTime} - ${form.endTime}`;
    api(`/api/room-recommendations?date=${encodeURIComponent(form.date)}&timeSlot=${encodeURIComponent(timeSlot)}&students=${encodeURIComponent(students)}`)
      .then(data=>{
        if(cancelled)return;
        setRoomRecommendations(Array.isArray(data.recommendations)?data.recommendations:[]);
        setCapacityConfigurationRooms(Array.isArray(data.needsCapacityConfiguration)?data.needsCapacityConfiguration:[]);
      })
      .catch(error=>{if(!cancelled){setRoomRecommendations([]);setRecommendationError(error.message||'Unable to load room recommendations.');}})
      .finally(()=>{if(!cancelled)setRecommendationLoading(false);});
    return ()=>{cancelled=true;};
  },[user?.role,form.date,form.startTime,form.endTime,form.attendees]);

  const submit = async (e, confirmDuplicateConflict = false) => {
    e?.preventDefault?.();
    setError('');

    const a = parseTime(form.startTime);
    const b = parseTime(form.endTime);
    const studentCount = Number(form.attendees);
    const attendeeCount = String(user?.role||'').toLowerCase()==='teacher' ? studentCount + 1 : studentCount;

    if (!Number.isFinite(a) || !Number.isFinite(b) || b - a < 15) {
      setError('End time must be later than start time. Reservations must be at least 15 minutes.');
      return;
    }

    if (!isWithinReservationWindow(a, b)) {
      setError(RESERVATION_WINDOW_MESSAGE);
      return;
    }

    if (scheduleError === RESERVATION_WINDOW_SYNC_ERROR) {
      setError(RESERVATION_WINDOW_SYNC_ERROR);
      return;
    }

    if (!Number.isInteger(studentCount) || studentCount < (String(user?.role||'').toLowerCase()==='teacher' ? 0 : 1)) {
      setError('Enter a valid whole-number attendee count.');
      return;
    }

    if (effectiveCapacity != null && attendeeCount > effectiveCapacity) {
      setError(`This facility can accommodate ${effectiveCapacity} people, including the Teacher. Choose a suitable room or reduce the student count.`);
      return;
    }
    if (String(user?.role||'').toLowerCase()==='teacher' && effectiveCapacity == null) {
      setError('This room has no registered capacity. Ask the Super Admin to configure its capacity before reserving it.');
      return;
    }

    if (availability.state === 'UNAVAILABLE') {
      setError(availability.message);
      return;
    }

    setBusy(true);

    try {
      const created = await api('/api/reservations', {
        method: 'POST',
        body: JSON.stringify({
          orgName: form.orgName,
          facilityId: room.id,
          roomName: room.name,
          building: room.building,
          date: form.date,
          timeSlot: `${form.startTime} - ${form.endTime}`,
          attendees: attendeeCount,
          purpose: form.purpose,
          eventType: form.eventType,
          priority: user.role === 'teacher',
          confirmDuplicateConflict
        })
      });

      setDuplicateConflicts([]);
      onCreated(created);
    } catch (e) {
      if (e.data?.code === 'DUPLICATE_RESERVATION_WARNING') {
        setDuplicateConflicts(Array.isArray(e.data.conflicts) ? e.data.conflicts : []);
        setError('');
        return;
      }

      setError(e.message);

      try {
        const fresh = await api(
          `/api/room-schedule?facilityId=${encodeURIComponent(room.id)}&date=${encodeURIComponent(form.date)}`
        );

        setSchedule({
          weekly: fresh.weekly || [],
          reservations: fresh.reservations || []
        });
      } catch {}
    } finally {
      setBusy(false);
    }
  };

  const boundedScheduleSegments = scheduleSegments
  .map(segment => ({
    ...segment,
    start: Math.max(
      operatingStart,
      Number(segment.start)
    ),
    end: Math.min(
      operatingEnd,
      Number(segment.end)
    )
  }))
  .filter(segment =>
    Number.isFinite(segment.start) &&
    Number.isFinite(segment.end) &&
    segment.end > segment.start
  );

const visualBlocks = scheduleError
  ? [{
      start: operatingStart,
      end: operatingEnd,
      status: 'UNKNOWN',
      label: 'Schedule unavailable'
    }]
  : boundedScheduleSegments.length
    ? boundedScheduleSegments
    : scheduleLoading
      ? [{
          start: operatingStart,
          end: operatingEnd,
          status: 'UNKNOWN',
          label: 'Checking latest schedule…'
        }]
      : [{
          start: operatingStart,
          end: operatingEnd,
          status: 'AVAILABLE',
          label: 'Available'
        }];

  return (
    <div className="modal-backdrop">
      <div className="modal wide reservation-smart-modal">
        <button className="modal-close" onClick={handleClose} aria-label="Close reservation form"><X/></button>
        <div className="modal-hero reservation-room-hero">
          <RoomImage room={room} className="reservation-room-photo"/>
          <div className="room-symbol big"><DoorOpen/></div>
          <div>
            <span className="eyebrow">NEW RESERVATION</span>
            <h2>{room.name}</h2>
            <p>
              {room.building}
              {effectiveCapacity != null ? ` · Capacity: ${effectiveCapacity} people` : ' · Capacity not configured'}
              {room.type?` · ${room.type}`:''}
            </p>
          </div>
        </div>

        {error&&<div className="alert danger"><CircleAlert/>{error}</div>}

        <div className="reservation-smart-layout">
          <form onSubmit={submit} className="form-grid reservation-form-panel">
            <label>Organization / department<input value={form.orgName} onChange={e=>set('orgName',e.target.value)} required/></label>
            <label>Event type<select value={form.eventType} onChange={e=>set('eventType',e.target.value)}><option>Academic Lecture</option><option>Departmental Exam</option><option>Meeting</option><option>Training / Workshop</option><option>School Event</option><option>Other</option></select></label>
            <label>Date<input type="date" value={form.date} onChange={e=>set('date',e.target.value)} required/></label>
            <label>
              {String(user?.role||'').toLowerCase()==='teacher' ? 'Number of Students' : 'Attendees'}
              <input
                type="number"
                min={String(user?.role||'').toLowerCase()==='teacher' ? '0' : '1'}
                step="1"
                inputMode="numeric"
                value={form.attendees}
                onChange={e=>set('attendees',e.target.value)}
                required
              />
              {String(user?.role||'').toLowerCase()==='teacher' && <small className="field-help">The Teacher is included automatically. Total room occupancy: {Number(form.attendees||0)+1} people.</small>}
            </label>
            <label>Start time<input value={form.startTime} onChange={e=>set('startTime',e.target.value)} placeholder="09:00 AM" required/></label>
            <label>End time<input value={form.endTime} onChange={e=>set('endTime',e.target.value)} placeholder="10:00 AM" required/></label>
            {String(user?.role||'').toLowerCase()==='teacher' && <div className="span-2 smart-room-recommendations">
              <div className="smart-room-heading"><div><span className="eyebrow">SMART ROOM RECOMMENDATION</span><h3>Suitable rooms for {Number(form.attendees||0)+1} occupants</h3><p>Sorted from the smallest suitable capacity to the largest.</p></div>{recommendationLoading&&<span className="field-help">Checking live availability…</span>}</div>
              {recommendationError&&<div className="alert danger">{recommendationError}</div>}
              {!recommendationLoading&&!recommendationError&&roomRecommendations.length===0&&<p className="field-help">No suitable available room found for the selected date, time, and number of students.</p>}
              <div className="smart-room-list">{roomRecommendations.map((item,index)=><button type="button" key={item.id} className={`smart-room-option ${Number(room?.id)===Number(item.id)?'selected':''}`} onClick={()=>onSelectRoom?.(item)}>
                <span className="smart-room-option-main"><strong>{item.name}</strong><small>{item.building}</small></span>
                <span className="smart-room-option-meta"><strong>{item.capacity} capacity</strong><small>{item.availableSeats} seats remaining · {item.availabilityStatus}</small></span>
                {item.recommended&&<span className="smart-room-best-label">Recommended</span>}
                {Number(room?.id)===Number(item.id)&&<span className="smart-room-selected-label">Selected</span>}
              </button>)}</div>
              {capacityConfigurationRooms.length>0&&<p className="field-help">Capacity configuration required: {capacityConfigurationRooms.map(item=>`${item.name} (${item.building})`).join(', ')}. These rooms are not recommended until the Super Admin registers their capacities.</p>}
            </div>}
            <label className="span-2">Purpose<textarea value={form.purpose} onChange={e=>set('purpose',e.target.value)} placeholder="What will the room be used for?" required/></label>

            <div className="reservation-summary-card span-2">
              <div><span className="eyebrow">RESERVATION SUMMARY</span><h3>{room.building} · {room.name}</h3></div>
              <div className="reservation-summary-grid"><span><small>Date</small><b>{dateLabel}</b></span><span><small>Time</small><b>{form.startTime} – {form.endTime}</b></span></div>
              <div className={`reservation-availability-result ${availability.state.toLowerCase()}`} role="status">
                {availability.state==='AVAILABLE'?<CheckCircle2/>:availability.state==='UNAVAILABLE'?<XCircle/>:availability.state==='DUPLICATE'?<AlertTriangle/>:<Clock3/>}
                <div><b>{availability.state==='AVAILABLE'?'Available':availability.state==='UNAVAILABLE'?'Unavailable':availability.state==='DUPLICATE'?'Existing reservation detected':availability.state==='LOADING'?'Checking availability…':'Availability check'}</b><span>{availability.message}</span></div>
              </div>
            </div>

            {duplicateConflicts.length > 0 && (
              <section className="reroom-duplicate-warning span-2" role="alert">
                <div className="reroom-duplicate-warning-heading">
                  <AlertTriangle size={19}/>
                  <div>
                    <b>Existing reservation detected</b>
                    <span>You already have an active reservation that overlaps this request.</span>
                  </div>
                </div>
                <div className="reroom-duplicate-conflicts">
                  {duplicateConflicts.map(conflict => (
                    <article key={conflict.dbId}>
                      <b>{conflict.building} · {conflict.roomName}</b>
                      <span>{prettyDate(conflict.date)} · {conflict.timeSlot}</span>
                      <small>{conflict.status} · {conflict.conflictType === 'SAME_ROOM' ? 'Same room' : 'Another room'}</small>
                    </article>
                  ))}
                </div>
                <div className="modal-actions">
                  <button type="button" className="outline-btn" onClick={()=>setDuplicateConflicts([])} disabled={busy}>Go back / review existing reservation</button>
                  <button type="button" className="primary-btn" onClick={()=>submit(null, true)} disabled={busy}>
                    {busy ? 'Submitting…' : 'Continue with request'} <Send/>
                  </button>
                </div>
              </section>
            )}

            <div className="modal-actions span-2">
              <button type="button" className="outline-btn" onClick={handleClose}>Cancel</button>
              <button
  className="primary-btn"
  disabled={
    busy ||
    availability.state === 'UNAVAILABLE' ||
    availability.state === 'LOADING' ||
    scheduleError === RESERVATION_WINDOW_SYNC_ERROR
  }
>{busy?'Checking availability…':'Submit request'}<Send/></button>
            </div>
          </form>

          <section className="room-schedule-panel" aria-label="Room schedule and availability">
            <div className="room-schedule-heading"><div><span className="eyebrow">SMART SCHEDULE</span><h3>Room availability</h3><p>{room.name} · {dateLabel}</p></div><RefreshCw className={scheduleLoading?'spin':''}/></div>
            <div className="schedule-legend"><span><i className="schedule-state-dot available"/>✓ Available</span><span><i className="schedule-state-dot occupied"/>× Occupied</span><span><i className="schedule-state-dot pending"/>! Pending</span></div>
            <div className="schedule-timeline-wrap">
              <div className="schedule-timeline-labels">{Array.from({length:8},(_,i)=>operatingStart+Math.round((operatingEnd-operatingStart)*i/7)).map((minute,i)=><span key={i}>{toClock(minute)}</span>)}</div>
              <div className="schedule-timeline" aria-label="Room availability timeline">
                {visualBlocks.map((block,i)=><div key={`${block.start}-${block.end}-${i}`} className={`schedule-segment ${block.status.toLowerCase()}`} style={{width:`${((block.end-block.start)/(operatingEnd-operatingStart))*100}%`}} title={`${block.label}: ${toClock(block.start)}–${toClock(block.end)}`}><span>{block.status==='AVAILABLE'?'✓':block.status==='PENDING'?'!':block.status==='UNKNOWN'?'•':'×'}</span></div>)}
              </div>
              <div className="schedule-block-list">
                {scheduleLoading?<div className="schedule-empty"><Clock3/><span>Loading the latest room schedule…</span></div>:scheduleError?<div className="schedule-empty schedule-empty-error"><AlertTriangle/><span>We could not refresh this room's schedule. No availability is being assumed.</span></div>:!scheduleBlocks.length?<div className="schedule-empty"><CheckCircle2/><span>No scheduled or reserved periods for this date. The operating window is currently open.</span></div>:scheduleBlocks.map((block,i)=><div className={`schedule-block ${block.status.toLowerCase()}`} key={`${block.start}-${block.end}-${i}`}><div className="schedule-block-icon">{block.status==='PENDING'?<Clock3/>:<XCircle/>}</div><div><b>{block.label}</b><span>{toClock(block.start)} – {toClock(block.end)}</span>{block.detail&&<small>{block.detail}</small>}</div></div>)}
              </div>
            </div>

            <div className="suggestion-panel">
              <div className="suggestion-heading"><div><span className="eyebrow">SMART RECOMMENDATIONS</span><h3>Suggested available times</h3></div><Sparkles/></div>
              {recommendations.length?<div className="suggestion-list">{recommendations.map((item,i)=><div className="suggestion-card" key={`${item.start}-${item.end}`}><div className="suggestion-time"><CheckCircle2/><div><b>{toClock(item.start)} – {toClock(Math.min(item.start+requestedDuration,item.end))}</b><span>Available for {Math.floor(item.duration/60)}h{item.duration%60?` ${item.duration%60}m`:''}</span></div></div><button type="button" className="text-btn" onClick={()=>useSuggestedTime(item)}>Use this time <ChevronRight/></button></div>)}</div>:<div className="suggestion-empty"><Sparkles/><span>{scheduleLoading?'Loading the latest schedule to find available gaps…':scheduleError?'Recommendations are temporarily unavailable because the room schedule could not be loaded.':availability.state==='UNAVAILABLE'?'No available gap currently matches the requested duration. Try a shorter duration or another date.':!requestedDuration?'Enter a valid start and end time to see available gaps.':'No other available gap matches the selected duration. Try a shorter duration or another date.'}</span></div>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   CALENDAR
   ============================================================ */

function Calendar({
  rooms,
  reservations,
  user,
  weekly,
  onBook,
  focusInstructor=null,
  onClearInstructorSearch
}){
  const todayISO=manilaTodayISO();
  const [todayYear,todayMonth,todayDay]=todayISO.split('-').map(Number);
  const today=new Date(Date.UTC(todayYear,todayMonth-1,todayDay,12));
  const toISO=value=>`${value.getUTCFullYear()}-${String(value.getUTCMonth()+1).padStart(2,'0')}-${String(value.getUTCDate()).padStart(2,'0')}`;
  const [selectedDate,setSelectedDate]=useState(today);
  const [viewMonth,setViewMonth]=useState(new Date(Date.UTC(todayYear,todayMonth-1,1,12)));
  const [availabilityData,setAvailabilityData]=useState({});
  const [availabilityLoading,setAvailabilityLoading]=useState(false);
  const [availabilityError,setAvailabilityError]=useState('');
  const [preferredStart,setPreferredStart]=useState('');
  const [preferredEnd,setPreferredEnd]=useState('');
  const [studentCount,setStudentCount]=useState('');
  const [calendarRecommendations,setCalendarRecommendations]=useState([]);
  const [calendarRecommendationLoading,setCalendarRecommendationLoading]=useState(false);
  const [calendarRecommendationError,setCalendarRecommendationError]=useState('');
  const [showUnavailable,setShowUnavailable]=useState(false);
  const [availabilityRetry,setAvailabilityRetry]=useState(0);
  const [calendarView,setCalendarView]=useState('MONTH');
  const [dailyPanelOpen,setDailyPanelOpen]=useState(false);
  const [dailyPopupPosition,setDailyPopupPosition]=useState(null);
  const dailyPopupRef=useRef(null);
  const dailyDateAnchorRef=useRef(null);
  const [scheduleRows,setScheduleRows]=useState([]);
  const [monthFilteredScheduleRows,setMonthFilteredScheduleRows]=useState([]);
  const [scheduleLoading,setScheduleLoading]=useState(false);
  const [scheduleError,setScheduleError]=useState('');
  const [scheduleFilters,setScheduleFilters]=useState({teacher:'',building:'',room:''});
  const [selectedOwnEvent,setSelectedOwnEvent]=useState(null);
  const [editingOwnEvent,setEditingOwnEvent]=useState(false);
  const [ownEditForm,setOwnEditForm]=useState({date:'',timeSlot:'',attendees:'',purpose:'',eventType:'Other'});
  const [ownEditSaving,setOwnEditSaving]=useState(false);
  const [noteContent,setNoteContent]=useState('');
  const [savedNote,setSavedNote]=useState('');
  const [noteLoading,setNoteLoading]=useState(false);
  const [noteSaving,setNoteSaving]=useState(false);
  const [noteMessage,setNoteMessage]=useState('');
  const [noteError,setNoteError]=useState('');
  const noteLoadRequestId=useRef(0);
  const scheduleRequestId=useRef(0);
  const selectedISO=toISO(selectedDate);
  const openDailyPopup=(date,event)=>{
    noteLoadRequestId.current+=1;setSelectedOwnEvent(null);setNoteLoading(false);setNoteContent('');setSavedNote('');setNoteMessage('');setNoteError('');setEditingOwnEvent(false);
    const anchor=event?.currentTarget;
    if(anchor)dailyDateAnchorRef.current=anchor;
    const rect=anchor?.getBoundingClientRect?.()||null;
    setSelectedDate(date);
    setDailyPopupPosition(calculateCalendarPopupPosition({anchorRect:rect,viewportWidth:window.innerWidth,viewportHeight:window.innerHeight}));
    setDailyPanelOpen(true);
  };
  const closeDailyPopup=()=>{if(selectedOwnEvent&&noteContent!==savedNote&&!window.confirm('You have unsaved note changes. Discard them?'))return;noteLoadRequestId.current+=1;setNoteLoading(false);setSelectedOwnEvent(null);setEditingOwnEvent(false);setDailyPanelOpen(false);setDailyPopupPosition(null);};
  useEffect(()=>{
    if(!dailyPanelOpen)return;
    const reposition=()=>{
      const anchor=dailyDateAnchorRef.current;
      if(!anchor?.isConnected)return;
      setDailyPopupPosition(calculateCalendarPopupPosition({anchorRect:anchor.getBoundingClientRect(),viewportWidth:window.innerWidth,viewportHeight:window.innerHeight}));
    };
    const outside=event=>{if(dailyPopupRef.current?.contains(event.target)||dailyDateAnchorRef.current?.contains(event.target))return;closeDailyPopup();};
    const escape=event=>{if(event.key==='Escape')closeDailyPopup();};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
  },[dailyPanelOpen]);
  const monthLabel=viewMonth.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
  const firstDay=new Date(Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth(),1,12)).getUTCDay();
  const daysInMonth=new Date(Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth()+1,0,12)).getUTCDate();
  const totalCalendarCells=Math.ceil((firstDay+daysInMonth)/7)*7;
  const gridStart=new Date(Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth(),1-firstDay,12));
  const gridEnd=new Date(Date.UTC(gridStart.getUTCFullYear(),gridStart.getUTCMonth(),gridStart.getUTCDate()+totalCalendarCells-1,12));
  const rangeStart=toISO(gridStart), rangeEnd=toISO(gridEnd);



  const weekStartDate=useMemo(()=>{
    const day=selectedDate.getUTCDay();
    return new Date(Date.UTC(selectedDate.getUTCFullYear(),selectedDate.getUTCMonth(),selectedDate.getUTCDate()-((day+6)%7),12));
  },[selectedISO]);
  const weekEndDate=new Date(Date.UTC(weekStartDate.getUTCFullYear(),weekStartDate.getUTCMonth(),weekStartDate.getUTCDate()+6,12));
  const scheduleFetchStart=calendarView==='WEEK'?toISO(weekStartDate):((calendarView==='DAY'||dailyPanelOpen)?selectedISO:'');
  const scheduleFetchEnd=calendarView==='WEEK'?toISO(weekEndDate):((calendarView==='DAY'||dailyPanelOpen)?selectedISO:'');

  useEffect(()=>{
    if(!scheduleFetchStart||!scheduleFetchEnd)return;
    let cancelled=false;
    const controller=new AbortController();
    const requestId=++scheduleRequestId.current;
    setScheduleLoading(true);
    api(`/api/calendar/schedules?startDate=${encodeURIComponent(scheduleFetchStart)}&endDate=${encodeURIComponent(scheduleFetchEnd)}`,{signal:controller.signal})
      .then(result=>{
        if(cancelled||requestId!==scheduleRequestId.current)return;
        setScheduleRows(Array.isArray(result.schedules)?result.schedules:[]);
        setScheduleError('');
      })
      .catch(error=>{if(!cancelled&&error.name!=='AbortError')setScheduleError(error.message||'Unable to load campus schedules.');})
      .finally(()=>{if(!cancelled&&requestId===scheduleRequestId.current)setScheduleLoading(false);});
    return()=>{cancelled=true;controller.abort();};
  },[scheduleFetchStart,scheduleFetchEnd]);

  // Live refresh is deliberately limited to the selected-day panel while it is
  // open in Month view. Week and Day views load their data once on entry.
  useEffect(()=>{
    if(calendarView!=='MONTH'||!dailyPanelOpen||!scheduleFetchStart||!scheduleFetchEnd)return;
    let cancelled=false;
    let inFlight=false;
    let pending=false;
    let activeController=null;
    const refresh=async()=>{
      if(cancelled)return;
      if(inFlight){pending=true;return;}
      inFlight=true;
      activeController=new AbortController();
      const requestId=++scheduleRequestId.current;
      try{
        const result=await api(`/api/calendar/schedules?startDate=${encodeURIComponent(scheduleFetchStart)}&endDate=${encodeURIComponent(scheduleFetchEnd)}`,{signal:activeController.signal});
        if(!cancelled&&requestId===scheduleRequestId.current){
          setScheduleRows(Array.isArray(result.schedules)?result.schedules:[]);
          setScheduleError('');
        }
      }catch(error){
        if(!cancelled&&error.name!=='AbortError')setScheduleError(error.message||'Unable to refresh the selected-day schedule.');
      }finally{
        inFlight=false;
        if(!cancelled&&pending){pending=false;refresh();}
      }
    };
    const timer=window.setInterval(refresh,15000);
    const onSystemChange=()=>refresh();
    const onFocus=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('reroom-system-change',onSystemChange);
    window.addEventListener('focus',onFocus);
    return()=>{cancelled=true;window.clearInterval(timer);window.removeEventListener('reroom-system-change',onSystemChange);window.removeEventListener('focus',onFocus);activeController?.abort();pending=false;};
  },[calendarView,dailyPanelOpen,scheduleFetchStart,scheduleFetchEnd]);

  useEffect(()=>{
    if(calendarView!=='MONTH'){setMonthFilteredScheduleRows([]);return;}
    let cancelled=false;
    let timer=null;
    let interval=null;
    let controller=null;
    const refresh=async()=>{
      controller?.abort();
      controller=new AbortController();
      try{
        const result=await api(`/api/calendar/schedules?startDate=${encodeURIComponent(rangeStart)}&endDate=${encodeURIComponent(rangeEnd)}`,{signal:controller.signal});
        if(!cancelled)setMonthFilteredScheduleRows(Array.isArray(result.schedules)?result.schedules:[]);
      }catch(error){if(!cancelled&&error.name!=='AbortError')setMonthFilteredScheduleRows([]);}
    };
    timer=window.setTimeout(()=>{
      refresh();
      if(dailyPanelOpen){interval=window.setInterval(refresh,15000);window.addEventListener('reroom-system-change',refresh);}
    },160);
    return()=>{cancelled=true;window.clearTimeout(timer);if(interval)window.clearInterval(interval);window.removeEventListener('reroom-system-change',refresh);controller?.abort();};
  },[calendarView,dailyPanelOpen,rangeStart,rangeEnd]);

  const filteredSchedules=useMemo(()=>scheduleRows.filter(item=>
    (!scheduleFilters.teacher||String(item.teacherName||'').toLowerCase().includes(scheduleFilters.teacher.toLowerCase()))&&
    (!scheduleFilters.building||String(item.building||'').toLowerCase().includes(scheduleFilters.building.toLowerCase()))&&
    (!scheduleFilters.room||String(item.roomName||'').toLowerCase().includes(scheduleFilters.room.toLowerCase()))
  ),[scheduleRows,scheduleFilters]);
  const monthFilteredScheduleCounts=useMemo(()=>{
    const counts={};
    for(const item of monthFilteredScheduleRows){
      if((!scheduleFilters.teacher||String(item.teacherName||'').toLowerCase().includes(scheduleFilters.teacher.toLowerCase()))&&
         (!scheduleFilters.building||String(item.building||'').toLowerCase().includes(scheduleFilters.building.toLowerCase()))&&
         (!scheduleFilters.room||String(item.roomName||'').toLowerCase().includes(scheduleFilters.room.toLowerCase())))
        counts[item.date]=Number(counts[item.date]||0)+1;
    }
    return counts;
  },[monthFilteredScheduleRows,scheduleFilters]);
  const displayedScheduleDateCounts=monthFilteredScheduleCounts;
  const monthEventsByDate=useMemo(()=>{const grouped={};for(const item of monthFilteredScheduleRows){if((scheduleFilters.teacher&&!String(item.teacherName||'').toLowerCase().includes(scheduleFilters.teacher.toLowerCase()))||(scheduleFilters.building&&!String(item.building||'').toLowerCase().includes(scheduleFilters.building.toLowerCase()))||(scheduleFilters.room&&!String(item.roomName||'').toLowerCase().includes(scheduleFilters.room.toLowerCase())))continue;(grouped[item.date]??=[]).push(item);}return grouped;},[monthFilteredScheduleRows,scheduleFilters]);
  const ownReservationDates=new Set((reservations||[]).filter(item=>Number(item.userId)===Number(user?.id)||(item.userEmail&&String(item.userEmail).toLowerCase()===String(user?.email||'').toLowerCase())).map(item=>item.date));
  const formatScheduleDate=iso=>new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  const formatScheduleTime=minutes=>{if(!Number.isFinite(Number(minutes)))return 'Time unavailable';const h=Math.floor(Number(minutes)/60),m=Number(minutes)%60;return `${String(h%12||12).padStart(2,'0')}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`;};
  const scheduleConflicts=item=>{
    if(!Number.isFinite(item.startMinutes)||!Number.isFinite(item.endMinutes))return {room:false,personal:false};
    const overlaps=scheduleRows.filter(other=>other.id!==item.id&&other.date===item.date&&Number.isFinite(other.startMinutes)&&Number.isFinite(other.endMinutes)&&campusIntervalsOverlap(item.startMinutes,item.endMinutes,other.startMinutes,other.endMinutes));
    const sameRoom=other=>((item.facilityId!=null&&other.facilityId!=null&&Number(item.facilityId)===Number(other.facilityId))||(String(item.building).toLowerCase()===String(other.building).toLowerCase()&&String(item.roomName).toLowerCase()===String(other.roomName).toLowerCase()));
    return {room:overlaps.some(sameRoom),personal:Boolean(item.isOwn&&overlaps.some(other=>other.isOwn))};
  };
  const personalNoteUrl=item=>item?.scheduleType==='WEEKLY'?`/api/weekly-room-schedules/${item.weeklyScheduleId}/personal-note`:`/api/reservations/${item.id}/personal-note`;
  const openOwnScheduleEvent=async item=>{
    if(!item?.isOwn)return;
    const requestId=++noteLoadRequestId.current;
    setSelectedOwnEvent(item);setEditingOwnEvent(false);setOwnEditForm({date:item.date||'',timeSlot:item.timeSlot||'',attendees:String(item.attendees??''),purpose:item.purpose||'',eventType:item.eventType||'Other'});setNoteContent('');setSavedNote('');setNoteMessage('');setNoteError('');setNoteLoading(true);
    try{const url=personalNoteUrl(item);const result=await api(item.scheduleType==='WEEKLY'?`${url}?date=${encodeURIComponent(item.date)}`:url);if(requestId!==noteLoadRequestId.current)return;const content=String(result.note?.content||'');setNoteContent(content);setSavedNote(content);}
    catch(error){if(requestId===noteLoadRequestId.current)setNoteError(error.message||'Unable to load your private note.');}
    finally{if(requestId===noteLoadRequestId.current)setNoteLoading(false);}
  };
  const closeOwnScheduleEvent=()=>{
    if(noteContent!==savedNote&&!window.confirm('You have unsaved note changes. Discard them?'))return;
    noteLoadRequestId.current+=1;setNoteLoading(false);setSelectedOwnEvent(null);setEditingOwnEvent(false);setNoteError('');setNoteMessage('');
  };
  const savePersonalNote=async()=>{
    if(!selectedOwnEvent||!noteContent.trim())return;
    setNoteSaving(true);setNoteError('');setNoteMessage('');
    try{const url=personalNoteUrl(selectedOwnEvent);const result=await api(url,{method:'PUT',body:JSON.stringify({content:noteContent,...(selectedOwnEvent.scheduleType==='WEEKLY'?{date:selectedOwnEvent.date}:{})})});const content=String(result.note?.content||noteContent);setNoteContent(content);setSavedNote(content);setNoteMessage('Private note saved.');}
    catch(error){setNoteError(error.message||'Unable to save your private note.');}
    finally{setNoteSaving(false);}
  };
  const saveOwnReservationEdits=async()=>{
    if(!selectedOwnEvent||selectedOwnEvent.approvalStatus!=='PENDING')return;
    setOwnEditSaving(true);setNoteError('');setNoteMessage('');
    try{
      const result=await api(`/api/reservations/${selectedOwnEvent.id}`,{method:'PUT',body:JSON.stringify({date:ownEditForm.date,timeSlot:ownEditForm.timeSlot,attendees:Number(ownEditForm.attendees),purpose:ownEditForm.purpose,eventType:ownEditForm.eventType,facilityId:selectedOwnEvent.facilityId,roomName:selectedOwnEvent.roomName,building:selectedOwnEvent.building})});
      setSelectedOwnEvent(current=>({...current,date:result.date||ownEditForm.date,timeSlot:result.timeSlot||ownEditForm.timeSlot,purpose:result.purpose||ownEditForm.purpose,approvalStatus:result.status||current.approvalStatus}));
      setEditingOwnEvent(false);setNoteMessage('Reservation changes saved. The existing approval workflow remains in effect.');
      window.dispatchEvent(new CustomEvent('reroom-system-change',{detail:{type:'RESERVATION_UPDATED'}}));
    }catch(error){setNoteError(error.message||'Unable to update this reservation.');}
    finally{setOwnEditSaving(false);}
  };
  const deletePersonalNote=async()=>{
    if(!selectedOwnEvent||!savedNote||!window.confirm('Delete your private note for this reservation?'))return;
    setNoteSaving(true);setNoteError('');setNoteMessage('');
    try{const url=personalNoteUrl(selectedOwnEvent);await api(selectedOwnEvent.scheduleType==='WEEKLY'?`${url}?date=${encodeURIComponent(selectedOwnEvent.date)}`:url,{method:'DELETE'});setNoteContent('');setSavedNote('');setNoteMessage('Private note deleted.');}
    catch(error){setNoteError(error.message||'Unable to delete your private note.');}
    finally{setNoteSaving(false);}
  };
  const changeSelectedDay=offset=>{if(selectedOwnEvent&&noteContent!==savedNote&&!window.confirm('You have unsaved note changes. Discard them?'))return;noteLoadRequestId.current+=1;setNoteLoading(false);setNoteContent('');setSavedNote('');setNoteMessage('');setNoteError('');setSelectedOwnEvent(null);setEditingOwnEvent(false);const next=new Date(Date.UTC(selectedDate.getUTCFullYear(),selectedDate.getUTCMonth(),selectedDate.getUTCDate()+offset,12));setSelectedDate(next);setViewMonth(new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth(),1,12)));};
  const resetScheduleFilters=()=>setScheduleFilters({teacher:'',building:'',room:''});
  const renderScheduleEvent=item=>{
    const conflicts=scheduleConflicts(item);
    const approvalLabel=item.approvalStatus==='APPROVED'?'Approved · Confirmed':item.approvalStatus==='PENDING'?'Pending · Awaiting approval':'Recurring class · Weekly timetable';
    const content=<><div className="campus-event-top"><b>{item.teacherName}</b><span className={`campus-approval ${String(item.approvalStatus||'scheduled').toLowerCase()}`}>{approvalLabel}</span></div><div className="campus-event-time"><Clock3 size={14}/>{item.timeSlot||'Time not specified'}</div><div className="campus-event-place"><Building2 size={14}/>{item.building} <span>·</span> <DoorOpen size={14}/>{item.roomName}</div>{(item.purpose||item.activityDetails)&&<p className="campus-event-purpose">{item.purpose||''}{item.activityDetails&&item.activityDetails!==item.purpose?` · ${item.activityDetails}`:''}</p>}<div className="campus-event-bottom"><span className={`campus-time-status ${(item.timeStatus||'upcoming').toLowerCase()}`}>{item.approvalStatus==='PENDING'?'Requested time: ':''}{item.timeStatus||'UPCOMING'}</span>{conflicts.room&&<span className="campus-conflict">Room overlap</span>}{conflicts.personal&&<span className="campus-conflict">Your schedule overlap</span>}{item.isOwn&&<span className="campus-own-label">Your schedule · Notes</span>}</div></>;
    return item.isOwn?<button type="button" key={item.id} className={`campus-schedule-event own ${String(item.approvalStatus||'scheduled').toLowerCase()}`} onClick={()=>openOwnScheduleEvent(item)}>{content}</button>:<article key={item.id} className={`campus-schedule-event ${String(item.approvalStatus||'scheduled').toLowerCase()}`}>{content}</article>;
  };

  useEffect(()=>{
    let cancelled=false;
    let first=true;
    const refresh=async()=>{
      if(first&&!cancelled)setAvailabilityLoading(true);
      try{
        const result=await api(`/api/facility-availability?startDate=${encodeURIComponent(rangeStart)}&endDate=${encodeURIComponent(rangeEnd)}`);
        if(cancelled)return;
        setAvailabilityData(result.days||{});
        setAvailabilityError('');
      }catch(error){
        if(cancelled)return;
        setAvailabilityError(error.message||'Unable to load live facility availability.');
      }finally{
        if(!cancelled&&first)setAvailabilityLoading(false);
        first=false;
      }
    };
    // Keep the existing facility-availability indicator refresh at 15 seconds.
    // The selected-day schedule has its own panel-scoped refresh lifecycle.
    refresh();
    const timer=window.setInterval(refresh,15000);
    const onFocus=()=>refresh();
    const onSystemChange=()=>refresh();
    window.addEventListener('focus',onFocus);
    window.addEventListener('reroom-system-change',onSystemChange);
    return()=>{cancelled=true;window.clearInterval(timer);window.removeEventListener('focus',onFocus);window.removeEventListener('reroom-system-change',onSystemChange);};
  },[rangeStart,rangeEnd,availabilityRetry]);

  const selectedDay=availabilityData[selectedISO];
  const facilities=selectedDay?.facilities||[];
  const availableFacilities=facilities.filter(item=>!isBuildingOnlyFacility(item)&&item.operating&&item.availableSlots?.length);
  const unavailableFacilities=facilities.filter(item=>!isBuildingOnlyFacility(item)&&(!item.operating||!item.availableSlots?.length));
  const parseClock=value=>{
    const match=String(value||'').match(/^(\d{1,2}):(\d{2})$/);
    return match?Number(match[1])*60+Number(match[2]):NaN;
  };
  const preferredValid=Boolean(preferredStart&&preferredEnd&&parseClock(preferredEnd)>parseClock(preferredStart));
  const preferredPartial=Boolean(preferredStart||preferredEnd)&&!preferredValid;
  const recommendationCount=studentCount.trim()===''?NaN:Number(studentCount);
  const recommendationInputsValid=Number.isInteger(recommendationCount)&&recommendationCount>=0&&preferredValid;
  useEffect(()=>{
    if(!recommendationInputsValid){setCalendarRecommendations([]);setCalendarRecommendationError('');setCalendarRecommendationLoading(false);return;}
    let cancelled=false;
    const controller=new AbortController();
    setCalendarRecommendationLoading(true);
    setCalendarRecommendationError('');
    const timeSlot=`${preferredStart} - ${preferredEnd}`;
    // Wait for a brief pause in typing before querying recommendations.
    const timer=window.setTimeout(()=>{
      api(`/api/room-recommendations?date=${encodeURIComponent(selectedISO)}&timeSlot=${encodeURIComponent(timeSlot)}&students=${encodeURIComponent(recommendationCount)}`,{signal:controller.signal})
        .then(data=>{if(!cancelled)setCalendarRecommendations(Array.isArray(data.recommendations)?data.recommendations:[]);})
        .catch(error=>{if(!cancelled&&error.name!=='AbortError'){setCalendarRecommendations([]);setCalendarRecommendationError(error.message||'Unable to load room recommendations.');}})
        .finally(()=>{if(!cancelled)setCalendarRecommendationLoading(false);});
    },350);
    return()=>{cancelled=true;window.clearTimeout(timer);controller.abort();};
  },[recommendationInputsValid,recommendationCount,preferredStart,preferredEnd,selectedISO,user?.role]);
  const suggestions=availableFacilities.map(room=>{
    const slots=room.availableSlots||[];
    const matchingSlots=preferredValid?slots.filter(slot=>slot.start<=parseClock(preferredStart)&&slot.end>=parseClock(preferredEnd)):slots;
    return {...room,matchingSlots,slotCount:slots.length,longestSlot:Math.max(0,...slots.map(slot=>slot.duration))};
  }).sort((a,b)=>{
    if(preferredValid&&a.matchingSlots.length!==b.matchingSlots.length)return b.matchingSlots.length-a.matchingSlots.length;
    if(a.slotCount!==b.slotCount)return b.slotCount-a.slotCount;
    return b.longestSlot-a.longestSlot||String(a.name).localeCompare(String(b.name));
  });
  const calendarCells=Array.from({length:totalCalendarCells},(_,index)=>{
    const date=new Date(Date.UTC(gridStart.getUTCFullYear(),gridStart.getUTCMonth(),gridStart.getUTCDate()+index,12));
    const iso=toISO(date);
    const inMonth=date.getUTCMonth()===viewMonth.getUTCMonth();
    const dayData=availabilityData[iso];
    return {date,iso,day:date.getUTCDate(),inMonth,isToday:iso===todayISO,isSelected:iso===selectedISO,status:dayData?.dayStatus||'LOADING'};
  });
  const counts=selectedDay?.counts||{available:0,partial:0,full:0,applicable:0};
  const selectDate=date=>setSelectedDate(date);
  const changeMonth=offset=>{
    const next=new Date(Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth()+offset,1,12));
    setViewMonth(next);
    setSelectedDate(next);
  };
  const displayDate=selectedDate.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  const formatTime=minutes=>{
    const h=Math.floor(minutes/60),m=minutes%60,ampm=h>=12?'PM':'AM',hour=h%12||12;
    return `${String(hour).padStart(2,'0')}:${String(m).padStart(2,'0')} ${ampm}`;
  };
  const statusText=status=>status==='AVAILABLE'?'Available':status==='PARTIALLY_AVAILABLE'?'Partially available':status==='FULLY_BOOKED'?'Fully booked':'Unavailable';
  const statusClass=status=>status==='AVAILABLE'?'available':status==='PARTIALLY_AVAILABLE'?'limited':status==='FULLY_BOOKED'?'unavailable':'unavailable';
  const clearPreferred=()=>{setPreferredStart('');setPreferredEnd('');};

  return <div className="page">
    <div className="page-heading" data-guide-target="calendar-heading">
      <div><span className="eyebrow">LIVE FACILITY AVAILABILITY</span><h2>Room calendar</h2><p>Select a date to view real available rooms and time slots from the facility schedules and reservation records.</p></div>
      <div className="calendar-availability-legend"><span>Availability</span><span><i className="availability-dot available"/>Available</span><span><i className="availability-dot limited"/>Partially booked</span><span><i className="availability-dot unavailable"/>Fully booked</span><span><i className="availability-dot"/>No schedule</span></div>
    </div>
    {focusInstructor&&<section className="calendar-instructor-search-match"><div><span className="eyebrow">TIMETABLE MATCH</span><strong>{focusInstructor.title}</strong><p>{focusInstructor.description}</p></div><button type="button" className="text-btn" onClick={onClearInstructorSearch}>Clear <X/></button></section>}
    <section className="monthly-calendar-card" data-guide-target="calendar-month">
      <div className="monthly-calendar-header">
        <div className="calendar-view-switch" role="group" aria-label="Calendar view">{['MONTH','WEEK','DAY'].map(view=><button type="button" key={view} className={calendarView===view?'active':''} aria-pressed={calendarView===view} onClick={()=>{setCalendarView(view);closeDailyPopup();}}>{view[0]+view.slice(1).toLowerCase()}</button>)}</div>
        {calendarView==='MONTH'&&<>
          <button className="calendar-month-button" onClick={()=>changeMonth(-1)} aria-label="Previous month" title="Previous month"><ChevronLeft/></button>
          <div className="monthly-calendar-title"><span className="eyebrow">MONTH</span><h3>{monthLabel}</h3></div>
          <div className="monthly-calendar-actions"><button className="today-btn" onClick={()=>{setViewMonth(new Date(Date.UTC(todayYear,todayMonth-1,1,12)));setSelectedDate(today);}}>Today</button><button className="calendar-month-button" onClick={()=>changeMonth(1)} aria-label="Next month" title="Next month"><ChevronRight/></button></div>
        </>}
      {calendarView!=='MONTH'&&<div className="calendar-range-navigation"><button type="button" className="calendar-month-button" onClick={()=>changeSelectedDay(calendarView==='WEEK'?-7:-1)} aria-label="Previous period"><ChevronLeft/></button><div className="monthly-calendar-title"><span className="eyebrow">{calendarView} VIEW</span><h3>{calendarView==='WEEK'?`${formatScheduleDate(toISO(weekStartDate))} – ${new Date(`${toISO(weekEndDate)}T12:00:00Z`).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})}`:displayDate}</h3></div><button type="button" className="today-btn" onClick={()=>{setSelectedDate(today);setViewMonth(new Date(Date.UTC(todayYear,todayMonth-1,1,12)));}}>Today</button><button type="button" className="calendar-month-button" onClick={()=>changeSelectedDay(calendarView==='WEEK'?7:1)} aria-label="Next period"><ChevronRight/></button></div>}
      </div>
      {calendarView==='MONTH'&&<>
      <div className="monthly-calendar-weekdays">{['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map(day=><div key={day} aria-label={day}><span className="weekday-full" aria-hidden="true">{day}</span><span className="weekday-short" aria-hidden="true">{day.slice(0,3)}</span></div>)}</div>
      <div className="monthly-calendar-grid">
        {calendarCells.map(cell=>{const dayItems=(monthEventsByDate[cell.iso]||[]).slice(0,2);const remaining=Math.max(0,Number(displayedScheduleDateCounts[cell.iso]||0)-dayItems.length);return <button key={cell.iso} type="button" className={`monthly-calendar-day ${!cell.inMonth?'outside-month':''} ${cell.isToday?'is-today':''} ${cell.isSelected?'is-selected':''}`} onClick={event=>openDailyPopup(cell.date,event)} aria-pressed={cell.isSelected}>
          <span className="monthly-calendar-day-number">{cell.day}</span>{cell.isToday&&<span className="monthly-calendar-today-label">Today</span>}
          {cell.inMonth&&<span className={`monthly-calendar-availability ${cell.status==='AVAILABLE'?'available':cell.status==='PARTIAL'?'limited':cell.status==='FULLY_BOOKED'?'unavailable':'no-schedule'}`} title={cell.status==='AVAILABLE'?'Available time slots exist':cell.status==='PARTIAL'?'Some facilities are partially booked':cell.status==='FULLY_BOOKED'?'All applicable facilities are fully booked':cell.status==='UNAVAILABLE'?'No operating schedule or outside booking period':'Loading availability'}><i className={`availability-dot ${cell.status==='AVAILABLE'?'available':cell.status==='PARTIAL'?'limited':cell.status==='FULLY_BOOKED'?'unavailable':''}`}/><span>{cell.status==='AVAILABLE'?'Available':cell.status==='PARTIAL'?'Partial':cell.status==='FULLY_BOOKED'?'Full':cell.status==='UNAVAILABLE'?'No schedule':'Loading'}</span></span>}
          {dayItems.map(item=><span key={item.id} className={`calendar-cell-event ${item.isOwn?'own':''} ${String(item.approvalStatus||'scheduled').toLowerCase()}`}><b>{item.isOwn?'You':item.teacherName}</b><small>{item.timeSlot||'Time unavailable'}</small><small>{item.activityName||item.purpose||item.roomName}</small></span>)}
          {remaining>0&&<span className="calendar-cell-more">+{remaining} more</span>}{ownReservationDates.has(cell.iso)&&!dayItems.some(item=>item.isOwn)&&<span className="calendar-personal-event-dot" title="You have a reservation on this date">Your schedule</span>}
        </button>;})}
      </div>
      {availabilityLoading&&<div className="calendar-live-status"><RefreshCw className="spin" size={14}/> Checking current facility availability…</div>}
      {availabilityError&&<div className="calendar-error" role="alert"><AlertTriangle size={17}/><span>{availabilityError} The calendar is not showing assumed availability. Try again in a moment.</span><button type="button" className="text-btn" onClick={()=>setAvailabilityRetry(value=>value+1)}>Retry</button></div>}
      </>}
    {calendarView==='MONTH'&&dailyPanelOpen&&dailyPopupPosition&&<section ref={dailyPopupRef} className="campus-daily-popup" style={{left:dailyPopupPosition.left,top:dailyPopupPosition.top,width:dailyPopupPosition.width,maxHeight:dailyPopupPosition.maxHeight}} role="dialog" aria-modal="false" aria-label={`Schedules for ${displayDate}`}>
      <div className="campus-daily-heading"><div><span className="eyebrow">DAILY SCHEDULE</span><h3>{displayDate}</h3><p>{selectedISO===todayISO?'Today · ':''}{filteredSchedules.filter(item=>item.date===selectedISO).length} scheduled entries</p></div><div className="campus-daily-actions"><button type="button" className="calendar-month-button" onClick={()=>changeSelectedDay(-1)} aria-label="Previous day"><ChevronLeft/></button><button type="button" className="calendar-month-button" onClick={()=>changeSelectedDay(1)} aria-label="Next day"><ChevronRight/></button><button type="button" className="calendar-month-button" onClick={closeDailyPopup} aria-label="Close daily schedule"><X/></button></div></div>
      {selectedOwnEvent ? <div className="campus-popup-own-details">
        <button type="button" className="text-btn campus-popup-back" onClick={closeOwnScheduleEvent}><ChevronLeft size={14}/> Back to {displayDate}</button>
        <div className="campus-note-heading"><div><span className="eyebrow">YOUR SCHEDULE DETAILS</span><h3>{selectedOwnEvent.roomName}</h3><p>{selectedOwnEvent.building} · {formatScheduleDate(selectedOwnEvent.date)} · {selectedOwnEvent.timeSlot}</p></div></div>
        <div className="campus-note-reservation-meta"><span className={`campus-approval ${String(selectedOwnEvent.approvalStatus||'').toLowerCase()}`}>{selectedOwnEvent.approvalStatus}</span><span>{selectedOwnEvent.purpose||'No purpose provided'}</span>{selectedOwnEvent.activityDetails&&<span>{selectedOwnEvent.activityDetails}</span>}{selectedOwnEvent.scheduleType==='RESERVATION'&&<span>{selectedOwnEvent.attendees||0} attendees · {selectedOwnEvent.eventType||'Other'}</span>}</div>
        {selectedOwnEvent.scheduleType==='RESERVATION'&&selectedOwnEvent.approvalStatus==='PENDING'&&<div className="campus-edit-reservation"><button type="button" className="outline-btn" onClick={()=>setEditingOwnEvent(value=>!value)}><Pencil size={14}/>{editingOwnEvent?'Cancel editing':'Edit pending request'}</button>{editingOwnEvent&&<div className="campus-edit-reservation-fields"><label>Date<input type="date" value={ownEditForm.date} onChange={e=>setOwnEditForm(v=>({...v,date:e.target.value}))}/></label><label>Time slot<input value={ownEditForm.timeSlot} onChange={e=>setOwnEditForm(v=>({...v,timeSlot:e.target.value}))} placeholder="09:00 AM - 10:00 AM"/></label><label>Attendees<input type="number" min="1" step="1" value={ownEditForm.attendees} onChange={e=>setOwnEditForm(v=>({...v,attendees:e.target.value}))}/></label><label>Purpose<textarea value={ownEditForm.purpose} onChange={e=>setOwnEditForm(v=>({...v,purpose:e.target.value}))}/></label><button type="button" className="primary-btn" disabled={ownEditSaving||!ownEditForm.date||!ownEditForm.timeSlot.trim()||!Number.isInteger(Number(ownEditForm.attendees))||Number(ownEditForm.attendees)<1||!ownEditForm.purpose.trim()} onClick={saveOwnReservationEdits}>{ownEditSaving?'Saving…':'Save reservation changes'}</button></div>}</div>}
        <div className="campus-personal-notes"><div><b>PRIVATE PERSONAL NOTE</b><small>Only your account can read, edit, or delete this note. Other Teachers, Admins, and Super Admins cannot view it. Notes are saved separately for each reservation or recurring-class date.</small></div>{noteLoading?<div className="calendar-live-status"><RefreshCw className="spin" size={14}/> Loading private note…</div>:<><textarea value={noteContent} maxLength={5000} onChange={event=>{setNoteContent(event.target.value);setNoteMessage('');}} placeholder="Write a private reminder for this reservation or class on this date…"/><div className="campus-note-footer"><span>{noteContent.length}/5000 characters</span><div>{savedNote&&<button type="button" className="text-btn danger-text" disabled={noteSaving} onClick={deletePersonalNote}><Trash2 size={14}/> Delete note</button>}<button type="button" className="primary-btn" disabled={noteSaving||!noteContent.trim()||noteContent===savedNote} onClick={savePersonalNote}>{noteSaving?'Saving…':'Save note'}</button></div></div></>}{noteMessage&&<p className="campus-note-success" role="status">{noteMessage}</p>}{noteError&&<p className="calendar-filter-hint" role="alert">{noteError}</p>}</div>
      </div> : <>
        <div className="campus-schedule-filters"><label><Search size={15}/><input value={scheduleFilters.teacher} onChange={e=>setScheduleFilters(v=>({...v,teacher:e.target.value}))} placeholder="Filter Teacher"/></label><label><Building2 size={15}/><input value={scheduleFilters.building} onChange={e=>setScheduleFilters(v=>({...v,building:e.target.value}))} placeholder="Filter building"/></label><label><DoorOpen size={15}/><input value={scheduleFilters.room} onChange={e=>setScheduleFilters(v=>({...v,room:e.target.value}))} placeholder="Filter room"/></label><button type="button" className="text-btn" onClick={resetScheduleFilters}>Reset</button></div>
        {scheduleError&&<div className="calendar-error" role="alert"><AlertTriangle size={16}/>{scheduleError}</div>}
        {scheduleLoading&&<div className="calendar-live-status"><RefreshCw className="spin" size={14}/> Loading schedules…</div>}
        <div className="campus-popup-section"><div className="campus-popup-section-title"><b>MY SCHEDULE</b><span>{filteredSchedules.filter(item=>item.date===selectedISO&&item.isOwn).length}</span></div>
          {filteredSchedules.filter(item=>item.date===selectedISO&&item.isOwn).length?<><p className="campus-popup-hint">Select one of your schedule entries to open its details and add, edit, or delete a private note for this date.</p><div className="campus-day-timeline">{filteredSchedules.filter(item=>item.date===selectedISO&&item.isOwn).map(renderScheduleEvent)}</div></>:!scheduleLoading&&<><p className="campus-popup-empty">You have no linked personal schedule entries for this date.</p><p className="campus-popup-hint">Your reservations appear here automatically. Recurring class schedules appear here when the timetable is linked to your teacher account. Ask an administrator to link any missing class timetable to your account.</p></>}
        </div>
        <div className="campus-popup-section"><div className="campus-popup-section-title"><b>ALL TEACHERS' SCHEDULES</b><span>{filteredSchedules.filter(item=>item.date===selectedISO).length}</span></div>
          {filteredSchedules.filter(item=>item.date===selectedISO).length?<div className="campus-day-timeline">{filteredSchedules.filter(item=>item.date===selectedISO).map(renderScheduleEvent)}</div>:!scheduleLoading&&<p className="campus-popup-empty">No active Teacher timetable entries or PENDING/APPROVED reservations for this date.</p>}
        </div>
        <p className="calendar-refresh-note"><RefreshCw size={13}/> Updates while this popup is open. Timetables and reservations do not indicate physical attendance.</p>
      </>}
    </section>}
    </section>
    {calendarView!=='MONTH'&&<section className={`campus-schedule-board ${calendarView.toLowerCase()}`}>
      <div className="campus-schedule-board-heading"><div><span className="eyebrow">CAMPUS TEACHER SCHEDULES</span><h3>{calendarView==='WEEK'?'Weekly schedules':'Daily schedule'}</h3><p>Recurring Teacher timetable entries are shown separately from reservations. APPROVED and PENDING reservation statuses remain distinct; this calendar does not verify physical attendance.</p></div><span className="campus-schedule-count">{filteredSchedules.length} schedules</span></div>
      <div className="campus-schedule-filters"><label><Search size={15}/><input value={scheduleFilters.teacher} onChange={e=>setScheduleFilters(v=>({...v,teacher:e.target.value}))} placeholder="Filter Teacher"/></label><label><Building2 size={15}/><input value={scheduleFilters.building} onChange={e=>setScheduleFilters(v=>({...v,building:e.target.value}))} placeholder="Filter building"/></label><label><DoorOpen size={15}/><input value={scheduleFilters.room} onChange={e=>setScheduleFilters(v=>({...v,room:e.target.value}))} placeholder="Filter room"/></label><button type="button" className="text-btn" onClick={resetScheduleFilters}>Reset filters</button></div>
      {scheduleError&&<div className="calendar-error" role="alert"><AlertTriangle size={16}/>{scheduleError}</div>}
      {scheduleLoading&&<div className="calendar-live-status"><RefreshCw className="spin" size={14}/> Loading campus schedules…</div>}
      {calendarView==='WEEK'?<div className="campus-week-grid">{Array.from({length:7},(_,index)=>{const date=new Date(Date.UTC(weekStartDate.getUTCFullYear(),weekStartDate.getUTCMonth(),weekStartDate.getUTCDate()+index,12));const iso=toISO(date);const items=filteredSchedules.filter(item=>item.date===iso);return <section key={iso} className={`campus-week-day ${iso===selectedISO?'selected':''}`}><button type="button" className="campus-week-day-title" onClick={()=>{setSelectedDate(date);setViewMonth(new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1,12)));setCalendarView('DAY');}}><b>{date.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'})}</b><span>{date.getUTCDate()}</span></button><div className="campus-week-day-events">{items.length?items.map(renderScheduleEvent):<small className="campus-empty-day">No Teacher schedules</small>}</div></section>;})}</div>:<div className="campus-day-timeline">{filteredSchedules.filter(item=>item.date===selectedISO).length?filteredSchedules.filter(item=>item.date===selectedISO).map(renderScheduleEvent):<div className="campus-empty-schedules"><CalendarDays size={24}/><b>No Teacher schedules for this date</b><span>There are no recurring timetable entries or APPROVED/PENDING Teacher reservations for {displayDate}.</span></div>}</div>}
      <p className="calendar-refresh-note"><RefreshCw size={13}/> Schedule updates are refreshed every 15 seconds while this view is open and when authenticated reservation events arrive.</p>
    </section>}


    <div className="selected-date-banner"><div><span className="eyebrow">SELECTED DATE</span><strong>{displayDate}</strong></div><div className="selected-date-stats"><span><b>{counts.available}</b> available</span><span><b>{counts.partial}</b> partial</span><span><b>{counts.full}</b> full</span></div></div>
    <section className="calendar-preferred-filter">
      <div><span className="eyebrow">OPTIONAL TIME PREFERENCE</span><h3>Find a room for a specific time</h3><p>Rooms that can accommodate the entire requested period appear first. Other available rooms remain visible.</p></div>
      <div className="calendar-preferred-controls calendar-smart-controls"><label>Number of students<input type="number" min="0" max="10000" step="1" inputMode="numeric" placeholder="e.g. 35" value={studentCount} onChange={event=>setStudentCount(event.target.value)}/></label><label>Preferred start<input type="time" value={preferredStart} onChange={event=>setPreferredStart(event.target.value)}/></label><label>Preferred end<input type="time" value={preferredEnd} onChange={event=>setPreferredEnd(event.target.value)}/></label>{(preferredStart||preferredEnd||studentCount)&&<button type="button" className="text-btn" onClick={()=>{clearPreferred();setStudentCount('');setCalendarRecommendations([]);}}><X size={15}/> Clear</button>}</div>
      {preferredPartial&&<div className="calendar-filter-hint" role="status">Enter both a preferred start and end time, with the end later than the start.</div>}
      {studentCount!==''&&!Number.isInteger(recommendationCount)&&<div className="calendar-filter-hint" role="status">Enter a whole number of students.</div>}
      {studentCount!==''&&recommendationCount<0&&<div className="calendar-filter-hint" role="status">Student count cannot be negative.</div>}
      {recommendationInputsValid&&<div className="calendar-smart-results" aria-live="polite"><div className="calendar-smart-results-heading"><div><span className="eyebrow">SMART ROOM RECOMMENDATION</span><strong>Suitable rooms for {recommendationCount} students{String(user?.role||'').toLowerCase()==='teacher'?' + 1 Teacher':''}</strong><small>Based on room capacity, the selected date, schedules, and existing reservations.</small></div>{calendarRecommendationLoading&&<span className="field-help">Checking availability…</span>}</div>{calendarRecommendationError&&<p className="calendar-filter-hint" role="alert">{calendarRecommendationError}</p>}{!calendarRecommendationLoading&&!calendarRecommendationError&&calendarRecommendations.length===0&&<p className="field-help">No suitable available rooms found for this date and time.</p>}<div className="calendar-smart-room-list">{calendarRecommendations.map((item,index)=><article className={`calendar-smart-room ${item.recommended?'best-fit':''}`} key={item.id}><div><b>{item.name}</b><small>{item.building} · Capacity: {item.capacity} · {item.availableSeats} seats remaining</small></div>{item.recommended&&<span className="calendar-smart-best">Best fit</span>}<button type="button" className="outline-btn" onClick={()=>onBook({...item,type:item.type||'Facility'},selectedISO,`${preferredStart} - ${preferredEnd}`)}>Choose room <ChevronRight size={14}/></button></article>)}</div></div>}
    </section>
    <div className="calendar-facilities-heading"><div><span className="eyebrow">ROOM SUGGESTIONS</span><h3>Available Rooms for {selectedDate.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})}</h3><p>Choose an available time slot to continue in the existing reservation form.</p></div><span className="calendar-result-count">{suggestions.length} available {suggestions.length===1?'facility':'facilities'}</span></div>
    {!availabilityLoading&&!availabilityError&&selectedDay&&suggestions.length>0&&<div className="calendar-suggestion-grid">
      {suggestions.map((room,index)=>{
        const roomForCard=roomDisplayData(room);
        const matched=preferredValid&&room.matchingSlots.length>0;
        return <article className="calendar-suggestion-card" key={room.id}>
          <div className="calendar-suggestion-image"><RoomImage room={roomForCard} className="calendar-suggestion-photo"/><span className={`calendar-suggestion-status ${statusClass(room.availabilityStatus)}`}>{statusText(room.availabilityStatus)}</span>{preferredValid&&matched&&<span className="calendar-preferred-match"><CheckCircle2 size={13}/> Matches preferred time</span>}</div>
          <div className="calendar-suggestion-content"><div className="calendar-suggestion-title"><div><span className="eyebrow">{room.building||'Campus facility'}</span><h4>{room.name}</h4></div><span className="calendar-suggestion-rank">#{index+1}</span></div>
            <p className="calendar-suggestion-meta">{[room.buildingCode,room.floor,room.type,room.capacity!=null?`${room.capacity} capacity`:null].filter(Boolean).join(' · ')||'Facility details'}</p>
            <div className="calendar-slot-heading"><b>Available time slots</b><span>{room.availableSlots.length} {room.availableSlots.length===1?'slot':'slots'}</span></div>
            <div className="calendar-slot-list">{room.availableSlots.map((slot,slotIndex)=>{
              const isMatch=preferredValid&&slot.start<=parseClock(preferredStart)&&slot.end>=parseClock(preferredEnd);
              const label=slot.label||`${formatTime(slot.start)} – ${formatTime(slot.end)}`;
              return <button key={`${slot.start}-${slot.end}-${slotIndex}`} type="button" className={`calendar-slot-button ${isMatch?'is-match':''}`} onClick={()=>onBook(room,selectedISO,label)}><span><Clock3 size={14}/>{label}</span><small>{Math.floor(slot.duration/60)}h{slot.duration%60?` ${slot.duration%60}m`:''}</small><ChevronRight size={15}/></button>;
            })}</div>
            {preferredValid&&!matched&&<p className="calendar-no-match-note">No single available interval covers the preferred time. Other available times are listed above.</p>}
          </div>
        </article>;
      })}
    </div>}
    {!availabilityLoading&&!availabilityError&&selectedDay&&suggestions.length===0&&<div className="calendar-no-suggestions"><CalendarDays/><b>No available rooms for this date</b><span>{counts.applicable===0?'No active facility has an operating schedule for this date.':'All applicable facilities are fully booked or unavailable.'} Select another date to explore other time slots.</span></div>}
    {availabilityError&&!suggestions.length&&<div className="calendar-no-suggestions"><AlertTriangle/><b>Availability could not be confirmed</b><span>Room suggestions are hidden until the server can verify the latest schedules and reservations.</span></div>}
    {unavailableFacilities.length>0&&selectedDay&&<section className="calendar-unavailable-section"><button type="button" className="calendar-unavailable-toggle" onClick={()=>setShowUnavailable(value=>!value)} aria-expanded={showUnavailable}><span><b>Fully booked or unavailable facilities</b><small>{unavailableFacilities.length} facilities</small></span><ChevronDown size={18}/></button>{showUnavailable&&<div className="calendar-unavailable-list">{unavailableFacilities.map(room=><div key={room.id}><span>{room.name}</span><small>{room.building} · {room.availabilityStatus==='FULLY_BOOKED'?'Fully booked':room.scheduleConfigured===false?'Schedule not configured':statusText(room.availabilityStatus)}</small></div>)}</div>}</section>}
    <p className="calendar-refresh-note"><RefreshCw size={13}/> Availability refreshes automatically and is checked again by the server when you submit a reservation.</p>
  </div>;
}

/* ============================================================
   RESERVATION REMINDER / TIMER
   ============================================================ */
function formatRemaining(ms){const total=Math.max(0,Math.floor(ms/1000));const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),sec=total%60;return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;}
function reservationPhase(reservation,nowMs){
  if(!reservation||reservation.status!=='APPROVED'||!Number.isFinite(Number(reservation.startMs))||!Number.isFinite(Number(reservation.endMs)))return'UNAVAILABLE';
  const start=Number(reservation.startMs),end=Number(reservation.endMs);
  if(nowMs<start)return'UPCOMING';
  if(nowMs<end)return end-nowMs<=5*60*1000?'ENDING_SOON':'IN_PROGRESS';
  return'ENDED';
}
function ReservationTimerCard({reservation,compact=false}){
  const [serverNowMs,setServerNowMs]=useState(null),[syncedAt,setSyncedAt]=useState(null),[tick,setTick]=useState(Date.now());
  useEffect(()=>{let cancelled=false;const sync=async()=>{try{const data=await api('/api/server-time');if(!cancelled){setServerNowMs(Number(data.serverNowMs));setSyncedAt(Date.now());}}catch{}};sync();const a=setInterval(sync,10000),b=setInterval(()=>setTick(Date.now()),1000);return()=>{cancelled=true;clearInterval(a);clearInterval(b);};},[]);
  const now=serverNowMs==null?Date.now():serverNowMs+(tick-(syncedAt||tick)),phase=reservationPhase(reservation,now);if(phase==='UNAVAILABLE')return null;const start=Number(reservation.startMs),end=Number(reservation.endMs),remaining=phase==='UPCOMING'?start-now:phase==='IN_PROGRESS'||phase==='ENDING_SOON'?end-now:0;
  return <div className={`reservation-timer ${phase.toLowerCase()} ${compact?'compact':''}`}><div className="reservation-timer-icon">{phase==='ENDED'?<CheckCircle2/>:phase==='ENDING_SOON'?<AlertTriangle/>:<Clock3/>}</div><div className="reservation-timer-copy"><span className="reservation-timer-label">{phase==='UPCOMING'?'Starts in':phase==='IN_PROGRESS'?'Ends in':phase==='ENDING_SOON'?'Ending in':'Reservation ended'}</span>{phase==='ENDED'?<b className="reservation-timer-ended">Reservation time has ended.</b>:<b className="reservation-timer-value">{formatRemaining(remaining)}</b>}{phase==='ENDING_SOON'&&<span className="reservation-live"><i/> 5 MINUTES OR LESS REMAINING</span>}{phase==='IN_PROGRESS'&&<span className="reservation-live"><i/> IN PROGRESS</span>}</div></div>;
}
function ReservationReminderCenter({reservations,user}){
  const [serverNowMs,setServerNowMs]=useState(null),[syncedAt,setSyncedAt]=useState(null),[tick,setTick]=useState(Date.now()),[notice,setNotice]=useState(null);
  useEffect(()=>{let cancelled=false;const sync=async()=>{try{const data=await api('/api/server-time');if(!cancelled){setServerNowMs(Number(data.serverNowMs));setSyncedAt(Date.now());}}catch{}};sync();const a=setInterval(sync,10000),b=setInterval(()=>setTick(Date.now()),1000);return()=>{cancelled=true;clearInterval(a);clearInterval(b);};},[]);
  useEffect(()=>{
    if(!user||hasAdminAccess(user.role)||serverNowMs==null)return;
    const now=serverNowMs+(tick-(syncedAt||tick));
    const approved=(reservations||[]).filter(r=>r.status==='APPROVED'&&Number(r.userId)===Number(user.id));
    for(const r of approved){
      const end=Number(r.endMs); if(!Number.isFinite(end))continue;
      let item=null;
      if(now>=end-5*60*1000&&now<end) item={type:'ENDING_5',title:'Reservation Ending Soon',message:`You have only 5 minutes left for ${r.roomName} at ${r.building}. Your reservation ends at ${String(r.timeSlot||'').split(' - ').pop()||'the scheduled end time'}. Please begin wrapping up and leave the room on time.`,urgent:false};
      else if(now>=end) item={type:'END_ALARM',title:'Reservation Time Ended',message:`Your reservation for ${r.roomName} at ${r.building} has ended. Please leave the room and allow the next scheduled user to use the facility.`,urgent:true};
      if(!item)continue;
      const key=`orgroom-alarm-${r.dbId}-${item.type}-${end}`;
      let already=false;
      try{already=sessionStorage.getItem(key)==='1';if(!already)sessionStorage.setItem(key,'1');}catch{}
      if(already)continue;
      setNotice(item);
      if(item.urgent){
        try{if(typeof Notification!=='undefined'&&Notification.permission==='granted')new Notification(item.title,{body:item.message,tag:key});}catch{}
        try{const Ctx=window.AudioContext||window.webkitAudioContext;if(Ctx){const ctx=new Ctx();const osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=880;gain.gain.value=.055;osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.22);}}catch{}
      }
      break;
    }
  },[reservations,user,serverNowMs,syncedAt,tick]);
  if(!notice)return null;
  return <div className={`reservation-toast ${notice.urgent?'reservation-toast-ended':'reservation-toast-warning'}`} role="alert" aria-live="assertive"><div className="reservation-toast-icon">{notice.urgent?<BellRing/>:<AlertTriangle/>}</div><div className="reservation-toast-copy"><b>{notice.title}</b><span>{notice.message}</span></div><button className="reservation-toast-close" aria-label="Dismiss notification" title="Dismiss" onClick={()=>setNotice(null)}><X/></button></div>;
}

/* ============================================================
   MY RESERVATIONS / RESERVATIONS
   ============================================================ */

function Reservations({
  reservations,
  user,
  onEdit,
  onDelete,
  onRefresh,
  focusId=null,
  initialSearch=''
}){

  const [q,setQ]=useState('');
  useEffect(()=>{if(initialSearch)setQ(initialSearch);},[initialSearch]);
  const [status,setStatus]=useState('ALL');
  const [selected,setSelected]=useState(null);

  const isAdmin=hasAdminAccess(user.role);

  useEffect(()=>{
    if(!focusId) return;
    const target=reservations.find(r=>String(r.id)===String(focusId)||String(r.dbId)===String(focusId));
    if(target) setSelected(target.id);
  },[focusId,reservations]);

  const list=reservations.filter(
    r=>
      (isAdmin || r.userEmail===user.email) &&
      (
        status==='ALL' ||
        r.status===status
      ) &&
      `${r.id} ${r.roomName} ${r.building} ${r.orgName} ${r.purpose} ${r.userName||''} ${r.userEmail||''}`
        .toLowerCase()
        .includes(q.toLowerCase())
  );

  const userReservations=reservations.filter(r=>r.userEmail===user.email);
  const pending=userReservations.filter(r=>r.status==='PENDING');
  const approved=userReservations.filter(r=>r.status==='APPROVED');
  const rejected=userReservations.filter(r=>r.status==='REJECTED');
  const cancelled=userReservations.filter(r=>r.status==='CANCELLED');

  const today=manilaTodayISO();
  const upcoming=approved
    .filter(r=>String(r.date)>=today)
    .sort((a,b)=>`${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`));

  const history=userReservations
    .filter(r=>String(r.date)<today)
    .sort((a,b)=>`${b.date} ${b.timeSlot}`.localeCompare(`${a.date} ${a.timeSlot}`));

  if(selected){
    const r=list.find(x=>x.id===selected) || reservations.find(x=>x.id===selected);
    if(r){
      return (
        <div className="page" data-guide-target="reservations-heading">
          <button className="back-btn" onClick={()=>setSelected(null)}>
            <ChevronLeft/>
            Back to reservations
          </button>
          <ReservationDetail
            r={r}
            user={user}
            onEdit={onEdit}
            onDelete={onDelete}
            readOnly={isSuperAdmin(user.role)}
            requestConfirmation={requestConfirmation}
            onRefresh={onRefresh}
          />
        </div>
      );
    }
  }

  if(!isAdmin){
    return (
      <div className="page my-reservations-page">
        <div className="page-heading" data-guide-target="reservations-heading">
          <div>
            <span className="eyebrow">RESERVATION STATUS</span>
            <h2>My reservations</h2>
            <p>Track your submitted requests, approvals, and reservation history.</p>
          </div>
          <button className="outline-btn" onClick={onRefresh}>
            <RefreshCw/>
            Refresh
          </button>
        </div>

        <section className="reservation-status-grid" data-guide-target="reservations-statuses">
          <button className={`reservation-status-card pending ${status==='PENDING'?'active':''}`} onClick={()=>setStatus(status==='PENDING'?'ALL':'PENDING')}>
            <span className="reservation-status-icon"><Clock3/></span>
            <span><b>{pending.length}</b><small>Pending</small></span>
          </button>
          <button className={`reservation-status-card approved ${status==='APPROVED'?'active':''}`} onClick={()=>setStatus(status==='APPROVED'?'ALL':'APPROVED')}>
            <span className="reservation-status-icon"><CheckCircle2/></span>
            <span><b>{approved.length}</b><small>Approved</small></span>
          </button>
          <button className={`reservation-status-card rejected ${status==='REJECTED'?'active':''}`} onClick={()=>setStatus(status==='REJECTED'?'ALL':'REJECTED')}>
            <span className="reservation-status-icon"><XCircle/></span>
            <span><b>{rejected.length}</b><small>Rejected</small></span>
          </button>
          <button className={`reservation-status-card cancelled ${status==='CANCELLED'?'active':''}`} onClick={()=>setStatus(status==='CANCELLED'?'ALL':'CANCELLED')}>
            <span className="reservation-status-icon"><X/></span>
            <span><b>{cancelled.length}</b><small>Cancelled</small></span>
          </button>
        </section>

        <section className="panel upcoming-reservations-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">NEXT UP</span>
              <h3>Upcoming reservations</h3>
              <p>Your approved reservations that are scheduled from today onward.</p>
            </div>
            <CalendarCheck2/>
          </div>

          {upcoming.length ? (
            <div className="upcoming-reservation-list">
              {upcoming.slice(0,4).map(r=>(
                <button className="upcoming-reservation-card" key={r.id} onClick={()=>setSelected(r.id)}>
                  <RoomImage
                    room={{id:r.facilityId,name:r.roomName,building:r.building,imageUrl:r.imageUrl}}
                    className="reservation-list-room-photo"
                  />
                  <div className="upcoming-main">
                    <b>{r.roomName}</b>
                    <span>{r.building}</span>
                    <small><CalendarDays/> {prettyDate(r.date)} · <Clock3/> {r.timeSlot}</small>
                  </div>
                  <div className="upcoming-card-right">
                    <Status value={r.status}/>
                    <ReservationTimerCard reservation={r} compact/>
                  </div>
                  <ChevronRight className="chev"/>
                </button>
              ))}
            </div>
          ) : (
            <div className="reservation-empty-inline">
              <CalendarCheck2/>
              <div>
                <b>No upcoming reservations</b>
                <span>Approved reservations scheduled for a future date will appear here.</span>
              </div>
            </div>
          )}
        </section>

        <div className="filters reservation-filters" data-guide-target="reservations-filters">
          <div className="search-box">
            <Search/>
            <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search room, building, purpose…" />
          </div>
          <select value={status} onChange={e=>setStatus(e.target.value)}>
            <option value="ALL">All reservations</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        <section className="panel reservation-history-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">HISTORY</span>
              <h3>Reservation history</h3>
              <p>Every request stays available here so you can review what you requested and its result.</p>
            </div>
            <ClipboardList/>
          </div>

          <div className="reservation-history-list">
            {list.map(r=>(
              <button className="reservation-history-card" key={r.id} onClick={()=>setSelected(r.id)}>
                <RoomImage
                  room={{id:r.facilityId,name:r.roomName,building:r.building,imageUrl:r.imageUrl}}
                  className="reservation-list-room-photo"
                />
                <div className="reservation-history-main">
                  <div className="reservation-history-title">
                    <b>{r.roomName}</b>
                    <Status value={r.status}/>
                  </div>
                  <span>{r.building}</span>
                  <small><CalendarDays/> {prettyDate(r.date)} · <Clock3/> {r.timeSlot}</small>
                  <p>{r.purpose || 'No purpose provided.'}</p>
                </div>
                <ChevronRight className="chev"/>
              </button>
            ))}
          </div>

          {!list.length && (
            <Empty icon={ClipboardList} text="No matching reservations." />
          )}
        </section>

        {history.length>0 && status==='ALL' && !q && (
          <div className="reservation-history-note">
            <Clock3/>
            <span>{history.length} previous reservation{history.length===1?'':'s'} in your account history.</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-heading" data-guide-target="reservations-heading">
        <div>
          <span className="eyebrow">TRACKER</span>
          <h2>{isSuperAdmin(user.role) ? 'Reservation oversight' : 'All reservations'}</h2>
          <p>{isSuperAdmin(user.role) ? 'Read-only reservation records for overall system oversight.' : 'Track reservation status, details, and request history.'}</p>
        </div>
        <button className="outline-btn" onClick={onRefresh}>
          <RefreshCw/>
          Refresh
        </button>
      </div>

      <div className="filters" data-guide-target="reservations-filters">
        <div className="search-box">
          <Search/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search reference, room, organization…" />
        </div>
        <select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="ALL">ALL</option>
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      <div className="table-panel">
        <table>
          <thead><tr><th>Reference</th><th>Room</th><th>Date & time</th><th>Purpose</th><th>Status</th><th/></tr></thead>
          <tbody>
            {list.map(r=>(
              <tr key={r.id} onClick={()=>setSelected(r.id)}>
                <td><b>{r.id}</b><span>{r.userName}</span></td>
                <td><b>{r.roomName}</b><span>{r.building}</span></td>
                <td><b>{prettyDate(r.date)}</b><span>{r.timeSlot}</span></td>
                <td><b>{r.purpose}</b><span>{r.orgName}</span></td>
                <td><Status value={r.status}/></td>
                <td><ChevronRight className="chev"/></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <Empty icon={ClipboardList} text="No matching reservations." />}
      </div>
    </div>
  );
}


/* ============================================================
   RESERVATION DETAIL
   ============================================================ */

function ReservationDetail({
  r,
  user,
  onEdit,
  onDelete,
  readOnly=false,
  requestConfirmation,
  onRefresh
}){

  return (
    <section className="panel detail-panel">

      <div className="detail-head">

        <RoomImage
          room={{id:r.facilityId,name:r.roomName,building:r.building,imageUrl:r.imageUrl}}
          className="reservation-detail-room-photo"
        />

        <div>

          <span className="eyebrow">
            {r.id}
          </span>

          <h2>
            {r.roomName}
          </h2>

          <p>
            {r.building} · {r.eventType}
          </p>

        </div>

        <div className="detail-head-status">
          <Status value={r.status}/>
          {r.status==='APPROVED' && <ReservationTimerCard reservation={r} compact/>}
        </div>

      </div>


      <div className="detail-grid">

        <div>
          <span>Requestor</span>
          <b>{r.userName}</b>
        </div>

        <div>
          <span>Organization</span>
          <b>{r.orgName}</b>
        </div>

        <div>
          <span>Date</span>
          <b>{prettyDate(r.date)}</b>
        </div>

        <div>
          <span>Time</span>
          <b>{r.timeSlot}</b>
        </div>

        <div>
          <span>{String(r.facilityType||'').trim().toLowerCase()==='classroom'?'Students':'Attendees'}</span>
          <b>{r.attendees}</b>
        </div>

        <div>
          <span>Submitted</span>
          <b>{formatManilaDateTime(r.submittedAt)}</b>
        </div>

        {r.decisionByName && r.status!=='PENDING' && (
          <div>
            <span>{r.status==='APPROVED' ? 'Approved by' : 'Reviewed by'}</span>
            <b>{r.decisionByName}</b>
            {r.decisionAt && <small>{formatManilaDateTime(r.decisionAt)}</small>}
          </div>
        )}

        <div className="span-2">

          <span>
            Purpose
          </span>

          <p className="detail-note">
            {r.purpose}
          </p>

        </div>


        {r.adminNotes && (
          <div className="span-2">

            <span>
              Admin note
            </span>

            <p className="detail-note">
              {r.adminNotes}
            </p>

          </div>
        )}

        {hasAdminAccess(user.role) && r.status==='APPROVED' && (
          <div className="span-2 reminder-admin-status">
            <span>Reminder delivery</span>
            <div><b>Start reminder:</b> {r.startReminderStatus==='SENT' ? 'Sent ✓' : r.startReminderStatus==='FAILED' ? 'Failed' : 'Pending'} &nbsp; <b>End reminder:</b> {r.endReminderStatus==='SENT' ? 'Sent ✓' : r.endReminderStatus==='FAILED' ? 'Failed' : 'Pending'}</div>
          </div>
        )}

      </div>

      {r.status==='APPROVED' && (Number(r.userId)===Number(user.id) || String(r.userEmail||'').toLowerCase()===String(user.email||'').toLowerCase()) && (
        <UsageSessionControls reservation={r} requestConfirmation={requestConfirmation} onRefresh={onRefresh}/>
      )}

      {!readOnly && (r.status!=='CANCELLED' && r.status!=='REJECTED') && (hasAdminAccess(user.role)||r.status==='PENDING'||(Number(r.userId)===Number(user.id)&&r.status==='APPROVED')) && (
        <div className="modal-actions">

          <button
            className="outline-btn"
            onClick={()=>onEdit(r)}
          >
            <Pencil/>
            Edit
          </button>

          <button
            className="danger-btn"
            onClick={()=>onDelete(r.id)}
          >
            <Trash2/>
            Delete
          </button>

        </div>
      )}

    </section>
  );
}


function formatElapsedUsage(startValue,endValue=null,nowMs=Date.now()){
  const start=parseApiTimestamp(startValue)?.getTime();
  const end=endValue?parseApiTimestamp(endValue)?.getTime():nowMs;
  const total=elapsedUsageSeconds(start,end,nowMs);
  if(total==null)return '—';
  const hours=Math.floor(total/3600),minutes=Math.floor((total%3600)/60),seconds=total%60;
  return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(seconds).padStart(2,'0')}`;
}

function UsageElapsedTimer({usage,compact=false}){
  const [serverNow,setServerNow]=useState(null);
  const [syncClientAt,setSyncClientAt]=useState(null);
  const [tick,setTick]=useState(Date.now());
  useEffect(()=>{
    if(usage?.status!=='IN_USE'||!usage?.actualStartedAt)return;
    let stopped=false;
    const sync=async()=>{try{const result=await api('/api/server-time');if(!stopped){setServerNow(Number(result.serverNowMs));setSyncClientAt(Date.now());}}catch{}};
    sync();const a=setInterval(sync,15000),b=setInterval(()=>setTick(Date.now()),1000);
    return()=>{stopped=true;clearInterval(a);clearInterval(b);};
  },[usage?.status,usage?.actualStartedAt]);
  if(!usage?.actualStartedAt)return null;
  const now=usage.actualEndedAt?parseApiTimestamp(usage.actualEndedAt)?.getTime():(serverNow==null||syncClientAt==null?null:serverNow+(tick-syncClientAt));
  const elapsed=now==null?'Syncing…':formatElapsedUsage(usage.actualStartedAt,usage.actualEndedAt,now);
  return <span className={compact?'usage-elapsed compact':'usage-elapsed'}><Clock3/> {elapsed}</span>;
}

function UsageSessionControls({reservation,requestConfirmation,onRefresh}){
  const [usage,setUsage]=useState(reservation.usage||{status:'NOT_CHECKED'});
  const [serverNow,setServerNow]=useState(null);
  const [serverSyncClientAt,setServerSyncClientAt]=useState(null);
  const [tick,setTick]=useState(Date.now());
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{setUsage(reservation.usage||{status:'NOT_CHECKED'});},[reservation.usage]);
  useEffect(()=>{
    let stopped=false;
    const sync=async()=>{try{const result=await api('/api/server-time');if(!stopped){setServerNow(Number(result.serverNowMs));setServerSyncClientAt(Date.now());}}catch{}};
    sync();const a=setInterval(sync,15000),b=setInterval(()=>setTick(Date.now()),1000);
    return()=>{stopped=true;clearInterval(a);clearInterval(b);};
  },[]);
  const now=serverNow==null||serverSyncClientAt==null?null:serverNow+(tick-serverSyncClientAt);
  const inWindow=now!=null&&isWithinApprovedUsageWindow(reservation.startMs,reservation.endMs,now);
  const start=async()=>{
    setBusy(true);setError('');
    try{const result=await api(`/api/reservations/${reservation.dbId}/usage/start`,{method:'POST',body:JSON.stringify({})});setUsage(result);await onRefresh?.();}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  };
  const finish=async()=>{
    setBusy(true);setError('');
    try{const result=await api(`/api/reservations/${reservation.dbId}/usage/finish`,{method:'POST',body:JSON.stringify({})});setUsage(result);await onRefresh?.();}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  };
  const confirmStart=()=>requestConfirmation({title:'Start using this room?',description:'Are you currently using this reserved room? The actual usage timer will begin when the server confirms your start.',confirmLabel:'START USING ROOM',action:start});
  const confirmFinish=()=>requestConfirmation({title:'Finish using this room?',description:'This records the time you finish using the room and stops the actual usage timer.',confirmLabel:'FINISH USING ROOM',severity:'normal',action:finish});
  const status=usage?.status||'NOT_CHECKED';
  return (
    <section className="usage-session-panel">
      <div className="usage-session-heading"><div><span className="eyebrow">ACTUAL ROOM USAGE</span><h3>Usage session</h3><p>Your approved reservation time remains unchanged.</p></div><span className={`usage-status-badge ${status.toLowerCase().replaceAll('_','-')}`}>{status==='IN_USE'?'IN USE':status==='COMPLETED'?'COMPLETED':status==='NOT_USED'?'NOT USED':status==='CHECKED_IN'?'LEGACY CHECK-IN':'NOT STARTED'}</span></div>
      {usage?.actualStartedAt ? <div className="usage-session-times"><div><span>Actual start</span><b>{formatManilaDateTime(usage.actualStartedAt)}</b></div>{usage.actualEndedAt&&<div><span>Actual end</span><b>{formatManilaDateTime(usage.actualEndedAt)}</b></div>}<div><span>{usage.actualEndedAt?'Actual duration':'Elapsed actual usage'}</span><b className="usage-session-duration"><UsageElapsedTimer usage={usage}/></b></div><small>Started by {usage.startMethod==='ADMIN'?'an Admin (assisted)':'you'}. This is a recorded usage time, not physical-presence verification.</small></div>
      : status==='CHECKED_IN' ? <p className="usage-legacy-note">A historical Admin check-in exists ({usage.checkedAt?formatManilaDateTime(usage.checkedAt):'timestamp unavailable'}). It is preserved as legacy information and is not treated as an actual usage start.</p>
      : status==='NOT_USED' ? <p className="usage-legacy-note">This reservation was marked as not used by an Admin.</p>
      : <p className="usage-session-help">The timer has not started. It will begin only after you confirm that you are using the room during the approved reservation period.</p>}
      {status==='IN_USE'&&<button className="usage-finish-btn" disabled={busy} onClick={confirmFinish}><CheckCircle2/>{busy?'Saving…':'FINISH USING ROOM'}</button>}
      {status==='NOT_CHECKED'&&inWindow&&<button className="usage-start-btn" disabled={busy} onClick={confirmStart}><DoorOpen/>{busy?'Starting…':'START USING ROOM'}</button>}
      {status==='NOT_CHECKED'&&serverNow!=null&&!inWindow&&<small className="usage-window-hint">Start Using Room is available only during the approved reservation time: {reservation.timeSlot}.</small>}
      {status==='NOT_CHECKED'&&serverNow==null&&<small className="usage-window-hint">Checking the server time before enabling room usage…</small>}
      {error&&<p className="usage-session-error" role="alert">{error}</p>}
    </section>
  );
}

/* ============================================================
   REQUESTS
   ============================================================ */

function Requests({ reservations, user, onDecision, onEdit, focusId=null }){

  const [filter,setFilter]=useState('PENDING');
  const [duplicateApproval,setDuplicateApproval]=useState(null);

  const reviewExistingReservation = conflict => {
    if (!conflict) return;
    setDuplicateApproval(null);
    setFilter(String(conflict.status || 'PENDING').toUpperCase());
    requestAnimationFrame(() => {
      document.getElementById(`orgroom-request-${conflict.dbId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  useEffect(()=>{
    if(!focusId) return;
    const target=reservations.find(r=>String(r.id)===String(focusId)||String(r.dbId)===String(focusId));
    if(!target) return;
    setFilter(target.status==='PENDING'?'PENDING':target.status);
    requestAnimationFrame(()=>document.getElementById(`orgroom-request-${target.dbId}`)?.scrollIntoView({behavior:'smooth',block:'center'}));
  },[focusId,reservations]);

  const list=reservations.filter(r =>
    String(r.userRole || 'TEACHER').toUpperCase() === 'TEACHER' &&
    (filter === 'ALL' || r.status === filter)
  );


  return (
    <div className="page">

      <div className="page-heading" data-guide-target="request-review-heading">

        <div>

          <span className="eyebrow">
            ADMIN CONTROL
          </span>

          <h2>
            Teacher reservation requests
          </h2>

          <p>
            Review and decide Teacher reservation requests. Admin and Super Admin reservation records are not part of this approval queue.
          </p>

        </div>

      </div>


      <div className="request-tabs" data-guide-target="request-review-queue">

        {['PENDING','APPROVED','REJECTED','CANCELLED','ALL'].map(x=>(
          <button
            className={filter===x?'active':''}
            onClick={()=>setFilter(x)}
            key={x}
          >
            {x}

            <span>
              {
                reservations.filter(r => String(r.userRole || 'TEACHER').toUpperCase() === 'TEACHER' && (x === 'ALL' || r.status === x)).length
              }
            </span>

          </button>
        ))}

      </div>


      <div className="request-list">

        {list.map(r=>{
          const isOwnRequest=Number(r.userId)===Number(user?.id) || (!r.userId && String(r.userEmail||'').toLowerCase()===String(user?.email||'').toLowerCase());
          const requesterRole=String(r.userRole||'teacher').toUpperCase();
          const canReview=String(user?.role||'').toUpperCase()==='ADMIN' && !isOwnRequest && requesterRole==='TEACHER';
          const canEdit=requesterRole==='TEACHER' || isOwnRequest;
          const requesterOtherActiveReservations=reservations
            .filter(other => Number(other.dbId)!==Number(r.dbId)
              && ((r.userId != null && Number(other.userId)===Number(r.userId))
                || (r.userId == null && String(other.userEmail||'').toLowerCase()===String(r.userEmail||'').toLowerCase()))
              && ['PENDING','APPROVED'].includes(String(other.status||'').toUpperCase()))
            .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
          const requesterPendingCount=requesterOtherActiveReservations.filter(other=>String(other.status).toUpperCase()==='PENDING').length;
          return (
          <div
            className={`request-card ${isOwnRequest?'request-card-self':''} ${focusId && (String(focusId)===String(r.id)||String(focusId)===String(r.dbId))?'request-card-focused':''}`}
            id={`orgroom-request-${r.dbId}`}
            key={r.id}
          >

            <div className="request-main">

              <RoomImage
                room={{id:r.facilityId,name:r.roomName,building:r.building,imageUrl:r.imageUrl}}
                className="admin-request-room-photo"
              />

              <div>

                <div className="request-title">

                  <b>{r.roomName}</b>

                  <Status value={r.status}/>

                </div>

                <div className="requester-line">
                  <span className="requester-label">REQUESTER</span>
                  <b>{r.userName}</b>
                  <span>{r.userEmail}</span>
                </div>

                <span>
                  {r.building} · {prettyDate(r.date)} · {r.timeSlot} · {r.attendees} {String(r.facilityType||'').trim().toLowerCase()==='classroom'?'students':'attendees'}
                </span>

                <small>
                  <b>Purpose:</b> {r.purpose}
                </small>

                <section className="reroom-requester-activity" aria-label="Requester's other active reservations">
                  <div><b>Other active reservations:</b> {requesterOtherActiveReservations.length} <span>({requesterPendingCount} pending, {requesterOtherActiveReservations.length-requesterPendingCount} approved)</span></div>
                  {requesterOtherActiveReservations.length>0 && <ul>
                    {requesterOtherActiveReservations.map(other=><li key={other.dbId}>
                      <b>{other.status}</b> · {other.building} — {other.roomName} · {prettyDate(other.date)} · {other.timeSlot}
                    </li>)}
                  </ul>}
                </section>

                {r.duplicateConflictFlag && r.duplicateConflictDetails?.length > 0 && (
                  <section className="reroom-admin-duplicate-warning" role="alert" aria-label="Duplicate booking warning">
                    <div className="reroom-admin-duplicate-heading">
                      <AlertTriangle size={18}/>
                      <div><b>Duplicate booking warning</b><span>This Teacher already has an active reservation during part of this period.</span></div>
                    </div>
                    <div className="reroom-admin-duplicate-list">
                      {r.duplicateConflictDetails.map(conflict => (
                        <article key={conflict.dbId || conflict.reservationId}>
                          <b>{conflict.requesterName || r.userName} · {conflict.building} — {conflict.roomName}</b>
                          <span>{prettyDate(conflict.date)} · {conflict.timeSlot}</span>
                          <small>{conflict.status} · {conflict.conflictType === 'SAME_ROOM' ? 'Same room' : 'Another room'}</small>
                          <button type="button" className="reroom-review-link" onClick={()=>reviewExistingReservation(conflict)}>Review existing reservation</button>
                        </article>
                      ))}
                    </div>
                    <small className="reroom-admin-new-request"><b>New request:</b> {r.building} — {r.roomName} · {prettyDate(r.date)} · {r.timeSlot}</small>
                  </section>
                )}

                {r.status!=='PENDING' && r.decisionSource==='SYSTEM_AUTO_APPROVAL' && (
                  <small className="request-decision-line"><b>Approval source:</b> RÉROOM System · Automatic approval{r.decisionAt ? ` · ${formatManilaDateTime(r.decisionAt)}` : ''}</small>
                )}
                {r.decisionByName && r.status!=='PENDING' && r.decisionSource!=='SYSTEM_AUTO_APPROVAL' && (
                  <small className="request-decision-line">
                    <b>{r.status==='APPROVED'?'Approved by':'Reviewed by'}:</b> {r.decisionByName}{r.decisionAt ? ` · ${formatManilaDateTime(r.decisionAt)}` : ''}
                  </small>
                )}

              </div>

            </div>


            <div className="request-actions" data-guide-target="request-review-actions">
              {r.status==='PENDING' && isOwnRequest && <span className="request-self-note">You submitted this request</span>}
              {r.status==='PENDING' && canReview && <>
                <button className="approve-btn" onClick={()=>r.duplicateConflictFlag ? setDuplicateApproval(r) : onDecision(r,'APPROVED')}><Check/>Approve</button>
                <button className="reject-btn" onClick={()=>onDecision(r,'REJECTED')}><X/>Reject</button>
              </>}
              {canEdit && <button className="icon-btn" onClick={()=>onEdit(r)} title="Review or edit request details"><Pencil/></button>}
            </div>

          </div>
          );
        })}

      </div>


      {!list.length && (
        <Empty
          icon={ShieldCheck}
          text="No requests in this status."
        />
      )}

      {duplicateApproval && (
        <div className="reroom-approval-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setDuplicateApproval(null);}}>
          <section className="reroom-approval-dialog" role="dialog" aria-modal="true" aria-labelledby="reroom-duplicate-approval-title">
            <div className="reroom-approval-dialog-icon"><AlertTriangle size={22}/></div>
            <span className="eyebrow">REVIEW REQUIRED</span>
            <h3 id="reroom-duplicate-approval-title">Confirm reservation approval</h3>
            <p>This request has a possible duplicate or scheduling conflict. The Teacher already has an active reservation during this period.</p>
            <div className="reroom-approval-request-summary">
              <b>{duplicateApproval.userName}</b>
              <span>New request: {duplicateApproval.building} — {duplicateApproval.roomName}</span>
              <span>{prettyDate(duplicateApproval.date)} · {duplicateApproval.timeSlot}</span>
            </div>
            <div className="reroom-admin-duplicate-list">
              {(duplicateApproval.duplicateConflictDetails || []).map(conflict=>(
                <article key={conflict.dbId || conflict.reservationId}>
                  <b>Existing: {conflict.building} — {conflict.roomName}</b>
                  <span>{prettyDate(conflict.date)} · {conflict.timeSlot}</span>
                  <small>{conflict.status} · {conflict.conflictType === 'SAME_ROOM' ? 'Same room' : 'Another room'}</small>
                  <button type="button" className="reroom-review-link" onClick={()=>reviewExistingReservation(conflict)}>Review existing reservation</button>
                </article>
              ))}
            </div>
            <div className="reroom-approval-dialog-actions">
              <button type="button" className="outline-btn" onClick={()=>setDuplicateApproval(null)}>Cancel</button>
              <button type="button" className="approve-btn" onClick={async()=>{const current=duplicateApproval; const result=await onDecision(current,'APPROVED',true); if(result!==false)setDuplicateApproval(null);}}>Confirm approval</button>
            </div>
          </section>
        </div>
      )}

    </div>
  );
}


/* ============================================================
   PROFILE
   ============================================================ */

function Profile({
  user,
  onLogout,
  onStartGuide,
  onboardingPreferenceError=''
}){

  return (
    <div className="page">

      <div className="page-heading">

        <div>

          <span className="eyebrow">
            ACCOUNT
          </span>

          <h2>
            Profile & settings
          </h2>

          <p>
            Your RÉROOM account details.
          </p>

        </div>


        <button
          className="danger-btn"
          onClick={onLogout}
        >
          <LogOut/>
          Sign out
        </button>

      </div>


      <section className="profile-hero" data-guide-target="profile-hero">

        <div className="profile-avatar">
          {initials(user.name)}
        </div>

        <div>

          <h2>
            {user.name}
          </h2>

          <p>
            {user.email}
          </p>

          <RoleIdentity role={user.role}/>

        </div>

      </section>


      <div className="two-col">

        <section className="panel">

          <div className="panel-head">

            <div>

              <h3>
                Account information
              </h3>

              <p>
                Details used for reservations and access.
              </p>

            </div>

            <UserRound/>

          </div>


        <div className="detail-grid">

            <div>
              <span>Name</span>
              <b>{user.name}</b>
            </div>

            <div>
              <span>Email</span>
              <b>{user.email}</b>
            </div>

            <div>
              <span>Role</span>
              <b>{displayRole(user.role)}</b>
            </div>

            <div>
              <span>Position</span>
              <b>{user.position||'—'}</b>
            </div>

            <div>
              <span>Organization</span>
              <b>{user.org}</b>
            </div>

            <div>
              <span>Department</span>
              <b>{user.department||'—'}</b>
            </div>

          </div>

        </section>


        <section className="panel">

          <div className="panel-head">

            <div>

              <h3>
                Access
              </h3>

              <p>
                Permissions are based on your role.
              </p>

            </div>

            <ShieldCheck/>

          </div>


          <div className="access-list">

            <div>
              <CheckCircle2/>
              <span>Room browsing</span>
              <b>Enabled</b>
            </div>

            <div>
              <CheckCircle2/>
              <span>Reservation requests</span>
              <b>Enabled</b>
            </div>

            <div>
              <CheckCircle2/>
              <span>Approval controls</span>
              <b>
                {isSuperAdmin(user.role) ? 'Oversight only' : String(user.role||'').toUpperCase()==='ADMIN' ? 'Teacher requests only' : 'Restricted'}
              </b>
            </div>

          </div>

        </section>

      </div>

      <section className="panel onboarding-start-panel" data-guide-target="getting-started" aria-label="Getting started">
        <div className="onboarding-start-copy">
          <span className="onboarding-start-icon"><Sparkles size={19}/></span>
          <span>
            <b>Getting Started</b>
            <small>Need help using RÉROOM? Choose a short guide for any section available to your account.</small>
          </span>
        </div>
        <button type="button" className="outline-btn" onClick={onStartGuide}>
          <BookOpen size={16}/> View Guides
        </button>
        {onboardingPreferenceError && <small className="onboarding-start-error" role="status">{onboardingPreferenceError}</small>}
      </section>

    </div>
  );
}


/* ============================================================
   EDIT MODAL
   ============================================================ */

function EditModal({
  reservation,
  onClose,
  onSave,
  requestConfirmation
}){

  const [form,setForm]=useState({
    ...reservation
  });

  const set=(k,v)=>
    setForm(f=>({...f,[k]:v}));

  const isDirty=JSON.stringify(form)!==JSON.stringify(reservation);
  const handleClose=()=>{
    if(!isDirty||!requestConfirmation){onClose();return;}
    requestConfirmation({
      title:'Discard your changes?',
      description:'Your unsaved changes will be lost if you leave this page.',
      confirmLabel:'DISCARD CHANGES',
      cancelLabel:'KEEP EDITING',
      severity:'danger',
      action:async()=>onClose()
    });
  };


  return (
    <div className="modal-backdrop">

      <div className="modal wide">

        <button
          className="modal-close"
          onClick={handleClose}
        >
          <X/>
        </button>


        <span className="eyebrow">
          {reservation.id}
        </span>

        <h2>
          Edit reservation
        </h2>


        <div className="form-grid">

          <label>
            Date

            <input
              type="date"
              value={form.date}
              onChange={e=>set('date',e.target.value)}
            />
          </label>


          <label>
            Time slot

            <input
              value={form.timeSlot}
              onChange={e=>set('timeSlot',e.target.value)}
            />
          </label>


          <label>
            {String(reservation.facilityType||'').trim().toLowerCase()==='classroom'?'Number of Students':'Attendees'}

            <input
              type="number"
              min="1"
              max={String(reservation.facilityType||'').trim().toLowerCase()==='classroom'?55:undefined}
              step="1"
              inputMode="numeric"
              value={form.attendees}
              onChange={e=>set('attendees',e.target.value)}
            />
            {String(reservation.facilityType||'').trim().toLowerCase()==='classroom' && <small className="field-help">Classroom capacity: 55 students.</small>}
          </label>


          <label>
            Event type

            <input
              value={form.eventType}
              onChange={e=>set('eventType',e.target.value)}
            />
          </label>


          <label className="span-2">
            Purpose

            <textarea
              value={form.purpose}
              onChange={e=>set('purpose',e.target.value)}
            />
          </label>


          <label className="span-2">
            Admin notes

            <textarea
              value={form.adminNotes||''}
              onChange={e=>set('adminNotes',e.target.value)}
            />
          </label>


          <div className="modal-actions span-2">

            <button
              className="outline-btn"
              onClick={handleClose}
            >
              Cancel
            </button>

            <button
              className="primary-btn"
              onClick={()=>onSave(form)}
            >
              Save changes
              <Check/>
            </button>

          </div>

        </div>

      </div>

    </div>
  );
}


/* ============================================================
   EMPTY
   ============================================================ */

function Empty({
  icon:Icon,
  text,
  action,
  onClick
}){

  return (
    <div className="empty">

      <Icon/>

      <b>
        {text}
      </b>

      {action && (
        <button
          className="text-btn"
          onClick={onClick}
        >
          {action}
          <ChevronRight/>
        </button>
      )}

    </div>
  );
}


/* ============================================================
   ADMIN ROOM USAGE CHECK
   ============================================================ */

function RoomUsageCheck({user,requestConfirmation}){
  const [date,setDate]=useState(()=>manilaTodayISO());
  const [records,setRecords]=useState([]);
  const [building,setBuilding]=useState('ALL');
  const [filter,setFilter]=useState('ALL');
  const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [refreshTick,setRefreshTick]=useState(0);

  const loadUsage=async()=>{
    if(!hasAdminAccess(user?.role)) return;
    setLoading(true);
    try{
      const data=await api(`/api/room-usage?date=${encodeURIComponent(date)}`,{
        
      });
      setRecords(data);
      setError('');
    }catch(e){
      setError(e.message);
    }finally{
      setLoading(false);
    }
  };

  useEffect(()=>{ loadUsage(); },[date,refreshTick]);
  useEffect(()=>{
    const timer=setInterval(()=>setRefreshTick(x=>x+1),30000);
    return ()=>clearInterval(timer);
  },[]);

  const dateLabel=new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});

  const timeParts=(slot)=>{
    const parts=String(slot||'').split(/\s*(?:-|–|—|to)\s*/i);
    return [parseTime(parts[0]),parseTime(parts[1])];
  };

  const stateFor=(r)=>{
    const [start,end]=timeParts(r.reservation.timeSlot);
    const today=manilaTodayISO();
    const diff=String(r.reservation.date).localeCompare(today);
    if(diff>0) return 'UPCOMING';
    if(diff<0) return 'COMPLETED';
    const mins=manilaCurrentMinutes();
    if(Number.isFinite(start)&&Number.isFinite(end)){
      if(mins<start) return 'UPCOMING';
      if(mins>=start&&mins<end) return 'NOW';
      return 'COMPLETED';
    }
    return 'UPCOMING';
  };

  const buildings=[...new Set(records.map(x=>x.reservation.building).filter(Boolean))].sort();
  const visible=records.filter(r=>{
    const timeline=stateFor(r);
    const usage=r.usage.status==='IN_USE'&&timeline==='COMPLETED'?'NEEDS_REVIEW':r.usage.status;
    const matchesBuilding=building==='ALL'||r.reservation.building===building;
    const matchesFilter=filter==='ALL'||filter===timeline||filter===usage;
    const hay=`${r.reservation.roomName} ${r.reservation.building} ${r.reservation.userName} ${r.reservation.purpose}`.toLowerCase();
    return matchesBuilding&&matchesFilter&&hay.includes(query.toLowerCase());
  });

  const summary={
    scheduled:records.filter(r=>stateFor(r)==='NOW').length,
    checked:records.filter(r=>r.usage.status==='IN_USE').length,
    unchecked:records.filter(r=>['NOT_CHECKED','CHECKED_IN'].includes(r.usage.status)).length,
    notUsed:records.filter(r=>r.usage.status==='NOT_USED').length
  };

  const grouped=visible.reduce((acc,item)=>{
    const key=item.reservation.building||'Other';
    (acc[key] ||= []).push(item);
    return acc;
  },{});

  const moveDay=(delta)=>{
    const d=new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate()+delta);
    setDate(`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`);
  };

  const saveStatus=async(record,status)=>{
    const label=status==='CHECKED_IN'?'Start actual usage (Admin-assisted)':'Not Used';
    const execute=async()=>{
      let note=record.usage.note||'';
      if(status==='NOT_USED'){
        const entered=window.prompt('Optional note:',note);
        if(entered===null)return;
        note=entered;
      }
      const usage=status==='CHECKED_IN'
        ? await api(`/api/room-usage/${record.reservation.dbId}/admin-start`,{method:'POST',body:JSON.stringify({})})
        : await api(`/api/room-usage/${record.reservation.dbId}`,{method:'PUT',body:JSON.stringify({status:'NOT_USED',note})});
      setRecords(current=>current.map(x=>x.reservation.dbId===record.reservation.dbId?{...x,usage}:x));
    };
    requestConfirmation({
      title:status==='NOT_USED'?'Mark this reservation as Not Used?':'Record Admin-assisted room usage?',
      description:status==='NOT_USED'?'This records that the approved room reservation was not used.':'This records that an Admin is assisting with the usage start now. The record will identify the Admin as the actor; it is not a user-initiated start.',
      confirmLabel:status==='NOT_USED'?'MARK NOT USED':'RECORD ADMIN START',
      severity:status==='NOT_USED'?'danger':'normal',action:execute
    });
  };
  const addNote=async(record)=>{
    const note=window.prompt('Usage note:',record.usage.note||'');
    if(note===null) return;
    try{
      if(record.usage.status!=='NOT_USED'){window.alert('Notes can currently be added only when marking a reservation Not Used.');return;}
      const usage=await api(`/api/room-usage/${record.reservation.dbId}`,{method:'PUT',body:JSON.stringify({status:'NOT_USED',note})});
      setRecords(current=>current.map(x=>x.reservation.dbId===record.reservation.dbId?{...x,usage}:x));
    }catch(e){ window.alert(e.message); }
  };

  const usageLabel=(status)=>status==='IN_USE'?'In Use':status==='NEEDS_REVIEW'?'Needs Review':status==='COMPLETED'?'Completed':status==='CHECKED_IN'?'Legacy Check-In':status==='NOT_USED'?'Not Used':'Not Started';
  const timelineLabel=(state)=>state==='NOW'?'NOW':state==='UPCOMING'?'UPCOMING':'COMPLETED';

  return (
    <div className="page room-usage-page">
      <div className="page-heading room-usage-heading" data-guide-target="room-usage-heading">
        <div>
          <span className="eyebrow">ADMIN MONITORING</span>
          <h2>Room Usage Check</h2>
          <p>Verify whether approved room reservations are actually being used.</p>
        </div>
        <button className="outline-btn" onClick={()=>setRefreshTick(x=>x+1)} disabled={loading}>
          <RefreshCw className={loading?'spin':''}/>{loading?'Refreshing…':'Refresh'}
        </button>
      </div>

      <section className="room-usage-datebar panel" data-guide-target="room-usage-datebar">
        <button className="icon-btn" onClick={()=>moveDay(-1)} aria-label="Previous day"><ChevronLeft/></button>
        <button className="usage-today-btn" onClick={()=>{
          setDate(manilaTodayISO());
        }}>Today</button>
        <label className="usage-date-input"><CalendarDays/><input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
        <div className="usage-date-label"><b>{dateLabel}</b><span>Approved reservations scheduled for this date</span></div>
        <button className="icon-btn" onClick={()=>moveDay(1)} aria-label="Next day"><ChevronRight/></button>
      </section>

      {error && <div className="global-error"><CircleAlert/>{error}<button onClick={loadUsage}>Retry</button></div>}

      <section className="room-usage-summary">
        <div className="usage-summary-card now"><span><CalendarCheck2/></span><b>{summary.scheduled}</b><small>Currently Scheduled</small></div>
        <div className="usage-summary-card checked"><span><CheckCircle2/></span><b>{summary.checked}</b><small>Actual Sessions In Use</small></div>
        <div className="usage-summary-card unchecked"><span><Clock3/></span><b>{summary.unchecked}</b><small>Not Started / Legacy</small></div>
        <div className="usage-summary-card not-used"><span><XCircle/></span><b>{summary.notUsed}</b><small>Marked Not Used</small></div>
      </section>

      <section className="room-usage-toolbar panel" data-guide-target="room-usage-toolbar">
        <div className="usage-search"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search room, requester, or purpose…"/></div>
        <label><span>Building</span><select value={building} onChange={e=>setBuilding(e.target.value)}><option value="ALL">All Buildings</option>{buildings.map(b=><option key={b} value={b}>{b}</option>)}</select></label>
        <label><span>Status</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">All</option><option value="NOW">Now</option><option value="UPCOMING">Upcoming</option><option value="IN_USE">In Use</option><option value="NEEDS_REVIEW">Needs Review</option><option value="COMPLETED">Usage Completed</option><option value="NOT_USED">Not Used</option><option value="NOT_CHECKED">Not Started</option><option value="CHECKED_IN">Legacy Check-In</option></select></label>
      </section>

      {!records.length ? (
        <Empty icon={CalendarDays} text="No approved room reservations for this date." />
      ) : !visible.length ? (
        <Empty icon={Search} text="No room usage records match these filters." />
      ) : (
        <div className="room-usage-groups">
          {Object.entries(grouped).map(([name,items])=>(
            <section className="room-usage-group" key={name}>
              <div className="room-usage-group-head"><div><Building2/><div><h3>{name}</h3><span>{items.length} scheduled room{items.length===1?'':'s'}</span></div></div></div>
              <div className="room-usage-list">
                {items.map(record=>{
                  const timeline=stateFor(record);
                  const usageStatus=record.usage.status==='IN_USE'&&timeline==='COMPLETED'?'NEEDS_REVIEW':record.usage.status;
                  return (
                    <article className={`room-usage-card ${timeline.toLowerCase()}`} key={record.reservation.id}>
                      <div className="usage-card-main">
                        <div className="usage-room-line">
                          <RoomImage
                            room={{
                              id:record.reservation.facilityId,
                              name:record.reservation.roomName,
                              building:record.reservation.building,
                              imageUrl:record.reservation.imageUrl
                            }}
                            className="usage-room-photo"
                          />
                          <div>
                            <h4>{record.reservation.roomName}</h4>
                            <span>{record.reservation.timeSlot}</span>
                          </div>
                        </div>
                        <div className="usage-person"><UserRound/><div><b>{record.reservation.userName}</b><span>{record.reservation.purpose || 'No purpose provided'}</span></div></div>
                        <div className="usage-timeline"><span className={`timeline-badge ${timeline.toLowerCase()}`}>{timeline==='NOW'&&<span className="live-dot"/>}{timelineLabel(timeline)}</span><small>{record.reservation.eventType || 'Reservation'}</small></div>
                      </div>
                      <div className="usage-card-check">
                        <span className={`usage-status-badge ${statusClass(usageStatus)}`}>{['IN_USE','COMPLETED'].includes(record.usage.status)?<CheckCircle2/>:record.usage.status==='NOT_USED'?<XCircle/>:<Clock3/>}{usageLabel(usageStatus)}</span>
                        {record.usage.actualStartedAt && <small>Actual start: {formatManilaDateTime(record.usage.actualStartedAt)}</small>}
                        {record.usage.actualEndedAt && <small>Actual end: {formatManilaDateTime(record.usage.actualEndedAt)}</small>}
                        {record.usage.actualStartedAt && <small>{record.usage.status==='IN_USE'?'Elapsed actual usage: ':'Actual duration: '}<UsageElapsedTimer usage={record.usage} compact/></small>}
                        {record.usage.startedBy && <small>Started by {record.usage.startedBy}{record.usage.startMethod==='ADMIN'?' (Admin-assisted)':' (reservation owner)'}</small>}
                        {record.usage.checkedBy && <small>Recorded / verified by {record.usage.checkedBy}</small>}
                        {record.usage.endedBy && <small>Finished by {record.usage.endedBy}</small>}
                        {!record.usage.actualStartedAt && record.usage.checkedAt && <small>{record.usage.status==='NOT_USED'?'Marked not used at':'Legacy check recorded:'} {formatManilaDateTime(record.usage.checkedAt)}</small>}
                        {record.usage.note && <p>{record.usage.note}</p>}
                        <div className="usage-actions">
                          {record.usage.status==='NOT_CHECKED' && <button className="usage-check-btn" onClick={()=>saveStatus(record,'CHECKED_IN')}><Check/> Admin-assisted Start</button>}
                          {record.usage.status==='NOT_CHECKED' && <button className="usage-not-used-btn" onClick={()=>saveStatus(record,'NOT_USED')}><X/> Not Used</button>}
                          {record.usage.status==='NOT_USED' && <button className="usage-note-btn" onClick={()=>addNote(record)}>Edit note</button>}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}


/* ============================================================
   ADMIN USER MANAGEMENT
   ============================================================ */
function UserManagement({initialSearch='',currentUser}){
  const [users,setUsers]=useState([]);
  const [capacity,setCapacity]=useState(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [updatingId,setUpdatingId]=useState(null);
  const [editingUserId,setEditingUserId]=useState(null);
  const [editForm,setEditForm]=useState({name:'',email:''});
  const [error,setError]=useState('');
  const [info,setInfo]=useState('');
  const [search,setSearch]=useState('');
  const [roleFilter,setRoleFilter]=useState('ALL');
  const [role,setRole]=useState('TEACHER');
  const [form,setForm]=useState({name:'',email:'',password:''});
  const actorIsSuperAdmin=isSuperAdmin(currentUser?.role);

  useEffect(()=>{if(initialSearch)setSearch(initialSearch);},[initialSearch]);

  const loadUsers=async()=>{
    setLoading(true);setError('');
    try{
      const [rows,usage]=await Promise.all([api('/api/users'),api('/api/users/capacity')]);
      setUsers(Array.isArray(rows)?rows:[]);
      setCapacity(usage);
    }
    catch(e){setError(e.message||'Unable to load user accounts.');}
    finally{setLoading(false);}
  };
  useEffect(()=>{loadUsers();},[]);

  const submit=async()=>{
    if(saving)return;
    setError('');setInfo('');
    const name=form.name.trim(),email=form.email.trim();
    if(!name||!email||!form.password){setError('Name, email, password, and role are required.');return;}
    setSaving(true);
    try{
      const result=await api('/api/users',{method:'POST',body:JSON.stringify({name,email,password:form.password,role})});
      setUsers(current=>[result.user,...current]);setForm({name:'',email:'',password:''});
      try{setCapacity(await api('/api/users/capacity'));}catch{}
      setInfo(result.message||'Account created successfully.');
    }catch(e){setError(e.message||'Unable to create the account.');}
    finally{setSaving(false);}
  };

  const beginEditUser=u=>{setEditingUserId(u.id);setEditForm({name:u.name||'',email:u.email||''});setError('');setInfo('');};

  const saveUserDetails=async u=>{
    setUpdatingId(u.id);setError('');setInfo('');
    try{
      const result=await api(`/api/users/${u.id}`,{method:'PATCH',body:JSON.stringify(editForm)});
      setUsers(current=>current.map(item=>item.id===u.id?result.user:item));
      setEditingUserId(null);setInfo(result.message||'Account details updated.');
    }catch(e){setError(e.message||'Unable to update account details.');}
    finally{setUpdatingId(null);}
  };

  const updateUser=async(u,changes)=>{
    setUpdatingId(u.id);setError('');setInfo('');
    try{
      const result=await api(`/api/users/${u.id}`,{method:'PATCH',body:JSON.stringify(changes)});
      setUsers(current=>current.map(item=>item.id===u.id?result.user:item));
      setInfo(result.message||'Account updated.');
    }catch(e){setError(e.message||'Unable to update the account.');}
    finally{setUpdatingId(null);}
  };

  const deactivateUser=async u=>{
    if(!window.confirm(`Deactivate ${u.name}'s account? Their account and reservation history will be preserved.`))return;
    setUpdatingId(u.id);setError('');setInfo('');
    try{
      const result=await api(`/api/users/${u.id}`,{method:'DELETE'});
      setUsers(current=>current.map(item=>item.id===u.id?{...item,isActive:false}:item));
      setInfo(result.message||'Account deactivated.');
    }catch(e){setError(e.message||'Unable to deactivate the account.');}
    finally{setUpdatingId(null);}
  };

  const filtered=users.filter(u=>{
    const q=search.trim().toLowerCase();
    const matchesSearch=!q||[u.name,u.email,u.role,u.organization,u.department].some(v=>String(v||'').toLowerCase().includes(q));
    const matchesRole=roleFilter==='ALL'||String(u.role||'').toUpperCase()===roleFilter;
    return matchesSearch&&matchesRole;
  });

  return (
    <div className="page user-management-page">
      <div className="page-head" data-guide-target="user-management-heading"><div><span className="eyebrow">SUPER ADMIN ONLY</span><h2>User Management</h2><p>Create and manage Teacher and regular Admin accounts. Super Admin accounts remain protected from routine account changes.</p></div></div>
      <section className="account-capacity-panel" aria-live="polite">
        <div className="account-capacity-copy">
          <strong>{capacity?`${capacity.currentCount} / ${capacity.maxAccounts} Accounts Used`:'Loading account capacity…'}</strong>
          <span>{capacity?`${capacity.remainingSlots} account slot${capacity.remainingSlots===1?'':'s'} remaining. Inactive accounts are included.`:'Checking the current number of accounts.'}</span>
        </div>
        {capacity&&<div className="account-capacity-track" role="progressbar" aria-valuemin={0} aria-valuemax={capacity.maxAccounts} aria-valuenow={Math.min(capacity.currentCount,capacity.maxAccounts)} aria-label="Account capacity used"><span style={{width:`${Math.min(100,(capacity.currentCount/Math.max(1,capacity.maxAccounts))*100)}%`}}/></div>}
      </section>
      {capacity?.isAtCapacity&&<div className="alert danger"><CircleAlert/>Account capacity has been reached. No additional accounts can be created until the configured limit is increased. Deactivated accounts still count toward the limit.</div>}
      {error&&<div className="alert danger"><CircleAlert/>{error}</div>}
      {info&&<div className="alert success"><CheckCircle2/>{info}</div>}
      <div className="user-management-grid">
        <section className="panel user-create-panel" data-guide-target="user-management-create">
          <div className="panel-head"><div><h3>Create account</h3><p>New accounts are saved securely and must complete email verification when signing in.</p></div><div className="user-management-icon"><UserRound/></div></div>
          <div className="form-stack">
            <label>Full name<input value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="Juan Dela Cruz" autoComplete="name"/></label>
            <label>Email<input value={form.email} onChange={e=>setForm(v=>({...v,email:e.target.value}))} placeholder="name@gmail.com" type="email" autoComplete="email"/></label>
            <label className="account-role-field">Role<select className="account-role-select" value={role} onChange={e=>setRole(e.target.value)}><option value="TEACHER">Teacher</option>{actorIsSuperAdmin&&<option value="ADMIN">Admin</option>}</select></label>
            <label>Initial password<input value={form.password} onChange={e=>setForm(v=>({...v,password:e.target.value}))} placeholder="At least 8 characters" type="password" autoComplete="new-password"/><small className="field-help">At least 8 characters with a letter and a number. Passwords are stored as hashes.</small></label>
            <button className="primary-btn" disabled={saving||!capacity||capacity.remainingSlots<=0} onClick={submit}><Plus/>{saving?'Creating account…':capacity?.remainingSlots<=0?'Account capacity reached':`Create ${role==='ADMIN'?'Admin':'Teacher'} Account`}</button>
          </div>
        </section>
        <section className="panel user-list-panel" data-guide-target="user-management-list">
          <div className="panel-head"><div><h3>Existing accounts</h3><p>{capacity?`${capacity.currentCount} total account${capacity.currentCount===1?'':'s'} in the database, including inactive accounts.`:`${users.length} account${users.length===1?'':'s'} loaded.`}</p></div><button className="icon-btn" onClick={loadUsers} disabled={loading} title="Refresh users" aria-label="Refresh users"><RefreshCw className={loading?'spin':''}/></button></div>
          <div className="user-search"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, email, or role"/><select value={roleFilter} onChange={e=>setRoleFilter(e.target.value)} aria-label="Filter accounts by role"><option value="ALL">{actorIsSuperAdmin?'All roles':'All teachers'}</option>{actorIsSuperAdmin&&<><option value="SUPER_ADMIN">Super Admin</option><option value="ADMIN">Admin</option></>}<option value="TEACHER">Teacher</option></select></div>
          {loading?<div className="user-empty"><RefreshCw className="spin"/><span>Loading accounts…</span></div>:!filtered.length?<div className="user-empty"><Users/><b>No matching accounts</b><span>Try another search or role filter.</span></div>:(
            <div className="user-table-wrap"><table className="user-table">
              <thead><tr><th>User</th><th>Role</th><th>Account</th><th>Verification</th><th>Created</th><th>Actions</th></tr></thead>
              <tbody>{filtered.map(u=>{
                const targetRole=String(u.role||'').toUpperCase();
                const protectedAccount=targetRole==='SUPER_ADMIN';
                const manageable=Number(u.id)!==Number(currentUser?.id)&&!protectedAccount&&(actorIsSuperAdmin||targetRole==='TEACHER');
                return <React.Fragment key={u.id}><tr>
                  <td><div className="user-cell"><div className="avatar">{initials(u.name)}</div><div><b>{u.name}</b><span>{u.email}</span></div></div></td>
                  <td><span className={`role-pill ${targetRole.toLowerCase()}`}>{targetRole==='SUPER_ADMIN'?'Super Admin':targetRole==='ADMIN'?'Admin':'Teacher'}</span></td>
                  <td><span className={`status ${u.isActive?'approved':'rejected'}`}><i/>{u.isActive?'Active':'Deactivated'}</span></td>
                  <td><span className={`status ${u.isVerified?'approved':'pending'}`}><i/>{u.isVerified?'Verified':'Pending verification'}</span></td>
                  <td>{u.createdAt?formatManilaDate(u.createdAt):'—'}</td>
                  <td><div className="user-account-actions">
                    {manageable&&<button disabled={updatingId===u.id} onClick={()=>beginEditUser(u)}>Edit</button>}
                    {manageable&&actorIsSuperAdmin&&<select className="account-role-select" aria-label={`Change role for ${u.name}`} value={targetRole} disabled={updatingId===u.id} onChange={e=>updateUser(u,{role:e.target.value})}><option value="TEACHER">Teacher</option><option value="ADMIN">Admin</option></select>}
                    {manageable&&u.isActive?<button disabled={updatingId===u.id} onClick={()=>deactivateUser(u)}>{updatingId===u.id?'Saving…':'Deactivate'}</button>:manageable?<button disabled={updatingId===u.id} onClick={()=>updateUser(u,{isActive:true})}>{updatingId===u.id?'Saving…':'Reactivate'}</button>:protectedAccount?<span className="field-help">Protected</span>:Number(u.id)===Number(currentUser?.id)?<span className="field-help">Your account</span>:<span className="field-help">—</span>}
                  </div></td>
                </tr>
                {manageable&&editingUserId===u.id&&<tr><td colSpan={6}><div className="user-inline-edit"><label>Full name<input value={editForm.name} onChange={e=>setEditForm(v=>({...v,name:e.target.value}))}/></label><label>Email<input type="email" value={editForm.email} onChange={e=>setEditForm(v=>({...v,email:e.target.value}))}/></label><div><button disabled={updatingId===u.id} onClick={()=>saveUserDetails(u)}>{updatingId===u.id?'Saving…':'Save details'}</button><button disabled={updatingId===u.id} onClick={()=>setEditingUserId(null)}>Cancel</button></div></div></td></tr>}
                </React.Fragment>;
              })}</tbody>
            </table></div>
          )}
        </section>
      </div>
    </div>
  );
}

function ReroomLoader({theme='light',message='Loading...',busy=true}){
  return (
    <div className={`reroom-loader ${theme==='dark'?'dark-mode':''}`} role="status" aria-live="polite" aria-busy={busy}>
      <svg className="rl-svg rl-soft" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="rl-soft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style={{stopColor:'var(--rl-soft-1)'}}/><stop offset="1" style={{stopColor:'var(--rl-soft-2)'}}/></linearGradient>
        </defs>
        <path d="M0 210C200 160 390 290 570 400C710 485 860 455 1000 380V500H0Z" fill="url(#rl-soft)"/>
        <path d="M0 310C250 290 430 420 650 475C790 505 900 485 1000 440V500H0Z" fill="var(--rl-soft-3)"/>
      </svg>
      <svg className="rl-svg rl-top" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M250 0C340 80 520 110 700 78C850 52 940 22 1000 0Z" fill="var(--rl-soft-3)"/>
      </svg>
      <svg className="rl-svg rl-corner rl-tl" viewBox="0 0 700 400" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="rl-deep" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{stopColor:'var(--rl-deep-1)'}}/><stop offset="1" style={{stopColor:'var(--rl-deep-2)'}}/></linearGradient>
          <linearGradient id="rl-mid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{stopColor:'var(--rl-mid-1)'}}/><stop offset="1" style={{stopColor:'var(--rl-mid-2)'}}/></linearGradient>
          <linearGradient id="rl-glow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0"/><stop offset=".55" stopColor="#fff" stopOpacity=".95"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></linearGradient>
          <filter id="rl-blur" x="-10%" y="-60%" width="120%" height="220%"><feGaussianBlur stdDeviation="1.6"/></filter>
        </defs>
        <path d="M0 0H700C630 55 520 98 400 138C250 188 100 262 0 400Z" fill="url(#rl-mid)" opacity=".5"/>
        <path d="M0 0H520C430 55 345 92 255 118C140 150 50 218 0 330Z" fill="url(#rl-mid)"/>
        <path d="M0 0H330C240 70 120 140 0 185Z" fill="url(#rl-deep)"/>
        <path d="M0 262C95 160 225 108 385 120" fill="none" stroke="url(#rl-glow)" strokeWidth="3" filter="url(#rl-blur)"/>
        <path d="M0 305C105 205 245 150 430 164" fill="none" stroke="url(#rl-glow)" strokeWidth="1.6" opacity=".55"/>
      </svg>
      <svg className="rl-svg rl-corner rl-br" viewBox="0 0 700 400" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false">
        <path d="M700 60C600 70 520 120 450 200C390 270 330 340 270 400H700Z" fill="url(#rl-mid)" opacity=".5"/>
        <path d="M700 140C590 145 500 195 430 268C390 310 360 352 330 400H700Z" fill="url(#rl-mid)"/>
        <path d="M700 232C580 226 480 272 400 400H700Z" fill="url(#rl-deep)"/>
        <path d="M290 268C420 190 560 185 700 238" fill="none" stroke="url(#rl-glow)" strokeWidth="3" filter="url(#rl-blur)"/>
        <path d="M250 320C390 235 560 225 700 285" fill="none" stroke="url(#rl-glow)" strokeWidth="1.6" opacity=".55"/>
      </svg>
      <i className="rl-dotgrid rl-dots-tr" aria-hidden="true"/>
      <i className="rl-dotgrid rl-dots-bl" aria-hidden="true"/>
      <div className="reroom-loader-building" aria-hidden="true"/>
      <div className="reroom-loader-veil" aria-hidden="true"/>
      <div className="reroom-loader-content">
        <div className="reroom-loader-mark">
          <i className="rl-ring rl-ring-1"/><i className="rl-ring rl-ring-2"/>
          <div className="reroom-loader-logo"><img src="/icons/orgroom.svg" alt="" aria-hidden="true"/></div>
        </div>
        <div className="reroom-loader-name">RÉROOM</div>
        <div className="reroom-loader-message">{message}</div>
        <div className="reroom-loader-track" aria-hidden="true"><span/></div>
      </div>
    </div>
  );
}

function StartupScreen({theme='light',status='checking',onRetry}){
  const isError=status==='error';
  const isWelcome=status==='welcome';
  if(!isError){
    const message=isWelcome?'Signing you in securely...':status==='checking'?'Restoring your session...':'Preparing your campus workspace...';
    return <ReroomLoader theme={theme} message={message}/>;
  }
  return (
    <div className={`orgroom-startup ${theme==='dark'?'dark-mode':''} ${isWelcome?'is-welcome':''}`} role="status" aria-live="polite">
      <div className="startup-card">
        <div className="startup-brand-mark"><img src="/icons/orgroom.svg" alt="" aria-hidden="true"/></div>
        <div className="startup-brand-name">RÉROOM</div>
        <div className="startup-brand-subtitle">Facility Reservation Platform</div>
        <h1>We couldn’t prepare your workspace</h1>
        <p>RÉROOM could not load the information needed to start. Check your connection and try again.</p>
        <button type="button" className="startup-retry" onClick={onRetry}><RefreshCw/> Try again</button>
      </div>
      <div className="startup-footer">CARD-MRI DEVELOPMENT INSTITUTE, INC.</div>
    </div>
  );
}

function LogoutTransition({theme='light'}){
  return <ReroomLoader theme={theme} message="Signing you out securely..."/>;
}

/* ============================================================
   MAIN APP
   ============================================================ */

export default function App(){
  const [confirmation,setConfirmation]=useState(null);
  const requestConfirmation=({title,description,confirmLabel,cancelLabel='CANCEL',severity='normal',action})=>setConfirmation({title,description,confirmLabel,cancelLabel,severity,action,loading:false,error:''});
  const closeConfirmation=()=>{if(!confirmation?.loading)setConfirmation(null);};
  const runConfirmation=async()=>{
    if(!confirmation?.action||confirmation.loading)return;
    setConfirmation(c=>c?{...c,loading:true,error:''}:c);
    try{await confirmation.action();setConfirmation(null);}
    catch(e){setConfirmation(c=>c?{...c,loading:false,error:e.message||'Unable to complete the action.'}:c);}
  };

  const [user,setUser]=useState(null);
  const [authChecked,setAuthChecked]=useState(false);
  const [startupStatus,setStartupStatus]=useState('checking');
  const [startupAttempt,setStartupAttempt]=useState(0);
  const [startupMinimumElapsed,setStartupMinimumElapsed]=useState(false);
  const [loginTransition,setLoginTransition]=useState(false);
  const [logoutTransition,setLogoutTransition]=useState(false);
  const [tab,setTab]=useState('home');
  const [rooms,setRooms]=useState([]);
  const [reservations,setReservations]=useState([]);
  const [weekly,setWeekly]=useState([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [mobile,setMobile]=useState(false);
  const [sidebarCollapsed,setSidebarCollapsed]=useState(()=>{
    try{
      return localStorage.getItem('orgroom-sidebar-collapsed') === 'true';
    }catch{
      return false;
    }
  });

  useEffect(()=>{
    try{
      localStorage.setItem('orgroom-sidebar-collapsed', String(sidebarCollapsed));
    }catch{}
  },[sidebarCollapsed]);

  // Keep the branded first-load experience visible for about 2.2 seconds,
  // but never hide a slower authentication or data initialization behind it.
  useEffect(()=>{
    const timer=setTimeout(()=>setStartupMinimumElapsed(true),2200);
    return()=>clearTimeout(timer);
  },[]);

  const [booking,setBooking]=useState(null);
  const openBooking=(room,date=null,timeSlot=null)=>setBooking({room,initialDate:date||localTodayISO(),initialTimeSlot:timeSlot||''});
  const [editing,setEditing]=useState(null);
  const [notifications,setNotifications]=useState([]);
  const [unreadNotifications,setUnreadNotifications]=useState(0);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [chatOpen,setChatOpen]=useState(false);
  const [chatConversationId,setChatConversationId]=useState(null);
  const [focusReservationId,setFocusReservationId]=useState(null);
  const [decisionHistory,setDecisionHistory]=useState(null);
  const [searchPageQuery,setSearchPageQuery]=useState('');
  const [searchFocusRoomId,setSearchFocusRoomId]=useState(null);
  const [searchFocusRoomKey,setSearchFocusRoomKey]=useState(0);
  const [userSearchQuery,setUserSearchQuery]=useState('');
  const [personFinderSearchQuery,setPersonFinderSearchQuery]=useState('');
  const [reservationsSearchQuery,setReservationsSearchQuery]=useState('');
  const [calendarInstructorFocus,setCalendarInstructorFocus]=useState(null);
  const [onboardingTour,setOnboardingTour]=useState(null);
  const [guideLibraryOpen,setGuideLibraryOpen]=useState(false);
  const [pendingManualGuide,setPendingManualGuide]=useState(null);
  const [pageGuideState,setPageGuideState]=useState({userId:null,loaded:false,eligible:false,progress:{}});
  const [onboardingPreferenceError,setOnboardingPreferenceError]=useState('');
  const automaticGuideStarted=React.useRef(new Set());
  const navigationHistory=React.useRef({initialized:false,lastTab:'home',handlingPop:false});

  useEffect(()=>{
    if(!user) return;

    const allowedTabs=isSuperAdmin(user.role)
      ? new Set(['home','calendar','rooms','reservations','user-management','profile','search-results','person-finder','facility-management','schedule-maker','system-settings','audit-log'])
      : String(user.role||'').toUpperCase()==='ADMIN'
        ? new Set(['home','calendar','rooms','reservations','requests','room-usage','profile','search-results','person-finder'])
        : new Set(['home','calendar','rooms','reservations','profile','search-results','person-finder']);

    const normalizeTab=value=>allowedTabs.has(value) ? value : 'home';

    const handlePopState=event=>{
      const stateTab=event.state?.orgroomTab;
      const hashTab=window.location.hash.replace(/^#/,'');
      const nextTab=normalizeTab(stateTab || hashTab);
      navigationHistory.current.handlingPop=true;
      navigationHistory.current.lastTab=nextTab;
      setTab(nextTab);
    };

    if(!navigationHistory.current.initialized){
      const hashTab=window.location.hash.replace(/^#/,'');
      const initialTab=normalizeTab(hashTab);
      if(tab!==initialTab) setTab(initialTab);
      window.history.replaceState(
        {orgroomTab:initialTab},
        document.title,
        `${window.location.pathname}${window.location.search}#${initialTab}`
      );
      navigationHistory.current.initialized=true;
      navigationHistory.current.lastTab=initialTab;
    }

    window.addEventListener('popstate',handlePopState);
    return()=>window.removeEventListener('popstate',handlePopState);
  },[user]);

  useEffect(()=>{
    if(!user || !navigationHistory.current.initialized) return;
    if(navigationHistory.current.handlingPop){
      navigationHistory.current.handlingPop=false;
      navigationHistory.current.lastTab=tab;
      return;
    }
    if(navigationHistory.current.lastTab===tab) return;
    window.history.pushState(
      {orgroomTab:tab},
      document.title,
      `${window.location.pathname}${window.location.search}#${tab}`
    );
    navigationHistory.current.lastTab=tab;
  },[tab,user]);

  useEffect(()=>{
    let cancelled=false;
    const restore=async()=>{
      let token='';
      try{token=localStorage.getItem('orgroom-session')||'';}catch{}
      if(!token){if(!cancelled)setAuthChecked(true);return;}
      try{const data=await api('/api/auth/me');if(!cancelled)setUser(data.user||null);}
      catch{try{localStorage.removeItem('orgroom-session');}catch{}if(!cancelled)setUser(null);}
      finally{if(!cancelled)setAuthChecked(true);}
    };
    restore();
    return()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(!user) return;
    try{
      const params=new URLSearchParams(window.location.search);
      const reservation=params.get('notificationReservation');
      const targetTab=params.get('notificationTab');
      if(reservation){
        const raw=reservation.replace(/^OR-/i,'');
        if(raw){
          setFocusReservationId(raw);
          if(String(user.role||'').toUpperCase()==='ADMIN' && targetTab==='requests') setTab('requests');
          else setTab('reservations');
          window.history.replaceState({},document.title,window.location.pathname);
        }
      }
    }catch{}
  },[user]);

  // Light / dark mode preference
  const [theme,setTheme]=useState(
    ()=>{
      try{
        return localStorage.getItem('orgroom-theme') || 'light';
      }catch{
        return 'light';
      }
    }
  );

  useEffect(
    ()=>{
      try{
        localStorage.setItem('orgroom-theme',theme);
      }catch{}

      document.documentElement.classList.toggle(
        'dark-mode',
        theme==='dark'
      );
    },
    [theme]
  );

  // Load completion independently for the authenticated account. The backend
  // marks accounts that existed before page guides were introduced as ineligible
  // for automatic tours; only accounts created afterward are auto-onboarded.
  useEffect(()=>{
    let cancelled=false;
    if(!user?.id){
      setPageGuideState({userId:null,loaded:false,eligible:false,progress:{}});
      setOnboardingTour(null);
      setGuideLibraryOpen(false);
      return;
    }
    const accountId=String(user.id);
    setPageGuideState({userId:accountId,loaded:false,eligible:false,progress:{}});
    setOnboardingPreferenceError('');
    api('/api/user-preferences/page-guides')
      .then(data=>{
        if(cancelled) return;
        setPageGuideState({
          userId:accountId,
          loaded:true,
          eligible:Boolean(data.autoEligible),
          progress:data.progress && typeof data.progress==='object' ? data.progress : {}
        });
      })
      .catch(error=>{
        if(cancelled) return;
        setPageGuideState({userId:accountId,loaded:true,eligible:false,progress:{}});
        setOnboardingPreferenceError('Guide progress could not be loaded. You can still open guides manually.');
        console.warn('RÉROOM page guide progress could not be loaded:',error?.message||error);
      });
    return()=>{cancelled=true;};
  },[user?.id]);

  // Each permitted tab has its own guide ID and server-side completion record.
  // A resolved guide never suppresses a different section's first-visit tour.
  useEffect(()=>{
    if(!user?.id || pageGuideState.userId!==String(user.id) || !pageGuideState.loaded || !pageGuideState.eligible) return;
    if(startupStatus!=='ready' || loginTransition || onboardingTour || pendingManualGuide || guideLibraryOpen) return;
    const definition=getPageGuideForTab(user.role,tab);
    if(!definition || pageGuideState.progress[definition.id]) return;
    const key=`${user.id}:${definition.id}`;
    if(automaticGuideStarted.current.has(key)) return;
    automaticGuideStarted.current.add(key);
    setOnboardingTour({mode:'auto',guideId:definition.id,stepIndex:0});
  },[user?.id,user?.role,tab,pageGuideState,startupStatus,loginTransition,onboardingTour,pendingManualGuide,guideLibraryOpen]);

  useEffect(()=>{
    if(!pendingManualGuide || !user?.id) return;
    const definition=getPageGuidesForRole(user.role).find(item=>item.id===pendingManualGuide);
    if(!definition) { setPendingManualGuide(null); return; }
    if(tab!==definition.tab) return;
    const timer=window.setTimeout(()=>{
      setOnboardingTour({mode:'manual',guideId:definition.id,stepIndex:0});
      setPendingManualGuide(null);
    },80);
    return()=>window.clearTimeout(timer);
  },[pendingManualGuide,tab,user?.id,user?.role]);

  const startOnboardingGuide=()=>setGuideLibraryOpen(true);
  const startManualPageGuide=guideId=>{
    if(!user?.id || onboardingTour) return;
    const definition=getPageGuidesForRole(user.role).find(item=>item.id===guideId);
    if(!definition) return;
    // Manual playback satisfies the user's immediate need for help. Suppress
    // a duplicate automatic launch for this same guide during this session,
    // without changing the persisted first-visit completion/dismissal record.
    automaticGuideStarted.current.add(`${user.id}:${definition.id}`);
    setGuideLibraryOpen(false);
    if(tab===definition.tab){
      setOnboardingTour({mode:'manual',guideId:definition.id,stepIndex:0});
    }else{
      setPendingManualGuide(definition.id);
      setTab(definition.tab);
    }
  };
  const closeOnboardingGuide=async(status,saveStatus,guideId)=>{
    if(saveStatus){
      try{
        const result=await api(`/api/user-preferences/page-guides/${encodeURIComponent(guideId)}`,{
          method:'POST',
          body:JSON.stringify({status})
        });
        setPageGuideState(current=>({
          ...current,
          progress:{...current.progress,[guideId]:{status:result.status||status,resolvedAt:result.resolvedAt||null}}
        }));
        setOnboardingPreferenceError('');
      }catch(error){
        setOnboardingPreferenceError('This guide could not save its completion yet. Please retry so it will not automatically reopen.');
        console.warn('RÉROOM page guide status could not be saved:',error?.message||error);
        throw error;
      }
    }
    setOnboardingTour(null);
  };

  const loadNotifications=async()=>{
    if(!user) return;
    try{
      const data=await api('/api/notifications?limit=40');
      setNotifications(data.notifications||[]);
      setUnreadNotifications(Number(data.unreadCount||0));
      return true;
    }catch{return false;}
  };

  const markAllNotificationsRead=async()=>{
    try{
      await api('/api/notifications/read-all',{method:'POST'});
      setNotifications(current=>current.map(item=>({...item,isRead:true,readAt:item.readAt||new Date().toISOString()})));
      setUnreadNotifications(0);
      return true;
    }catch(error){
      window.alert(error.message||'Unable to mark notifications as read. Please try again.');
      return false;
    }
  };

  const load=async({silent=false}={})=>{

    if(!silent) setLoading(true);

    try{

      const [
        r,
        rs,
        w
      ]=await Promise.all([
        api('/api/facilities'),
        api('/api/reservations'),
        api('/api/weekly-room-schedules')
      ]);

      setRooms(r);

      setReservations(rs);
      setWeekly(w);
      setError('');
      return true;

    }catch(e){

      setError(e.message||'Unable to load RÉROOM data.');
      return false;

    }finally{

      if(!silent) setLoading(false);

    }
  };


  useEffect(()=>{
    if(!authChecked) return;
    if(!user){
      setStartupStatus('ready');
      return;
    }
    let cancelled=false;
    let dataTimer=null;
    let notificationTimer=null;
    let eventAbort=null;
    const processedEventIds=new Set();
    const onVisibilityChange=()=>{if(document.visibilityState==='visible'){load({silent:true});loadNotifications();}};
    document.addEventListener('visibilitychange',onVisibilityChange);
    const connectEvents = async () => {
      while (!cancelled) {
        try {
          let token=''; try { token=localStorage.getItem('orgroom-session')||''; } catch {}
          eventAbort = new AbortController();
          const response = await fetch(`${API}/api/events`, { headers: token ? { Authorization:`Bearer ${token}` } : {}, cache:'no-store', signal:eventAbort.signal });
          if (!response.ok || !response.body) throw new Error('Live update stream unavailable.');
          const reader=response.body.getReader(); const decoder=new TextDecoder(); let buffer='';
          while (!cancelled) {
            const {value,done}=await reader.read(); if(done) break;
            buffer += decoder.decode(value,{stream:true});
            const frames=buffer.split('\n\n'); buffer=frames.pop()||'';
            for (const frame of frames) if (frame.includes('event: system-change')) { const eventId=(frame.match(/^id:\s*(.+)$/m)||[])[1]?.trim(); if(eventId && processedEventIds.has(eventId)) continue; if(eventId){processedEventIds.add(eventId);if(processedEventIds.size>200)processedEventIds.clear();} const dataLine=(frame.match(/^data:\s*(.+)$/m)||[])[1];if(dataLine){try{window.dispatchEvent(new CustomEvent('reroom-system-change',{detail:JSON.parse(dataLine)}));}catch{}} load({silent:true}); loadNotifications(); }
          }
        } catch (error) { if (cancelled || error?.name==='AbortError') break; }
        if (!cancelled) await new Promise(resolve=>window.setTimeout(resolve,2500));
      }
    };
    const initialize=async()=>{
      connectEvents();
      setStartupStatus('loading');
      const [dataLoaded]=await Promise.all([load(),loadNotifications()]);
      if(cancelled) return;
      setStartupStatus(dataLoaded?'ready':'error');
      if(dataLoaded){
        dataTimer=setInterval(()=>load({silent:true}),10000);
        notificationTimer=setInterval(loadNotifications,15000);
      }
    };
    initialize();
    return()=>{
      cancelled=true;
      if(dataTimer)clearInterval(dataTimer);
      if(notificationTimer)clearInterval(notificationTimer);
      if(eventAbort)eventAbort.abort();
      document.removeEventListener('visibilitychange',onVisibilityChange);
    };
  },[user,authChecked,startupAttempt]);


  const saveEdit = async form => {
  const parts = String(form.timeSlot || '').split(/\s*-\s*/);

  const start = parseTime(parts[0]);
  const end = parseTime(parts[1]);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start
  ) {
    alert('Please provide a valid reservation time.');
    return;
  }

  if (!isWithinReservationWindow(start, end)) {
    alert(RESERVATION_WINDOW_MESSAGE);
    return;
  }

  try {
    const updated = await api(
      `/api/reservations/${form.id}`,
      {
        method: 'PUT',
        body: JSON.stringify(form)
      }
    );

    setReservations(x =>
      x.map(r =>
        r.id === updated.id
          ? updated
          : r
      )
    );

    setEditing(null);
  } catch (e) {
    alert(e.message);
  }
};

  const remove=async(id)=>{
    const isAdmin=hasAdminAccess(user?.role);
    await requestConfirmation({
      title:isAdmin?'Cancel this reservation?':'Cancel this reservation?',
      description:isAdmin
        ?'This reservation will be marked CANCELLED and kept in the reservation history.'
        :'This reservation will be marked CANCELLED and kept in your reservation history.',
      confirmLabel:'CANCEL RESERVATION',
      severity:'danger',
      action:async()=>{
        await api(`/api/reservations/${id}`,{method:'DELETE'});
        setReservations(x=>x.filter(r=>r.id!==id));
      }
    });
  };

  const decision=async(
    r,
    status,
    confirmDuplicateConflict=false
  )=>{
    const isApprove=status==='APPROVED';
    if (confirmDuplicateConflict) {
      try {
        const updated = await api(`/api/reservations/${r.id}/decision`, {
          method: 'POST',
          body: JSON.stringify({
            status,
            confirmDuplicateConflict: true,
            adminNotes: 'Approved after reviewing the reported overlapping reservation.'
          })
        });
        setReservations(items => items.map(item => item.id === updated.id ? updated : item));
        return true;
      } catch (error) {
        window.alert(error.message || 'The reservation could not be approved.');
        return false;
      }
    }
    await requestConfirmation({
      title:isApprove?'Approve this reservation?':'Reject this reservation?',
      description:isApprove
        ?'Confirm that you want to approve this reservation.'
        :'The requester will be notified that this reservation was rejected.',
      confirmLabel:isApprove?'APPROVE RESERVATION':'REJECT RESERVATION',
      severity:isApprove?'normal':'danger',
      action:async()=>{
        let note='';
        if(status==='REJECTED')note=prompt('Reason for rejection (optional):')||'';
        const u=await api(`/api/reservations/${r.id}/decision`,{method:'POST',body:JSON.stringify({status,adminNotes:note||(isApprove?'Reservation approved.':'Reservation request rejected.')})});
        setReservations(x=>x.map(a=>a.id===u.id?u:a));
      }
    });
  };

  const overrideReservation = async reservation => {
    const nextStatus = String(window.prompt('Enter the new reservation status: PENDING, APPROVED, REJECTED, or CANCELLED', reservation.status) || '').trim().toUpperCase();
    if (!['PENDING','APPROVED','REJECTED','CANCELLED'].includes(nextStatus) || nextStatus === reservation.status) return;
    const reason = String(window.prompt('Required reason for this Super Admin override (at least 5 characters):') || '').trim();
    if (reason.length < 5) { window.alert('A reason of at least five characters is required.'); return; }
    await requestConfirmation({
      title: 'Confirm Super Admin override?',
      description: `Change reservation ${reservation.id} from ${reservation.status} to ${nextStatus}. This decision will be recorded in the audit and reservation history and the requester will be notified.`,
      confirmLabel: 'CONFIRM OVERRIDE', severity: 'danger',
      action: async () => {
        const updated = await api(`/api/super-admin/reservations/${reservation.dbId}/override`, {
          method: 'POST', body: JSON.stringify({
            status: nextStatus,
            reason,
            confirmDuplicateConflict: Boolean(reservation.duplicateConflictFlag && nextStatus === 'APPROVED')
          })
        });
        setReservations(items => items.map(item => item.dbId === updated.dbId ? updated : item));
        await loadNotifications();
      }
    });
  };

  const viewReservationHistory = async reservation => {
    try {
      const rows = await api(`/api/super-admin/reservations/${reservation.dbId}/history`);
      setDecisionHistory({ reservation, rows: rows || [] });
    } catch (e) { window.alert(e.message || 'Unable to load reservation history.'); }
  };

  const handleNotificationClose=(notification)=>{
    setNotificationsOpen(false);
    if(notification){
      if(notification.type!=='CHAT_MESSAGE'){
        setNotifications(current=>current.map(item=>item.id===notification.id?{...item,isRead:true}:item));
        setUnreadNotifications(count=>Math.max(0,count-1));
      }
      if(notification.type==='CHAT_MESSAGE' && notification.conversationId){
        setChatConversationId(Number(notification.conversationId));
        setChatOpen(true);
      }
      if(notification.reservationId){
        if(String(user.role||'').toUpperCase()==='ADMIN'){
          setFocusReservationId(notification.reservationId);
          setTab('requests');
        }else{
          setFocusReservationId(notification.reservationId);
          setTab('reservations');
        }
      }
      loadNotifications();
    }
  };

  const handleGlobalSearchSelect=item=>{
    if(!item)return;
    if(item.type==='room'||item.type==='available_room'){
      setSearchFocusRoomId(Number(item.id));
      setSearchFocusRoomKey(current=>current+1);
      setTab('rooms');
      return;
    }
    if(item.type==='person'){
      if(item.personKind==='instructor'){
        setCalendarInstructorFocus(item);
        setTab('calendar');
      }else if(item.personKind==='requester' && hasAdminAccess(user.role)){
        setReservationsSearchQuery(item.title||'');
        setTab('reservations');
      }else if(isSuperAdmin(user.role)){
        setUserSearchQuery(item.title||'');
        setTab('user-management');
      }else if(String(user.role||'').toUpperCase()==='ADMIN'){
        setPersonFinderSearchQuery(item.title||'');
        setTab('person-finder');
      }else{
        setTab('profile');
      }
      return;
    }
    if(item.type==='page' && item.tab){
      setTab(item.tab);
    }
  };
  const handleGlobalSearchSubmit=query=>{
    setSearchPageQuery(query);
    setTab('search-results');
  };

  const handleLoginSuccess=authenticatedUser=>{
    // Auth calls this only after the existing login / verification API succeeds.
    setLoginTransition(true);
    setStartupStatus('loading');
    setUser(authenticatedUser);
    window.setTimeout(()=>setLoginTransition(false),2000);
  };

  const performLogout=async()=>{
    // Do not show the logout transition or clear client state until the server
    // confirms that the current session token has been invalidated.
    await api('/api/auth/logout',{method:'POST'});
    try{localStorage.removeItem('orgroom-session');}catch{}
    setLogoutTransition(true);
    setOnboardingTour(null);
    setGuideLibraryOpen(false);
    setPendingManualGuide(null);
    setPageGuideState({userId:null,loaded:false,eligible:false,progress:{}});
    automaticGuideStarted.current.clear();
    setOnboardingPreferenceError('');
    // Immediately remove the authenticated application tree after server
    // invalidation; the branded transition remains above the login screen.
    setUser(null);
    setTab('home');
    setLoginTransition(false);
    navigationHistory.current.initialized=false;
    navigationHistory.current.lastTab='home';
    window.history.replaceState(null,document.title,`${window.location.pathname}${window.location.search}`);
    await new Promise(resolve=>window.setTimeout(resolve,1900));
    setLogoutTransition(false);
    setConfirmation(null);
  };

  const retryStartup=()=>{
    setStartupStatus('loading');
    setStartupAttempt(value=>value+1);
  };

  if(!authChecked || !startupMinimumElapsed || (user && (startupStatus!=='ready' || loginTransition))){
    const visibleStatus=startupStatus==='error'?'error':loginTransition?'welcome':startupStatus;
    return <StartupScreen theme={theme} status={visibleStatus} onRetry={retryStartup}/>;
  }

  if(logoutTransition) return <LogoutTransition theme={theme}/>;

  if(!user){
    return (
      <Auth
        onLogin={handleLoginSuccess}
      />
    );
  }


  const titles={
    home:isSuperAdmin(user.role)
      ? ['System and Facility Management','System oversight, facility configuration, and weekly schedule control.']
      : String(user.role||'').toUpperCase()==='ADMIN'
        ? ['Reservation Approval and Monitoring','Teacher reservation requests, room usage, and daily reservation operations.']
        : ['Overview','A clear view of your campus activity.'],

    calendar:[
      'Room calendar',
      'See recurring schedules and reservation activity.'
    ],

    rooms:[
      'Available Rooms',
      'See which rooms are available right now and request a reservation.'
    ],


    reservations:isSuperAdmin(user.role)
      ? ['Reservation oversight','Read-only reservation records for overall system monitoring.']
      : String(user.role||'').toUpperCase()==='ADMIN'
        ? ['Reservations','Monitor reservation activity and status across campus.']
        : ['My reservations','Track your submitted requests, approvals, and reservation history.'],

    requests:[
      'Teacher reservation requests',
      'Approve or reject Teacher requests and monitor their status.'
    ],

    'room-usage':[
      'Room Usage Check',
      'Verify scheduled rooms and record actual usage.'
    ],

    'user-management':[
      'User Management',
      'Create and review Teacher and Admin accounts.'
    ],

    'facility-management':['Facility management','Manage official facilities, room details, and availability configuration.'],
    'schedule-maker':['Schedule Maker','Create and manage weekly room schedules for campus facilities.'],
    'system-settings':['System settings','Manage global account capacity and reservation operating hours.'],
    'audit-log':['Audit logs','Review system changes and administrative activity.'],

    profile:[
      'Profile',
      'Account details and access settings.'
    ],

    'person-finder':[
      'Person Finder',
      'Search registered personnel and view earlier, current, and upcoming scheduled room locations.'
    ],

    'search-results':[
      'Search results',
      'Find rooms, available spaces, people, and RÉROOM pages.'
    ]
  };


  let content;


  if(tab==='home')
    content=isSuperAdmin(user.role)
      ? <SuperAdminDashboard rooms={rooms} reservations={reservations} weekly={weekly} setTab={setTab} onRefresh={load} loading={loading}/>
      : String(user.role||'').toUpperCase()==='ADMIN'
        ? <AdminDashboard rooms={rooms} reservations={reservations} weekly={weekly} setTab={setTab} onRefresh={load} loading={loading}/>
        : (
        <Overview
          user={user}
          rooms={rooms}
          reservations={reservations}
          weekly={weekly}
          setTab={setTab}
        />
      );


  if(tab==='rooms')
    content=(
      <Rooms
        rooms={rooms}
        user={user}
        weekly={weekly}
        reservations={reservations}
        onBook={openBooking}
        focusRoomId={searchFocusRoomId}
        focusRoomKey={searchFocusRoomKey}
      />
    );


  if(tab==='calendar')
    content=(
      <Calendar
        rooms={rooms}
        reservations={reservations}
        weekly={weekly}
        user={user}
        onBook={openBooking}
        focusInstructor={calendarInstructorFocus}
        onClearInstructorSearch={()=>setCalendarInstructorFocus(null)}
      />
    );


  if(tab==='reservations')
    content=(
      <Reservations
        reservations={reservations}
        user={user}
        onEdit={setEditing}
        onDelete={remove}
        onRefresh={load}
        requestConfirmation={requestConfirmation}
        focusId={focusReservationId}
        initialSearch={reservationsSearchQuery}
      />
    );


  if(
    tab==='requests' &&
    String(user.role||'').toUpperCase()==='ADMIN'
  )
    content=(
      <Requests
        reservations={reservations}
        user={user}
        onDecision={decision}
        onEdit={setEditing}
        focusId={focusReservationId}
      />
    );


  if(tab==='room-usage' && hasAdminAccess(user.role))
    content=(<RoomUsageCheck user={user} requestConfirmation={requestConfirmation}/>);


  if(tab==='user-management' && isSuperAdmin(user.role))
    content=(<UserManagement initialSearch={userSearchQuery} currentUser={user}/>);

  if(isSuperAdmin(user.role) && ['facility-management','schedule-maker','system-settings','audit-log'].includes(tab)) {
    const sectionByTab={'facility-management':'facilities','schedule-maker':'schedules','system-settings':'settings','audit-log':'audit'};
    content=<SuperAdminConsole api={api} initialSection={sectionByTab[tab]}/>;
  }

  if(tab==='person-finder')
    content=(<PersonFinder user={user} initialSearch={personFinderSearchQuery}/>);

  if(tab==='search-results')
    content=(<SearchResultsPage query={searchPageQuery} user={user} onSelect={handleGlobalSearchSelect}/>);


  if(tab==='profile')
    content=(
      <Profile
        user={user}
        onStartGuide={startOnboardingGuide}
        onboardingPreferenceError={onboardingPreferenceError}
        onLogout={()=>requestConfirmation({title:'Log out of RÉROOM?',description:'Are you sure you want to log out of your account?',confirmLabel:'LOG OUT',severity:'normal',action:performLogout})}
      />
    );


  return (
    <>
      <div className={`app-shell ${theme==='dark' ? 'dark-mode' : ''} ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>

      {isSuperAdmin(user.role) ? (
        <SuperAdminSidebar
          tab={tab}
          setTab={setTab}
          user={user}
          onLogout={()=>requestConfirmation({title:'Log out of RÉROOM?',description:'Are you sure you want to log out of your account?',confirmLabel:'LOG OUT',severity:'normal',action:performLogout})}
          mobileOpen={mobile}
          setMobileOpen={setMobile}
          sidebarCollapsed={sidebarCollapsed}
          setSidebarCollapsed={setSidebarCollapsed}
        />
      ) : String(user.role||'').toUpperCase()==='ADMIN' ? (
        <AdminSidebar
          tab={tab}
          setTab={setTab}
          user={user}
          onLogout={()=>requestConfirmation({title:'Log out of RÉROOM?',description:'Are you sure you want to log out of your account?',confirmLabel:'LOG OUT',severity:'normal',action:performLogout})}
          mobileOpen={mobile}
          setMobileOpen={setMobile}
          sidebarCollapsed={sidebarCollapsed}
          setSidebarCollapsed={setSidebarCollapsed}
        />
      ) : (
        <Sidebar
          tab={tab}
          setTab={setTab}
          user={user}
          onLogout={()=>requestConfirmation({title:'Log out of RÉROOM?',description:'Are you sure you want to log out of your account?',confirmLabel:'LOG OUT',severity:'normal',action:performLogout})}
          mobileOpen={mobile}
          setMobileOpen={setMobile}
          sidebarCollapsed={sidebarCollapsed}
          setSidebarCollapsed={setSidebarCollapsed}
        />
      )}


      <main className="main">

        <Topbar
          title={titles[tab]?.[0]||'RÉROOM'}
          subtitle={titles[tab]?.[1]||''}
          user={user}
          onMenu={()=>setMobile(true)}
          onRefresh={load}
          loading={loading}
          theme={theme}
          onToggleTheme={()=>{
            setTheme(
              current=>current==='dark'
                ? 'light'
                : 'dark'
            );
          }}
          notifications={notifications}
          unreadCount={unreadNotifications}
          notificationsOpen={notificationsOpen}
          onNotificationOpen={()=>{setNotificationsOpen(v=>!v);if(!notificationsOpen)loadNotifications();}}
          onNotificationClose={handleNotificationClose}
          onMarkAllRead={markAllNotificationsRead}
          onSearchSelect={handleGlobalSearchSelect}
          onSearchSubmit={handleGlobalSearchSubmit}
        />


        {error && (
          <div className="global-error">

            <CircleAlert/>

            {error}

            <button
              onClick={load}
            >
              Retry
            </button>

          </div>
        )}


        <div key={tab} className="orgroom-page-transition">
          {content}
        </div>

      </main>


      {booking && (
        <ReservationModal
          room={booking.room}
          onSelectRoom={selected=>setBooking(current=>current?({...current,room:{...current.room,...selected,type:current.room.type}}):current)}
          initialDate={booking.initialDate}
          initialTimeSlot={booking.initialTimeSlot}
          user={user}
          onClose={()=>setBooking(null)}
          requestConfirmation={requestConfirmation}
          onCreated={r=>{
            setReservations(
              x=>[r,...x]
            );

            setBooking(null);
            setTab('reservations');
          }}
        />
      )}


      {editing && (
        <EditModal
          reservation={editing}
          onClose={()=>setEditing(null)}
          requestConfirmation={requestConfirmation}
          onSave={saveEdit}
        />
      )}

      {decisionHistory && isSuperAdmin(user.role) && (
        <div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setDecisionHistory(null);}}>
          <section className="modal sa-history-modal" role="dialog" aria-modal="true" aria-labelledby="sa-history-title">
            <div className="modal-head"><div><span className="eyebrow">SUPER ADMIN RECORD</span><h3 id="sa-history-title">Decision history · {decisionHistory.reservation.id}</h3><p>{decisionHistory.reservation.roomName} · {decisionHistory.reservation.date} · {decisionHistory.reservation.timeSlot}</p></div><button className="icon-btn" onClick={()=>setDecisionHistory(null)} aria-label="Close history"><X/></button></div>
            <div className="sa-history-list">{decisionHistory.rows.map(row=><article key={row.id}><div><b>{row.fromStatus || 'CREATED'} → {row.toStatus}</b><span>{row.actionType.replaceAll('_',' ')}</span></div><p>{row.actorName} · {row.actorRole}</p>{row.reason && <small>{row.reason}</small>}<time>{formatManilaDateTime(row.createdAt)}</time></article>)}{!decisionHistory.rows.length && <p>No decision history has been recorded for this reservation yet.</p>}</div>
          </section>
        </div>
      )}

      <ReservationReminderCenter reservations={reservations} user={user}/>

      <MobileBottomNav
        tab={tab}
        setTab={setTab}
        user={user}
      />

      {['TEACHER','ADMIN'].includes(String(user?.role||'').toUpperCase()) && <ChatWidget
        api={api}
        user={user}
        theme={theme}
        open={chatOpen}
        onOpenChange={setChatOpen}
        selectedConversationId={chatConversationId}
        onSelectConversation={setChatConversationId}
      />}

      <OnboardingGuide
        tour={onboardingTour}
        user={user}
        theme={theme}
        setTab={setTab}
        onStepChange={stepIndex=>setOnboardingTour(current=>current?{...current,stepIndex}:current)}
        onClose={closeOnboardingGuide}
      />
      {guideLibraryOpen && <OnboardingGuideLibrary
        role={user.role}
        progress={pageGuideState.progress}
        onSelect={startManualPageGuide}
        onClose={()=>setGuideLibraryOpen(false)}
      />}

    </div>
      <ConfirmationDialog
        open={Boolean(confirmation)}
        title={confirmation?.title||''}
        description={confirmation?.description||''}
        confirmLabel={confirmation?.confirmLabel||'CONFIRM'}
        cancelLabel={confirmation?.cancelLabel||'CANCEL'}
        severity={confirmation?.severity||'normal'}
        loading={Boolean(confirmation?.loading)}
        error={confirmation?.error||''}
        onCancel={closeConfirmation}
        onConfirm={runConfirmation}
      />
    </>
  );
}
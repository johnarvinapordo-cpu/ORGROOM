import React, { useEffect, useMemo, useState } from 'react';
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
import OnboardingGuide, { OnboardingGuideLibrary, getPageGuideForTab, getPageGuidesForRole } from './OnboardingGuide.jsx';
import { parseApiTimestamp, formatManilaTime, formatManilaDate, formatManilaDateTime, manilaTodayISO, manilaCurrentMinutes } from './utils/time.js';
import {
  RESERVATION_WINDOW_START_MINUTES,
  RESERVATION_WINDOW_END_MINUTES,
  RESERVATION_WINDOW_MESSAGE,
  RESERVATION_WINDOW_SYNC_ERROR,
  isWithinReservationWindow
} from '../shared/reservation-window.js';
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
        ]
      : [
          ['home','Overview',LayoutDashboard],
          ['calendar','Calendar',CalendarDays],
          ['rooms','Available Rooms',DoorOpen],
          ['reservations','My reservations',ClipboardList],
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
  const items = hasAdminAccess(user.role)
    ? [
        ['home','Home',LayoutDashboard],
        ['requests','Requests',ShieldCheck],
        ['reservations','Reservations',ClipboardList],
        ['rooms','Available Rooms',DoorOpen],
        ['room-usage','Usage Check',ShieldCheck],
        ['user-management','Users',Users],
        ...(isSuperAdmin(user.role) ? [['system-oversight','System',Crown]] : []),
        ['profile','Profile',UserRound]
      ]
    : [
        ['home','Home',LayoutDashboard],
        ['calendar','Calendar',CalendarDays],
        ['rooms','Available Rooms',DoorOpen],
        ['reservations','Reservations',ClipboardList],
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
    ['requests','Pending requests',ShieldCheck],
    ['reservations','Reservations',ClipboardList],
    ['rooms','Facilities',DoorOpen],
    ['calendar','Room calendar',CalendarDays],
    ['room-usage','Room Usage Check',ShieldCheck],
    ['user-management','User Management',Users],
    ...(isSuperAdmin(user.role) ? [['system-oversight','System oversight',Crown]] : []),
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
            <span>Admin control center</span>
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

        <div className={`admin-role-badge ${isSuperAdmin(user.role) ? 'admin-role-badge-super' : ''}`}>
          {isSuperAdmin(user.role) ? <Crown/> : <ShieldCheck/>}
          <span>{isSuperAdmin(user.role)?'Super Administrator':'Administrator'}</span>
        </div>
      </div>

      <div className="side-label">Management</div>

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
        <span>OPERATIONS</span>
        <b>Keep campus spaces moving.</b>
        <p>Review requests, monitor rooms, and manage reservations from one place.</p>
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

function NotificationCenter({notifications=[],unreadCount=0,onClose}){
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
        <button className="icon-btn notification-close" onClick={()=>onClose?.()} title="Close notifications" aria-label="Close notifications"><X/></button>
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

  const pending=reservations.filter(r=>r.status==='PENDING');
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
          <h2>Operations control center</h2>
          <p>Monitor campus room activity, review requests, and keep reservations moving.</p>
        </div>

        <div className="admin-header-actions">
          <button className="outline-btn" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={loading?'spin':''}/>
            Refresh data
          </button>
          <button className="primary-btn" onClick={()=>setTab('requests')}>
            <ShieldCheck/>
            Review requests
          </button>
        </div>
      </section>

      <div className="admin-stat-grid">
        <div className="admin-stat-card admin-stat-alert" onClick={()=>setTab('requests')}>
          <div className="admin-stat-icon"><ShieldCheck/></div>
          <div>
            <span>Pending requests</span>
            <strong>{pending.length}</strong>
            <small>Requires admin review</small>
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
              <h3>Requests needing attention</h3>
              <p>Review the newest reservation requests first.</p>
            </div>
            <button className="text-btn" onClick={()=>setTab('requests')}>
              Open queue <ChevronRight/>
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
            <span><b>Manage facilities</b><small>{rooms.length} rooms in the system</small></span>
            <ChevronRight/>
          </button>

          <button className="admin-action-card" onClick={()=>setTab('reservations')}>
            <span className="admin-action-icon"><ClipboardList/></span>
            <span><b>Reservation management</b><small>{reservations.length} reservation records</small></span>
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

    </div>
  );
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
  user,
  onClose,
  onCreated,
  requestConfirmation
}){

  const [form,setForm]=useState({
    ...emptyForm,
    date:initialDate || localTodayISO(),
    orgName:user.org,
    eventType:'Academic Lecture',
    attendees:30
  });
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [duplicateConflicts,setDuplicateConflicts]=useState([]);
  const isClassroom = String(room?.type || '').trim().toLowerCase() === 'classroom';
  const effectiveCapacity = isClassroom ? 55 : (room?.capacity == null ? null : Number(room.capacity));
  const [schedule,setSchedule]=useState({weekly:[],reservations:[]});
  const [scheduleSegments,setScheduleSegments]=useState([]);
  const [scheduleLoading,setScheduleLoading]=useState(false);
  const [scheduleError,setScheduleError]=useState('');
  const initialForm=useMemo(()=>({
    ...emptyForm,
    date:initialDate || localTodayISO(),
    orgName:user.org,
    eventType:'Academic Lecture',
    attendees:30
  }),[user.org,user.role,initialDate]);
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

  if (!room?.id || !form.date) return;

  let firstLoad = true;

  const refreshSchedule = async () => {
    if (firstLoad) setScheduleLoading(true);

    try {
      const data = await api(
        `/api/room-schedule?facilityId=${encodeURIComponent(room.id)}&date=${encodeURIComponent(form.date)}`
      );

      if (cancelled) return;

      setSchedule({
        weekly: data.weekly || [],
        reservations: data.reservations || []
      });

      const serverWindowMatches =
        Number(data.operatingStart) === RESERVATION_WINDOW_START_MINUTES &&
        Number(data.operatingEnd) === RESERVATION_WINDOW_END_MINUTES;

      setScheduleSegments(
        Array.isArray(data.segments) ? data.segments : []
      );

      if (!serverWindowMatches) {
        setScheduleError(RESERVATION_WINDOW_SYNC_ERROR);
        return;
      }

      setScheduleError('');
    } catch (e) {
      if (cancelled) return;

      setScheduleError(
        e.message || 'Unable to refresh the room schedule.'
      );

      if (firstLoad) {
        setSchedule({ weekly: [], reservations: [] });
        setScheduleSegments([]);
      }
    } finally {
      if (!cancelled && firstLoad) {
        setScheduleLoading(false);
      }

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
    if(!requestedDuration||scheduleLoading||scheduleError||!scheduleSegments.length)return [];
    const today=localTodayISO();
    const now=new Date();
    const currentMinute=manilaCurrentMinutes(now);
    return scheduleSegments
      .filter(segment=>segment.status==='AVAILABLE')
      .map(segment=>{
        const start=Math.max(segment.start,form.date===today?currentMinute:operatingStart);
        const end=Math.min(segment.end,operatingEnd);
        return {start,end,duration:end-start};
      })
      .filter(g=>g.end>g.start&&g.duration>=requestedDuration)
      .filter(g=>!(requestedStart<g.end&&g.start<requestedEnd))
      .slice(0,5);
  },[requestedDuration,scheduleSegments,scheduleLoading,scheduleError,requestedStart,requestedEnd,form.date,operatingStart,operatingEnd]);

  const useSuggestedTime=(item)=>{
    set('startTime',toClock(item.start));
    set('endTime',toClock(Math.min(item.start+requestedDuration,item.end)));
    setError('');
  };

  const submit = async (e, confirmDuplicateConflict = false) => {
    e?.preventDefault?.();
    setError('');

    const a = parseTime(form.startTime);
    const b = parseTime(form.endTime);
    const attendeeCount = Number(form.attendees);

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

    if (!Number.isFinite(attendeeCount) || attendeeCount < 1) {
      setError(isClassroom ? 'Enter a whole number of students from 1 to 55.' : 'Enter at least one attendee.');
      return;
    }

    if (isClassroom && (!Number.isInteger(attendeeCount) || attendeeCount > 55)) {
      setError('This classroom can accommodate a maximum of 55 students. Please reduce the number of students or select another suitable facility.');
      return;
    }

    if (!isClassroom && effectiveCapacity && attendeeCount > effectiveCapacity) {
      setError(`This facility can accommodate up to ${effectiveCapacity} people.`);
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
              {isClassroom ? ' · Capacity: 55 students' : (effectiveCapacity != null ? ` · ${effectiveCapacity} people` : '')}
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
              {isClassroom ? 'Number of Students' : 'Attendees'}
              <input
                type="number"
                min="1"
                max={effectiveCapacity || undefined}
                step="1"
                inputMode="numeric"
                value={form.attendees}
                onChange={e=>set('attendees',e.target.value)}
                required
              />
              {isClassroom && <small className="field-help">Classroom capacity: 55 students. Enter a whole number.</small>}
            </label>
            <label>Start time<input value={form.startTime} onChange={e=>set('startTime',e.target.value)} placeholder="09:00 AM" required/></label>
            <label>End time<input value={form.endTime} onChange={e=>set('endTime',e.target.value)} placeholder="10:00 AM" required/></label>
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
              {recommendations.length?<div className="suggestion-list">{recommendations.map((item,i)=><div className="suggestion-card" key={`${item.start}-${item.end}`}><div className="suggestion-time"><CheckCircle2/><div><b>{toClock(item.start)} – {toClock(Math.min(item.start+requestedDuration,item.end))}</b><span>Available for {Math.floor(item.duration/60)}h{item.duration%60?` ${item.duration%60}m`:''}</span></div></div><button type="button" className="text-btn" onClick={()=>useSuggestedTime(item)}>Use this time <ChevronRight/></button></div>)}</div>:<div className="suggestion-empty"><Sparkles/><span>{availability.state==='UNAVAILABLE'?'No available gap currently matches the requested duration. Try a shorter duration or another date.':'Enter a valid duration to see real available gaps.'}</span></div>}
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
  weekly,
  onBook,
  focusInstructor=null,
  onClearInstructorSearch
}){

  const todayISO=manilaTodayISO();
  const [todayYear,todayMonth,todayDay]=todayISO.split('-').map(Number);
  const today=new Date(Date.UTC(todayYear,todayMonth-1,todayDay,12));

  const toLocalISO=(value)=>{
    const d=value instanceof Date ? value : new Date(value);
    const y=d.getUTCFullYear();
    const m=String(d.getUTCMonth()+1).padStart(2,'0');
    const day=String(d.getUTCDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  };

  const [selectedDate,setSelectedDate]=useState(today);
  const [viewMonth,setViewMonth]=useState(
    new Date(Date.UTC(todayYear,todayMonth-1,1,12))
  );
  const [expandedBuilding,setExpandedBuilding]=useState(null);

  const selectedISO=toLocalISO(selectedDate);
  const validRooms=rooms
    .filter(room=>!isBuildingOnlyFacility(room))
    .map(room=>roomDisplayData(room));

  const grouped=groupRoomsByBuilding(validRooms);

  const schedulesForDate=(dateISO)=>{
    const date=new Date(`${dateISO}T12:00:00Z`);
    const dayName=date.toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'});

    return weekly.filter(
      schedule=>{
        if(schedule.dayOfWeek!==dayName) return false;
        if(schedule.termStart && dateISO < schedule.termStart) return false;
        if(schedule.termEnd && dateISO > schedule.termEnd) return false;
        return true;
      }
    );
  };

  const reservationsForDate=(dateISO)=>reservations.filter(
    reservation=>
      reservation.date===dateISO &&
      (
        reservation.status==='APPROVED' ||
        reservation.status==='PENDING'
      )
  );

  const parseTimeValue=(value)=>{
    const text=String(value||'').trim();
    const m=text.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);

    if(!m) return NaN;

    let hour=Number(m[1]);
    const minute=Number(m[2]);
    const meridiem=m[3]?.toUpperCase();

    if(minute>59) return NaN;

    if(meridiem){
      if(hour<1 || hour>12) return NaN;
      if(meridiem==='PM' && hour!==12) hour+=12;
      if(meridiem==='AM' && hour===12) hour=0;
    }

    return hour*60+minute;
  };

  const reservationIntervals=(reservation)=>{
    const parts=String(reservation.timeSlot||'').split(/\s*(?:-|–|—|to)\s*/i);
    if(parts.length<2) return [];

    const start=parseTimeValue(parts[0]);
    const end=parseTimeValue(parts[1]);

    if(Number.isNaN(start) || Number.isNaN(end) || end<=start)
      return [];

    return [[start,end]];
  };

  const mergeIntervals=(intervals)=>{
    const sorted=intervals
      .filter(([start,end])=>Number.isFinite(start)&&Number.isFinite(end)&&end>start)
      .sort((a,b)=>a[0]-b[0]);

    const merged=[];

    sorted.forEach(([start,end])=>{
      const last=merged[merged.length-1];

      if(!last || start>last[1])
        merged.push([start,end]);
      else
        last[1]=Math.max(last[1],end);
    });

    return merged;
  };

  const roomAvailability=(room,dateISO=selectedISO)=>{
    const result=availabilityForRoom(room,{weekly,reservations,dateISO,calendarIndicators:true});
    const merged=mergeIntervals(result.intervals.map(([start,end])=>[start,end]));
    if(result.status==='UNAVAILABLE') return {key:'unavailable',label:'Not Available',className:'calendar-availability-unavailable',intervals:merged};
    const operatingStart = RESERVATION_WINDOW_START_MINUTES;
const operatingEnd = RESERVATION_WINDOW_END_MINUTES;
    const covered=merged.reduce((sum,[start,end])=>sum+Math.max(0,Math.min(end,operatingEnd)-Math.max(start,operatingStart)),0);
    if(covered>=operatingEnd-operatingStart) return {key:'unavailable',label:'Not Available',className:'calendar-availability-unavailable',intervals:merged};
    if(merged.length) return {key:'limited',label:'Limited Availability',className:'calendar-availability-limited',intervals:merged};
    return {key:'available',label:'Available',className:'calendar-availability-available',intervals:[]};
  };

  const groupedFacilityRooms=grouped
    .map(([buildingName,buildingRooms])=>[
      buildingName,
      buildingRooms.map(room=>({
        room,
        availability:roomAvailability(room)
      }))
    ]);

  const availabilityCounts=groupedFacilityRooms.reduce(
    (totals,[,buildingRooms])=>{
      buildingRooms.forEach(({availability})=>{
        totals[availability.key]+=1;
      });
      return totals;
    },
    {available:0,limited:0,unavailable:0}
  );

  const dayAvailability=(dateISO)=>{
    const statuses=validRooms.map(room=>roomAvailability(room,dateISO).key);

    if(!statuses.length) return null;
    if(statuses.every(status=>status==='unavailable')) return 'unavailable';
    if(statuses.some(status=>status!=='available')) return 'limited';
    return 'available';
  };

  const monthLabel=viewMonth.toLocaleDateString(
    'en-US',
    {month:'long',year:'numeric',timeZone:'UTC'}
  );

  const firstDay=new Date(Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth(),1)).getUTCDay();
  const daysInMonth=new Date(
    Date.UTC(viewMonth.getUTCFullYear(),viewMonth.getUTCMonth()+1,0)
  ).getUTCDate();

  const calendarCells=[];
  const totalCalendarCells=Math.ceil((firstDay+daysInMonth)/7)*7;

  for(let index=0;index<totalCalendarCells;index++){
    const dayNumber=index-firstDay+1;

    if(dayNumber<1 || dayNumber>daysInMonth){
      calendarCells.push(null);
      continue;
    }

    const cellDate=new Date(Date.UTC(
      viewMonth.getUTCFullYear(),
      viewMonth.getUTCMonth(),
      dayNumber,
      12
    ));

    const cellISO=toLocalISO(cellDate);
    const isToday=cellISO===toLocalISO(today);
    const isSelected=cellISO===selectedISO;

    calendarCells.push({
      date:cellDate,
      iso:cellISO,
      day:dayNumber,
      isToday,
      isSelected,
      availability:dayAvailability(cellISO)
    });
  }

  const selectDate=(cellDate)=>{
    setSelectedDate(cellDate);
  };

  const changeMonth=(offset)=>{
    const nextMonth=new Date(Date.UTC(
      viewMonth.getUTCFullYear(),
      viewMonth.getUTCMonth()+offset,
      1,
      12
    ));

    setViewMonth(nextMonth);
    setSelectedDate(nextMonth);
  };

  return (
    <div className="page">

      <div className="page-heading" data-guide-target="calendar-heading">

        <div>
          <span className="eyebrow">
            AVAILABILITY
          </span>

          <h2>
            Room calendar
          </h2>

          <p>
            Select a date to see facilities and rooms with availability.
          </p>
        </div>

        <div className="calendar-availability-legend">
          <span>Availability</span>
          <span><i className="availability-dot available"/>Available</span>
          <span><i className="availability-dot limited"/>Limited</span>
          <span><i className="availability-dot unavailable"/>Not available</span>
        </div>

      </div>

      {focusInstructor && (
        <section className="calendar-instructor-search-match" aria-live="polite">
          <div>
            <span className="eyebrow">TIMETABLE MATCH</span>
            <strong>{focusInstructor.title}</strong>
            <p>{focusInstructor.description}</p>
          </div>
          <button type="button" className="text-btn" onClick={onClearInstructorSearch}>Clear <X/></button>
        </section>
      )}

      <section className="monthly-calendar-card" data-guide-target="calendar-month">

        <div className="monthly-calendar-header">
          <button
            className="calendar-month-button"
            onClick={()=>changeMonth(-1)}
            aria-label="Previous month"
            title="Previous month"
          >
            <ChevronLeft/>
          </button>

          <div className="monthly-calendar-title">
            <span className="eyebrow">MONTH</span>
            <h3>{monthLabel}</h3>
          </div>

          <div className="monthly-calendar-actions">
            <button
              className="today-btn"
              onClick={()=>{
                setViewMonth(new Date(Date.UTC(todayYear,todayMonth-1,1,12)));
                setSelectedDate(today);
              }}
            >
              Today
            </button>

            <button
              className="calendar-month-button"
              onClick={()=>changeMonth(1)}
              aria-label="Next month"
              title="Next month"
            >
              <ChevronRight/>
            </button>
          </div>
        </div>

        <div className="monthly-calendar-weekdays">
          {['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map(dayName=>(
            <div key={dayName}>{dayName}</div>
          ))}
        </div>

        <div className="monthly-calendar-grid">
          {calendarCells.map((cell,index)=>
            cell ? (
              <button
                key={cell.iso}
                className={`monthly-calendar-day ${cell.isToday?'is-today':''} ${cell.isSelected?'is-selected':''}`}
                onClick={()=>selectDate(cell.date)}
              >
                <span className="monthly-calendar-day-number">
                  {cell.day}
                </span>
                {cell.isToday && <span className="monthly-calendar-today-label">Today</span>}
                {cell.availability && (
                  <span
                    className={`monthly-calendar-availability ${cell.availability}`}
                    title={
                      cell.availability==='available'
                        ? 'Rooms available'
                        : cell.availability==='limited'
                          ? 'Some rooms have schedules or reservations'
                          : 'Rooms unavailable'
                    }
                  >
                    <i className={`availability-dot ${cell.availability}`} />
                    <span>{cell.availability==='available'?'Available':cell.availability==='limited'?'Limited':'Unavailable'}</span>
                  </span>
                )}
              </button>
            ) : (
              <div
                className="monthly-calendar-day empty"
                key={`empty-${index}`}
              />
            )
          )}
        </div>

      </section>

      <div className="selected-date-banner">
        <div>
          <span className="eyebrow">SELECTED DATE</span>
          <strong>{selectedDate.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})}</strong>
        </div>
        <div className="selected-date-stats">
          <span><b>{availabilityCounts.available}</b> available</span>
          <span><b>{availabilityCounts.limited}</b> limited</span>
          <span><b>{groupedFacilityRooms.length}</b> facilities</span>
        </div>
      </div>

      <div className="calendar-summary">
        <div>
          <CalendarDays/>
          <b>{monthLabel}</b>
          <span>{daysInMonth} days · click any date to check availability</span>
        </div>

        <div>
          <DoorOpen/>
          <b>{availabilityCounts.available}</b>
          <span>rooms fully available</span>
        </div>

        <div>
          <ClipboardList/>
          <b>{availabilityCounts.limited}</b>
          <span>rooms with schedules or reservations</span>
        </div>
      </div>

      <div className="calendar-facilities-heading">
        <div>
          <span className="eyebrow">AVAILABLE FACILITIES</span>
          <h3>Buildings and room availability on {selectedDate.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})}</h3>
        </div>
      </div>

      <div className="calendar-facility-groups">
        {groupedFacilityRooms.map(([buildingName,buildingRooms])=>{
          const isExpanded=expandedBuilding===buildingName;
          const buildingCounts=buildingRooms.reduce(
            (totals,{availability})=>{
              totals[availability.key]+=1;
              return totals;
            },
            {available:0,limited:0,unavailable:0}
          );

          return (
            <section
              className={`calendar-facility-section ${isExpanded?'is-expanded':''}`}
              key={buildingName}
            >
              <button
                type="button"
                className="calendar-facility-header"
                onClick={()=>setExpandedBuilding(current=>current===buildingName?null:buildingName)}
                aria-expanded={isExpanded}
              >
                <div className="calendar-facility-header-main">
                  <span className="calendar-facility-chevron">
                    <ChevronDown/>
                  </span>
                  <div>
                    <span className="eyebrow">BUILDING</span>
                    <h3>{buildingName}</h3>
                  </div>
                </div>

                <div className="calendar-facility-header-meta">
                  <span className="calendar-building-count">
                    {buildingRooms.length} {buildingRooms.length===1?'room':'rooms'}
                  </span>
                  <span className="calendar-building-statuses">
                    {buildingCounts.available>0 && <span><i className="availability-dot available"/>{buildingCounts.available}</span>}
                    {buildingCounts.limited>0 && <span><i className="availability-dot limited"/>{buildingCounts.limited}</span>}
                    {buildingCounts.unavailable>0 && <span><i className="availability-dot unavailable"/>{buildingCounts.unavailable}</span>}
                  </span>
                </div>
              </button>

              <div className="calendar-facility-expand">
                <div className="calendar-room-availability-list">
                  {buildingRooms.map(({room,availability})=>(
                    <article
                      className={`calendar-room-availability ${availability.className}`}
                      key={room.id}
                    >
                      <RoomImage room={room} className="calendar-room-photo"/>

                      <div className="calendar-room-availability-info">
                        <b>{room._displayName}</b>
                        <span>
                          {roomCapacityLabel(room)}
                          {room.type?` · ${room.type}`:''}
                        </span>
                      </div>

                      <div className="calendar-room-availability-status">
                        <i className={`availability-dot ${availability.key}`}/>
                        <span>{availability.label}</span>
                      </div>

                      <button
                        className="text-btn"
                        onClick={()=>onBook(room,selectedISO)}
                      >
                        Request room
                        <ChevronRight/>
                      </button>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {!groupedFacilityRooms.length && (
        <Empty
          icon={CalendarDays}
          text="No facilities have an available room for the selected date."
        />
      )}

    </div>
  );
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
          <h2>All reservations</h2>
          <p>Track status, details, and request history.</p>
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
  onDelete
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


      {(r.status!=='CANCELLED' && r.status!=='REJECTED') && (hasAdminAccess(user.role)||r.status==='PENDING'||(Number(r.userId)===Number(user.id)&&r.status==='APPROVED')) && (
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


/* ============================================================
   REQUESTS
   ============================================================ */

function Requests({
  reservations,
  user,
  onDecision,
  onEdit,
  onOverride,
  onHistory,
  focusId=null
}){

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

  const list=reservations.filter(
    r=>filter==='ALL'||r.status===filter
  );


  return (
    <div className="page">

      <div className="page-heading" data-guide-target="request-review-heading">

        <div>

          <span className="eyebrow">
            ADMIN CONTROL
          </span>

          <h2>
            Reservation requests
          </h2>

          <p>
            Review, approve, or reject campus room requests.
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
                reservations.filter(
                  r=>x==='ALL'||r.status===x
                ).length
              }
            </span>

          </button>
        ))}

      </div>


      <div className="request-list">

        {list.map(r=>{
          const isOwnRequest=Number(r.userId)===Number(user?.id) || (!r.userId && String(r.userEmail||'').toLowerCase()===String(user?.email||'').toLowerCase());
          const requesterRole=String(r.userRole||'teacher').toUpperCase();
          const superAdmin=isSuperAdmin(user?.role);
          const canReview=!isOwnRequest && (superAdmin ? requesterRole!=='SUPER_ADMIN' : requesterRole==='TEACHER');
          const canEdit=superAdmin || requesterRole==='TEACHER' || isOwnRequest;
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
              {r.status==='PENDING' && !canReview && !isOwnRequest && requesterRole==='ADMIN' && !superAdmin && <span className="request-self-note">Awaiting Super Admin review</span>}
              {r.status==='PENDING' && canReview && <>
                <button className="approve-btn" onClick={()=>r.duplicateConflictFlag ? setDuplicateApproval(r) : onDecision(r,'APPROVED')}><Check/>Approve</button>
                <button className="reject-btn" onClick={()=>onDecision(r,'REJECTED')}><X/>Reject</button>
              </>}
              {superAdmin && <>
                <button className="outline-btn sa-request-action" onClick={()=>onHistory(r)} title="View complete decision history">History</button>
                <button className="outline-btn sa-request-action" onClick={()=>onOverride(r)} title="Override this reservation decision">Override</button>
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
                {hasAdminAccess(user.role)
                  ? 'Enabled'
                  : 'Restricted'
                }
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
    const usage=r.usage.status;
    const matchesBuilding=building==='ALL'||r.reservation.building===building;
    const matchesFilter=filter==='ALL'||filter===timeline||filter===usage;
    const hay=`${r.reservation.roomName} ${r.reservation.building} ${r.reservation.userName} ${r.reservation.purpose}`.toLowerCase();
    return matchesBuilding&&matchesFilter&&hay.includes(query.toLowerCase());
  });

  const summary={
    scheduled:records.filter(r=>stateFor(r)==='NOW').length,
    checked:records.filter(r=>r.usage.status==='CHECKED_IN').length,
    unchecked:records.filter(r=>r.usage.status==='NOT_CHECKED').length,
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
    const label=status==='CHECKED_IN'?'Checked In':'Not Used';
    const execute=async()=>{
      let note=record.usage.note||'';
      if(status!=='NOT_CHECKED'){
        const entered=window.prompt('Optional note:',note);
        if(entered!==null) note=entered;
      }
      const usage=await api(`/api/room-usage/${record.reservation.dbId}`,{method:'PUT',body:JSON.stringify({status,note})});
      setRecords(current=>current.map(x=>x.reservation.dbId===record.reservation.dbId?{...x,usage}:x));
    };
    if(status==='NOT_CHECKED'){
      await execute();
      return;
    }
    requestConfirmation({
      title:`Mark ${record.reservation.roomName} as “${label}”?`,
      description:status==='NOT_USED'
        ?'This will record that the approved room reservation was not used.'
        :'This will record that the room was checked in and is being used.',
      confirmLabel:status==='NOT_USED'?'MARK NOT USED':'CHECK IN',
      severity:status==='NOT_USED'?'danger':'normal',
      action:execute
    });
  };

  const addNote=async(record)=>{
    const note=window.prompt('Usage note:',record.usage.note||'');
    if(note===null) return;
    try{
      const usage=await api(`/api/room-usage/${record.reservation.dbId}`,{
        method:'PUT',
        body:JSON.stringify({status:record.usage.status||'NOT_CHECKED',note})
      });
      setRecords(current=>current.map(x=>x.reservation.dbId===record.reservation.dbId?{...x,usage}:x));
    }catch(e){ window.alert(e.message); }
  };

  const usageLabel=(status)=>status==='CHECKED_IN'?'Checked In':status==='NOT_USED'?'Not Used':'Not Checked';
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
        <div className="usage-summary-card checked"><span><CheckCircle2/></span><b>{summary.checked}</b><small>Checked In / In Use</small></div>
        <div className="usage-summary-card unchecked"><span><Clock3/></span><b>{summary.unchecked}</b><small>Not Yet Checked</small></div>
        <div className="usage-summary-card not-used"><span><XCircle/></span><b>{summary.notUsed}</b><small>Marked Not Used</small></div>
      </section>

      <section className="room-usage-toolbar panel" data-guide-target="room-usage-toolbar">
        <div className="usage-search"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search room, requester, or purpose…"/></div>
        <label><span>Building</span><select value={building} onChange={e=>setBuilding(e.target.value)}><option value="ALL">All Buildings</option>{buildings.map(b=><option key={b} value={b}>{b}</option>)}</select></label>
        <label><span>Status</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">All</option><option value="NOW">Now</option><option value="UPCOMING">Upcoming</option><option value="CHECKED_IN">Checked In</option><option value="NOT_USED">Not Used</option><option value="NOT_CHECKED">Not Checked</option><option value="COMPLETED">Completed</option></select></label>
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
                        <span className={`usage-status-badge ${statusClass(record.usage.status)}`}>{record.usage.status==='CHECKED_IN'?<CheckCircle2/>:record.usage.status==='NOT_USED'?<XCircle/>:<Clock3/>}{usageLabel(record.usage.status)}</span>
                        {record.usage.checkedAt && <small>Checked at {formatManilaTime(record.usage.checkedAt)}</small>}
                        {record.usage.checkedBy && <small>by {record.usage.checkedBy}</small>}
                        {record.usage.note && <p>{record.usage.note}</p>}
                        <div className="usage-actions">
                          <button className="usage-check-btn" onClick={()=>saveStatus(record,'CHECKED_IN')}><Check/> Check In</button>
                          <button className="usage-not-used-btn" onClick={()=>saveStatus(record,'NOT_USED')}><X/> Not Used</button>
                          <button className="usage-note-btn" onClick={()=>addNote(record)}>Add note</button>
                          {record.usage.status!=='NOT_CHECKED' && <button className="usage-change-btn" onClick={()=>saveStatus(record,'NOT_CHECKED')}>Change Status</button>}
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
      <div className="page-head" data-guide-target="user-management-heading"><div><span className="eyebrow">{actorIsSuperAdmin?'SUPER ADMIN':'ADMIN'} ONLY</span><h2>User Management</h2><p>{actorIsSuperAdmin?'Create and manage Teacher and Admin accounts. Super Admin accounts are protected from routine account changes.':'Create and manage Teacher accounts only.'}</p></div></div>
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
  const openBooking=(room,date=null)=>setBooking({room,initialDate:date||localTodayISO()});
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

    const allowedTabs=hasAdminAccess(user.role)
      ? new Set(['home','calendar','rooms','reservations','requests','room-usage','user-management','profile','search-results', ...(isSuperAdmin(user.role) ? ['system-oversight'] : [])])
      : new Set(['home','calendar','rooms','reservations','profile','search-results']);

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
          if(hasAdminAccess(user.role) && targetTab==='requests') setTab('requests');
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

  const load=async()=>{

    setLoading(true);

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

      setLoading(false);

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
    const initialize=async()=>{
      setStartupStatus('loading');
      const [dataLoaded]=await Promise.all([load(),loadNotifications()]);
      if(cancelled) return;
      setStartupStatus(dataLoaded?'ready':'error');
      if(dataLoaded){
        dataTimer=setInterval(load,10000);
        notificationTimer=setInterval(loadNotifications,15000);
      }
    };
    initialize();
    return()=>{
      cancelled=true;
      if(dataTimer)clearInterval(dataTimer);
      if(notificationTimer)clearInterval(notificationTimer);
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
        if(hasAdminAccess(user.role)){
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
      }else if(hasAdminAccess(user.role)){
        setUserSearchQuery(item.title||'');
        setTab('user-management');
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
    home:[
      hasAdminAccess(user.role) ? 'Admin dashboard' : 'Overview',
      hasAdminAccess(user.role) ? 'Campus operations and reservation control.' : 'A clear view of your campus activity.'
    ],

    calendar:[
      'Room calendar',
      'See recurring schedules and reservation activity.'
    ],

    rooms:[
      'Available Rooms',
      'See which rooms are available right now and request a reservation.'
    ],


    reservations:[
      hasAdminAccess(user.role) ? 'Reservations' : 'My reservations',
      hasAdminAccess(user.role) ? 'Track and manage campus reservation records.' : 'Track your submitted requests, approvals, and reservation history.'
    ],

    requests:[
      'Requests',
      'Review and manage campus reservations.'
    ],

    'room-usage':[
      'Room Usage Check',
      'Verify scheduled rooms and record actual usage.'
    ],

    'user-management':[
      'User Management',
      'Create and review Teacher and Admin accounts.'
    ],

    'system-oversight':[
      'System oversight',
      'Global configuration, facility authority, reports, and audit history.'
    ],

    profile:[
      'Profile',
      'Account details and access settings.'
    ],

    'search-results':[
      'Search results',
      'Find rooms, available spaces, people, and RÉROOM pages.'
    ]
  };


  let content;


  if(tab==='home')
    content=hasAdminAccess(user.role)
      ? (
        <AdminDashboard
          rooms={rooms}
          reservations={reservations}
          weekly={weekly}
          setTab={setTab}
          onRefresh={load}
          loading={loading}
        />
      )
      : (
        <Overview
          user={user}
          rooms={rooms}
          reservations={reservations}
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
        focusId={focusReservationId}
        initialSearch={reservationsSearchQuery}
      />
    );


  if(
    tab==='requests' &&
    hasAdminAccess(user.role)
  )
    content=(
      <Requests
        reservations={reservations}
        user={user}
        onDecision={decision}
        onEdit={setEditing}
        onOverride={overrideReservation}
        onHistory={viewReservationHistory}
        focusId={focusReservationId}
      />
    );


  if(tab==='room-usage' && hasAdminAccess(user.role))
    content=(<RoomUsageCheck user={user} requestConfirmation={requestConfirmation}/>);


  if(tab==='user-management' && hasAdminAccess(user.role))
    content=(<UserManagement initialSearch={userSearchQuery} currentUser={user}/>);

  if(tab==='system-oversight' && isSuperAdmin(user.role))
    content=(<SuperAdminConsole api={api}/>);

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

      {hasAdminAccess(user.role) ? (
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
          initialDate={booking.initialDate}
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

      <ChatWidget
        api={api}
        user={user}
        theme={theme}
        open={chatOpen}
        onOpenChange={setChatOpen}
        selectedConversationId={chatConversationId}
        onSelectConversation={setChatConversationId}
      />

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
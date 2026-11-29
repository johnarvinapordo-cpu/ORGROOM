import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock3,
  Crown, GraduationCap, ShieldCheck, Sparkles, X
} from 'lucide-react';
import './onboarding-guide.css';

const step = (target, title, body) => ({ target, title, body });
const guide = (id, tab, title, description, steps) => ({ id, tab, title, description, steps });

// The catalogue deliberately mirrors the real RÉROOM navigation. Every guide
// stays within one page; opening another section starts that section's guide.
export const PAGE_GUIDES_BY_ROLE = {
  teacher: [
    guide('dashboard', 'home', 'Dashboard', 'Your overview, notifications, and quick navigation.', [
      step('[data-guide-target="dashboard-overview"]', 'Your dashboard', 'See your reservation activity and important updates here.'),
      step('[data-guide-target="nav-home"]', 'Return to the dashboard', 'Use the sidebar or bottom navigation to return to this overview.'),
      step('[data-guide-target="notifications-button"]', 'Notifications', 'Open this bell to read reservation decisions and other important updates.'),
      step('[data-guide-target="messaging-launcher"]', 'Messages', 'Open Messages here to contact the Admin team and review your conversation.')
    ]),
    guide('available-rooms', 'rooms', 'Available Rooms', 'Find a building, room, and an available time.', [
      step('[data-guide-target="rooms-heading"]', 'Available Rooms', 'This page lists the campus buildings and rooms registered in RÉROOM.'),
      step('[data-guide-target="rooms-search"]', 'Search buildings or rooms', 'Type a building or room name to narrow the list.'),
      step('[data-guide-target="rooms-building-picker"]', 'Choose a building', 'Select a building to see its rooms. Open a room to review its schedule and request it when available.')
    ]),
    guide('calendar', 'calendar', 'Calendar', 'Check dates and room availability.', [
      step('[data-guide-target="calendar-heading"]', 'Room calendar', 'Use the calendar to review room availability and recurring schedules.'),
      step('[data-guide-target="calendar-month"]', 'Choose a date', 'Move between months and select a date to inspect the rooms and schedule indicators.')
    ]),
    guide('my-reservations', 'reservations', 'My Reservations', 'Track requests and reservation decisions.', [
      step('[data-guide-target="reservations-heading"]', 'Your reservations', 'This page keeps your submitted reservations and their latest status.'),
      step('[data-guide-target="reservations-statuses"]', 'Understand the statuses', 'Pending means waiting for review. Approved means confirmed. Rejected means not approved. Cancelled or expired records remain part of your history when supported.')
    ]),
    guide('settings', 'profile', 'Settings & Profile', 'Review your account and preferences.', [
      step('[data-guide-target="profile-hero"]', 'Your account', 'Check your name, email, and authenticated role here. Your role cannot be changed from Profile.'),
      step('[data-guide-target="getting-started"]', 'Replay any guide', 'Use View Guides whenever you need a reminder about another RÉROOM section.')
    ])
  ],
  admin: [
    guide('dashboard', 'home', 'Admin Dashboard', 'Review operational activity and important updates.', [
      step('[data-guide-target="dashboard-overview"]', 'Operations overview', 'Review reservation activity and campus operations from this dashboard.'),
      step('[data-guide-target="nav-home"]', 'Administrative navigation', 'Use these links to open Requests, Reservations, Facilities, Calendar, and other permitted work areas.'),
      step('[data-guide-target="notifications-button"]', 'Notifications', 'Open this bell for reservation decisions and important system updates.'),
      step('[data-guide-target="messaging-launcher"]', 'Messages', 'Use Messages to communicate with Teachers through RÉROOM.')
    ]),
    guide('pending-requests', 'requests', 'Pending Requests', 'Review Teacher reservation requests.', [
      step('[data-guide-target="request-review-heading"]', 'Reservation requests', 'This is your review area. Check the requester, room, date, time, and purpose before deciding.'),
      step('[data-guide-target="request-review-queue"]', 'Filter the request queue', 'Switch between Pending, Approved, Rejected, Cancelled, and All requests.'),
      step('[data-guide-target="request-review-queue"]', 'Your approval authority', 'You may approve or reject Teacher requests. Requests submitted by regular Admins require Super Admin approval; you cannot approve those or your own request.')
    ]),
    guide('reservations', 'reservations', 'Reservations', 'Search and review reservation records.', [
      step('[data-guide-target="reservations-heading"]', 'Reservation records', 'Review reservation details and their current status.'),
      step('[data-guide-target="reservations-filters"]', 'Find a reservation', 'Search by room or requester and filter the list by status.')
    ]),
    guide('facilities', 'rooms', 'Facilities', 'Browse registered rooms and their availability.', [
      step('[data-guide-target="rooms-heading"]', 'Facilities and rooms', 'Browse the registered campus buildings and rooms.'),
      step('[data-guide-target="rooms-search"]', 'Search the facility list', 'Search for a building or room by name.'),
      step('[data-guide-target="rooms-building-picker"]', 'Open a building', 'Select a building to inspect its rooms, availability, and room details.')
    ]),
    guide('calendar', 'calendar', 'Room Calendar', 'Review schedules and reservation activity.', [
      step('[data-guide-target="calendar-heading"]', 'Room calendar', 'The calendar helps you inspect schedules and availability by date.'),
      step('[data-guide-target="calendar-month"]', 'Select a date', 'Move between months and select a date to review availability indicators.')
    ]),
    guide('room-usage', 'room-usage', 'Room Usage Check', 'Review actual usage of approved reservations.', [
      step('[data-guide-target="room-usage-heading"]', 'Usage overview', 'This page shows approved reservations and their usage-check status.'),
      step('[data-guide-target="room-usage-datebar"]', 'Choose a date', 'Select a day to see the approved reservations scheduled for that date.'),
      step('[data-guide-target="room-usage-toolbar"]', 'Filter usage records', 'Search by room or requester, then narrow the list by building or status.')
    ]),
    guide('user-management', 'user-management', 'User Management', 'Create and manage Teacher accounts.', [
      step('[data-guide-target="user-management-heading"]', 'User Management', 'This section lets you manage accounts within your permissions.'),
      step('[data-guide-target="user-management-create"]', 'Create a Teacher account', 'Enter the Teacher details and initial password. Regular Admins can create Teachers only.'),
      step('[data-guide-target="user-management-list"]', 'Review account records', 'Search accounts and use the permitted actions. Admin accounts are protected from regular Admin changes.')
    ]),
    guide('settings', 'profile', 'Settings & Profile', 'Review your account and preferences.', [
      step('[data-guide-target="profile-hero"]', 'Your account', 'Your authenticated Admin role and account details appear here.'),
      step('[data-guide-target="getting-started"]', 'Replay any guide', 'Use View Guides to revisit an explanation for any section you can access.')
    ])
  ],
  super_admin: [
    guide('dashboard', 'home', 'Super Admin Dashboard', 'Review system activity and important updates.', [
      step('[data-guide-target="dashboard-overview"]', 'System overview', 'Start here to review the current operational picture.'),
      step('[data-guide-target="nav-home"]', 'Super Admin navigation', 'Open the operational sections or the separate System oversight console.'),
      step('[data-guide-target="notifications-button"]', 'Notifications', 'Check reservation decisions and important system updates.'),
      step('[data-guide-target="messaging-launcher"]', 'Messages', 'Use the existing messaging feature to communicate with users.')
    ]),
    guide('pending-requests', 'requests', 'Pending Requests', 'Review Teacher and regular Admin reservations.', [
      step('[data-guide-target="request-review-heading"]', 'Reservation review', 'Inspect the requester, room, date, time, and purpose before deciding.'),
      step('[data-guide-target="request-review-queue"]', 'Filter the queue', 'Switch between Pending, Approved, Rejected, Cancelled, and All requests.'),
      step('[data-guide-target="request-review-queue"]', 'Approval hierarchy', 'Teacher requests can be handled by Admin or Super Admin. Regular Admin requests require Super Admin approval. Your own valid reservations are automatically approved after conflict checks.')
    ]),
    guide('reservations', 'reservations', 'Reservations', 'Inspect reservation records and history.', [
      step('[data-guide-target="reservations-heading"]', 'Reservation records', 'Review reservation details and their current status.'),
      step('[data-guide-target="reservations-filters"]', 'Search and filter', 'Find records by reference, room, requester, or status.')
    ]),
    guide('facilities', 'rooms', 'Facilities', 'Browse rooms and review availability.', [
      step('[data-guide-target="rooms-heading"]', 'Facilities and rooms', 'Browse the registered campus buildings and rooms.'),
      step('[data-guide-target="rooms-search"]', 'Search facilities', 'Find a building or room by name.'),
      step('[data-guide-target="rooms-building-picker"]', 'Open a building', 'Select a building to inspect the rooms and their availability. Global facility editing is in System oversight.')
    ]),
    guide('calendar', 'calendar', 'Room Calendar', 'Review the campus room schedule.', [
      step('[data-guide-target="calendar-heading"]', 'Room calendar', 'Review schedules and reservation activity by date.'),
      step('[data-guide-target="calendar-month"]', 'Choose a date', 'Move between months and select a date to inspect availability.')
    ]),
    guide('room-usage', 'room-usage', 'Room Usage Check', 'Review approved room usage.', [
      step('[data-guide-target="room-usage-heading"]', 'Usage overview', 'Review approved reservations and their usage-check status.'),
      step('[data-guide-target="room-usage-datebar"]', 'Select a date', 'Choose the date whose approved room reservations you want to inspect.'),
      step('[data-guide-target="room-usage-toolbar"]', 'Filter records', 'Search by room or requester and filter by building or status.')
    ]),
    guide('user-management', 'user-management', 'User Management', 'Manage Teacher and normal Admin accounts.', [
      step('[data-guide-target="user-management-heading"]', 'Account oversight', 'Manage Teacher and normal Admin accounts. Ordinary account creation cannot create another Super Admin.'),
      step('[data-guide-target="user-management-create"]', 'Create an account', 'Choose Teacher or normal Admin, then enter the account details. The existing account-capacity limit still applies.'),
      step('[data-guide-target="user-management-list"]', 'Manage existing accounts', 'Search, edit, deactivate, and restore eligible accounts. The last active Super Admin is protected.')
    ]),
    guide('system-oversight', 'system-oversight', 'System Oversight', 'Use the Super Admin-only global console.', [
      step('[data-guide-target="system-oversight-heading"]', 'System oversight', 'This console contains system reports, facility and schedule authority, global settings, and audit history.'),
      step('[data-guide-target="sa-tab-overview"]', 'Overview and reports', 'The Overview uses live database records for account, reservation, and facility statistics.'),
      step('[data-guide-target="sa-tab-facilities"]', 'Facility management', 'Review and edit existing facility details, capacity, status, and images.'),
      step('[data-guide-target="sa-tab-schedules"]', 'Weekly schedules', 'Manage global weekly schedule entries while preserving the schedule history.'),
      step('[data-guide-target="sa-tab-settings"]', 'Global settings', 'Manage protected account-capacity and reservation-window settings.'),
      step('[data-guide-target="sa-tab-audit"]', 'Audit history', 'Review recorded administrative actions, actors, affected records, reasons, and timestamps.')
    ]),
    guide('settings', 'profile', 'Settings & Profile', 'Review your account and replay guides.', [
      step('[data-guide-target="profile-hero"]', 'Your Super Admin account', 'Your highest-authority role is read from your authenticated account and cannot be changed here.'),
      step('[data-guide-target="getting-started"]', 'Replay any guide', 'Open View Guides to replay any section guide without changing its automatic completion status.')
    ])
  ]
};

export function getPageGuidesForRole(role) {
  const normalized = String(role || 'teacher').toLowerCase();
  return PAGE_GUIDES_BY_ROLE[normalized] || PAGE_GUIDES_BY_ROLE.teacher;
}

export function getPageGuideForTab(role, tab) {
  return getPageGuidesForRole(role).find(item => item.tab === tab) || null;
}

function visibleElement(selector) {
  if (!selector || typeof document === 'undefined') return null;
  let candidates = [];
  try { candidates = [...document.querySelectorAll(selector)]; } catch { return null; }
  const rendered = candidates.filter(element => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0;
  });
  return rendered.find(element => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  }) || (rendered.length === 1 ? rendered[0] : null);
}

export default function OnboardingGuide({ tour, user, setTab, onClose, onStepChange, theme = 'light' }) {
  const [targetRect, setTargetRect] = useState(null);
  const [targetMissing, setTargetMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const role = String(user?.role || 'teacher').toLowerCase();
  const currentGuide = useMemo(
    () => getPageGuidesForRole(role).find(item => item.id === tour?.guideId) || null,
    [role, tour?.guideId]
  );
  const steps = currentGuide?.steps || [];
  const index = Math.max(0, Math.min(Number(tour?.stepIndex || 0), Math.max(0, steps.length - 1)));
  const currentStep = steps[index];

  useEffect(() => {
    if (!tour || !currentGuide || !currentStep) return undefined;
    if (currentGuide.tab) setTab(currentGuide.tab);
    setTargetRect(null);
    setTargetMissing(false);
    setSaveError('');
    let active = true;
    let timer = null;
    let attempts = 0;
    let target = null;
    let rectTimer = null;

    const updateRect = () => {
      if (!active || !target || !target.isConnected) return;
      const rect = target.getBoundingClientRect();
      setTargetRect({
        top: Math.max(4, rect.top - 7),
        left: Math.max(4, rect.left - 7),
        width: Math.min(window.innerWidth - 8, rect.width + 14),
        height: Math.min(window.innerHeight - 8, rect.height + 14)
      });
    };

    const locate = () => {
      if (!active) return;
      target = visibleElement(currentStep.target);
      if (target) {
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
        rectTimer = window.setTimeout(updateRect, reduceMotion ? 0 : 180);
        return;
      }
      attempts += 1;
      if (attempts < 24) timer = window.setTimeout(locate, 100);
      else setTargetMissing(true);
    };

    timer = window.setTimeout(locate, 80);
    const handleViewportChange = () => updateRect();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
      if (rectTimer) window.clearTimeout(rectTimer);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [tour?.guideId, tour?.stepIndex, currentGuide?.tab, currentStep?.target, setTab]);

  useEffect(() => {
    if (!tour) return undefined;
    const handleKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        resolve('DISMISSED');
      } else if (event.key === 'ArrowRight' && index < steps.length - 1) {
        event.preventDefault();
        onStepChange(index + 1);
      } else if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        onStepChange(index - 1);
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [tour, index, steps.length, onStepChange]);

  if (!tour || !currentGuide || !currentStep) return null;

  function resolve(status) {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    Promise.resolve(onClose(status, tour.mode === 'auto', tour.guideId))
      .catch(error => setSaveError(error?.message || 'The guide status could not be saved. Please try again.'))
      .finally(() => setSaving(false));
  }

  const compact = typeof window !== 'undefined' && window.innerWidth <= 640;
  let cardStyle = {};
  if (targetRect && !compact) {
    const width = Math.min(368, window.innerWidth - 32);
    const estimatedHeight = 265;
    let top = targetRect.top + targetRect.height + 14;
    if (top + estimatedHeight > window.innerHeight - 16) top = targetRect.top - estimatedHeight - 14;
    top = Math.max(16, Math.min(top, window.innerHeight - estimatedHeight - 16));
    const left = Math.max(16, Math.min(targetRect.left, window.innerWidth - width - 16));
    cardStyle = { top, left, width };
  }
  const RoleIcon = role === 'super_admin' ? Crown : role === 'admin' ? ShieldCheck : GraduationCap;
  const progress = `${index + 1} of ${steps.length}`;

  return (
    <div className={`orgroom-tour-layer ${theme === 'dark' ? 'is-dark' : ''}`} aria-live="polite">
      {targetRect && !targetMissing ? (
        <div className="orgroom-tour-spotlight" style={{ top: targetRect.top, left: targetRect.left, width: targetRect.width, height: targetRect.height }} aria-hidden="true"/>
      ) : <div className="orgroom-tour-dim" aria-hidden="true"/>}
      <section className={`orgroom-tour-card ${compact ? 'is-compact' : ''} ${!targetRect || targetMissing ? 'is-centered' : ''}`} style={cardStyle} role="dialog" aria-modal="false" aria-labelledby="orgroom-tour-title" aria-describedby="orgroom-tour-description">
        <div className="orgroom-tour-card-top">
          <span className={`orgroom-tour-brand role-${role}`}><span><RoleIcon size={16}/></span> {currentGuide.title.toUpperCase()} GUIDE</span>
          <button type="button" className="orgroom-tour-close" onClick={() => resolve('DISMISSED')} aria-label="Skip guide" title="Skip guide" disabled={saving}><X size={17}/></button>
        </div>
        <div className="orgroom-tour-progress-copy"><span>STEP {progress.toUpperCase()}</span><span>{Math.round(((index + 1) / steps.length) * 100)}%</span></div>
        <div className="orgroom-tour-progress"><span style={{ width: `${((index + 1) / steps.length) * 100}%` }}/></div>
        <h2 id="orgroom-tour-title">{currentStep.title}</h2>
        <p id="orgroom-tour-description">{currentStep.body}</p>
        {targetMissing && <small className="orgroom-tour-hint">This item is not visible right now. You can continue with the guide using the controls below.</small>}
        {saveError && <div className="orgroom-tour-error" role="alert">{saveError}</div>}
        <div className="orgroom-tour-actions">
          <button type="button" className="orgroom-tour-skip" onClick={() => resolve('DISMISSED')} disabled={saving}>Skip guide</button>
          <div className="orgroom-tour-step-actions">
            <button type="button" className="orgroom-tour-back" onClick={() => onStepChange(index - 1)} disabled={index === 0 || saving}><ChevronLeft size={16}/> Back</button>
            <button type="button" className="orgroom-tour-next" onClick={() => index < steps.length - 1 ? onStepChange(index + 1) : resolve('COMPLETED')} disabled={saving}>{index === steps.length - 1 ? <>Finish <Check size={16}/></> : <>Next <ChevronRight size={16}/></>}</button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function OnboardingGuideLibrary({ role, progress = {}, onSelect, onClose }) {
  const normalized = String(role || 'teacher').toLowerCase();
  const guides = getPageGuidesForRole(normalized);
  const RoleIcon = normalized === 'super_admin' ? Crown : normalized === 'admin' ? ShieldCheck : GraduationCap;
  const statusText = status => status === 'COMPLETED' ? 'Completed' : status === 'DISMISSED' ? 'Skipped' : 'Not opened';
  return (
    <div className="orgroom-guide-library-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="orgroom-guide-library" role="dialog" aria-modal="true" aria-labelledby="orgroom-guide-library-title">
        <header className="orgroom-guide-library-head">
          <span className="orgroom-guide-library-icon"><BookOpen size={19}/></span>
          <div><span className="eyebrow">RÉROOM HELP</span><h2 id="orgroom-guide-library-title">View Guides</h2><p>Choose a section to replay its short guided tour.</p></div>
          <button type="button" className="orgroom-guide-library-close" onClick={onClose} aria-label="Close guide list"><X size={18}/></button>
        </header>
        <div className="orgroom-guide-library-list">
          {guides.map(item => {
            const status = progress[item.id]?.status || progress[item.id] || null;
            return <button type="button" className="orgroom-guide-library-item" key={item.id} onClick={() => onSelect(item.id)}>
              <span className="orgroom-guide-library-item-icon"><RoleIcon size={17}/></span>
              <span className="orgroom-guide-library-item-copy"><b>{item.title}</b><small>{item.description}</small></span>
              <span className={`orgroom-guide-status ${status ? 'is-resolved' : ''}`}>{statusText(status)}</span>
              <ChevronRight size={16}/>
            </button>;
          })}
        </div>
        <footer><Sparkles size={14}/> Replaying a guide does not change its automatic first-visit status.</footer>
      </section>
    </div>
  );
}

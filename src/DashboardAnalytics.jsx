import React, { useMemo } from 'react';
import { BarChart3, TrendingUp, Clock3, CalendarDays, Lightbulb } from 'lucide-react';
import './dashboard-analytics.css';
import { computeAnalytics, WEEKDAYS, STATUS_ORDER } from '../shared/dashboard-analytics.js';

/* ============================================================
   DASHBOARD ANALYTICS
   Descriptive analytics for the Teacher, Admin and Super Admin
   dashboards. Every figure is computed in the browser from the
   records the dashboard already loads (facilities, reservations,
   weekly room schedules). No new endpoint, database table or
   charting package is required.
   ============================================================ */

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS_COLORS = {
  APPROVED: '#159957',
  PENDING: '#d9822b',
  REJECTED: '#d64545',
  EXPIRED: '#98a2b3'
};
const BAR = 'var(--primary)';
const BAR_SOFT = 'var(--muted)';

function hourLabel(hour) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${hour < 12 ? 'a' : 'p'}`;
}

function hourLabelLong(hour) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${hour < 12 ? 'AM' : 'PM'}`;
}

/* ---------- SVG chart primitives ---------- */

function niceAxis(value, fixedMax) {
  if (fixedMax) return { max: fixedMax, step: fixedMax / 4 };
  const steps = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100, 200, 500, 1000];
  const need = Math.max(value, 1) / 4;
  const step = steps.find(n => n >= need) || Math.ceil(need);
  return { max: step * 4, step };
}

function ColumnChart({ labels, values, title, unit = '', color = BAR, highlight = null, decimals = 0, wide = false, fixedMax = null }) {
  const W = wide ? 1040 : 520;
  const H = 230;
  const pad = { l: 38, r: 10, t: 14, b: 30 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const { max, step } = niceAxis(Math.max(...values, 0), fixedMax);
  const slot = innerW / values.length;
  const barW = Math.min(wide ? 44 : 34, slot * 0.64);
  const ticks = [0, 1, 2, 3, 4].map(i => step * i);
  const fmt = n => (decimals ? n.toFixed(decimals) : String(Math.round(n)));
  const summary = labels.map((l, i) => `${l}: ${fmt(values[i])}${unit}`).join(', ');
  return (
    <svg className="rr-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
      {ticks.map(t => {
        const y = pad.t + innerH - (t / max) * innerH;
        return (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} className="grid-line" />
            <text x={pad.l - 6} y={y + 3.5} textAnchor="end" fontSize="10" className="t-muted">{fmt(t)}{unit}</text>
          </g>
        );
      })}
      {values.map((v, i) => {
        const h = (v / max) * innerH;
        const x = pad.l + slot * i + (slot - barW) / 2;
        const y = pad.t + innerH - h;
        const fill = highlight === i ? '#d9822b' : color;
        return (
          <g key={labels[i]}>
            <rect x={x} y={y} width={barW} height={Math.max(h, v > 0 ? 2 : 0)} rx="4" style={{ fill }} />
            {v > 0 && <text x={x + barW / 2} y={y - 4} textAnchor="middle" fontSize="10" fontWeight="600" className="t-soft">{fmt(v)}</text>}
            <text x={x + barW / 2} y={H - 10} textAnchor="middle" fontSize="10" className="t-muted">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

function HorizontalBars({ rows, title, unit = '', color = BAR }) {
  const W = 520;
  const rowH = 38;
  const H = Math.max(rows.length, 1) * rowH + 12;
  const labelW = 190;
  const { max } = niceAxis(Math.max(...rows.map(r => r.value), 0));
  const trackW = W - labelW - 54;
  const summary = rows.map(r => `${r.label}: ${r.value}${unit}`).join(', ');
  return (
    <svg className="rr-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
      {rows.map((row, i) => {
        const y = 6 + i * rowH;
        const w = (row.value / max) * trackW;
        const label = row.label.length > 28 ? `${row.label.slice(0, 27)}…` : row.label;
        return (
          <g key={`${row.label}-${i}`}>
            <text x="0" y={y + 14} fontSize="11" fontWeight="600" className="t-soft">{label}</text>
            {row.sub && <text x="0" y={y + 27} fontSize="9.5" className="t-muted">{row.sub}</text>}
            <rect x={labelW} y={y + 6} width={trackW} height="16" rx="8" className="track" />
            <rect x={labelW} y={y + 6} width={Math.max(w, row.value > 0 ? 6 : 0)} height="16" rx="8" style={{ fill: color }} />
            <text x={labelW + trackW + 8} y={y + 18} fontSize="11" fontWeight="700" className="t-ink">{row.value}{unit}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Donut({ counts, total, title }) {
  const size = 170;
  const r = 62;
  const stroke = 24;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const summary = STATUS_ORDER.map(k => `${k.toLowerCase()}: ${counts[k]}`).join(', ');
  return (
    <svg className="rr-donut" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${title}. ${summary}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="track-ring" strokeWidth={stroke} />
      {total > 0 && STATUS_ORDER.map(key => {
        const len = (counts[key] / total) * c;
        if (!len) return null;
        const el = (
          <circle
            key={key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={STATUS_COLORS[key]}
            strokeWidth={stroke}
            strokeDasharray={`${len} ${c - len}`}
            strokeDashoffset={-offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        );
        offset += len;
        return el;
      })}
      <text x={size / 2} y={size / 2 - 2} textAnchor="middle" fontSize="26" fontWeight="800" className="t-ink">{total}</text>
      <text x={size / 2} y={size / 2 + 16} textAnchor="middle" fontSize="10" className="t-muted">reservations</text>
    </svg>
  );
}

/* ---------- panels ---------- */

function ChartPanel({ eyebrow, title, subtitle, children, wide = false }) {
  return (
    <section className={`panel rr-chart-panel${wide ? ' wide' : ''}`}>
      <div className="rr-chart-head">
        <span className="eyebrow">{eyebrow}</span>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Insight({ icon: Icon, label, value, note }) {
  return (
    <div className="rr-insight">
      <span className="rr-insight-icon"><Icon /></span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        {note && <em>{note}</em>}
      </div>
    </div>
  );
}

function StatusLegend({ counts }) {
  return (
    <div className="rr-legend">
      {STATUS_ORDER.map(key => (
        <div key={key}>
          <span><i style={{ background: STATUS_COLORS[key] }} />{key.charAt(0) + key.slice(1).toLowerCase()}</span>
          <b>{counts[key]}</b>
        </div>
      ))}
    </div>
  );
}

function minutesText(minutes) {
  if (minutes == null) return 'Not enough decisions yet';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * role: 'TEACHER' | 'ADMIN' | 'SUPER_ADMIN'
 * For teachers the caller passes only that teacher's own reservations.
 */
export default function DashboardAnalytics({ role = 'TEACHER', rooms, reservations, weekly }) {
  const data = useMemo(
    () => computeAnalytics({ rooms, reservations, weekly }),
    [rooms, reservations, weekly]
  );
  const isTeacher = role === 'TEACHER';
  const isSuper = role === 'SUPER_ADMIN';
  const { insights } = data;
  const scope = isTeacher ? 'your' : 'all';
  const startHourIdx = insights.peakRequestHour == null ? null : data.hours.indexOf(insights.peakRequestHour);
  const quietIdx = insights.quietestScheduleHour == null ? null : data.hours.indexOf(insights.quietestScheduleHour);
  const busyIdx = insights.busiestScheduleHour == null ? null : data.hours.indexOf(insights.busiestScheduleHour);

  return (
    <section className="rr-analytics" aria-label="Data analytics" data-guide-target="dashboard-analytics">
      <div className="rr-analytics-head">
        <div>
          <span className="eyebrow">DATA ANALYTICS</span>
          <h3>{isTeacher ? 'Your reservation activity and best times to request' : 'Reservation demand and room availability'}</h3>
          <p>Descriptive analytics computed from {scope} reservation records and the weekly room schedule. Figures update when the dashboard is refreshed.</p>
        </div>
        <BarChart3 className="rr-analytics-mark" />
      </div>

      <div className="rr-insight-grid">
        {!isTeacher && (
          <Insight
            icon={TrendingUp}
            label="Approval rate"
            value={data.approvalRate == null ? 'No decisions yet' : `${data.approvalRate}%`}
            note={`Average decision time: ${minutesText(data.averageDecisionMinutes)}`}
          />
        )}
        <Insight
          icon={CalendarDays}
          label="Busiest request day"
          value={insights.peakRequestDay || 'No data yet'}
          note={data.total ? `${data.total} reservation record${data.total === 1 ? '' : 's'} analysed` : 'Appears after the first reservation'}
        />
        <Insight
          icon={Clock3}
          label="Most requested start hour"
          value={insights.peakRequestHour == null ? 'No data yet' : hourLabelLong(insights.peakRequestHour)}
          note={startHourIdx != null && startHourIdx >= 0 ? `${data.byStartHour[startHourIdx]} request${data.byStartHour[startHourIdx] === 1 ? '' : 's'} start in this hour` : undefined}
        />
        {data.hasSchedule && (
          <Insight
            icon={Lightbulb}
            label="Best hour to look for a free room (8 AM to 5 PM)"
            value={hourLabelLong(insights.quietestScheduleHour)}
            note={`${data.occupancyByHour[quietIdx]}% of facilities are in class at this hour on average, against ${data.occupancyByHour[busyIdx]}% at ${hourLabelLong(insights.busiestScheduleHour)}. Quietest day: ${insights.quietestScheduleDay}.`}
          />
        )}
      </div>

      <div className="rr-chart-grid">
        <ChartPanel eyebrow="STATUS" title="Reservation status" subtitle={isTeacher ? 'Outcome of your requests' : 'Outcome of all reservation requests'}>
          <div className="rr-donut-row">
            <Donut counts={data.status} total={data.total} title="Reservation status distribution" />
            <StatusLegend counts={data.status} />
          </div>
        </ChartPanel>

        <ChartPanel eyebrow="DEMAND" title="Reservations by day of the week" subtitle="Number of reservations by reservation date">
          <ColumnChart
            labels={WEEKDAY_SHORT}
            values={data.byWeekday}
            title="Reservations by day of the week"
            highlight={insights.peakRequestDay ? WEEKDAYS.indexOf(insights.peakRequestDay) : null}
          />
        </ChartPanel>

        <ChartPanel eyebrow="DEMAND" title="Requested start time" subtitle="Reservations by the hour in which they begin" wide>
          <ColumnChart
            labels={data.hours.map(hourLabel)}
            values={data.byStartHour}
            title="Reservations by start hour"
            wide
            highlight={startHourIdx != null && startHourIdx >= 0 ? startHourIdx : null}
          />
        </ChartPanel>

        {data.hasSchedule && (
          <ChartPanel
            eyebrow="AVAILABLE TIME"
            title="Facilities occupied by class schedule"
            subtitle="Share of facilities in class each hour, Monday to Saturday average. Lower bars are better times to reserve."
            wide
          >
            <ColumnChart
              labels={data.hours.map(hourLabel)}
              values={data.occupancyByHour}
              title="Percentage of facilities occupied by class schedule, by hour"
              unit="%"
              decimals={0}
              wide
              fixedMax={100}
              color={BAR_SOFT}
              highlight={quietIdx != null && quietIdx >= 0 ? quietIdx : null}
            />
          </ChartPanel>
        )}

        {!isTeacher && (
          <ChartPanel eyebrow="FACILITIES" title="Most requested rooms" subtitle="Top five by number of reservation requests">
            {data.topRooms.length ? (
              <HorizontalBars
                rows={data.topRooms.map(r => ({ label: r.name, sub: r.building, value: r.count }))}
                title="Most requested rooms"
              />
            ) : (
              <p className="rr-empty">No reservation requests yet.</p>
            )}
          </ChartPanel>
        )}

        {isSuper && data.hasSchedule && (
          <ChartPanel eyebrow="UTILIZATION" title="Scheduled hours by building" subtitle="Weekly class hours inside the 7:00 AM to 8:30 PM reservation window">
            {data.buildingLoad.length ? (
              <HorizontalBars
                rows={data.buildingLoad.slice(0, 6).map(b => ({ label: b.name, value: b.hours }))}
                title="Scheduled hours by building"
                unit=" h"
                color="#7556d8"
              />
            ) : (
              <p className="rr-empty">No scheduled hours loaded.</p>
            )}
          </ChartPanel>
        )}
      </div>

      {isTeacher && data.hasSchedule && (
        <p className="rr-note">
          <Lightbulb /> Tip: choose a start time in a low bar of the occupancy chart, then use <b>Reserve a room</b> to see the rooms that are free for your date, time and number of students.
        </p>
      )}
    </section>
  );
}

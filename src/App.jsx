import CourtPricingEditor from "./CourtPricingEditor.jsx";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Fragment, useState, useEffect, useMemo, useRef } from "react";
import {
  Clock, Lock, Check, X, ChevronLeft, ChevronRight, ChevronDown, CreditCard, Calendar,
  LayoutDashboard, ListChecks, Settings, Plus, Eye, EyeOff, Trash2, Users, Camera, MessageSquare, Paperclip, Bell, WalletCards, Activity, CircleDollarSign,
} from "lucide-react";
import { supabase, supabaseAdmin } from "./supabaseClient";
import { configuredBasePrice, configuredDateSlotsPrice, configuredDateSlotRate, validDailySchedule, validAdvancedRates, computeTotal, quoteLabel, validConfiguredRate, validConfiguredFee, MAX_RATE_CENTS } from "./pricing.mjs";
import { selectionLocked, toggleDraftSlot } from "./booking-selection.mjs";

// Brand + status colors now live as CSS custom properties in index.css
// (:root) so the palette can be themed from one place. Keys/shape unchanged
// so nothing that reads COLORS.xxx / STATUS.xxx elsewhere needs to change.
const MIN_NEW_PASSWORD_LENGTH = 8;
const NEW_PASSWORD_ERROR = `Password must be at least ${MIN_NEW_PASSWORD_LENGTH} characters.`;

// Only known authentication error codes are mapped to public-facing guidance.
function authFailureMessage(error,action){
  const code=error?.code;
  if(code==="over_request_rate_limit"||code==="over_email_send_rate_limit"||error?.status===429)return "Too many requests. Wait a few minutes before trying again.";
  if(action==="login"){
    if(code==="invalid_credentials")return "Incorrect email or password. Check your details or reset your password.";
    if(code==="email_not_confirmed")return "Confirm your email address before signing in.";
    return "Unable to sign in. Check your connection and try again.";
  }
  if(action==="reset"){
    if(code==="same_password")return "Choose a password different from your current password.";
    if(code==="weak_password")return "Choose a stronger password.";
    if(["session_not_found","session_expired","otp_expired","bad_jwt"].includes(code))return "Your reset session is no longer valid. Request a new password reset link.";
    return "Password update could not be confirmed. Request a new reset link if needed.";
  }
  if(code==="weak_password")return "Choose a stronger password.";
  if(code==="email_address_invalid")return "Enter a valid email address.";
  return "Registration could not be confirmed. If you already have an account, sign in or reset your password.";
}
const COLORS = {
  onyx: "var(--brand-ink)",
  ivory: "var(--brand-cream)",
  card: "var(--brand-surface)",
  border: "var(--brand-border)",
  muted: "var(--brand-muted)",
  text: "var(--brand-text)",
  gold: "var(--brand-secondary)",
  goldDark: "var(--brand-secondary-dark)",
  pine: "var(--brand-primary)",
  pineLight: "var(--palette-sage)",
  success: "var(--feedback-success)",
  successBg: "var(--feedback-success-bg)",
  danger: "var(--feedback-danger)",
  dangerBg: "var(--feedback-danger-bg)",
  warn: "var(--feedback-warning)",
  warnBg: "var(--feedback-warning-bg)",
};

// Shared existing customer form styles must also render on early-return maintenance screens.
const CUSTOMER_FORM_STYLES = `
        .cf-btn { cursor: pointer; border: none; font-family: inherit; transition: opacity 0.15s, transform 0.1s, box-shadow 0.15s, background-color 0.15s; }
        .cf-btn:active:not(:disabled) { transform: scale(0.97); }
        .cf-btn:disabled { cursor: not-allowed; }
        .cf-input { width: 100%; height: 40px; border-radius: var(--radius-sm); border: 1px solid ${COLORS.border}; padding: 0 12px; font-size: 14px; box-sizing: border-box; background: #fff; font-family: inherit; transition: border-color 0.15s, box-shadow 0.15s; }
        .cf-input:focus { outline: none; border-color: ${COLORS.gold}; box-shadow: 0 0 0 3px rgba(22,140,134,0.18); }
        .cf-label { font-size: 12px; color: ${COLORS.muted}; display: block; margin-bottom: 4px; }
`;

// Legend / status colors — distinct from brand accent colors above,
// since these encode booking status, not brand identity. Now solid fills
// with readable foregrounds so slot pills read clearly at a glance.
const STATUS = {
  available: { bg: "var(--status-available)", border: "var(--status-available-border)", text: "var(--status-available-text)", label: "Available" },
  selected: { bg: "var(--status-selected)", border: "var(--status-selected)", text: "var(--status-selected-text)", label: "Selected" },
  mine: { bg: "var(--status-mine)", border: "var(--status-mine)", text: "var(--status-mine-text)", label: "Your booking" },
  booked: { bg: "var(--status-booked)", border: "var(--status-booked)", text: "var(--status-booked-text)", label: "Booked" },
  unavailable: { bg: "var(--status-unavailable)", border: "var(--status-unavailable)", text: "var(--status-unavailable-text)", label: "Unavailable" },
  comingSoon: { bg: "var(--status-coming-soon)", border: "var(--status-coming-soon)", text: "var(--status-coming-soon-text)", label: "Coming soon" },
};

const COURTS = [
  { id: "court-1", name: "Court 1", tag: "Covered Court", active: true },
  { id: "court-2", name: "Court 2", tag: "Coming soon", active: false },
  { id: "court-3", name: "Court 3", tag: "Coming soon", active: false },
  { id: "court-4", name: "Court 4", tag: "Coming soon", active: false },
  { id: "court-5", name: "Court 5", tag: "Coming soon", active: false },
];

function openingHour(time) {
  const [h,m=0,s=0]=time.split(":").map(Number);
  return Math.ceil(h+m/60+s/3600);
}
function calendarHours(court, occupied=[]) {
  const start=openingHour(court.hours_start),end=Math.min(23,Number(court.hours_end.slice(0,2)));
  return [...new Set([...Array.from({length:Math.max(0,end-start)},(_,i)=>start+i),...occupied.map(b=>Number(b.start_time.slice(0,2)))])].filter(h=>Number.isInteger(h)&&h>=0&&h<=23).sort((a,b)=>a-b);
}
function generateSlots(startHour = 6, endHour = 23) {
  const slots = [];
  for (let h = startHour; h < endHour; h++) {
    const label = `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"} - ${
      (h + 1) % 12 === 0 ? 12 : (h + 1) % 12
    }:00 ${h + 1 < 12 || h + 1 === 24 ? "AM" : "PM"}`;
    const section = h < 11 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
    slots.push({ id: `slot-${h}`, label, section, hour: h });
  }
  return slots;
}

function formatHourLabel(h) {
  return `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 || h === 24 ? "AM" : "PM"}`;
}

const PAYMENT_METHODS = [
  { id: "qrph", label: "QR Ph (InstaPay)", feePct: 0.02, available: false },
  { id: "gcash", label: "GCash", feePct: 0.03, available: false },
  { id: "maya", label: "Maya", feePct: 0.03, available: false },
  { id: "card", label: "Credit / Debit card", feePct: 0.03125, flatFee: 13.39, available: false },
];

function validWalletAmount(value) {
  return (typeof value==="number"||(typeof value==="string"&&value.trim()!==""))&&Number.isFinite(Number(value))&&Number(value)>=0;
}
function walletBalanceLabel(value,ready) {
  return ready&&validWalletAmount(value)?"₱"+Number(value).toFixed(2):"—";
}

const INITIAL_CLOSURES = [
  { id: "c1", type: "Single date", when: "Jul 14, 2026", reason: "Closed for net resurfacing" },
  { id: "c2", type: "Recurring weekly", when: "Every Monday", reason: "Weekly deep clean" },
];

function fmt(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayOfWeekName(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getDay()];
}

function todayStr() {
  return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}

// Court hours and booking deadlines always use Philippine time.
function slotIsFuture(dateStr,hour,now=Date.now()) {
  return Number.isInteger(hour)&&hour>=0&&hour<=22&&Date.parse(dateStr+"T"+String(hour).padStart(2,"0")+":00:00+08:00")>now;
}
function bookingCanChange(booking,now=Date.now()) {
  return !!booking&&booking.status==="booked"&&booking.paymentStatus==="paid"&&Number.isFinite(booking.startAt)&&booking.startAt-now>=12*60*60*1000;
}
function calendarClosure(rows,courtId,dateStr) {
  const dayName=dayOfWeekName(dateStr).toLowerCase();
  const matching=rows.filter(r=>(!r.court_id||r.court_id===courtId)&&(
    (r.type==="recurring_weekly"&&String(r.day_of_week||"").toLowerCase()===dayName)||
    (r.start_date&&r.start_date<=dateStr&&dateStr<=(r.end_date||r.start_date))));
  if(!matching.length)return null;
  const full=matching.find(r=>r.type!=="partial_time"||!r.start_time||!r.end_time);
  if(full)return {fullDay:true,reason:full.reason,partialHours:new Set()};
  const partialHours=new Set(),hourReasons={};
  const seconds=t=>{const [h,m,s]=t.split(":").map(Number);return h*3600+m*60+(s||0);};
  for(const r of matching)for(let h=0;h<=22;h++){
    if(h*3600<seconds(r.end_time)&&(h+1)*3600>seconds(r.start_time)){
      partialHours.add(h);hourReasons[h]=[hourReasons[h],r.reason||"Closed"].filter(Boolean).join(" / ");
    }
  }
  return {fullDay:false,partialHours,hourReasons,reason:matching.map(r=>r.reason||"Closed").join("; ")};
}

function formatDateLabel(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatJoinDate(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (isNaN(d)) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return toDateStr(d);
}

function addMonths(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const daysInTarget = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, daysInTarget));
  return toDateStr(d);
}

function getMonthMatrix(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const year = d.getFullYear();
  const month = d.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toDateStr(new Date(year, month, day)));
  }
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const monthLabel = firstDay.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return { weeks, monthLabel };
}

// Hero pickleball rally scene — JS-driven (requestAnimationFrame), replacing the
// earlier fixed CSS keyframe loop. Each paddle moves on its own independent
// sine rhythm (own amplitude/period/phase). The ball, when launched, reads a
// randomized flight duration, predicts where the destination paddle's own
// rhythm formula will place it at arrival, and flies to that exact point —
// so contact is always geometrically correct without a shared fixed timeline,
// and landing height varies every rally (top/middle/bottom, never fixed-center).
function HeroRallyScene() {
  const sceneRef = useRef(null);
  const leftPaddleRef = useRef(null);
  const rightPaddleRef = useRef(null);
  const ballRef = useRef(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const leftEl = leftPaddleRef.current;
    const rightEl = rightPaddleRef.current;
    const ballEl = ballRef.current;
    if (!scene || !leftEl || !rightEl || !ballEl) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Each paddle gets its own independent rhythm — different period, phase,
    // and amplitude ratio — so the two never move in lockstep.
    const paddles = {
      left: { period: 3.2 + Math.random() * 1.4, phase: Math.random() * Math.PI * 2, ampRatio: 0.26 + Math.random() * 0.08, lungeUntil: -1 },
      right: { period: 3.6 + Math.random() * 1.6, phase: Math.random() * Math.PI * 2, ampRatio: 0.26 + Math.random() * 0.08, lungeUntil: -1 },
    };

    function ampFor(p, heightPx, paddleHeightPx) {
      const maxAmp = Math.max(0, heightPx / 2 - paddleHeightPx / 2 - 22);
      return Math.min(heightPx * p.ampRatio, maxAmp);
    }

    function paddleY(key, tSec, heightPx, paddleHeightPx) {
      const p = paddles[key];
      const amp = ampFor(p, heightPx, paddleHeightPx);
      return amp * Math.sin((2 * Math.PI * tSec) / p.period + p.phase);
    }

    if (prefersReduced) {
      // Static, calmer frame: paddles centered, ball resting at mid-court.
      leftEl.style.transform = "translateY(0px)";
      rightEl.style.transform = "scaleX(-1) translateY(0px)";
      ballEl.style.left = "50%";
      ballEl.style.top = window.matchMedia("(max-width: 767px) and (orientation: portrait)").matches ? "30%" : "50%";
      ballEl.style.transform = "translate(-50%, -50%)";
      return;
    }

    const portrait = window.matchMedia("(max-width: 767px) and (orientation: portrait)");
    let mobileFlight = null;
    let lastPortrait = null;
    let mobileSize = "";
    function mobileTick(nowSec, rect) {
      const w=rect.width,h=rect.height,pw=leftEl.getBoundingClientRect().width,ph=leftEl.getBoundingClientRect().height;
      if(!w||!h||!pw||!ph)return;
      const size=w+":"+h;
      if(size!==mobileSize){mobileFlight=null;mobileSize=size;}
      const topY=h*.08+8+ph*110/340;
      const bottomY=h*.92-8-ph*230/340;
      const xAt=(key,t)=>w/2+paddleY(key,t,w,pw);
      function launch(key,t){
        const to=key==="left"?"right":"left",dur=.85+Math.random()*.45;
        mobileFlight={key,to,t,dur,x0:xAt(key,t),x1:xAt(to,t+dur),arc:w*.10*(Math.random()<.5?-1:1)};
      }
      if(!mobileFlight)launch("left",nowSec);
      for(const [key,el] of [["left",leftEl],["right",rightEl]]){
        el.style.transform="translateX("+ (xAt(key,nowSec)-w/2-pw/2)+"px)";
      }
      const f=mobileFlight,t=Math.min(1,(nowSec-f.t)/f.dur);
      const y0=f.key==="left"?topY:bottomY,y1=f.to==="left"?topY:bottomY;
      ballEl.style.left=(f.x0+(f.x1-f.x0)*t+4*f.arc*t*(1-t))+"px";
      ballEl.style.top=(y0+(y1-y0)*t)+"px";
      ballEl.style.transform="translate(-50%, -50%) rotate("+t*300+"deg)";
      if(t>=1)launch(f.to,nowSec);
    }
    let raf;
    let start = null;
    let flight = null; // { fromKey, toKey, fromX, fromY, toX, toY, dur, t0, arc, jitter }

    // Face-center fraction across the paddle element's own rendered width —
    // matches the paddle SVG's viewBox (face spans x:70-210 of a 220-wide
    // box), so the ball always targets the real paddle face, not a fixed
    // percentage of hero width (which broke on wider desktop screens).
    // Face now sits centered above the handle (not offset to one side),
    // so the target x is simply the paddle element's own horizontal center.
    function paddleFaceX(key) {
      const el = key === "left" ? leftEl : rightEl;
      const elRect = el.getBoundingClientRect();
      const sceneRect = scene.getBoundingClientRect();
      const localLeft = elRect.left - sceneRect.left;
      return localLeft + elRect.width / 2;
    }

    function launchFlight(fromKey, nowSec, heightPx, paddleHeightPx) {
      const toKey = fromKey === "left" ? "right" : "left";
      const dur = 0.75 + Math.random() * 0.5;
      const fromX = paddleFaceX(fromKey);
      const toX = paddleFaceX(toKey);
      const fromY = paddleY(fromKey, nowSec, heightPx, paddleHeightPx);
      // Predict where the destination paddle's own rhythm will place it
      // once this flight's duration has elapsed — this is what lets the
      // ball land anywhere along the paddle's range, not just the center.
      const toY = paddleY(toKey, nowSec + dur, heightPx, paddleHeightPx);
      const arc = heightPx * (0.12 + Math.random() * 0.12) * (Math.random() < 0.5 ? -1 : 1);
      const jitter = (Math.random() - 0.5) * heightPx * 0.08;
      flight = { fromKey, toKey, fromX, fromY, toX, toY, dur, t0: nowSec, arc, jitter };
    }

    function applyPaddleTransform(el, key, baseY, nowSec, mirror) {
      const p = paddles[key];
      let extra = "";
      const lungeDur = 0.18;
      const elapsed = nowSec - (p.lungeUntil - lungeDur);
      if (elapsed >= 0 && elapsed <= lungeDur) {
        const prog = elapsed / lungeDur;
        const ease = 1 - Math.pow(1 - prog, 3);
        const bump = Math.sin(ease * Math.PI); // 0 -> 1 -> 0 pulse
        const dir = key === "left" ? 1 : -1;
        extra = ` translateX(${dir * 16 * bump}px) scale(${1 + 0.08 * bump}) rotate(${dir * -6 * bump}deg)`;
      }
      el.style.transform = `${mirror ? "scaleX(-1) " : ""}translateY(${baseY}px)${extra}`;
    }

    function tick(ts) {
      if (start === null) start = ts;
      const nowSec = (ts - start) / 1000;
      const rect = scene.getBoundingClientRect();
      if(lastPortrait!==portrait.matches){flight=null;mobileFlight=null;leftEl.style.transform="";rightEl.style.transform="";lastPortrait=portrait.matches;}
      if(portrait.matches){mobileTick(nowSec,rect);raf=requestAnimationFrame(tick);return;}
      const heightPx = rect.height;
      const paddleHeightPx = leftEl.offsetHeight || heightPx * 0.25;
      const centerY = heightPx / 2;

      if (!flight) {
        launchFlight("left", nowSec, heightPx, paddleHeightPx);
      }

      const leftY = paddleY("left", nowSec, heightPx, paddleHeightPx);
      const rightY = paddleY("right", nowSec, heightPx, paddleHeightPx);
      applyPaddleTransform(leftEl, "left", leftY, nowSec, false);
      applyPaddleTransform(rightEl, "right", rightY, nowSec, true);

      const t = Math.min((nowSec - flight.t0) / flight.dur, 1);
      const lerp = (a, b, tt) => a + (b - a) * tt;
      const x = lerp(flight.fromX, flight.toX, t);
      const linearY = lerp(flight.fromY, flight.toY, t);
      const arcOffset = -4 * flight.arc * t * (1 - t); // parabolic dip, peak at t=0.5
      const jitterOffset = flight.jitter * Math.sin(Math.PI * t);
      const y = centerY + linearY + arcOffset + jitterOffset;

      ballEl.style.left = `${x}px`;
      ballEl.style.top = `${y}px`;
      ballEl.style.transform = `translate(-50%, -50%) rotate(${t * 300}deg)`;

      if (t >= 1) {
        const arrivedKey = flight.toKey;
        paddles[arrivedKey].lungeUntil = nowSec + 0.18;
        launchFlight(arrivedKey, nowSec, heightPx, paddleHeightPx);
      }

      raf = requestAnimationFrame(tick);
    }

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="cf-hero-scene" ref={sceneRef} aria-hidden="true">
      <svg className="cf-paddle cf-paddle-left" ref={leftPaddleRef} viewBox="0 0 200 340" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="paddleFaceClip">
            <rect x="25" y="10" width="150" height="200" rx="40" ry="40" />
          </clipPath>
        </defs>
        {/* handle + short taper, one continuous shape extending straight down from face bottom-center */}
        <path d="M25,208 L175,208 L125,232 L125,318 Q125,330 113,330 L87,330 Q75,330 75,318 L75,232 Z" fill="#B8814A" stroke="#8B5E34" strokeWidth="2" />
        {/* collar cap where handle meets throat */}
        <rect x="70" y="225" width="60" height="14" rx="4" fill="#FBF8F1" />
        {/* grip wrap lines */}
        <line x1="82" y1="248" x2="118" y2="248" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="262" x2="118" y2="262" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="276" x2="118" y2="276" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="290" x2="118" y2="290" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="304" x2="118" y2="304" stroke="#8B5E34" strokeWidth="3" />
        {/* face: two-tone diagonal S-wave split */}
        <g clipPath="url(#paddleFaceClip)">
          <rect x="25" y="10" width="150" height="200" fill="var(--brand-primary)" />
          <path d="M25,155 C55,125 90,185 120,150 C145,120 165,165 175,140 L175,210 L25,210 Z" fill="var(--brand-secondary)" />
        </g>
        <rect x="25" y="10" width="150" height="200" rx="40" ry="40" fill="none" stroke="#FBF8F1" strokeWidth="6" />
      </svg>

      <svg className="cf-paddle cf-paddle-right" ref={rightPaddleRef} viewBox="0 0 200 340" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="paddleFaceClipR">
            <rect x="25" y="10" width="150" height="200" rx="40" ry="40" />
          </clipPath>
        </defs>
        <path d="M25,208 L175,208 L125,232 L125,318 Q125,330 113,330 L87,330 Q75,330 75,318 L75,232 Z" fill="#B8814A" stroke="#8B5E34" strokeWidth="2" />
        <rect x="70" y="225" width="60" height="14" rx="4" fill="#FBF8F1" />
        <line x1="82" y1="248" x2="118" y2="248" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="262" x2="118" y2="262" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="276" x2="118" y2="276" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="290" x2="118" y2="290" stroke="#8B5E34" strokeWidth="3" />
        <line x1="82" y1="304" x2="118" y2="304" stroke="#8B5E34" strokeWidth="3" />
        <g clipPath="url(#paddleFaceClipR)">
          <rect x="25" y="10" width="150" height="200" fill="var(--brand-secondary)" />
          <path d="M25,155 C55,125 90,185 120,150 C145,120 165,165 175,140 L175,210 L25,210 Z" fill="var(--brand-primary)" />
        </g>
        <rect x="25" y="10" width="150" height="200" rx="40" ry="40" fill="none" stroke="#FBF8F1" strokeWidth="6" />
      </svg>

      <svg className="cf-ball" ref={ballRef} viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
        <circle cx="20" cy="20" r="18" fill="#D6E64A" stroke="#A8BB2E" strokeWidth="1.5" />
        <circle cx="14" cy="12" r="1.8" fill="#A8BB2E" />
        <circle cx="24" cy="10" r="1.8" fill="#A8BB2E" />
        <circle cx="30" cy="18" r="1.8" fill="#A8BB2E" />
        <circle cx="10" cy="22" r="1.8" fill="#A8BB2E" />
        <circle cx="18" cy="28" r="1.8" fill="#A8BB2E" />
        <circle cx="28" cy="28" r="1.8" fill="#A8BB2E" />
        <circle cx="20" cy="20" r="1.8" fill="#A8BB2E" />
      </svg>
    </div>
  );
}

function getInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] || "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "?";
}

function avatarColor(seed) {
  const palette = ["#123C46", "#168C86", "#1C8FB0", "#B8814A", "#3F5643", "var(--feedback-warning)"];
  const s = seed || "?";
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

// Shared avatar display — used on the account page header and admin customer
// cards, so a photo (or its placeholder) looks identical everywhere.
function Avatar({ name, avatarUrl, size = 44 }) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name || "Profile picture"}
        style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", border: `1px solid ${COLORS.border}`, flexShrink: 0 }}
      />
    );
  }
  return (
    <div
      aria-label={name ? `${name} (no profile picture)` : "No profile picture"}
      style={{ width: size, height: size, borderRadius: "50%", background: avatarColor(name), color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: Math.round(size * 0.38), flexShrink: 0 }}
    >
      {getInitials(name)}
    </div>
  );
}

// Avatar + upload control for the user-facing account page. Uploads to the
// "avatars" Supabase Storage bucket, then writes the public URL onto the
// user's own row so it's picked up everywhere profile.avatar_url is read
// (account page, admin customer cards).
function AvatarUploader({ name, avatarUrl, userId, onUploaded, emailVerified=false }) {
  const [uploading, setUploading] = useState(false);
  const uploadLock=useRef(false),avatarMounted=useRef(false);
  useEffect(()=>{avatarMounted.current=true;return()=>{avatarMounted.current=false;};},[]);
  const inputRef = useRef(null);
  const size = 84;

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId||!emailVerified||uploadLock.current||!avatarMounted.current) return;
    if (!["image/jpeg","image/png","image/webp"].includes(file.type)) {
      alert("Please choose an image file (JPG, PNG, or WEBP).");
      return;
    }
    if (!file.size||file.size > 5 * 1024 * 1024) {
      alert("Image must be smaller than 5MB.");
      return;
    }
    uploadLock.current=true;setUploading(true);
    try {
      const {data:sessionData}=await supabase.auth.getSession();
      if(!avatarMounted.current||sessionData?.session?.user.id!==userId||!sessionData.session.access_token)throw Error("Session changed");
      const {data:verified,error:verificationError}=await supabase.rpc("berry_my_email_verified");
      if(!avatarMounted.current||verificationError||verified!==true)throw Error("Email verification unavailable");
      // Fixed key per user (not timestamped) — combined with upsert:true this
      // makes every re-upload replace the same storage object rather than
      // creating a new file, and it's what the RLS policy path-check expects.
      const path = `${userId}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, cacheControl: "3600", contentType: file.type });
      if (uploadError) throw uploadError;
      if(!avatarMounted.current)return;
      const {data:currentSession}=await supabase.auth.getSession();
      if(!avatarMounted.current||currentSession?.session?.user.id!==userId)throw Error("Session changed");
      const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(path);
      // Cache-bust so the browser doesn't keep showing the old cached image
      // at the same URL after an overwrite.
      const freshUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;
      const { data:updated,error: updateError } = await supabase.from("users").update({ avatar_url: freshUrl }).eq("id", userId).select("id,avatar_url").maybeSingle();
      if (updateError||updated?.id!==userId||updated.avatar_url!==freshUrl) throw Error("Update unconfirmed");
      if(avatarMounted.current&&await onUploaded()!==true&&avatarMounted.current)alert("Profile photo saved. Refresh your profile to see the change.");
    } catch (err) {
      if(avatarMounted.current)alert("Profile photo change could not be confirmed. Refresh your profile before trying again.");
    } finally {
      uploadLock.current=false;if(avatarMounted.current)setUploading(false);
    }
  }

  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <Avatar name={name} avatarUrl={avatarUrl} size={size} />
      <button
        type="button"
        className="cf-btn"
        onClick={() => emailVerified&&inputRef.current?.click()}
        disabled={uploading||!emailVerified}
        aria-label={emailVerified?"Change profile picture":"Verify your email to change profile picture"}
        title={emailVerified?"Change profile picture":"Verify your email to unlock profile picture changes"}
        style={{
          position: "absolute", bottom: -2, right: -2, width: 30, height: 30, borderRadius: "50%",
          background: COLORS.onyx, color: COLORS.gold, display: "flex", alignItems: "center", justifyContent: "center",
          border: "2px solid #fff", opacity: uploading ? 0.6 : 1,
        }}
      >
        {uploading ? <span style={{ fontSize: 9 }}>...</span> : <Camera size={14} />}
      </button>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} style={{ display: "none" }} />
    </div>
  );
}

function AnimatedHeadline({ text, startDelay = 0.5 }) {
  const words = text.split(" ");
  let charIndex = 0;
  return (
    <>
      {words.map((word, wi) => (
        <span key={wi} style={{ display: "inline-block", whiteSpace: "nowrap" }}>
          {word.split("").map((ch, ci) => {
            const delay = startDelay + charIndex * 0.045;
            charIndex++;
            return (
              <span key={ci} className="cf-hero-char" style={{ animationDelay: `${delay}s` }}>
                {ch}
              </span>
            );
          })}
          {wi < words.length - 1 ? "\u00A0" : ""}
        </span>
      ))}
    </>
  );
}

function handleCtaGlowMove(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--glow-x", `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty("--glow-y", `${e.clientY - rect.top}px`);
}

// Ambient rain layer — continuous, independent of the one-time entrance
// sequence. Drops share one consistent tilt/drift angle (wind direction) so
// the rain reads as one storm, not random noise; only horizontal start
// position, fall duration, and start delay are randomized per drop so the
// loop never looks synced.
function RainDrops({ count = 80 }) {
  const drops = useMemo(() => {
    return Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      height: 15 + Math.random() * 25,
      duration: 0.6 + Math.random() * 0.8,
      delay: Math.random() * 1.4,
      opacity: 0.15 + Math.random() * 0.2,
    }));
  }, [count]);

  return (
    <div className="cf-rain" aria-hidden="true">
      {drops.map((d) => (
        <span
          key={d.id}
          className="cf-rain-drop"
          style={{
            left: `${d.left}%`,
            height: `${d.height}px`,
            animationDuration: `${d.duration}s`,
            animationDelay: `${d.delay}s`,
            opacity: d.opacity,
          }}
        />
      ))}
    </div>
  );
}

// Occasional lightning flash — full-hero white overlay that pulses in and
// out (never a flat on/off toggle), firing on a randomized 4-13s interval,
// with a ~35% chance of a quick follow-up flash for realism. Fully disabled
// (never scheduled) when prefers-reduced-motion is set.
function LightningFlash() {
  const [flashSeq, setFlashSeq] = useState(0);
  const timeoutIdsRef = useRef([]);

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    function scheduleNext() {
      const delay = 4000 + Math.random() * 9000;
      const id = setTimeout(() => {
        setFlashSeq((s) => s + 1);
        if (Math.random() < 0.35) {
          const followUpId = setTimeout(() => setFlashSeq((s) => s + 1), 180);
          timeoutIdsRef.current.push(followUpId);
        }
        scheduleNext();
      }, delay);
      timeoutIdsRef.current.push(id);
    }

    scheduleNext();
    return () => timeoutIdsRef.current.forEach(clearTimeout);
  }, []);

  if (flashSeq === 0) return null;
  return <div className="cf-lightning" key={flashSeq} aria-hidden="true" />;
}

function validateManualPaymentDetails(data,paymentId){
  const r=data?.reservation;
  if(data?.success!==true||!r||r.id!==paymentId||!["awaiting_payment","awaiting_verification","confirmed","expired","rejected","cancelled"].includes(r.status))throw Error("Reservation unavailable");
  if(r.status==="awaiting_payment"){
    const d=r.paymentDetails;
    if(!Number.isFinite(Date.parse(r.payment_deadline))||!validWalletAmount(r.amount)||Number(r.amount)<=0||!validWalletAmount(r.rental_amount??r.amount)||!validWalletAmount(r.processing_fee??0)||
      Math.round(Number(r.amount)*100)!==Math.round(Number(r.rental_amount??r.amount)*100)+Math.round(Number(r.processing_fee??0)*100)||
      !d||typeof d.label!=="string"||!d.label.trim()||!(typeof d.accountNumber==="string"&&d.accountNumber.trim()||typeof d.qrUrl==="string"&&d.qrUrl.startsWith("https://")))throw Error("Invalid payment instructions");
  }
  return r;
}
function ManualPaymentResume({paymentId,onCancelled,onSubmitted,autoOpen=false}) {
  const [details,setDetails]=useState(null);
  const [reference,setReference]=useState("");
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [submitted,setSubmitted]=useState(false);
  const [reservationStatus,setReservationStatus]=useState(null);
  const [clock,setClock]=useState(Date.now());
  const [uncertain,setUncertain]=useState(false);
  const lock=useRef(false);
  const expiresAt=Date.parse(details?.payment_deadline||"");
  const remaining=Number.isFinite(expiresAt)?Math.max(0,Math.ceil((expiresAt-clock)/1000)):0;
  useEffect(()=>{if(!details)return;const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[details]);
  async function open(){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");setDetails(null);
    try{
      const {data,error}=await supabase.functions.invoke("berry-manual-checkout",{body:{action:"details",paymentId}});
      if(error)throw new Error("Lookup failed");
      const r=validateManualPaymentDetails(data,paymentId);
      setReservationStatus(r.status);setUncertain(false);
      if(["awaiting_verification","confirmed"].includes(r.status)){setSubmitted(true);return;}
      if(r.status!=="awaiting_payment")return;
      if(!r.paymentDetails||!Number.isFinite(Date.parse(r.payment_deadline))||Date.parse(r.payment_deadline)<=Date.now()){setReservationStatus("expired");return;}
      setClock(Date.now());setDetails(r);
    }catch{setError("Unable to retrieve current payment instructions. Refresh your reservation before paying.");}
    finally{lock.current=false;setBusy(false);}
  }
  useEffect(()=>{if(autoOpen)open();},[autoOpen,paymentId]);
  async function submit(){
    if(lock.current||uncertain||!file||!file.size||file.size>5242880||!["image/png","image/jpeg","image/webp"].includes(file.type)||reference.trim().length<3||reference.trim().length>100||!details)return;
    if(!Number.isFinite(Date.parse(details.payment_deadline))||Date.parse(details.payment_deadline)<=Date.now()){setError("Payment deadline passed. If you already transferred funds, contact the court. Do not pay again.");return;}
    lock.current=true;setBusy(true);setError("");
    try{
      const body=new FormData();body.append("paymentId",paymentId);body.append("reference",reference.trim());body.append("file",file);
      const {data,error}=await supabase.functions.invoke("berry-submit-manual-proof",{body});
      if(error||data?.success!==true||!["awaiting_verification","confirmed"].includes(data.status))throw new Error("Submission uncertain");
      setReservationStatus(data.status);setSubmitted(true);setDetails(null);setFile(null);setReference("");onSubmitted?.();
    }catch{setUncertain(true);setDetails(null);setError("Submission could not be confirmed. Refresh your reservation status before retrying. Do not transfer funds again.");}
    finally{lock.current=false;setBusy(false);}
  }
  // The cancellation RPC checks ownership, current payment state, receipt evidence and hold expiry atomically.
  // An unopened payment instruction panel is not a reason to prevent unpaid cancellation.
  const cancelBlocked=busy||submitted||uncertain||!!file||!!reference.trim()||(reservationStatus!==null&&reservationStatus!=="awaiting_payment")||(!!details&&(!Number.isFinite(expiresAt)||remaining<=0));
  async function cancelUnpaid(){
    if(lock.current||cancelBlocked||(details&&expiresAt<=Date.now()))return;
    if(!window.confirm("Cancel this reservation only if you have NOT transferred any funds. Your reserved court times will be released. Confirm that you have not paid?"))return;
    if(details&&expiresAt<=Date.now())return;
    lock.current=true;setBusy(true);setError("");
    try{
      const {data,error}=await supabase.functions.invoke("berry-cancel-unpaid",{body:{paymentId,noFundsTransferred:true}});
      if(error||data?.success!==true||data.status!=="cancelled")throw new Error("Cancellation uncertain");
      onCancelled();
    }catch{setUncertain(true);setDetails(null);setError("Cancellation could not be confirmed. Refresh your reservation status before retrying.");}
    finally{lock.current=false;setBusy(false);}
  }
  if(submitted)return <p role="status">{reservationStatus==="confirmed"?"Payment verified. View your confirmed booking in My account.":"Receipt submitted. Your reservation awaits staff verification. Do not pay again."}</p>;
  const terminal=["expired","rejected","cancelled"].includes(reservationStatus)||(!!details&&remaining<=0);
  const d=!terminal&&!uncertain?details?.paymentDetails:null;
  return <div className="berry-manual-payment">
    <button className="cf-btn berry-manual-refresh" disabled={busy} onClick={open}>{d?"Refresh payment instructions":"Resume payment"}</button>
    <button className="cf-btn berry-manual-cancel" disabled={cancelBlocked} onClick={cancelUnpaid}>Cancel unpaid reservation</button>
    {terminal&&<p role="alert">This reservation is {reservationStatus==="rejected"?"not verified":reservationStatus==="cancelled"?"cancelled":"expired"}. If funds were transferred, contact the court before making another payment.</p>}
    {error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}
    {d&&<div className="berry-manual-card">
      <p role="status">Time remaining: {fmt(remaining)} · Subject to server confirmation.</p>
      <div className="berry-manual-summary"><div><span>Pay with {d.label}</span><strong>₱{Number(details.amount).toFixed(2)}</strong></div><small>Court ₱{Number(details.rental_amount ?? details.amount).toFixed(2)} · Fee ₱{Number(details.processing_fee ?? 0).toFixed(2)}</small></div>
      {(d.accountName||d.accountNumber)&&<div className="berry-manual-account">{d.accountName&&<span>{d.accountName}</span>}{d.accountNumber&&<strong>{d.accountNumber}</strong>}</div>}
      {d.qrUrl&&<div className="berry-manual-qr"><img src={d.qrUrl} alt="Payment account QR code"/></div>}
      {d.instructions&&<p style={{whiteSpace:"pre-wrap"}}>{d.instructions}</p>}
      <p className="berry-manual-note">Transfer the exact amount once. Then enter the transaction reference and upload the receipt. Confirmation happens after staff verifies the funds.</p>
      <label className="berry-manual-field"><span>Transaction reference</span><input className="cf-input" value={reference} placeholder="Full reference or last 4 digits only" maxLength={100} disabled={busy} onChange={e=>setReference(e.target.value)}/></label>
      <label className="berry-manual-field"><span>Payment receipt <small>PNG, JPEG or WebP · max 5 MB</small></span><div className="berry-file-picker"><span className="berry-file-button">Upload receipt</span><span className="berry-file-name">{file?.name||"No file selected"}</span><input className="berry-file-input" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f&&(!f.size||f.size>5242880||!["image/png","image/jpeg","image/webp"].includes(f.type))){setFile(null);e.target.value="";setError("Choose a supported image up to 5 MB.");}else{setFile(f||null);setError("");}}}/></div></label>
      <button className="cf-btn berry-manual-submit" disabled={busy||uncertain||remaining<=0||!file||reference.trim().length<3} onClick={submit}>Submit receipt for verification</button>
    </div>}
  </div>;
}

function validateReservationList(data,active=false){
  if(data?.success!==true||!Array.isArray(data.reservations))throw Error("Reservation status unavailable");
  const rows=data.reservations;
  const idKey=active?"groupId":"id";
  const timeValid=t=>typeof t==="string"&&/^([01]\d|2[0-3]):00(?::00)?$/.test(t);
  if(new Set(rows.map(r=>r[idKey])).size!==rows.length||rows.some(r=>!r[idKey]||!Number.isFinite(Date.parse((active?r.date:r.slot_date)+"T12:00:00+08:00"))||
    !["awaiting_payment","awaiting_verification","payment_processing","confirmed","expired","rejected","cancelled"].includes(r.status)||
    (active?(!Array.isArray(r.slots)||!r.slots.length||r.slots.some(t=>!timeValid(t))||!Number.isFinite(Date.parse(r.expiresAt))||(r.amount!=null&&!validWalletAmount(r.amount))):
    (!Array.isArray(r.hours)||!r.hours.length||r.hours.some(h=>!Number.isInteger(h)||h<0||h>23)||!validWalletAmount(r.amount)))))throw Error("Invalid reservation records");
  if(active&&!Number.isFinite(Date.parse(data.serverTime)))throw Error("Invalid server clock");
  return rows;
}
function ManualPaymentHistory(){
  const [rows,setRows]=useState([]);
  const [state,setState]=useState("loading");
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true,pending=false;
    async function load(){
      if(pending)return;pending=true;
      try{
        const {data,error}=await supabase.functions.invoke("berry-manual-checkout",{body:{action:"list"}});
        if(error)throw Error("History unavailable");
        const validated=validateReservationList(data);
        if(active){setRows(validated.filter(r=>["expired","rejected","cancelled"].includes(r.status)));setState("ready");}
      }catch{if(active)setState("error");}finally{pending=false;}
    }
    load();const timer=setInterval(load,15000);
    return()=>{active=false;clearInterval(timer);};
  },[refresh]);
  return <details className="berry-account-section"><summary style={{cursor:"pointer",fontWeight:600}}>Uncompleted payment history</summary>
    {state==="loading"?<p role="status">Loading payment history…</p>:state==="error"?<p role="alert">Payment history unavailable. <button className="cf-btn" onClick={()=>setRefresh(v=>v+1)}>Retry</button></p>:rows.length===0?<p style={{fontSize:13,color:COLORS.muted,marginTop:12}}>No expired, rejected or cancelled payments among your latest 50 reservations.</p>:rows.map(r=><article key={r.id} style={{borderTop:"1px solid "+COLORS.border,padding:"12px 0",marginTop:8,overflowWrap:"anywhere"}}>
      <strong>{r.status==="expired"?"Payment deadline expired":r.status==="rejected"?"Payment not verified":"Reservation cancelled"}</strong>
      <p style={{fontSize:13}}>{new Date(r.slot_date+"T12:00:00+08:00").toLocaleDateString("en-PH",{dateStyle:"medium",timeZone:"Asia/Manila"})} · {r.hours.map(h=>(h%12||12)+":00 "+(h<12?"AM":"PM")).join(", ")} · ₱{Number(r.amount).toFixed(2)}</p>
      <p style={{fontSize:12,color:COLORS.muted}}>Reservation reference: {r.id}</p>
    </article>)}
  </details>;
}

function ActiveReservations({showEmpty=false,onAvailabilityChanged,autoOpen=false} ) {
  const [rows,setRows]=useState([]);
  const [error,setError]=useState(false);
  const [clock,setClock]=useState(Date.now());
  const [offset,setOffset]=useState(0);
  const [loading,setLoading]=useState(true);
  const paymentSection=useRef(null);
  useEffect(()=>{if(autoOpen&&rows.some(r=>r.status==="awaiting_payment")&&paymentSection.current)paymentSection.current.scrollIntoView({block:"start",behavior:"smooth"});},[autoOpen,loading]);
  useEffect(()=>{
    let active=true, pending=false;
    async function load(){
      if(pending)return;pending=true;
      try{
        const {data,error}=await supabase.functions.invoke("berry-active-reservations",{body:{}});
        if(error)throw Error("Lookup failed");
        const validated=validateReservationList(data,true);
        if(active){setRows(validated);setOffset(Date.parse(data.serverTime)-Date.now());setClock(Date.now());setError(false);}
      }catch{if(active){setRows([]);setError(true);}}
      finally{pending=false;if(active)setLoading(false);}
    }
    load();
    const poll=setInterval(load,15000);
    const tick=setInterval(()=>setClock(Date.now()),1000);
    const visible=()=>{if(document.visibilityState==="visible")load();};
    window.addEventListener("focus",load);
    document.addEventListener("visibilitychange",visible);
    return()=>{active=false;clearInterval(poll);clearInterval(tick);window.removeEventListener("focus",load);document.removeEventListener("visibilitychange",visible);};
  },[]);
  const hour=t=>{const h=Number(t.split(":")[0]);return (h%12||12)+":00 "+(h<12?"AM":"PM");};
  if(loading&&!rows.length)return showEmpty?<p role="status">Checking reservations…</p>:null;
  if(!rows.length&&!error)return showEmpty?<p style={{fontSize:13,color:COLORS.muted}}>No payments awaiting completion or verification.</p>:null;
  return <section ref={paymentSection} aria-label="Active reservations" style={{maxWidth:960,margin:"16px auto",padding:showEmpty?0:"0 16px",scrollMarginTop:100}}>
    {error&&<p role="alert" style={{color:COLORS.danger}}>Unable to refresh your reservation status. Do not make another payment until your status is confirmed.</p>}
    {rows.map(row=>{
      const seconds=Math.max(0,Math.ceil((Date.parse(row.expiresAt)-clock-offset)/1000));
      const awaiting=row.status==="awaiting_payment";
      return <article key={row.groupId} className="berry-active-reservation">
        <div className="berry-active-head">
          <div><strong>{row.status==="awaiting_verification"?"Awaiting payment verification":row.status==="payment_processing"?"Payment processing":awaiting?(seconds?"Unfinished reservation":"Checking expired reservation"):row.status}</strong><span>{new Date(row.date+"T12:00:00+08:00").toLocaleDateString("en-PH",{dateStyle:"medium",timeZone:"Asia/Manila"})} · Court 1</span></div>
          {row.amount!=null&&<strong className="berry-active-amount">₱{Number(row.amount).toFixed(2)}</strong>}
        </div>
        <div className="berry-active-meta"><span>{row.slots.map(t=>hour(t)+" – "+hour(String(Number(t.split(":")[0])+1)+":00")).join(", ")}</span>{awaiting&&<span>Pay within <strong>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</strong></span>}</div>
        <details className="berry-active-reference"><summary>Reservation reference</summary><span>{row.groupId}</span></details>
        {awaiting&&seconds>0&&row.manualPaymentId&&!error&&<ManualPaymentResume key={row.manualPaymentId} paymentId={row.manualPaymentId} autoOpen={autoOpen} onCancelled={()=>{setRows(prev=>prev.filter(r=>r.groupId!==row.groupId));onAvailabilityChanged?.();}} />}
        <p className="berry-active-note">{row.status==="awaiting_verification"?"Your slots remain reserved while staff verify your payment.":row.status==="payment_processing"?"Please do not pay again while your payment is being checked.":"The original payment deadline stays the same."}</p>
      </article>;
    })}
  </section>;
}

function PaddleLaunchSubscription({userId,onLogin,onAccount}) {
  const [state,setState]=useState({owner:null,ready:false,subscribed:false,verified:false,error:""});
  const [busy,setBusy]=useState(false);
  const lock=useRef(false),request=useRef(0),mounted=useRef(false);
  async function refreshSubscription(){
    if(!userId||!mounted.current)return null;
    const version=++request.current;
    const current=()=>mounted.current&&version===request.current;
    try{
      const [sub,verification]=await Promise.all([
        supabase.from("berry_paddle_launch_subscriptions").select("user_id").eq("user_id",userId).maybeSingle(),
        supabase.rpc("berry_my_email_verified")
      ]);
      if(sub.error||verification.error||(sub.data&&sub.data.user_id!==userId)||typeof verification.data!=="boolean")throw Error("Status unavailable");
      if(!current())return null;
      const next={owner:userId,ready:true,subscribed:!!sub.data,verified:verification.data,error:""};
      setState(next);return next;
    }catch{
      if(current())setState({owner:userId,ready:false,subscribed:false,verified:false,error:"Notifications are temporarily unavailable. Refresh notification status."});
      return null;
    }
  }
  useEffect(()=>{
    mounted.current=true;
    setState({owner:userId,ready:false,subscribed:false,verified:false,error:""});
    refreshSubscription();
    const focus=()=>{if(!lock.current)refreshSubscription();};
    window.addEventListener("focus",focus);
    return()=>{mounted.current=false;++request.current;window.removeEventListener("focus",focus);};
  },[userId]);
  async function changeSubscription(){
    if(!userId||lock.current||!state.ready||state.owner!==userId||(!state.subscribed&&!state.verified))return;
    const desired=!state.subscribed;
    lock.current=true;setBusy(true);++request.current;
    try{
      const result=desired
        ?await supabase.from("berry_paddle_launch_subscriptions").insert({user_id:userId})
        :await supabase.from("berry_paddle_launch_subscriptions").delete().eq("user_id",userId);
      if(result.error&&!(result.error.code==="23505"&&desired))throw result.error;
      const actual=await refreshSubscription();
      if(!actual||actual.subscribed!==desired)throw Error("Change unconfirmed");
    }catch{
      const actual=await refreshSubscription();
      if(mounted.current&&actual&&actual.subscribed!==desired)setState(prev=>({...prev,error:"Subscription change could not be confirmed. Review your current status before retrying."}));
    }finally{lock.current=false;if(mounted.current)setBusy(false);}
  }
  const pending=state.owner!==userId||!state.ready;
  return <div className="berry-launch-subscription" aria-live="polite">
    <div className="berry-editorial-notify-strip"><Bell size={22} aria-hidden="true"/><div className="berry-editorial-notify-copy"><strong>Get notified when we launch!</strong><p>{!userId?"Get an email when paddles launch.":pending?(state.owner===userId&&state.error?state.error:"Checking notification status…"):state.subscribed?"You're on the list!":!state.verified?"Verify your email to get launch updates.":"Get a one-time email when paddles launch."}</p></div></div>
    <div className="berry-editorial-notify-actions">
      {!userId?<button type="button" className="cf-btn" onClick={onLogin}>Log in to get notified <span aria-hidden="true">→</span></button>:
        pending?(state.error&&<button type="button" className="cf-btn" disabled={busy} onClick={refreshSubscription}>Refresh notification status</button>):
        state.subscribed?<button type="button" className="cf-btn" disabled={busy} onClick={changeSubscription}>Unsubscribe</button>:
        !state.verified?<button type="button" className="cf-btn" onClick={onAccount}>Verify email</button>:
        <button type="button" className="cf-btn" disabled={busy} onClick={changeSubscription}>{busy?"Saving…":"Notify me"}</button>}
      {userId&&state.ready&&state.error&&<p role="alert">{state.error}</p>}
    </div>
  </div>;
}

function PaddleRentalsPage({onBook,userId,onLogin,onAccount,adminViewAuthorized,embedded=false}) {
  const [settings,setSettings]=useState(null);
  const [paddles,setPaddles]=useState([]);
  useEffect(()=>{let active=true;(async()=>{const {data:s}=await supabase.from("berry_paddle_rental_settings").select("*").eq("id",1).single();if(!active)return;setSettings(s||{public_enabled:false});if(s?.public_enabled){const {data}=await supabase.from("berry_paddles").select("*").eq("active",true).order("sort_order").order("name");if(active)setPaddles(data||[]);}})();return()=>{active=false};},[]);
  const Container=embedded?"section":"main";
  if(!settings||!settings.public_enabled)return <Container id={embedded?"rentals":undefined} className="berry-rental-editorial">
    <section className="berry-editorial-copy">
      <span className="berry-editorial-kicker" style={{background:"transparent",padding:0,display:"inline-flex",alignItems:"center",gap:"clamp(14px,2vw,32px)"}}><span>THE BERRY SMASH</span><span aria-hidden="true" style={{fontSize:"20px",lineHeight:1}}>•</span><span>EQUIPMENTS</span></span>
      <h1>Paddle Rentals</h1>
      <p className="berry-editorial-intro">{settings?.coming_soon_message||"You’ll soon be able to add paddles to your court booking, making it easier to gear up and play without bringing your own."}</p>
      {!adminViewAuthorized&&<PaddleLaunchSubscription key={userId||"guest"} userId={userId} onLogin={onLogin} onAccount={onAccount}/>}
    </section>
    <figure className="berry-editorial-art"><img src="/paddle-rentals-editorial-hd.webp" alt="Sage and cream pickleball paddles with a pickleball"/></figure>
  </Container>;
  return <Container id={embedded?"rentals":undefined} className="berry-rentals-live"><header><span className="berry-rentals-kicker">THE BERRY SMASH · EQUIPMENT</span><h1>Paddle Rentals</h1><p>Choose a game-ready paddle and add it to an eligible court booking.</p></header><div className="berry-rental-live-grid"><section><div className="berry-rental-filter"><strong>Available paddles</strong><span>{paddles.length} prepared</span></div><div className="berry-paddle-grid">{paddles.map(p=><article key={p.id} className="berry-paddle-card">{p.image_url?<img src={p.image_url} alt={p.name}/>:<div className="berry-paddle-placeholder">Add product photo</div>}<div className="berry-paddle-card-body"><small>{p.brand||"The Berry Smash"}</small><h2>{p.name}</h2><p>{p.description||"Game-ready rental paddle."}</p><div className="berry-paddle-tags">{(p.play_style||[]).map(t=><span key={t}>{t}</span>)}</div><strong>₱{Number(p.price).toFixed(0)} / {p.pricing_unit}</strong><div className="berry-paddle-stock">{p.quantity} available</div><button className="cf-btn" disabled>+ Add to Booking</button></div></article>)}</div></section><aside className="berry-rental-summary"><h2>Rental summary</h2><p>Select your court schedule first. Paddle checkout will appear here when rental add-ons are enabled.</p><button className="cf-btn" onClick={onBook}>Book a Court</button></aside></div></Container>;
}

function HomeStack({children}) {
  const stackRef=useRef(null);
  useEffect(()=>{
    const root=stackRef.current;
    if(!root||typeof ResizeObserver==="undefined")return;
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame=0,sections=[],needsMeasure=true;
    const progressBall=root.querySelector(".berry-scroll-ball");
    const lineTimers=new Map();
    const finishLines=el=>{el.classList.add("berry-lines-complete");el.classList.remove("berry-lines-ready","berry-lines-drawn");const timer=lineTimers.get(el);if(timer!==undefined)clearTimeout(timer);lineTimers.delete(el);};
    const introObserver=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){
      const el=entry.target;introObserver.unobserve(el);
      if(motion.matches){finishLines(el);continue;}
      el.classList.add("berry-lines-drawn");
      lineTimers.set(el,setTimeout(()=>finishLines(el),2100));
    }}, {threshold:.25}):null;
    const measure=()=>{
      frame=0;
      const height=document.documentElement.clientHeight;
      if(needsMeasure){
        needsMeasure=false;
        const nav=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h"))||76;
        const offsets=sections.map(section=>Math.min(nav,height-section.offsetHeight));
        sections.forEach((section,i)=>section.style.setProperty("--berry-stack-top",offsets[i]+"px"));
      }
      if(motion.matches)return;
      const rect=root.getBoundingClientRect();
      const progress=Math.max(0,Math.min(1,-rect.top/Math.max(1,root.offsetHeight-height)));
      if(progressBall)progressBall.setAttribute("transform","translate(0 "+(progress*128).toFixed(2)+")");
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    const scheduleMeasure=()=>{needsMeasure=true;schedule();};
    const resize=new ResizeObserver(scheduleMeasure);
    const sync=()=>{
      resize.disconnect();
      sections=Array.from(root.children).filter(el=>el.matches("section[id]"));
      sections.forEach(el=>resize.observe(el));
      root.querySelectorAll(".berry-court-intro:not(.berry-lines-drawn):not(.berry-lines-complete)").forEach(el=>{if(introObserver){el.classList.add("berry-lines-ready");introObserver.observe(el);}});
      scheduleMeasure();
    };
    const mutation=new MutationObserver(records=>{if(records.some(record=>record.target===root||Array.from(record.addedNodes).some(node=>node.nodeType===1&&(node.matches(".berry-court-intro")||node.querySelector(".berry-court-intro")))))sync();});
    mutation.observe(root,{childList:true,subtree:true});
    window.addEventListener("resize",scheduleMeasure);
    window.addEventListener("scroll",schedule,{passive:true});
    motion.addEventListener?.("change",scheduleMeasure);
    sync();
    return()=>{
      mutation.disconnect();resize.disconnect();introObserver?.disconnect();
      lineTimers.forEach(timer=>clearTimeout(timer));lineTimers.clear();
      window.removeEventListener("resize",scheduleMeasure);
      window.removeEventListener("scroll",schedule);
      motion.removeEventListener?.("change",scheduleMeasure);
      if(frame)cancelAnimationFrame(frame);
      sections.forEach(el=>el.style.removeProperty("--berry-stack-top"));
    };
  },[]);
  return <div className="berry-home-stack" ref={stackRef}>{children}<div className="berry-scroll-court" aria-hidden="true"><svg viewBox="0 0 32 160" focusable="false"><rect x="3" y="3" width="26" height="154" rx="3" fill="var(--brand-secondary)" stroke="var(--brand-accent)"/><path d="M3 80H29M3 54H29M3 106H29M16 3V54M16 106V157" fill="none" stroke="var(--brand-accent)" strokeWidth=".8"/><g className="berry-scroll-ball"><circle cx="16" cy="16" r="5" fill="var(--brand-primary)"/><path d="M14 14h.1M18 16h.1M15 18h.1" stroke="white" strokeWidth="1.2" strokeLinecap="round"/></g></svg></div></div>;
}

function CustomerApp() {
  const [view, setView] = useState(() => new URLSearchParams(window.location.search).has("email_verify") ? "account" : "home");
  const [panelOpen, setPanelOpen] = useState(false);
  const [step, setStep] = useState("details");
  const [loggedIn, setLoggedIn] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);
  const sessionIdentity = useRef({ id: null, generation: 0 });
  function syncSessionIdentity(id) {
    if (sessionIdentity.current.id !== id) {
      const previousId=sessionIdentity.current.id;
      sessionIdentity.current = { id, generation: sessionIdentity.current.generation + 1 };
      setProfile({ name: "", email: "", phone: "", balance: 0, avatar_url: null, created_at:null });
      setBookings([]);setBookingHistoryState("loading");
      setProfileState("loading");setBalanceUncertain(false);setReservationUncertain(false);
      setRestriction(null);
      setRescheduleId(null);
      setMyTab("upcoming");
      setAccountMenuOpen(false);
      setHeaderNotificationsOpen(false);
      setName("");setEmail("");setPhone("");
      if(previousId){
        // Preserve guest slot selections on first login, never an earlier customer's checkout.
        setPanelOpen(false);setStep("details");setSelected([]);setPayment(null);
        setAgree1(false);setAgree2(false);setHoldDeadline(null);setHoldSeconds(900);
        setCheckoutManualPaymentId(null);setQrInfo(null);setAutoOpenManual(false);
        setBookingError("");setMemberFirstName("");setMemberLastName("");
        setMemberPreferredName("");setMemberEmail("");setMemberPassword("");setMemberConfirmPassword("");
        setAuthPassword("");setShowPw(false);setAuthError("");setAuthMode("login");
        setRecoveryVersion(v=>v+1);
      }
    }
  }
  const [restriction,setRestriction]=useState(null);
  const [adminViewAuthorized,setAdminViewAuthorized]=useState(false);
  const [adminViewToken,setAdminViewToken]=useState(null);
  useEffect(()=>{
    let active=true,timer,request=0,sessionId=null;
    const clear=()=>{setAdminViewAuthorized(false);setAdminViewToken(null);};
    async function verifyAdminView(){
      const version=++request,expected=sessionId;
      const current=()=>active&&version===request&&expected===sessionId;
      try{
        if(!expected){if(current())clear();return;}
        const {data:authData,error}=await supabaseAdmin.auth.getUser();
        const user=authData?.user;
        if(error||user?.id!==expected||user.is_anonymous){if(current())clear();return;}
        const {data:row,error:rowError}=await supabaseAdmin.from("users").select("is_admin").eq("id",expected).single();
        const {data:sessionData,error:sessionError}=await supabaseAdmin.auth.getSession();
        const session=sessionData?.session;
        if(!current())return;
        const ok=!rowError&&!sessionError&&row?.is_admin===true&&session?.user?.id===expected&&!!session.access_token;
        setAdminViewAuthorized(ok);setAdminViewToken(ok?session.access_token:null);
      }catch{if(current())clear();}
    }
    const {data:listener}=supabaseAdmin.auth.onAuthStateChange((_event,session)=>{
      if(!active)return;
      const id=session?.user?.id??null;
      ++request;clearTimeout(timer);
      if(id!==sessionId||!id){sessionId=id;clear();}
      if(id)timer=setTimeout(verifyAdminView,0);
    });
    const poll=setInterval(verifyAdminView,15000);
    window.addEventListener("focus",verifyAdminView);
    return()=>{active=false;++request;clearTimeout(timer);clearInterval(poll);listener.subscription.unsubscribe();window.removeEventListener("focus",verifyAdminView);};
  },[]);
  useEffect(()=>{if(!currentUserId){setRestriction(null);return;}let active=true;async function refresh(){const {data,error}=await supabase.rpc("berry_my_restriction_status");if(active)setRestriction(error||!data?null:{...data,userId:currentUserId});}refresh();window.addEventListener("focus",refresh);const timer=setInterval(refresh,30000);return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refresh);};},[currentUserId]);
  const restrictionReady=restriction?.userId===currentUserId&&!!restriction;
  useEffect(()=>{if(restrictionReady&&restriction.balance_frozen)setPayment(p=>p==="balance"?null:p);},[restrictionReady,restriction?.balance_frozen]);
  const bookingRestricted=loggedIn&&(!restrictionReady||restriction.banned||new Date(restriction.suspended_until)>new Date());
  const restrictionMessage=!restrictionReady?"Checking booking access. If this persists, refresh the page.":restriction.banned?"Your account is not permitted to make new reservations. Please contact the court for assistance.":"Your booking access is temporarily suspended until "+new Date(restriction.suspended_until).toLocaleString("en-PH",{timeZone:"Asia/Manila"})+". Please contact the court for assistance.";
  const [profile, setProfile] = useState({ name: "", email: "", phone: "", balance: 0, avatar_url: null, created_at: null });
  const [profileState,setProfileState]=useState("loading");
  const profileRequest=useRef(0);
  const [balanceUncertain,setBalanceUncertain]=useState(false);
  const [reservationUncertain,setReservationUncertain]=useState(false);
  const balanceReady=profileState==="ready"&&validWalletAmount(profile.balance);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [headerNotificationsOpen, setHeaderNotificationsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pendingSection=useRef(null);
  const [eventResume,setEventResume]=useState(null);
  const mobileMenuToggle=useRef(null);
  const [showTerms, setShowTerms] = useState(false);
  const [courtId, setCourtId] = useState(null);
  const [courtSettings, setCourtSettings] = useState({ hours_start: "06:00:00", hours_end: "23:00:00", status: null, hourly_rate: null });
  const customerCourtRequest=useRef(0);
  const [customerCourtError,setCustomerCourtError]=useState(false);
  const [customerCourts,setCustomerCourts]=useState([]);
  const [selectedCourtName,setSelectedCourtName]=useState("Court 1");
  const selectedCourtRef=useRef("Court 1");
  const [bookingError, setBookingError] = useState("");
  const [qrInfo, setQrInfo] = useState(null);
  const [showLogin, setShowLogin] = useState(()=>new URLSearchParams(window.location.search).get("login")==="1");
  useEffect(()=>{const url=new URL(window.location.href);if(url.searchParams.get("login")==="1"){url.searchParams.delete("login");window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);}},[]);
  const [authMode, setAuthMode] = useState("login");
  const [showPw, setShowPw] = useState(false);
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const authActionLock=useRef(false);
  const [logoutError,setLogoutError]=useState("");
  const [logoutBusy,setLogoutBusy]=useState(false);
  const [authError, setAuthError] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotError, setForgotError] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSentEmail,setForgotSentEmail]=useState("");

  const [memberFirstName, setMemberFirstName] = useState("");
  const [memberLastName, setMemberLastName] = useState("");
  const [memberPreferredName, setMemberPreferredName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberPassword, setMemberPassword] = useState("");
  const [memberConfirmPassword, setMemberConfirmPassword] = useState("");
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState("");

  const [selectedDate, setSelectedDate] = useState(todayStr());
  const selectedDateRef=useRef(selectedDate);
  const availabilityRequest=useRef(0);
  const [availabilityState,setAvailabilityState]=useState({key:"",status:"loading"});
  const availabilityKey=JSON.stringify([courtId,selectedDate,currentUserId]);
  const availabilityReady=!!courtId&&availabilityState.key===availabilityKey&&availabilityState.status==="ready";
  const availabilityFailed=availabilityState.key===availabilityKey&&availabilityState.status==="error";
  const [bookedHours, setBookedHours] = useState([]);
  const [dayClosure, setDayClosure] = useState(null);
  const [myHours, setMyHours] = useState([]);
  const [selected, setSelected] = useState([]);
  const [holdSeconds, setHoldSeconds] = useState(900);
  const [holdDeadline, setHoldDeadline] = useState(null);

  const [payment, setPayment] = useState(null);
  const [agree1, setAgree1] = useState(false);
  const [agree2, setAgree2] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [bookings, setBookings] = useState([]);
  const [bookingHistoryState,setBookingHistoryState]=useState("loading");
  const bookingHistoryRequest=useRef(0);
  const [myTab, setMyTab] = useState("upcoming");
  const [rescheduleId, setRescheduleId] = useState(null);

  const [customerMode,setCustomerMode]=useState(null);
  const [advanceMonths,setAdvanceMonths]=useState(null);
  const maxBookingDate=advanceMonths===null?null:addMonths(todayStr(),advanceMonths);
  useEffect(()=>{
    let active=true;
    async function refresh(){try{const {data,error}=await supabase.from("berry_booking_settings").select("advance_booking_months").eq("id",1).single();if(active)setAdvanceMonths(!error&&Number.isInteger(data?.advance_booking_months)?data.advance_booking_months:null);}catch{if(active)setAdvanceMonths(null);}}
    refresh();window.addEventListener("focus",refresh);const timer=setInterval(refresh,30000);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[]);
  useEffect(()=>{if(maxBookingDate&&(selectedDate>maxBookingDate||selectedDate<todayStr()))chooseBookingDate(todayStr());},[maxBookingDate,selectedDate]);
  const [manualMethods,setManualMethods]=useState([]);
  const [pricingRefresh,setPricingRefresh]=useState(0);
  const [modeError,setModeError]=useState(false);
  const [manualStarting,setManualStarting]=useState(false);
  const [recoveryVersion,setRecoveryVersion]=useState(0);
  const [autoOpenManual,setAutoOpenManual]=useState(false);
  const [checkoutManualPaymentId,setCheckoutManualPaymentId]=useState(null);
  const manualLock=useRef(false);
  useEffect(()=>{
    let active=true;
    setCustomerMode(null);setManualMethods([]);setModeError(false);
    async function load(){
      try{
        const {data,error}=await supabase.from("berry_booking_settings").select("mode").eq("id",1).single();
        if(error||!["automatic","manual_approval","admin_only"].includes(data?.mode))throw new Error("Settings unavailable");
        let methods=[];
        if(data.mode==="manual_approval"&&currentUserId){
          const result=await supabase.functions.invoke("berry-manual-checkout",{body:{action:"methods"}});
          if(result.error||result.data?.success!==true)throw new Error("Methods unavailable");
          methods=result.data.methods;
          if(!Array.isArray(methods)||methods.some(m=>!m||typeof m.id!=="string"||!validConfiguredFee(m.fee_type,m.fee_value))||new Set(methods.map(m=>m.id)).size!==methods.length)throw Error("Invalid payment methods");
        }
        if(active){setCustomerMode(data.mode);setManualMethods(methods);setPayment(null);}
      }catch{if(active)setModeError(true);}
    }
    load();return()=>{active=false;};
  },[currentUserId,panelOpen,pricingRefresh]);
  const basePrice = courtSettings.status ? configuredDateSlotsPrice(courtSettings.hourly_rate,courtSettings.daily_rate_periods,courtSettings.advanced_rate_rules,selectedDate,selected.map(s=>s.hour)) : NaN;
  const selectedMethod = payment==="balance"?{id:"balance",feePct:0,isBalance:true}:(customerMode==="manual_approval"?manualMethods.map(m=>({...m,feePct:0})):PAYMENT_METHODS).find((m) => m.id === payment) || null;
  const totalPrice = computeTotal(basePrice, selectedMethod);
  const lastCheckoutPrice=useRef(null);
  useEffect(()=>{
    const next=panelOpen&&step==="details"&&payment?{payment,basePrice,totalPrice}:null;
    const previous=lastCheckoutPrice.current;lastCheckoutPrice.current=next;
    if(previous&&next&&previous.payment===next.payment&&(!Object.is(previous.basePrice,next.basePrice)||!Object.is(previous.totalPrice,next.totalPrice))){setAgree1(false);setAgree2(false);setBookingError("Pricing changed. Review the updated total and accept the terms again.");}
  },[panelOpen,step,payment,basePrice,totalPrice]);
  const holdActive = !!holdDeadline && step === "qr";

  useEffect(() => {
    // INITIAL_SESSION and subsequent auth events are the single identity source.
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSessionIdentity(session?.user.id ?? null);
      if (session) {
        setLoggedIn(true);
        setCurrentUserId(session.user.id);
      } else {
        setLoggedIn(false);
        setCurrentUserId(null);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function reloadProfile() {
    const identity = sessionIdentity.current;
    if (!currentUserId || identity.id !== currentUserId) return;
    const request=++profileRequest.current;
    const current=()=>sessionIdentity.current===identity&&profileRequest.current===request;
    try{
      const {data,error}=await supabase.from("users").select("name, email, phone, balance, avatar_url, created_at").eq("id",currentUserId).single();
      if(!current())return;
      if(error||!data||!validWalletAmount(data.balance))throw Error("Profile unavailable");
      setProfile(data);setProfileState("ready");
      return true;
    }catch{if(current())setProfileState("error");return false;}
  }

  useEffect(() => {
    if (!currentUserId) {
      setProfile({ name: "", email: "", phone: "", balance: 0, avatar_url: null });
      return;
    }
    reloadProfile();
    const refresh=()=>{if(document.visibilityState==="visible")reloadProfile();};
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  }, [currentUserId]);

  async function refreshCustomerCourt(){
    const request=++customerCourtRequest.current;
    try{
      const {data:rows,error}=await supabase.from("courts").select("id,name,booking_enabled,hours_start,hours_end,status,hourly_rate,daily_rate_periods,advanced_rate_rules").order("name");
      const primary=Array.isArray(rows)&&rows.filter(c=>c.name==="Court 1").length===1?rows.find(c=>c.name==="Court 1"):null;
      const matches=Array.isArray(rows)?rows.filter(c=>c.name===selectedCourtRef.current):[];
      const data=primary&&matches.length===1?{...matches[0],status:primary.status}:null;
      if(request!==customerCourtRequest.current)return false;
      if(error||!data?.id||!validMaintenanceMode(data.status)||!validCourtHours(data.hours_start?.slice(0,5),data.hours_end?.slice(0,5))||!validConfiguredRate(data.hourly_rate))throw Error("Court unavailable");
      setCustomerCourts(rows);
      setCourtId(data.id);
      setCourtSettings(previous=>previous.booking_enabled===data.booking_enabled&&previous.status===data.status&&previous.hours_start===data.hours_start&&previous.hours_end===data.hours_end&&previous.hourly_rate===Number(data.hourly_rate)&&JSON.stringify(previous.daily_rate_periods)===JSON.stringify(data.daily_rate_periods)&&JSON.stringify(previous.advanced_rate_rules)===JSON.stringify(data.advanced_rate_rules)?previous:{booking_enabled:data.booking_enabled,hours_start:data.hours_start,hours_end:data.hours_end,status:data.status,hourly_rate:Number(data.hourly_rate),daily_rate_periods:data.daily_rate_periods,advanced_rate_rules:data.advanced_rate_rules});
      setCustomerCourtError(false);return true;
    }catch{if(request===customerCourtRequest.current){setCourtSettings(previous=>({...previous,status:null}));setCustomerCourts([]);setCustomerCourtError(true);}return false;}
  }
  useEffect(()=>{
    refreshCustomerCourt();
    const refresh=()=>{if(document.visibilityState==="visible")refreshCustomerCourt();};
    const timer=setInterval(refresh,15000);
    window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
    return()=>{++customerCourtRequest.current;clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[]);

  useEffect(() => {
    if (!currentUserId) {
      setBookings([]);
      return;
    }
    loadMyBookings();
    const refresh=()=>{if(document.visibilityState==="visible")loadMyBookings();};
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  }, [currentUserId]);

  async function loadMyBookings() {
    const identity = sessionIdentity.current;
    if (!currentUserId || identity.id !== currentUserId) return;
    const request=++bookingHistoryRequest.current;
    const current=()=>sessionIdentity.current===identity&&request===bookingHistoryRequest.current;
    try{
    const { data, error, count } = await supabase
      .from("booking_slots")
      .select("id, court_id, courts(name), slot_date, start_time, end_time, price, status, bookings!inner(user_id,payment_status)",{count:"exact"})
      .eq("bookings.user_id", currentUserId)
      .neq("bookings.payment_status","test_void")
      .in("status", ["booked", "cancelled", "converted"])
      .order("slot_date", { ascending: true })
      .order("start_time", { ascending: true })
      .order("id", { ascending: true });

    if(!current())return false;
    if(error||!Array.isArray(data)||count!==data.length||new Set(data.map(row=>row.id)).size!==data.length||data.some(row=>!row.id||row.bookings?.user_id!==currentUserId||!["booked","cancelled","converted"].includes(row.status)||!Number.isFinite(Date.parse(`${row.slot_date}T${row.start_time}+08:00`))||typeof row.end_time!=="string"||!validWalletAmount(row.price)))throw Error("History unavailable");

    const now = new Date();
    const mapped = data.map((row) => {
      const start = new Date(`${row.slot_date}T${row.start_time}+08:00`);
      const hoursUntil = (start - now) / (1000 * 60 * 60);
      return {
        id: row.id,
        courtId: row.court_id,
        courtName: row.courts?.name||"Court unavailable",
        status: row.status,
        paymentStatus: row.bookings?.payment_status,
        startAt: start.getTime(),
        dateLabel: start.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Asia/Manila" }),
        timeLabel: `${formatHourLabel(Number(row.start_time.slice(0, 2)))} – ${formatHourLabel(Number(row.end_time.slice(0, 2)))}`,
        price: row.price,
        hoursUntil,
      };
    });
    if(current()){setBookings(mapped);setBookingHistoryState("ready");return true;}
    return false;
    }catch{if(current())setBookingHistoryState("error");return false;}
  }

  useEffect(() => {
    if (!courtId) return;
    const refresh = () => {
      if (document.visibilityState === "visible") loadAvailability(selectedDate);
    };
    refresh();
    const timer = setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [selectedDate, courtId, currentUserId]);

  async function loadAvailability(dateStr) {
    const identity=sessionIdentity.current;
    if(!courtId||dateStr!==selectedDateRef.current||identity.id!==currentUserId)return;
    const request=++availabilityRequest.current;
    const key=JSON.stringify([courtId,dateStr,currentUserId]);
    const current=()=>availabilityRequest.current===request&&selectedDateRef.current===dateStr&&sessionIdentity.current===identity;
    try{
      const [slots,closures]=await Promise.all([
        supabase.rpc("berry_calendar_availability",{p_court:courtId,p_date:dateStr}),
        supabase.from("closures").select("court_id,type,start_date,end_date,day_of_week,start_time,end_time,reason")
          .or(`type.eq.recurring_weekly,and(start_date.lte.${dateStr},end_date.gte.${dateStr}),and(start_date.eq.${dateStr},end_date.is.null)`)
      ]);
      if(!current())return;
      if(slots.error||closures.error||!Array.isArray(slots.data)||!Array.isArray(closures.data))throw Error("Availability unavailable");
      // The calendar RPC returns one row per occupied hourly start and boolean ownership.
      if(slots.data.some(r=>!r||typeof r.start_time!=="string"||!/^(0[0-9]|1[0-9]|2[0-2]):00(?::00)?$/.test(r.start_time)||typeof r.is_mine!=="boolean"))throw Error("Invalid availability response");
      const all=slots.data.map(r=>Number(r.start_time.slice(0,2)));
      if(new Set(all).size!==all.length)throw Error("Duplicate availability row");
      const mine=slots.data.filter(r=>r.is_mine===true).map(r=>Number(r.start_time.slice(0,2)));
      const closure=calendarClosure(closures.data,courtId,dateStr);
      setBookedHours(all);setMyHours(mine);setDayClosure(closure);
      setAvailabilityState({key,status:"ready"});
    }catch{
      if(current()){setBookedHours([]);setMyHours([]);setDayClosure(null);setAvailabilityState({key,status:"error"});}
    }
  }

  function chooseCustomerCourt(name){
    if(name===selectedCourtRef.current||slotEditingLocked||manualLock.current||bookingRestricted)return;
    const target=customerCourts.find(c=>c.name===name);
    if(!target||target.booking_enabled!==true)return;
    selectedCourtRef.current=name;
    ++customerCourtRequest.current;++availabilityRequest.current;
    setCourtId(null);setCourtSettings(previous=>({...previous,booking_enabled:false}));
    setAvailabilityState({key:"",status:"loading"});setBookedHours([]);setMyHours([]);setDayClosure(null);
    resetSelection();setSelectedCourtName(name);refreshCustomerCourt();
  }

  function chooseBookingDate(dateStr){
    if(dateStr===selectedDateRef.current||manualLock.current||panelOpen)return;
    if(!maxBookingDate||dateStr<todayStr()||dateStr>maxBookingDate)return;
    selectedDateRef.current=dateStr;
    ++availabilityRequest.current;
    setAvailabilityState({key:"",status:"loading"});
    setBookedHours([]);setMyHours([]);setDayClosure(null);
    resetSelection();
    setSelectedDate(dateStr);
  }

  function slotCanBeSelected(slot){
    return courtSettings.booking_enabled===true&&availabilityReady&&!!maxBookingDate&&selectedDate>=todayStr()&&selectedDate<=maxBookingDate&&
      (courtSettings.status==="active"||(courtSettings.status==="maintenance_booking"&&adminViewAuthorized))&&
      slotIsFuture(selectedDate,slot.hour)&&slot.hour>=openingHour(courtSettings.hours_start)&&
      slot.hour<Number(courtSettings.hours_end.slice(0,2))&&
      !bookedHours.includes(slot.hour)&&!dayClosure?.fullDay&&!dayClosure?.partialHours?.has(slot.hour);
  }

  const selectionValid=Number.isFinite(basePrice)&&basePrice>0&&selected.length>=1&&selected.length<=3&&selected.every(slotCanBeSelected);
  const slotEditingLocked=selectionLocked({panelOpen,step,processing:manualStarting,reservationUncertain,balanceUncertain,checkoutManualPaymentId,holdDeadline});
  useEffect(()=>{
    if(!availabilityReady||step!=="details"||panelOpen||manualLock.current)return;
    setSelected(prev=>{const next=prev.filter(slotCanBeSelected);return next.length===prev.length?prev:next;});
  },[availabilityState,selectedDate,courtSettings.hours_start,courtSettings.hours_end,courtSettings.status,courtSettings.booking_enabled,adminViewAuthorized,maxBookingDate,step,panelOpen]);

  useEffect(() => {
    if (!holdActive) return;
    const t = setInterval(() => {
      setHoldSeconds((s) => Math.max(0, Math.ceil((holdDeadline - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [holdActive, holdDeadline]);

  function resetSelection() {
    setPanelOpen(false);
    setStep("details");
    setSelected([]);
    setHoldSeconds(900);
    setHoldDeadline(null);
    setPayment(null);
    setAgree1(false);
    setAgree2(false);
    setBookingError("");
  }

  function toggleSlot(slot) {
    if(slotEditingLocked||manualLock.current||bookingRestricted||!slotCanBeSelected(slot))return;
    const next=toggleDraftSlot(selected,slot);
    if(next===selected)return;
    // Clearing the final draft slot returns to the calendar. No reservation exists yet.
    if(panelOpen&&next.length===0){resetSelection();return;}
    setSelected(next);
    setAgree1(false);setAgree2(false);setBookingError("");
  }

  function handleBookNow() {
    if(panelOpen||slotEditingLocked||manualLock.current||bookingRestricted||!selectionValid)return;
    if(reservationUncertain)setBookingError("Previous reservation could not be confirmed. Reload and check active reservations before booking again.");
    if (!loggedIn) {
      setShowLogin(true);
      return;
    }
    setName(profile.name || "");
    setEmail(profile.email || "");
    setPhone(profile.phone || "");
    setStep("details");
    setPanelOpen(true);
  }

  async function handleForgotPassword(e) {
    e.preventDefault();
    if(authActionLock.current)return;
    const requestedEmail=forgotEmail.trim();
    if(requestedEmail.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)){setForgotError("Enter a valid email address.");return;}
    authActionLock.current=true;setForgotError("");
    setForgotLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(requestedEmail, {
        redirectTo: "https://theberrysmash.com/reset-password",
      });
      if (error) { setForgotError("Unable to request a reset link. Please try again."); return; }
      setForgotSentEmail(requestedEmail);setForgotSent(true);
    } catch { setForgotError("Unable to request a reset link. Please try again."); }
    finally { authActionLock.current=false;setForgotLoading(false); }
  }

  async function approvedTestEmail(email) {
    if(courtSettings.status!=="maintenance_booking")return true;
    if(!adminViewAuthorized)return false;
    const {data,error}=await supabaseAdmin.from("berry_admin_view_test_accounts").select("email").eq("email",String(email||"").trim().toLowerCase()).maybeSingle();
    return !error&&!!data;
  }
  useEffect(()=>{
    if(courtSettings.status!=="maintenance_booking"||!adminViewAuthorized||!currentUserId)return;
    let active=true,checking=false;
    const identity=sessionIdentity.current;
    const current=()=>active&&sessionIdentity.current===identity&&identity.id===currentUserId;
    async function verify(){
      if(checking||!current())return;
      checking=true;
      try{
        const {data,error}=await supabase.auth.getUser();
        if(!current())return;
        const allowed=!error&&data?.user?.id===identity.id&&data.user.email_confirmed_at&&await approvedTestEmail(data.user.email);
        if(!current()||allowed)return;
        setPanelOpen(false);setAuthError("This customer account is not approved for Admin View.");
        // Let the customer auth listener own identity changes; never clear a newer session.
        await supabase.auth.signOut({scope:"local"});
      }catch{if(current()){setPanelOpen(false);setAuthError("Admin View access could not be verified. Refresh before continuing.");}}
      finally{checking=false;}
    }
    verify();window.addEventListener("focus",verify);const timer=setInterval(verify,15000);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",verify);};
  },[courtSettings.status,adminViewAuthorized,currentUserId]);
  async function handleLoginSubmit(e, forcedMode) {
    e.preventDefault();
    if(authActionLock.current)return;
    const mode=forcedMode || authMode;
    const normalizedEmail=authEmail.trim();
    if(mode!=="login" && (authName.trim().length<2 || authName.trim().length>60)){setAuthError("Enter a name of 2–60 characters.");return;}
    authActionLock.current=true;
    setAuthError("");
    setAuthLoading(true);
    try {
    if(!(await approvedTestEmail(normalizedEmail))){setAuthError("This customer account is not approved for Admin View.");return;}
    if (mode === "login") {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: authPassword,
      });
      if (error) {
        setAuthLoading(false);
        setAuthError(authFailureMessage(error,"login"));
        return;
      }
      if(courtSettings.status==="maintenance_booking"&&(!data.user?.email_confirmed_at||!(await approvedTestEmail(data.user.email)))){
        await supabase.auth.signOut({scope:"local"});setAuthLoading(false);setAuthError("This customer account is not approved for Admin View.");return;
      }
      const identity = sessionIdentity.current;
      if (!data.session || !data.user || identity.id !== data.user.id) {
        setAuthError("Sign-in session could not be confirmed. Please try again.");
        return;
      }
      const { data: profileData, error: profileError } = await supabase
        .from("users")
        .select("name, email, phone, balance, avatar_url, created_at")
        .eq("id", data.user.id)
        .single();
      if (sessionIdentity.current !== identity) return;
      setAuthPassword("");
      if (profileError || !profileData) {
        setAuthError("Signed in, but your profile could not be loaded. Refresh before booking.");
        return;
      }
      setShowLogin(false);
      if (profileData) {
        setName(profileData.name || "");
        setEmail(profileData.email || "");
        setPhone(profileData.phone || "");
      }
      if (selected.length > 0) {
        setStep("details");
        setPanelOpen(true);
      }
    } else {
      if (authPassword.length < MIN_NEW_PASSWORD_LENGTH) {
        setAuthLoading(false);
        setAuthError(NEW_PASSWORD_ERROR);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: authPassword,
        options: { data: { name: authName.trim() } },
      });
      setAuthLoading(false);
      if (error) {
        setAuthError(authFailureMessage(error,"signup"));
        return;
      }
      if (!data.session || !data.user) {
        setAuthError("Check your email for any required confirmation, then sign in.");
        return;
      }
      if (sessionIdentity.current.id !== data.user.id) return;
      setShowLogin(false);
      setAuthPassword("");
      setName(authName.trim());
      setEmail(normalizedEmail);
      setPhone("");
      if (selected.length > 0) {
        setStep("details");
        setPanelOpen(true);
      }
    }
    } catch {
      setAuthError("Unable to complete authentication. Please try again.");
    } finally { authActionLock.current=false;setAuthLoading(false); }
  }

  async function handleCustomerLogout(){
    if(authActionLock.current)return;
    authActionLock.current=true;setLogoutBusy(true);setLogoutError("");
    try{
      const {error}=await supabase.auth.signOut({scope:"local"});
      if(error)throw error;
      syncSessionIdentity(null);setLoggedIn(false);setCurrentUserId(null);
      setView("home");setMobileNavOpen(false);setShowLogin(false);
    }catch{setLogoutError("Unable to log out. Please try again.");}
    finally{authActionLock.current=false;setLogoutBusy(false);}
  }

  const PAYMONGO_TYPE = { qrph: "qrph", gcash: "gcash", maya: "paymaya" };

  function closeHeaderMenus(){
    setMobileNavOpen(false);setAccountMenuOpen(false);setHeaderNotificationsOpen(false);
  }
  function goToView(targetView) {
    pendingSection.current=null;closeHeaderMenus();
    setView(targetView);
    window.scrollTo(0, 0);
  }
  function scrollToMountedSection(id){
    const el=Array.from(document.querySelectorAll("[data-scroll-anchor]")).find(node=>node.dataset.scrollAnchor===id)||document.getElementById(id);
    if(!el)return false;
    const navH=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-h"))||76;
    const targetTop=id==="home-top"?0:el.getBoundingClientRect().top+window.scrollY-navH;
    window.scrollTo({top:Math.max(0,targetTop),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
    return true;
  }
  function scrollToSection(id) {
    closeHeaderMenus();
    if(id==="membership"&&loggedIn){pendingSection.current=null;return;}
    if(courtSettings.status==="maintenance_login_only")return;
    if(view==="home"&&scrollToMountedSection(id)){pendingSection.current=null;return;}
    pendingSection.current=id;setView("home");
  }
  useEffect(()=>{
    if(loggedIn&&pendingSection.current==="membership"){pendingSection.current=null;return;}
    if(view==="home"&&pendingSection.current&&scrollToMountedSection(pendingSection.current))pendingSection.current=null;
  },[view,courtSettings.status,adminViewAuthorized,loggedIn]);
  useEffect(()=>{
    function dismiss(e){
      if(e.key!=="Escape")return;
      if(mobileNavOpen)mobileMenuToggle.current?.focus();
      closeHeaderMenus();
    }
    window.addEventListener("keydown",dismiss);
    return()=>window.removeEventListener("keydown",dismiss);
  },[mobileNavOpen]);
  useEffect(()=>{
    // Menus belong to the active navigation mode; never restore a hidden menu
    // when rotating a device or resizing across the existing mobile breakpoint.
    const breakpoint=window.matchMedia("(max-width: 767px)");
    const resetMenus=()=>closeHeaderMenus();
    if(typeof breakpoint.addEventListener==="function"){
      breakpoint.addEventListener("change",resetMenus);
      return()=>breakpoint.removeEventListener("change",resetMenus);
    }
    if(typeof breakpoint.addListener==="function"){
      breakpoint.addListener(resetMenus);
      return()=>breakpoint.removeListener(resetMenus);
    }
  },[]);

  async function handleMembershipSubmit(e) {
    e.preventDefault();
    setMemberError("");
    if(authActionLock.current)return;
    if(loggedIn){setMemberError("You already have an account. Log out before registering another.");return;}
    if(!memberFirstName.trim()||!memberLastName.trim()||(`${memberFirstName.trim()} ${memberLastName.trim()}`).length>60){setMemberError("Enter your first and last name (up to 60 characters combined).");return;}

    if (memberPassword !== memberConfirmPassword) {
      setMemberError("Passwords do not match.");
      return;
    }
    if (memberPassword.length < MIN_NEW_PASSWORD_LENGTH) {
      setMemberError(NEW_PASSWORD_ERROR);
      return;
    }

    authActionLock.current=true;setMemberLoading(true);
    try {
    if(!(await approvedTestEmail(memberEmail.trim()))){setMemberError("This email is not approved for Admin View.");return;}
    const fullName = `${memberFirstName.trim()} ${memberLastName.trim()}`;
    const { data, error } = await supabase.auth.signUp({
      email: memberEmail.trim(),
      password: memberPassword,
      options: {
        data: {
          name: fullName,
          first_name: memberFirstName,
          last_name: memberLastName,
          preferred_name: memberPreferredName,
        },
      },
    });
    setMemberLoading(false);
    if (error) {
      setMemberError(authFailureMessage(error,"signup"));
      return;
    }

    if (!data.session || !data.user) {
      setMemberError("Check your email for any required confirmation, then sign in.");
      return;
    }
    if (sessionIdentity.current.id !== data.user.id) return;
    setMemberPassword("");
    setMemberConfirmPassword("");
    setName(fullName);
    setEmail(memberEmail);
    setPhone("");
    } catch {
      setMemberError("Unable to complete registration. Please try again.");
    } finally { authActionLock.current=false;setMemberLoading(false); }
  }

  async function callFinalize(intentId) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sign in required");
    const res = await fetch(
      "https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/finalize-booking-v2",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(adminViewToken?{"x-admin-authorization":`Bearer ${adminViewToken}`}:{}) },
        body: JSON.stringify({ intentId }),
      }
    );
    return res.json();
  }

  function pollQrPayment(intentId, slotDate) {
    const identity=sessionIdentity.current;
    const interval = setInterval(async () => {
      if(sessionIdentity.current!==identity){clearInterval(interval);return;}
      let result;
      try {
        result = await callFinalize(intentId);
      } catch (err) {
        return;
      }
      if(sessionIdentity.current!==identity){clearInterval(interval);return;}
      if (result.success === true) {
        clearInterval(interval);
        await loadMyBookings();
        await loadAvailability(slotDate);
        if(sessionIdentity.current===identity)setStep("confirm");
      } else if (result.status === "error" || result.status === "not_found") {
        clearInterval(interval);
        setBookingError("Payment is not confirmed yet. Check My bookings before retrying. If you already paid, contact the court.");
        setStep("details");
      }
    }, 4000);
  }

  async function handleConfirm() {
    const identity=sessionIdentity.current;
    const stillCurrent=()=>sessionIdentity.current===identity&&identity.id===currentUserId&&!!identity.id;
    if(!stillCurrent()||manualLock.current)return;
    setBookingError("");
    if(!agree1||!agree2||!name.trim()||!email.trim()||!phone.trim()){setBookingError("Complete the booking details and accept the terms before continuing.");return;}
    if(reservationUncertain){setBookingError("Previous reservation could not be confirmed. Reload and check active reservations before booking again.");return;}
    if(balanceUncertain){setBookingError("Previous payment unconfirmed. Reload and review your bookings and balance before paying again.");return;}
    if(payment==="balance"&&!balanceReady){setBookingError("Balance unavailable. Refresh your wallet before paying.");return;}
    if(payment==="balance"&&Number(profile.balance)<basePrice){setBookingError("Insufficient account balance.");return;}
    if(bookingRestricted){setBookingError(restrictionMessage);return;}
    if(!Number.isFinite(basePrice)||basePrice<=0||!Number.isFinite(totalPrice)||totalPrice<=0){setBookingError("Current pricing unavailable. Refresh and review your booking.");return;}
    if(!selectionValid){setBookingError("Availability changed or could not be confirmed. Check your selected hours before continuing.");return;}
    if(payment==="balance"&&restriction?.balance_frozen){setBookingError("Your account balance is currently frozen. Please contact the court.");return;}

    if (!currentUserId || !courtId) {
      setBookingError("Could not identify your account or the court. Please refresh and try again.");
      return;
    }

    if (!customerMode || customerMode==="admin_only") {setBookingError("Online booking is currently unavailable.");return;}
    if (customerMode==="manual_approval" && payment!=="balance") {
      if(manualLock.current)return;
      if(!manualMethods.some(m=>m.id===payment)){setBookingError("Select a payment method.");return;}
      manualLock.current=true;setManualStarting(true);
      try{
        const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
        if(!stillCurrent())return;
        const session=sessionData?.session;
        if(sessionError||session?.user.id!==identity.id||!session.access_token){setBookingError("Your session could not be confirmed. Please sign in again.");return;}
        const {data,error}=await supabase.functions.invoke("berry-manual-checkout",{body:{action:"start",courtId,slotDate:selectedDate,hours:selected.map(s=>s.hour),channelId:payment,expectedAmount:totalPrice},headers:{Authorization:`Bearer ${session.access_token}`,...(adminViewToken?{"x-admin-authorization":`Bearer ${adminViewToken}`}:{})}});
        if(!stillCurrent())return;
        if(error?.context?.status===409){
          let rejection;try{rejection=await error.context.json();}catch{/* ambiguous result: use existing recovery guard */}
          if(!stillCurrent())return;
          if(rejection?.code==="PRICE_CHANGED"){
            setPayment(null);setAgree1(false);setAgree2(false);setPricingRefresh(v=>v+1);
            await refreshCustomerCourt();if(!stillCurrent())return;
            setBookingError("The rate or processing fee changed. Review the updated total and select a payment method again.");return;
          }
        }
        if(error||data?.success!==true||!data.reservation?.id)throw new Error("Reservation uncertain");
        setCheckoutManualPaymentId(data.reservation.id);setAutoOpenManual(false);setStep("manual");setPanelOpen(true);setHoldDeadline(null);setRecoveryVersion(v=>v+1);
        await loadAvailability(selectedDate);
      }catch{if(stillCurrent()){setReservationUncertain(true);setRecoveryVersion(v=>v+1);setBookingError("Reservation could not be confirmed. Reload and check your active reservations before retrying.");await loadAvailability(selectedDate);}}
      finally{manualLock.current=false;setManualStarting(false);}
      return;
    }
    if (payment === "balance") {
      if(manualLock.current)return;
      manualLock.current=true;setManualStarting(true);
      try {
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
      const token=sessionData?.session?.access_token;
      if(!stillCurrent())return;
      if(sessionError||sessionData?.session?.user.id!==identity.id||!token){setBookingError("Your session could not be confirmed. Please sign in again.");return;}
      let result;
      try {
        const res = await fetch(
          "https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/pay-with-balance",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(adminViewToken?{"x-admin-authorization":`Bearer ${adminViewToken}`}:{}) },
            body: JSON.stringify({
              courtId,
              slotDate: selectedDate,
              slots: selected.map((s) => ({ hour: s.hour })),
              amount: basePrice,
            }),
          }
        );
        result = await res.json();
        if(!stillCurrent())return;
        if(res.status===400&&result.error==="Payment price changed"){
          await refreshCustomerCourt();
          if(!stillCurrent())return;
          setAgree1(false);setAgree2(false);setBookingError("The hourly rate has changed. Review the updated total before trying again.");
          return;
        }
        if(!res.ok||result.success!==true||!result.bookingId)throw new Error("Balance payment not confirmed");
      } catch (err) {
        if(stillCurrent()){setBalanceUncertain(true);setBookingError("Balance payment could not be confirmed. Reload the page and check your bookings and balance before retrying.");}
        return;
      }
      if (result.error) {
        setBookingError(result.error);
        return;
      }
      if(stillCurrent())setStep("confirm");
      await Promise.allSettled([loadMyBookings(),loadAvailability(selectedDate),reloadProfile()]);
      return;
      } catch {if(stillCurrent())setBookingError("Unable to check your session. Refresh before continuing.");} finally {manualLock.current=false;setManualStarting(false);}
    }

    if (!PAYMENT_METHODS.some((m) => m.id === payment && m.available)) {
      setBookingError("Online payments are temporarily unavailable.");
      return;
    }

    const pmType = PAYMONGO_TYPE[payment];
    if (!pmType) {
      setBookingError("Please select a valid payment method.");
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if(!stillCurrent()||sessionData.session?.user.id!==identity.id)return;
    if (!token) { setBookingError("Please sign in again."); return; }

    let result;
    try {
      const res = await fetch(
        "https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/create-payment-v2",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            courtId,
            slotDate: selectedDate,
            slots: selected.map((s) => ({ hour: s.hour })),
            paymentMethod: payment,
            guestPhone: phone,
          }),
        }
      );
      result = await res.json();
    } catch (err) {
      if(stillCurrent())setBookingError("Could not reach the payment service. Please try again.");
      return;
    }

    if(!stillCurrent())return;
    if (result.error || !result.intentId) { setBookingError("Payment could not be confirmed. Check your reservations before trying again."); return; }
    sessionStorage.setItem("cf_pending_intent", result.intentId);
    if (result.expiresAt) { setHoldDeadline(Date.parse(result.expiresAt)); setHoldSeconds(Math.max(0, Math.ceil((Date.parse(result.expiresAt)-Date.now())/1000))); }
    const nextAction = result.nextAction;

    if (nextAction?.type === "redirect" && nextAction.redirect?.url) {
      sessionStorage.setItem("cf_pending_intent", result.intentId);
      window.location.href = nextAction.redirect.url;
      return;
    }

    if (nextAction?.type === "consume_qr" && nextAction.code?.image_url) {
      setQrInfo({ imageUrl: nextAction.code.image_url, testUrl: nextAction.code.test_url });
      setStep("qr");
      pollQrPayment(result.intentId, selectedDate);
      return;
    }

    setBookingError("Could not start payment. Please try again.");
  }

  const paymentEligible=payment==="balance"?balanceReady&&!balanceUncertain&&restrictionReady&&!restriction?.balance_frozen&&Number(profile.balance)>=basePrice:customerMode==="manual_approval"&&manualMethods.some(m=>m.id===payment);
  const checkoutNeedsReview = !manualStarting && (!selectionValid || reservationUncertain || balanceUncertain);
  const canSubmitDetails = Number.isFinite(basePrice) && basePrice>0 && Number.isFinite(totalPrice) && totalPrice>0 && selectionValid && !bookingRestricted && !balanceUncertain && !reservationUncertain && paymentEligible && name.trim() && email.trim() && phone.trim() && agree1 && agree2 && customerMode && customerMode!=="admin_only" && !manualStarting && !modeError;
  function openPendingPayments(){
    resetSelection();setCheckoutManualPaymentId(null);setMyTab("pending");setAutoOpenManual(false);setRecoveryVersion(v=>v+1);goToView("account");
  }

  const startHour = openingHour(courtSettings.hours_start || "06:00:00");
  const endHour = parseInt((courtSettings.hours_end || "23:00:00").slice(0, 2), 10);

  const daySlots = useMemo(() => generateSlots(startHour, endHour), [startHour, endHour]);

  const bySection = useMemo(() => {
    const g = { Morning: [], Afternoon: [], Evening: [] };
    daySlots.forEach((s) => g[s.section].push(s));
    return g;
  }, [daySlots]);

  const isToday = selectedDate === todayStr();

  const bookingLocked = courtSettings.status === "maintenance_login_only";
  const effectiveView = bookingLocked && loggedIn ? "account" : view;

  if(!validMaintenanceMode(courtSettings.status)){
    return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",background:COLORS.ivory,padding:24,textAlign:"center"}}><div><h1 style={{fontSize:24,color:COLORS.onyx}}>{customerCourtError?"Court status unavailable":"Checking court status…"}</h1>{customerCourtError&&<><p role="alert">We could not verify whether the website is open. Please try again.</p><button className="cf-btn" onClick={refreshCustomerCourt}>Retry</button></>}</div></main>;
  }
  if (courtSettings.status === "maintenance_login_only" && !loggedIn) {
    return (
      <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <style>{CUSTOMER_FORM_STYLES}</style>
        <div style={{ maxWidth: 420, width: "100%", minWidth: 0, textAlign: "center" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 26, lineHeight: 1.25, color: COLORS.onyx, marginBottom: 12 }}>We'll be right back</h1>
          <p style={{ fontSize: 14, lineHeight: 1.55, color: COLORS.muted, marginBottom: 20 }}>The Berry Smash is temporarily under maintenance. Existing customers can still access their account.</p>
          <form onSubmit={(e) => handleLoginSubmit(e,"login")} style={{ textAlign: "left", background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: "var(--radius-md)", padding: 20, boxShadow: "var(--shadow-sm)" }}>
            <label className="cf-label" htmlFor="berry-field-auth-email">Email</label>
            <input id="berry-field-auth-email" className="cf-input" type="email" required value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} style={{ marginBottom: 12 }} />
            <label className="cf-label" htmlFor="berry-field-auth-password">Password</label>
            <input id="berry-field-auth-password" className="cf-input" type={showPw ? "text" : "password"} required value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} style={{ marginBottom: 16 }} />
            {authError && <div role="alert" style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>{authError}</div>}
            <button className="cf-btn" type="submit" disabled={authLoading} style={{ width: "100%", height: 42, borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 14, fontWeight: 500, opacity: authLoading ? 0.6 : 1 }}>{authLoading ? "Signing in…" : "Log in to your account"}</button>
          </form>
        </div>
      </div>
    );
  }

  if (courtSettings.status === "maintenance_full" || (courtSettings.status === "maintenance_booking" && !adminViewAuthorized)) {
    return (
      <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 26, color: COLORS.onyx, marginBottom: 12 }}>We'll be right back</h1>
          <p style={{ fontSize: 14, color: COLORS.muted }}>The Berry Smash is temporarily down for maintenance. Please check back soon.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "'Stack Sans Text', 'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", color: COLORS.text }}>
      <style>{`
        ${CUSTOMER_FORM_STYLES}
        .cf-tab { padding: 10px 4px; cursor: pointer; border-bottom: 2px solid transparent; font-size: 14px; transition: color 0.15s, border-color 0.15s; }
        .cf-tab.active { border-bottom-color: ${COLORS.onyx}; font-weight: 500; color: ${COLORS.onyx}; }
        .cf-tab:not(.active) { color: ${COLORS.muted}; }
        .cf-tab:not(.active):hover { color: ${COLORS.onyx}; }
        .cf-slot-row { display:flex; justify-content:space-between; align-items:center; padding:12px 14px; border-radius:var(--radius-sm); border:1px solid ${COLORS.border}; margin-bottom:8px; cursor:pointer; background:#fff; transition: box-shadow 0.15s, transform 0.15s; }
        .cf-slot-row:hover { box-shadow: var(--shadow-sm); transform: translateY(-1px); }
        .cf-cell-hover { opacity: 0; transition: opacity 0.15s; }
        .cf-cell:hover .cf-cell-hover { opacity: 1; }

        /* Cards: consistent radius, shadow, and a subtle lift on hover */
        .cf-card { border-radius: var(--radius-md); box-shadow: var(--shadow-sm); transition: box-shadow 0.2s ease, transform 0.2s ease; }
        .cf-card--hoverable:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); }

        /* Booking slot pills */
        .cf-slot-pill { border-radius: 999px !important; transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease; }
        .cf-slot-pill:hover:not(:disabled) { transform: scale(1.04); box-shadow: var(--shadow-sm); filter: brightness(1.03); }
        .cf-slot-pill:active:not(:disabled) { transform: scale(0.96); }

        .cf-heading { font-family: var(--font-display); }

        /* Hero banner */
        .cf-view-page {
          background: #fff;
          min-height: calc(100vh - var(--nav-h));
          padding-top: calc(var(--nav-h) + 40px);
        }
        .cf-hero {
          position: relative;
          overflow: hidden;
          background: linear-gradient(180deg, var(--brand-primary-dark) 0%, var(--brand-primary) 100%);
          color: #fff;
          padding: 72px 32px;
          min-height: 100vh;
          min-height: 100svh;
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .cf-hero-fade {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 140px;
          background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, #fff 100%);
          z-index: 3;
          pointer-events: none;
        }
        .cf-hero-fade-top {
          position: absolute;
          left: 0;
          right: 0;
          top: 0;
          height: 140px;
          background: linear-gradient(to bottom, #fff 0%, rgba(255,255,255,0) 100%);
          z-index: 3;
          pointer-events: none;
        }
        .cf-hero-court {
          position: absolute;
          inset: 0;
          z-index: 0;
          opacity: 0.8;
          pointer-events: none;
        }
        .cf-court-boundary {
          position: absolute;
          top: 8%; bottom: 8%; left: 3.75%; right: 3.75%;
          border: 2px solid #fff;
          z-index: 2;
        }
        .cf-court-kitchen {
          position: absolute;
          top: calc(8% + 2px); bottom: calc(8% + 2px);
          background: rgba(255,255,255,0.12);
        }
        .cf-court-kitchen-left { left: 35.3125%; right: 50%; border-left: 2px solid #fff; }
        .cf-court-kitchen-right { left: 50%; right: 35.3125%; border-right: 2px solid #fff; }
        .cf-court-centerline {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          height: 2px;
          background: #fff;
        }
        .cf-court-centerline-left { left: calc(3.75% + 2px); right: 64.6875%; }
        .cf-court-centerline-right { left: 64.6875%; right: calc(3.75% + 2px); }
        .cf-court-net {
          position: absolute;
          top: calc(8% + 2px); bottom: calc(8% + 2px); left: 50%;
          width: 3px;
          transform: translateX(-50%);
          background: var(--brand-accent);
          z-index: 1;
        }
        @media (max-width: 767px) and (orientation: portrait) {
          .cf-court-kitchen { left:calc(3.75% + 2px);right:calc(3.75% + 2px);border:0; }
          .cf-court-kitchen-left { top:36.6364%;bottom:50%;border-top:2px solid white; }
          .cf-court-kitchen-right { top:50%;bottom:36.6364%;border-bottom:2px solid white; }
          .cf-court-centerline { left:50%;right:auto;width:2px;height:auto;transform:translateX(-50%); }
          .cf-court-centerline-left { top:calc(8% + 2px);bottom:63.3636%; }
          .cf-court-centerline-right { top:63.3636%;bottom:calc(8% + 2px); }
          .cf-court-net { left:calc(3.75% + 2px);right:calc(3.75% + 2px);top:50%;bottom:auto;width:auto;height:3px;transform:translateY(-50%); }
          .cf-hero-scene .cf-paddle { left:50%;right:auto;margin-top:0; }
          .cf-hero-scene { z-index:3; }
          .cf-hero-fade,.cf-hero-fade-top { height:48px; }
          .cf-hero-scene .cf-ball { width:22px;height:22px;left:50%;top:30%; }
          .cf-hero-scene .cf-ball { z-index:3; }
          .cf-hero-scene .cf-paddle-left { top:calc(8% + 8px);bottom:auto; }
          .cf-hero-scene .cf-paddle-right { top:auto;bottom:calc(8% + 8px); }
        }
        @media (max-width:767px) and (orientation:portrait) and (prefers-reduced-motion:reduce) {
          .cf-hero-scene .cf-paddle { transform:translateX(-50%) !important; }
        }
        .cf-hero-inner {
          position: relative;
          z-index: 4;
          max-width: 620px;
          margin: 0 auto;
          text-align: center;
        }
        .cf-hero-logo { font-family: var(--font-display); font-size: 32px; letter-spacing: 0.5px; color: #fff; text-shadow: 0 2px 10px rgba(0,0,0,0.35); }
        .cf-hero-tag { font-size: 14px; color: rgba(255,255,255,0.92); margin-top: 8px; max-width: 480px; text-shadow: 0 1px 6px rgba(0,0,0,0.35); }
        .cf-cta-pill {
          position: relative;
          overflow: hidden;
          display: inline-flex; align-items: center; gap: 8px;
          height: 46px; padding: 0 24px;
          border-radius: 999px; border: none;
          background: ${COLORS.gold}; color: ${COLORS.text}; font-size: 14px; font-weight: 600;
          --glow-x: 50%; --glow-y: 50%;
          transition: transform 0.35s ease, box-shadow 0.35s ease;
        }
        .cf-cta-pill::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          background: radial-gradient(90px circle at var(--glow-x) var(--glow-y), rgba(255,255,255,0.4), transparent 70%);
          opacity: 0;
          transition: opacity 0.35s ease;
          pointer-events: none;
        }
        .cf-cta-pill:hover { transform: translateY(-2px); box-shadow: 0 10px 24px rgba(22,140,134,0.45); }
        .cf-cta-pill:hover::before { opacity: 1; }

        /* Hero entrance sequence */
        @keyframes cf-fade-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes cf-char-in {
          from { opacity: 0; filter: blur(6px); transform: translateY(14px); }
          to { opacity: 1; filter: blur(0); transform: translateY(0); }
        }
        @keyframes cf-fade-up {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes cf-bounce-down {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(6px); }
        }
        .cf-hero-eyebrow {
          opacity: 0;
          animation: cf-fade-in 0.6s cubic-bezier(0.2,0.8,0.2,1) 0.2s forwards;
          white-space: nowrap;
          font-size: 15px;
          letter-spacing: 0;
        }
        @media (max-width: 767px) {
          .cf-hero-eyebrow { font-size: 13px; }
        }
        @media (max-width: 479px) {
          .cf-hero-eyebrow { font-size: 9.5px; letter-spacing: -0.1px; }
        }
        .cf-hero-char {
          display: inline-block;
          opacity: 0;
          animation: cf-char-in 0.6s cubic-bezier(0.2,0.8,0.2,1) forwards;
        }
        .cf-hero-cta-group {
          opacity: 0;
          animation: cf-fade-up 0.7s cubic-bezier(0.2,0.8,0.2,1) 1.7s forwards;
        }
        .cf-hero-scroll-indicator {
          opacity: 0;
          animation:
            cf-fade-in 0.8s cubic-bezier(0.2,0.8,0.2,1) 2s forwards,
            cf-bounce-down 1.6s ease-in-out 2.8s infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .cf-hero-eyebrow, .cf-hero-char, .cf-hero-cta-group, .cf-hero-scroll-indicator {
            animation: none !important;
            opacity: 1 !important;
            filter: none !important;
            transform: none !important;
          }
          .cf-cta-pill, .cf-cta-pill::before { transition: none !important; }
          .cf-rain, .cf-lightning { display: none !important; }
        }

        /* Ambient rain layer — continuous background loop, independent of the
           one-time entrance sequence above. Container spans the full hero
           section (inset: 0), not a shorter child. Only opacity + transform
           animate (GPU-friendly); each drop keeps a constant 12deg tilt while
           translate handles the fall + a fixed horizontal drift so every
           drop moves in the same wind direction. */
        .cf-rain {
          position: absolute;
          inset: 0;
          z-index: 2;
          overflow: hidden;
          pointer-events: none;
        }
        .cf-rain-drop {
          position: absolute;
          top: -10%;
          width: 1px;
          background: linear-gradient(to bottom, rgba(255,255,255,0), rgba(255,255,255,0.9), rgba(255,255,255,0));
          animation-name: cf-rain-fall;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
        }
        @keyframes cf-rain-fall {
          0% { transform: translate(0, 0) rotate(12deg); }
          100% { transform: translate(24px, 120vh) rotate(12deg); }
        }

        /* Lightning flash — full-hero white overlay, remounted (via React
           key) each time it fires so the pulse keyframe always restarts
           cleanly. Uneven multi-step opacity pulse rather than a flat
           on/off toggle. */
        .cf-lightning {
          position: absolute;
          inset: 0;
          z-index: 3;
          background: #fff;
          pointer-events: none;
          animation: cf-lightning-pulse 0.55s cubic-bezier(0.2,0.8,0.2,1) forwards;
        }
        @keyframes cf-lightning-pulse {
          0% { opacity: 0; }
          8% { opacity: 0.85; }
          18% { opacity: 0.15; }
          32% { opacity: 0.65; }
          48% { opacity: 0.05; }
          100% { opacity: 0; }
        }
        .cf-nav-link { background: none; font-size: 13px; padding: 6px 2px; white-space: nowrap; }
        @media (max-width: 640px) {
          .cf-topnav { padding: 14px 14px !important; }
          .cf-nav-links { gap: 12px !important; }
          .cf-nav-link { font-size: 11px !important; }
        }
        @media (max-width: 420px) {
          .cf-nav-links { gap: 8px !important; }
          .cf-nav-link { font-size: 10px !important; }
        }
        .cf-nav-link:hover { color: ${COLORS.onyx} !important; }
        .berry-booking .berry-date-control { margin-bottom: 12px !important; gap: 6px; }
        .berry-date-control button { min-width: 36px; min-height: 36px; justify-content: center; align-items: center; }
        .berry-booking .berry-matrix th,.berry-booking .berry-matrix td { padding-block: 8px; }
        .berry-booking .berry-matrix-slot { min-height: 40px; font-weight: 500; }
        .berry-booking .berry-matrix th:first-child { position: sticky; left: 0; z-index: 1; }
        .berry-booking .berry-matrix thead th:first-child { z-index: 2; }
        .berry-booking .berry-summary-slots { line-height: 1.5; }
        .berry-checkout { width: 440px !important; }
        .berry-checkout-body { padding: 24px !important; overscroll-behavior: contain; }
        .berry-checkout-body .cf-input { min-height: 44px; width: 100%; }
        .berry-checkout-body .cf-label { display: block; margin-bottom: 6px; }
        .berry-checkout-body button:focus-visible,.berry-date-control button:focus-visible { outline: 2px solid var(--brand-accent); outline-offset: 2px; }
        @media(max-width:480px) {
          .berry-booking .berry-booking-panel,.berry-booking .berry-summary { padding: 16px; border-radius: 14px; }
          .berry-date-control { padding: 6px !important; }
          .berry-date-control > div { gap: 4px !important; }
          .berry-date-control > div > span { font-size: 12px !important; }
          .berry-checkout-body { padding: 16px !important; }
          .berry-checkout { width: 100% !important; }
        }
        .cf-hero-inner { padding-inline: clamp(20px, 5vw, 48px); }
        .cf-hero-inner h1 { max-width: 760px; margin-inline: auto; }
        .cf-hero-eyebrow { line-height: 1.6; }
        .cf-hero-cta-group .cf-cta-pill { min-height: 44px; max-width: 100%; white-space: normal; line-height: 1.4; }
        #membership .cf-input { min-width: 0; width: 100%; }
        #membership form > div > div { min-width: 0; }
        #membership .cf-card { padding: clamp(16px, 4vw, 24px) !important; }
        @media (max-width: 640px) {
          #membership.cf-scroll-section, #events.cf-scroll-section, #blog.cf-scroll-section { padding-inline: 20px !important; padding-block: 40px !important; }
          .cf-hero-inner h1 { font-size: clamp(30px, 8vw, 42px) !important; }
          .cf-topnav { grid-template-columns: minmax(0,1fr) auto !important; gap: 8px; }
          .cf-topnav > div:first-child { display: none; }
          .cf-topnav { padding:8px 12px !important; grid-template-columns:minmax(0,1fr) auto !important; align-items:center; }
          .cf-topnav .cf-nav-links { width:100%; display:grid !important; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2px 8px !important; }
          .cf-topnav .cf-nav-link { min-height:28px; padding:2px 0; text-align:center; white-space:nowrap; font-size:11px !important; }
          .cf-topnav > div:last-child { justify-self:end; }
          .cf-nav-links { justify-self: start !important; gap: 8px !important; }
        }


        .cf-topnav {
          position: fixed;
          top: 0; left: 0; right: 0;
          z-index: 100;
          height: var(--nav-h);
          background: rgba(255, 255, 255, 0.78);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          border-bottom: 1px solid rgba(225, 218, 201, 0.6);
        }

        .cf-scroll-section {
          min-height: calc(100vh - var(--nav-h));
          box-sizing: border-box;
        }

        /* Legacy section bands — kept as no-ops for any other usage */
        .cf-section-cream { background: transparent; }
        .berry-account-balance{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:var(--brand-primary);color:white;border-radius:12px;padding:20px;margin:20px 0 24px}
        .berry-account-balance small,.berry-account-balance strong{display:block}.berry-account-balance strong{font-size:26px;margin-top:6px}.berry-account-balance span{font-size:12px;color:#D5E3E0}
        .berry-account-section{padding:18px;border:1px solid var(--brand-border);border-radius:12px;background:white;margin-bottom:28px}.berry-account-section h3{font-size:18px;margin:0 0 12px}
        .berry-account-page .cf-tab{background:none;min-height:44px}
        .berry-account-booking{gap:12px;flex-wrap:wrap}.berry-account-booking>div:last-child{flex-wrap:wrap}
        @media(max-width:640px){.berry-account-page{padding:24px 16px!important}.berry-account-booking{align-items:flex-start!important;flex-direction:column}.berry-account-booking button{min-height:40px}.berry-account-section{padding:14px}}
        .berry-mobile-nav{display:none}
        @media(max-width:767px){
          .cf-topnav{display:flex!important;padding:10px 14px!important;background:#F4F8F7!important}
          .cf-topnav .berry-desktop-spacer,.cf-topnav .cf-nav-links,.cf-topnav .berry-desktop-account{display:none!important}
          .cf-topnav .berry-mobile-nav{display:flex!important;align-items:center;gap:8px;width:100%;min-width:0}
          .berry-mobile-brand{flex:1;min-width:0;text-align:left;font-family:var(--font-display);font-size:clamp(14px,4.3vw,20px);color:var(--brand-primary);background:none;padding:0;line-height:1.15}
          .berry-mobile-book{background:var(--brand-primary);color:var(--brand-secondary);border-radius:8px;padding:0 12px;height:40px;font-size:12px;font-weight:600;white-space:nowrap}
          .berry-mobile-toggle{display:grid;place-items:center;width:40px;height:44px;flex-shrink:0;background:none;color:var(--brand-primary)}
          .berry-mobile-menu{position:absolute;top:100%;left:12px;right:12px;background:white;border:1px solid var(--brand-border);border-radius:12px;box-shadow:var(--shadow-md);padding:8px;max-height:70vh;overflow:auto}
          .berry-mobile-menu button{display:block;width:100%;text-align:left;padding:12px;min-height:44px;background:none;color:var(--brand-primary);font-size:14px;border-radius:6px}
          .berry-mobile-menu button:hover,.berry-mobile-menu button:focus-visible{background:var(--brand-cream)}
          .berry-mobile-account{border-top:1px solid var(--brand-border);margin-top:4px;padding-top:4px}
          .berry-mobile-account>div{padding:12px;color:var(--brand-muted);font-size:12px}
        }
        .cf-section-tint { background: transparent; }
      `}</style>

      {/* Top nav */}
      <nav aria-label="Main navigation" className="cf-topnav" style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", padding: "18px 32px" }}>
        <div className="berry-mobile-nav">
          <button className="cf-btn berry-mobile-brand" onClick={()=>{setMobileNavOpen(false);scrollToSection("home-top");}}>The Berry Smash</button>
          {!bookingLocked && <button className="cf-btn berry-mobile-book" onClick={()=>{setMobileNavOpen(false);scrollToSection("booking");}}>Book now</button>}
          <button className="cf-btn berry-mobile-toggle" ref={mobileMenuToggle} aria-label={mobileNavOpen?"Close menu":"Open menu"} aria-expanded={mobileNavOpen} aria-controls="berry-mobile-menu" onClick={()=>setMobileNavOpen(v=>!v)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{mobileNavOpen?<path d="M6 6l12 12M18 6L6 18"/>:<path d="M4 6h16M4 12h16M4 18h16"/>}</svg></button>
          {mobileNavOpen && <div id="berry-mobile-menu" className="berry-mobile-menu">
            {!(bookingLocked && loggedIn) && <>{[["Home","home-top"],...(!bookingLocked?[["Court booking","booking"]]:[]),["Paddles","rentals"],["Events","events"],["Blog","blog"],...(!loggedIn?[["Membership","membership"]]:[])].map(([label,id])=><button key={id} className="cf-btn" onClick={()=>{setMobileNavOpen(false);scrollToSection(id);}}>{label}</button>)}</>}
            <div className="berry-mobile-account">
            {loggedIn?<><button className="cf-btn" onClick={()=>{setMobileNavOpen(false);goToView("account");}}>My account</button><button className="cf-btn" disabled={logoutBusy} onClick={handleCustomerLogout}>{logoutBusy?"Logging out…":"Log out"}</button><div>Balance: {walletBalanceLabel(profile.balance,balanceReady)}</div></>:<button className="cf-btn" onClick={()=>{setMobileNavOpen(false);setShowLogin(true);}}>Log in</button>}
            {logoutError&&<p role="alert" style={{fontSize:12,color:COLORS.danger}}>{logoutError}</p>}
            </div>
          </div>}
        </div>
        <div className="berry-desktop-spacer" style={{ justifySelf: "start" }} />
        <div className="cf-nav-links" style={{ display: "flex", gap: 28, alignItems: "center", justifySelf: "center" }}>
          {!(bookingLocked && loggedIn) && (
            <>
              <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("home-top")} style={{ color: COLORS.muted }}>
                Home
              </button>
              {!bookingLocked && (
                <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("booking")} style={{ color: COLORS.muted }}>
                  Court booking
                </button>
              )}
              <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("rentals")} style={{ color: effectiveView==="rentals"?COLORS.onyx:COLORS.muted }}>
                Paddles
              </button>
              <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("events")} style={{ color: COLORS.muted }}>
                Events
              </button>
              <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("blog")} style={{ color: COLORS.muted }}>
                Blog
              </button>
              {!loggedIn && (
                <button className="cf-btn cf-nav-link" onClick={() => scrollToSection("membership")} style={{ color: COLORS.muted }}>
                  Membership
                </button>
              )}
            </>
          )}
        </div>
        <div className="berry-desktop-account" style={{ display: "flex", justifyContent: "flex-end", alignItems: "center" }}>
          {!loggedIn ? (
            <button className="cf-btn" onClick={() => setShowLogin(true)} style={{ height: 34, padding: "0 16px", borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13, whiteSpace: "nowrap" }}>
              Log in
            </button>
          ) : (
            <div className="berry-header-account">
              <div className="berry-header-notifications"><button className="cf-btn berry-header-bell" aria-label="Notifications" aria-expanded={headerNotificationsOpen} onClick={()=>{setAccountMenuOpen(false);setHeaderNotificationsOpen(v=>!v);}}><Bell size={19}/><i/></button>{headerNotificationsOpen&&<div className="berry-header-notification-popover"><strong>Notifications</strong><p>Open My Account to view your latest booking, wallet and account activity.</p><button className="cf-btn" onClick={()=>{goToView("account");setHeaderNotificationsOpen(false)}}>View account activity</button></div>}</div>
              <Avatar name={profile.name} avatarUrl={profile.avatar_url} size={32}/>
              <button
                className="cf-btn"
                aria-expanded={accountMenuOpen}
                onClick={() => {setHeaderNotificationsOpen(false);setAccountMenuOpen(v=>!v);}}
                style={{ background: "none", fontSize: 13, color: COLORS.onyx, display: "flex", alignItems: "center", gap: 4 }}
              >
                Hello, {(profile.name || "there").split(" ")[0]} {restrictionReady&&bookingRestricted&&<span style={{fontSize:10,padding:"3px 7px",borderRadius:20,background:restriction.banned?"#fbe5e3":"#fff1db",color:restriction.banned?"#983b35":"#805024"}}>{restriction.banned?"Banned":"Suspended"}</span>}
              </button>
              {accountMenuOpen && (
                <div className="cf-card" style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, background: "#fff", border: `1px solid ${COLORS.border}`, zIndex: 20, minWidth: 160 }}>
                  <button
                    className="cf-btn"
                    onClick={() => {
                      goToView("account");
                      setAccountMenuOpen(false);
                    }}
                    style={{ width: "100%", textAlign: "left", padding: "10px 14px", background: "none", fontSize: 13, color: COLORS.onyx, borderRadius: "8px 8px 0 0" }}
                  >
                    My account
                  </button>
                  <button
                    className="cf-btn"
                    disabled={logoutBusy}
                    onClick={handleCustomerLogout}
                    style={{ width: "100%", textAlign: "left", padding: "10px 14px", background: "none", fontSize: 13, color: COLORS.onyx }}
                  >
                    {logoutBusy?"Logging out…":"Log out"}
                  </button>
                  {logoutError&&<p role="alert" style={{padding:"0 14px",fontSize:12,color:COLORS.danger}}>{logoutError}</p>}
                  {restrictionReady&&!restriction.banned&&(<div style={{ padding: "10px 14px", borderTop: `1px solid ${COLORS.border}`, fontSize: 12, color: COLORS.muted }}>
                    Balance: <span style={{ color: COLORS.goldDark, fontWeight: 500 }}>{walletBalanceLabel(profile.balance,balanceReady)}</span>
                  </div>)}
                </div>
              )}
            </div>
          )}
        </div>
      </nav>

      {effectiveView === "rentals" && <PaddleRentalsPage onBook={()=>scrollToSection("booking")} userId={loggedIn?currentUserId:null} onLogin={()=>setShowLogin(true)} onAccount={()=>goToView("account")} adminViewAuthorized={adminViewAuthorized} />}

      {effectiveView === "home" && (
        <HomeStack>
          <section id="home-top" className="cf-hero">
            <div className="cf-hero-court" aria-hidden="true">
              <div className="cf-court-boundary" />
              <div className="cf-court-kitchen cf-court-kitchen-left" />
              <div className="cf-court-kitchen cf-court-kitchen-right" />
              <div className="cf-court-centerline cf-court-centerline-left" />
              <div className="cf-court-centerline cf-court-centerline-right" />
              <div className="cf-court-net" />
            </div>

            <HeroRallyScene />

            <RainDrops count={80} />

            <div className="cf-hero-fade-top" aria-hidden="true" />
            <div className="cf-hero-fade" aria-hidden="true" />

            <LightningFlash />

            <div className="cf-hero-inner">
              <div className="cf-hero-logo" style={{ marginBottom: 12 }}>The Berry Smash</div>
              <p className="cf-hero-eyebrow" style={{ color: "rgba(255,255,255,0.92)", marginBottom: 10, textShadow: "0 1px 6px rgba(0,0,0,0.35)" }}>
                Someone's eyeing your favorite time slot right now.
              </p>
              <h1 className="cf-heading" style={{ fontSize: "clamp(32px, 5vw, 52px)", color: "#fff", textShadow: "0 2px 10px rgba(0,0,0,0.35)", lineHeight: 1.1, marginBottom: 4 }}>
                <AnimatedHeadline text="Book Your Court in Seconds" startDelay={0.5} />
              </h1>
              {!loggedIn && (
                <div className="cf-hero-cta-group" style={{ marginTop: 20 }}>
                  <button className="cf-btn cf-cta-pill" onMouseMove={handleCtaGlowMove} onClick={() => scrollToSection("membership")}>
                    Join The Berry Smash Community
                  </button>
                </div>
              )}
            </div>
            <div className="cf-hero-scroll-indicator" style={{ position: "absolute", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 4, color: "rgba(255,255,255,0.85)" }} aria-hidden="true">
              <ChevronDown size={22} />
            </div>
          </section>

          {!loggedIn && (
          <>
          <div className="berry-stack-anchor" data-scroll-anchor="membership" aria-hidden="true"/>
          <section id="membership" className="cf-scroll-section" style={{ paddingLeft: 32, paddingRight: 32, paddingTop: 56, paddingBottom: 56 }}>
            <div style={{ maxWidth: 480, margin: "0 auto" }}>
              <h2 className="cf-heading" style={{ fontSize: 30, color: COLORS.onyx, textAlign: "center", marginBottom: 8 }}>
                Be part of the community
              </h2>
              <p style={{ fontSize: 13, color: COLORS.muted, textAlign: "center", marginBottom: 28 }}>
                Create your account to book faster, track your bookings, and manage your balance.
              </p>

                <form onSubmit={handleMembershipSubmit} className="cf-card" style={{ background: "#fff", border: `1px solid ${COLORS.border}`, padding: 24 }}>
                  {memberError && (
                    <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 14 }}>
                      {memberError}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label className="cf-label" htmlFor="berry-field-member-first-name">First name</label>
                      <input id="berry-field-member-first-name" className="cf-input" required value={memberFirstName} onChange={(e) => setMemberFirstName(e.target.value)} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label className="cf-label" htmlFor="berry-field-member-last-name">Last name</label>
                      <input id="berry-field-member-last-name" className="cf-input" required value={memberLastName} onChange={(e) => setMemberLastName(e.target.value)} />
                    </div>
                  </div>
                  <label className="cf-label" htmlFor="berry-field-member-preferred-name">Preferred name</label>
                  <input id="berry-field-member-preferred-name" className="cf-input" style={{ marginBottom: 12 }} placeholder="What should we call you?" value={memberPreferredName} onChange={(e) => setMemberPreferredName(e.target.value)} />
                  <label className="cf-label" htmlFor="berry-field-member-email">Email address</label>
                  <input id="berry-field-member-email" className="cf-input" style={{ marginBottom: 12 }} type="email" required placeholder="name@email.com" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} />
                  <label className="cf-label" htmlFor="berry-field-member-password">Password</label>
                  <input id="berry-field-member-password" className="cf-input" style={{ marginBottom: 12 }} type="password" required value={memberPassword} onChange={(e) => setMemberPassword(e.target.value)} />
                  <label className="cf-label" htmlFor="berry-field-member-confirm-password">Confirm password</label>
                  <input id="berry-field-member-confirm-password" className="cf-input" style={{ marginBottom: 20 }} type="password" required value={memberConfirmPassword} onChange={(e) => setMemberConfirmPassword(e.target.value)} />
                  <button
                    type="submit"
                    className="cf-btn"
                    disabled={memberLoading}
                    style={{ width: "100%", height: 44, borderRadius: 999, background: COLORS.onyx, color: COLORS.gold, fontSize: 14, fontWeight: 600, opacity: memberLoading ? 0.6 : 1 }}
                  >
                    {memberLoading ? "Please wait..." : "Register now"}
                  </button>
                </form>
            </div>
          </section>
          </>
          )}

          <div className="berry-stack-anchor" data-scroll-anchor="booking" aria-hidden="true"/>
          <section id="booking" className="cf-scroll-section">
            {bookingLocked ? (
              <div style={{ padding: "100px 32px", maxWidth: 480, margin: "0 auto", textAlign: "center" }}>
                <Settings size={32} color={COLORS.muted} style={{ marginBottom: 16 }} />
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: COLORS.onyx, marginBottom: 8 }}>Bookings temporarily unavailable</h1>
                <p style={{ fontSize: 14, color: COLORS.muted }}>We're not accepting new bookings right now. You can still log in to manage your account.</p>
              </div>
            ) : (
              <HomeView
                bookingRestricted={bookingRestricted}
                restrictionLabel={!restrictionReady?"Checking booking access":restriction.banned?"Booking access banned":"Booking access suspended"}
                restrictionMessage={restrictionMessage}
                balanceFrozen={restrictionReady&&restriction.balance_frozen}
                selectedDate={selectedDate}
                setSelectedDate={chooseBookingDate}
                availabilityReady={availabilityReady}
                availabilityFailed={availabilityFailed}
                selectionValid={selectionValid}
                customerCourts={customerCourts}
                selectedCourtName={selectedCourtName}
                chooseCustomerCourt={chooseCustomerCourt}
                slotEditingLocked={slotEditingLocked}
                checkoutOpen={panelOpen}
                maxBookingDate={maxBookingDate}
                isToday={isToday}
                bySection={bySection}
                bookedHours={bookedHours}
                myHours={myHours}
                selected={selected}
                toggleSlot={toggleSlot}
                basePrice={basePrice}
                handleBookNow={handleBookNow}
                dayClosure={dayClosure}
                courtSettings={courtSettings}
                adminViewAuthorized={adminViewAuthorized}
                startHour={startHour}
                endHour={endHour}
              />
            )}
          </section>

          <div className="berry-stack-anchor" data-scroll-anchor="rentals" aria-hidden="true"/>
          <PaddleRentalsPage embedded onBook={()=>scrollToSection("booking")} userId={loggedIn?currentUserId:null} onLogin={()=>setShowLogin(true)} onAccount={()=>goToView("account")} adminViewAuthorized={adminViewAuthorized} />

          <div className="berry-stack-anchor" data-scroll-anchor="events" aria-hidden="true"/>
          <CustomerEventsPage userId={loggedIn?currentUserId:null} onLogin={()=>setShowLogin(true)} profile={profile} balanceReady={balanceReady} reloadProfile={reloadProfile} resumeRequest={eventResume} onResumeHandled={()=>setEventResume(null)}/>

          <div className="berry-stack-anchor" data-scroll-anchor="blog" aria-hidden="true"/>
          <section id="blog" className="cf-scroll-section" style={{ paddingLeft: 32, paddingRight: 32, paddingTop: 56, paddingBottom: 56 }}>
            <div style={{ maxWidth: 560, margin: "0 auto", textAlign: "center" }}>
              <h2 className="cf-heading" style={{ fontSize: 26, color: COLORS.onyx, marginBottom: 8 }}>Blog</h2>
              <p style={{ fontSize: 13, color: COLORS.muted }}>Court tips, community stories, and updates — coming soon.</p>
            </div>
          </section>

          <footer style={{ textAlign: "center", padding: "20px 32px", fontSize: 12.5, color: COLORS.muted }}>
            © 2026 The Berry Smash • All rights reserved.
          </footer>
        </HomeStack>
      )}

      {effectiveView === "account" && (
        <div className="cf-view-page">
        <AccountView
          key={currentUserId || "guest"}
          restriction={restrictionReady?restriction:null}
          loggedIn={loggedIn}
          myTab={myTab}
          setMyTab={setMyTab}
          bookings={bookings}
          bookingHistoryState={bookingHistoryState}
          maxBookingDate={maxBookingDate}
          rescheduleId={rescheduleId}
          setRescheduleId={setRescheduleId}
          loadMyBookings={loadMyBookings}
          loadAvailability={loadAvailability}
          selectedDate={selectedDate}
          courtId={courtId}
          daySlots={daySlots}
          profile={profile}
          balanceReady={balanceReady}
          balanceUncertain={balanceUncertain}
          reloadProfile={reloadProfile}
          userId={currentUserId}
          onLoginClick={() => setShowLogin(true)}
          bookingActionsDisabled={bookingLocked||(courtSettings.status==="maintenance_booking"&&!adminViewAuthorized)||bookingRestricted}
          recoveryVersion={recoveryVersion}
          adminViewAuthorized={adminViewAuthorized}
          adminViewToken={adminViewToken}
          autoOpenManual={autoOpenManual}
          onResumeEvent={reg=>{setEventResume({registrationId:reg.registration_id,userId:currentUserId});scrollToSection("events");}}
        />
        </div>
      )}

      {/* Booking panel overlay: details + confirm only */}
      {panelOpen && (
        <div className="berry-checkout" style={{ position: "fixed", top: "var(--nav-h, 76px)", right: 0, bottom: 0, width: 420, maxWidth: "100%", background: COLORS.ivory, borderLeft: `1px solid ${COLORS.border}`, boxShadow: "-8px 0 24px rgba(0,0,0,0.08)", display: "flex", flexDirection: "column", zIndex: 49 }}>
          <div style={{ padding: "16px 20px", borderBottom: `1px solid ${COLORS.border}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 15, fontWeight: 500, color: COLORS.onyx }}>
              {step === "details" && "Details and payment"}
              {step === "qr" && "Scan to pay"}
              {step === "manual" && "Payment details"}
              {step === "confirm" && "Confirmed"}
            </span>
            {step !== "confirm" && step !== "qr" && (
              <button className="cf-btn" disabled={manualStarting} onClick={() => step==="manual"?openPendingPayments():setPanelOpen(false)} style={{ background: "none", padding: 4 }} aria-label="Close booking panel">
                <X size={18} color={COLORS.muted} />
              </button>
            )}
          </div>

          {holdActive && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, background: COLORS.warnBg, padding: "12px 20px" }}>
              <Clock size={14} color={COLORS.warn} />
              <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: COLORS.warn }}>Payment hold: {fmt(holdSeconds)}</span>
            </div>
          )}

          <div className="berry-checkout-body" style={{ flex: 1, overflowY: "auto", padding: 20 }}>
            {step === "details" && checkoutNeedsReview && (
              <div>
                <div role="alert" style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 13, borderRadius: 8, padding: "12px 14px", marginBottom: 16 }}>
                  {reservationUncertain ? "Reservation could not be confirmed. Check your pending payments before retrying, then reload the page." : balanceUncertain ? "Payment could not be confirmed. Check your bookings and balance, then reload the page before retrying." : "Your selected time is no longer available or availability could not be confirmed. Return to the calendar and select an available time."}
                </div>
                <button className="cf-btn" onClick={reservationUncertain?openPendingPayments:balanceUncertain?()=>{resetSelection();setMyTab("upcoming");goToView("account");}:()=>{resetSelection();loadAvailability(selectedDate);}} style={{ width: "100%", height: 46, borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 14, fontWeight: 500 }}>
                  {reservationUncertain?"View pending payments":balanceUncertain?"View my bookings":"Return to calendar"}
                </button>
              </div>
            )}
            {step === "details" && !checkoutNeedsReview && (
              <div>
                <div style={{ background: COLORS.warnBg, borderRadius: 8, padding: "10px 14px", fontSize: 12, color: COLORS.warn, marginBottom: 16 }}>
                  Payments are non-refundable. Review your booking carefully before submitting.
                </div>

                <div style={{ background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 14, marginBottom: 16 }}>
                  <p style={{ fontSize: 12, color: COLORS.muted, margin: "0 0 8px" }}>{formatDateLabel(selectedDate)}</p>
                  {selected.map((s) => (
                    <div key={s.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
                      <span>{s.label}</span>
                      <span>{quoteLabel(courtSettings.status ? configuredDateSlotRate(courtSettings.hourly_rate,courtSettings.daily_rate_periods,courtSettings.advanced_rate_rules,selectedDate,s.hour) : NaN)}</span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: COLORS.muted, padding: "4px 0" }}>
                    <span>Subtotal</span>
                    <span>{quoteLabel(basePrice)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: COLORS.muted, padding: "4px 0" }}>
                    <span>Processing fee</span>
                    <span>{selectedMethod ? quoteLabel(totalPrice - basePrice) : "Select a method"}</span>
                  </div>
                  <div style={{ borderTop: `1px solid ${COLORS.border}`, marginTop: 8, paddingTop: 8, display: "flex", justifyContent: "space-between", fontWeight: 500, fontSize: 14 }}>
                    <span>Total</span>
                    <span>{quoteLabel(totalPrice)}</span>
                  </div>
                </div>

                <label className="cf-label" htmlFor="berry-field-name">Name</label>
                <input id="berry-field-name" className="cf-input" style={{ marginBottom: 12 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Juan Dela Cruz" />
                <label className="cf-label" htmlFor="berry-field-email">Email</label>
                <input id="berry-field-email" className="cf-input" style={{ marginBottom: 12 }} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@email.com" />
                <label className="cf-label" htmlFor="berry-field-phone">Phone</label>
                <input id="berry-field-phone" className="cf-input" style={{ marginBottom: 16 }} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09XX XXX XXXX" />

                <p className="cf-label">Payment method</p>
                <p style={{ fontSize: 11, color: COLORS.muted, marginTop: -2, marginBottom: 10 }}>{modeError?"Unable to load booking settings. Reopen the booking panel.":customerMode==="manual_approval"?"Transfer payment directly and submit your receipt for verification.":customerMode==="admin_only"?"Contact the court to book.":customerMode==="automatic"?"Online payments are temporarily unavailable. Account balance may still be used.":"Loading payment methods..."}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
                  {(customerMode==="manual_approval"?[{id:"balance",label:"Account balance",feePct:0,available:balanceReady&&!balanceUncertain&&restrictionReady&&!restriction.balance_frozen&&profile.balance>=basePrice,isBalance:true},...manualMethods.map(m=>({...m,feePct:0,available:true}))]:customerMode==="automatic"?[
                    { id: "balance", label: "Account balance", feePct: 0, available: balanceReady&&!balanceUncertain&&restrictionReady&&!restriction.balance_frozen&&profile.balance >= basePrice, isBalance: true },
                    ...PAYMENT_METHODS,
                  ]:[]).map((m) => {
                    const isSelected = m.available && payment === m.id;
                    const methodTotal = m.isBalance ? basePrice : computeTotal(basePrice, m);
                    return (
                      <button
                        key={m.id}
                        className="cf-btn"
                        disabled={!m.available}
                        onClick={() => m.available && setPayment(m.id)}
                        style={{
                          height: 46,
                          borderRadius: 8,
                          border: `1px solid ${isSelected ? COLORS.onyx : COLORS.border}`,
                          background: isSelected ? COLORS.onyx : "#fff",
                          color: isSelected ? COLORS.gold : m.available ? COLORS.text : COLORS.muted,
                          fontSize: 13,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "0 14px",
                          opacity: m.available ? 1 : 0.55,
                          cursor: m.available ? "pointer" : "not-allowed",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <CreditCard size={14} />
                          {m.label}
                          {m.isBalance && <span style={{ fontSize: 11, color: COLORS.muted }}>({walletBalanceLabel(profile.balance,balanceReady)})</span>}
                        </span>
                        <span style={{ fontSize: 12 }}>
                          {m.isBalance
                            ? m.available ? quoteLabel(methodTotal) : balanceUncertain ? "Review previous payment" : !balanceReady ? "Balance unavailable" : !restrictionReady ? "Checking access" : restriction.balance_frozen ? "Balance frozen" : "Insufficient balance"
                            : m.available ? quoteLabel(methodTotal) : ["qrph", "gcash"].includes(m.id) ? "Unavailable" : "Coming soon"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <label style={{ display: "flex", gap: 8, fontSize: 12, marginBottom: 10, alignItems: "flex-start" }}>
                  <input type="checkbox" checked={agree1} onChange={(e) => setAgree1(e.target.checked)} style={{ marginTop: 2 }} />
                  I understand this booking cannot be modified less than 12 hours before its start time.
                </label>
                <label style={{ display: "flex", gap: 8, fontSize: 12, marginBottom: 20, alignItems: "flex-start" }}>
                  <input type="checkbox" checked={agree2} onChange={(e) => setAgree2(e.target.checked)} style={{ marginTop: 2 }} />
                  <span>
                    I agree to the{" "}
                    <span
                      onClick={(e) => {
                        e.preventDefault();
                        setShowTerms(true);
                      }}
                      style={{ color: COLORS.goldDark, textDecoration: "underline", cursor: "pointer" }}
                    >
                      terms and conditions and waiver
                    </span>
                    .
                  </span>
                </label>

                {bookingError && (
                  <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                    {bookingError}
                  </div>
                )}

                <button
                  className="cf-btn"
                  disabled={!canSubmitDetails}
                  onClick={handleConfirm}
                  style={{ width: "100%", height: 46, borderRadius: 8, background: canSubmitDetails ? COLORS.onyx : COLORS.border, color: canSubmitDetails ? COLORS.gold : COLORS.muted, fontSize: 14, fontWeight: 500 }}
                >
                  {manualStarting?"Reserving...":!Number.isFinite(totalPrice)?"Price unavailable":customerMode==="manual_approval"&&payment!=="balance"?`Reserve & pay ${quoteLabel(totalPrice)}`:`Pay ${quoteLabel(totalPrice)}`}
                </button>
              </div>
            )}

            {step === "manual" && checkoutManualPaymentId && (
              <><ManualPaymentResume key={checkoutManualPaymentId} paymentId={checkoutManualPaymentId} autoOpen onSubmitted={()=>{setRecoveryVersion(v=>v+1);loadAvailability(selectedDate);}} onCancelled={()=>{setCheckoutManualPaymentId(null);setPanelOpen(false);setStep("details");setSelected([]);setPayment(null);setRecoveryVersion(v=>v+1);loadAvailability(selectedDate);}} /></>
            )}

            {step === "qr" && qrInfo && (
              <div style={{ textAlign: "center", padding: "20px 0" }}>
                <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 16 }}>
                  Test payment: use the simulator below to pay ₱{totalPrice}. Do not scan with a real wallet.
                </p>
                <img src={qrInfo.imageUrl} alt="QR Ph payment code" style={{ width: 220, height: 220, margin: "0 auto 16px", border: `1px solid ${COLORS.border}`, borderRadius: 8 }} />
                <p style={{ fontSize: 12, color: COLORS.muted, marginBottom: 16 }}>
                  Waiting for payment confirmation...
                </p>
                {qrInfo.testUrl && (
                  <a
                    href={qrInfo.testUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: 12, color: COLORS.goldDark, textDecoration: "underline" }}
                  >
                    Simulate payment (test mode only)
                  </a>
                )}
              </div>
            )}

            {step === "confirm" && (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: COLORS.successBg, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                  <Check size={26} color={COLORS.success} />
                </div>
                <p style={{ fontSize: 16, fontWeight: 500, color: COLORS.onyx, marginBottom: 6 }}>Booking confirmed</p>
                <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 24 }}>Your reservation is booked. You can review it in My account.</p>
                <button className="cf-btn" onClick={resetSelection} style={{ height: 42, padding: "0 20px", borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13 }}>
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Login / register modal */}
      {showLogin && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(18,16,13,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
          <div style={{ width: 380, background: COLORS.ivory, borderRadius: 16, padding: 28, position: "relative" }}>
            <button className="cf-btn" onClick={() => setShowLogin(false)} style={{ position: "absolute", top: 16, right: 16, background: "none", padding: 4 }} aria-label="Close">
              <X size={18} color={COLORS.muted} />
            </button>
            {selected.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: COLORS.warnBg, borderRadius: 8, padding: "8px 12px", marginBottom: 20, marginRight: 24 }}>
                <Clock size={14} color={COLORS.warn} />
                <span style={{ fontSize: 12, color: COLORS.warn }}>Sign in to secure your selected slots</span>
              </div>
            )}

            {authMode !== "forgot" && (
              <div style={{ display: "flex", borderBottom: `1px solid ${COLORS.border}`, marginBottom: 20 }}>
                {["login", "register"].map((m) => (
                  <div
                    key={m}
                    role="button"
                    tabIndex={0}
                    aria-pressed={authMode===m}
                    onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setAuthMode(m);}}}
                    onClick={() => setAuthMode(m)}
                    style={{ flex: 1, textAlign: "center", padding: "10px 0", cursor: "pointer", borderBottom: authMode === m ? `2px solid ${COLORS.onyx}` : "none", fontSize: 14, fontWeight: authMode === m ? 500 : 400, color: authMode === m ? COLORS.onyx : COLORS.muted }}
                  >
                    {m === "login" ? "Log in" : "Create account"}
                  </div>
                ))}
              </div>
            )}

            {authMode === "forgot" ? (
              forgotSent ? (
                <div>
                  <p style={{ fontSize: 13, color: COLORS.text, marginBottom: 16 }}>
                    If an account exists for {forgotSentEmail}, a password reset link has been sent.
                  </p>
                  <button
                    className="cf-btn"
                    onClick={() => { setAuthMode("login"); setForgotSent(false); }}
                    style={{ fontSize: 13, color: COLORS.goldDark, background: "none" }}
                  >
                    Back to log in
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword}>
                  <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 16 }}>
                    Enter your account email and we'll send you a reset link.
                  </p>
                  {forgotError && (
                    <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                      {forgotError}
                    </div>
                  )}
                  <label className="cf-label" htmlFor="berry-field-forgot-email">Email</label>
                  <input id="berry-field-forgot-email" className="cf-input" style={{ marginBottom: 16 }} type="email" required value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} />
                  <button
                    type="submit"
                    className="cf-btn"
                    disabled={forgotLoading}
                    style={{ width: "100%", height: 42, borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 14, fontWeight: 500, marginBottom: 12, opacity: forgotLoading ? 0.6 : 1 }}
                  >
                    {forgotLoading ? "Sending..." : "Send reset link"}
                  </button>
                  <button
                    type="button"
                    className="cf-btn"
                    onClick={() => setAuthMode("login")}
                    style={{ width: "100%", fontSize: 13, color: COLORS.muted, background: "none" }}
                  >
                    Back to log in
                  </button>
                </form>
              )
            ) : (
            <form onSubmit={e=>handleLoginSubmit(e)}>
              {authError && (
                <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                  {authError}
                </div>
              )}
              {authMode === "register" && (
                <>
                  <label className="cf-label" htmlFor="berry-field-auth-name">Name</label>
                  <input id="berry-field-auth-name" className="cf-input" style={{ marginBottom: 12 }} required value={authName} onChange={(e) => setAuthName(e.target.value)} />
                </>
              )}
              <label className="cf-label" htmlFor="berry-field-auth-email-14">Email</label>
              <input id="berry-field-auth-email-14" className="cf-input" style={{ marginBottom: 12 }} type="email" required placeholder="name@email.com" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} />
              <label className="cf-label" htmlFor="berry-field-auth-modal-password">Password</label>
              <div style={{ position: "relative", marginBottom: 8 }}>
                <input id="berry-field-auth-modal-password" className="cf-input" type={showPw ? "text" : "password"} required style={{ paddingRight: 36 }} placeholder="Enter your password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} />
                <button type="button" className="cf-btn" onClick={() => setShowPw((v) => !v)} style={{ position: "absolute", right: 8, top: 8, background: "none" }} aria-label={showPw ? "Hide password" : "Show password"}>
                  {showPw ? <EyeOff size={16} color={COLORS.muted} /> : <Eye size={16} color={COLORS.muted} />}
                </button>
              </div>

              {authMode === "login" && (
                <div style={{ textAlign: "right", marginBottom: 20 }}>
                  <span
                    onClick={() => setAuthMode("forgot")}
                    style={{ fontSize: 12, color: COLORS.goldDark, cursor: "pointer" }}
                  >
                    Forgot password?
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="cf-btn"
                disabled={authLoading}
                style={{ width: "100%", height: 42, borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 14, fontWeight: 500, marginTop: authMode === "register" ? 8 : 0, opacity: authLoading ? 0.6 : 1 }}
              >
                {authLoading ? "Please wait..." : authMode === "login" ? "Log in and continue" : "Create account and continue"}
              </button>
            </form>
            )}

            {authMode !== "forgot" && (
              <p style={{ fontSize: 11, color: COLORS.muted, textAlign: "center", marginTop: 12 }}>
                Logging in keeps your booking tied to your account for later cancellation or reschedule.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Terms and conditions modal */}
      {showTerms && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(18,16,13,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 60 }}>
          <div style={{ width: 480, maxHeight: "80vh", overflowY: "auto", background: COLORS.ivory, borderRadius: 16, padding: 28, position: "relative" }}>
            <button
              className="cf-btn"
              onClick={() => setShowTerms(false)}
              style={{ position: "absolute", top: 16, right: 16, background: "none", padding: 4 }}
              aria-label="Close"
            >
              <X size={18} color={COLORS.muted} />
            </button>
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 18, color: COLORS.onyx, marginBottom: 16 }}>Terms and conditions</h3>

            <div style={{ fontSize: 13, color: COLORS.text, lineHeight: 1.6 }}>
              <p style={{ fontWeight: 500, marginBottom: 4 }}>1. Booking and payment</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                All bookings must be paid in full at the time of reservation. A booking is confirmed only once payment has been successfully processed.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>2. No refunds</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                All payments are non-refundable, including in the case of cancellation, no-show, or early departure. We do not offer cash or credit refunds under any circumstance.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>3. Rescheduling</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                Bookings may be rescheduled to another available time slot, provided the request is made at least 12 hours before the original start time. Rescheduling is subject to availability and does not incur a refund — only a change of time.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>4. Cancellations</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                Bookings are non-refundable. If cancelled at least 12 hours before the scheduled start time, the amount paid is instead credited to your The Berry Smash account balance for use on a future booking. Cancellations made less than 12 hours before the start time forfeit the full amount with no credit.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>5. Late arrival and no-shows</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                The booked time slot ends at its scheduled time regardless of arrival time. No extensions or refunds are given for late arrivals or no-shows.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>6. Court usage and conduct</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                Customers are expected to use the court and facility responsibly and to vacate on time for the next booking. The Berry Smash reserves the right to refuse service or cancel bookings in cases of misconduct, property damage, or safety violations.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>7. Liability and waiver</p>
              <p style={{ marginBottom: 12, color: COLORS.muted }}>
                Participation in physical activity carries inherent risk of injury. By booking, you acknowledge this risk and agree that The Berry Smash is not liable for any injury, loss, or damage arising from use of the facility, except where caused by our gross negligence.
              </p>

              <p style={{ fontWeight: 500, marginBottom: 4 }}>8. Closures and changes</p>
              <p style={{ marginBottom: 0, color: COLORS.muted }}>
                The Berry Smash may occasionally close the court for maintenance or other reasons. Affected bookings will be offered a reschedule to another available time.
              </p>
            </div>

            <button
              className="cf-btn"
              onClick={() => setShowTerms(false)}
              style={{ marginTop: 20, width: "100%", height: 42, borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13 }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}


function eventMoney(value){
  const n=Number(value||0);
  return Number.isFinite(n)?n.toLocaleString("en-PH",{style:"currency",currency:"PHP"}):"—";
}
function eventStartAt(row){
  if(!row?.event_date||!row?.start_time)return NaN;
  return Date.parse(row.event_date+"T"+String(row.start_time).slice(0,8)+"+08:00");
}
function eventEndAt(row){
  if(!row?.event_date||!row?.end_time)return NaN;
  return Date.parse(row.event_date+"T"+String(row.end_time).slice(0,8)+"+08:00");
}
function eventStateLabel(state){
  return {held:"Payment pending",pending_verification:"Payment under review",confirmed:"Confirmed",admin_unpaid:"Payment outstanding",expired:"Expired",withdrawn:"Withdrawn",cancelled:"Cancelled",rejected:"Payment rejected"}[state]||state||"Unknown";
}
function effectiveEventRegistrationState(row,now=Date.now()){
  if(row?.state==="held"&&Number.isFinite(Date.parse(row.expires_at))&&Date.parse(row.expires_at)<=now)return "expired";
  return row?.state;
}
function eventRpcMessage(error,fallback){
  const m=String(error?.message||"");
  for(const known of ["Event full","Already registered","Invitation required","Registration closed","Registration unavailable","Agreement required","Payment hold unavailable","Insufficient balance","Hold unavailable","Receipt already submitted","Event already started","Registration not active","Response closed","Refund preference unavailable","Court unavailable","Court events must align with hourly slots","Existing court reservation","Active payment hold","Existing court closure","Event must be in the future","Draft event required","Previous reschedule responses pending","Invalid new schedule","New event start is too soon","Reserved event closure missing","Published event required"]){
    if(m.includes(known))return known+".";
  }
  return fallback;
}

function CustomerEventsPage({userId,onLogin,profile,balanceReady,reloadProfile,resumeRequest,onResumeHandled}){
  const [catalog,setCatalog]=useState([]),[registrations,setRegistrations]=useState([]),[invited,setInvited]=useState(null),[methods,setMethods]=useState([]);
  const [state,setState]=useState("loading"),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [selected,setSelected]=useState(null),[agree,setAgree]=useState(false),[receipt,setReceipt]=useState(null),[busy,setBusy]=useState(false),[clock,setClock]=useState(Date.now());
  const lock=useRef(false),request=useRef(0);
  const inviteToken=(()=>{try{return new URLSearchParams(window.location.search).get("event_invite")||null;}catch{return null;}})();

  async function load(){
    const version=++request.current;setState("loading");setError("");
    try{
      const catalogResult=await supabase.rpc("berry_event_catalog");
      if(catalogResult.error||!Array.isArray(catalogResult.data))throw Error("Catalog unavailable");
      let own=[],invite=null,paymentMethods=[];
      if(userId){
        const ownResult=await supabase.rpc("berry_my_event_registrations");
        if(ownResult.error||!Array.isArray(ownResult.data))throw Error("Registration history unavailable");
        own=ownResult.data;
        if(inviteToken){
          const inviteResult=await supabase.rpc("berry_invited_event",{p_token:inviteToken});
          if(!inviteResult.error&&Array.isArray(inviteResult.data)&&inviteResult.data.length===1)invite={...inviteResult.data[0],locked:false,invited:true};
        }
        try{
          const methodResult=await supabase.functions.invoke("berry-manual-checkout",{body:{action:"methods"}});
          if(methodResult.data?.success===true&&Array.isArray(methodResult.data.methods)){
            paymentMethods=methodResult.data.methods.filter(m=>String(m?.kind||m?.id||m?.label||"").toLowerCase().includes("gcash"));
          }
        }catch{}
      }
      if(version!==request.current)return false;
      let rows=catalogResult.data.map(r=>({...r,invited:false}));
      if(invite){
        const index=rows.findIndex(r=>r.id===invite.id);
        if(index>=0)rows[index]={...rows[index],...invite};else rows.push(invite);
      }
      rows.sort((a,b)=>String(a.event_date).localeCompare(String(b.event_date))||String(a.start_time).localeCompare(String(b.start_time)));
      setCatalog(rows);setRegistrations(own);setInvited(invite);setMethods(paymentMethods);setState("ready");return true;
    }catch{
      if(version===request.current){setCatalog([]);setRegistrations([]);setInvited(null);setState("error");setError("Events could not be loaded. Refresh to try again.");}
      return false;
    }
  }
  useEffect(()=>{load();return()=>{++request.current;};},[userId,inviteToken]);
  useEffect(()=>{const id=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(id);},[]);

  useEffect(()=>{
    if(!resumeRequest||state!=="ready")return;
    if(resumeRequest.userId===userId){
      const reg=registrations.find(r=>r.registration_id===resumeRequest.registrationId);
      const resumeState=reg?effectiveEventRegistrationState(reg):null;
      if(reg&&["held","admin_unpaid"].includes(resumeState)){
        const event=catalog.find(e=>e.id===reg.event_id)||{id:reg.event_id,title:reg.event_title,event_date:reg.event_date,start_time:reg.start_time,end_time:reg.end_time,registration_mode:reg.registration_mode,fee:reg.amount};
        openEvent(event);
      }else setNotice("This registration is no longer awaiting payment. Check your registration status before paying.");
    }
    onResumeHandled?.();
  },[resumeRequest,state,userId,registrations,catalog]);

  function latestRegistration(eventId){
    return registrations.find(r=>r.event_id===eventId)||null;
  }
  function hasValidInvite(event){
    return invited?.id===event.id;
  }
  function openEvent(event){
    setError("");setNotice("");setReceipt(null);setAgree(false);setSelected(event);
  }
  async function register(){
    if(lock.current||!selected||!userId)return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {data,error}=await supabase.rpc("berry_event_register",{p_event:selected.id,p_token:hasValidInvite(selected)?inviteToken:null,p_agreed:selected.registration_mode==="paid"?agree:false});
      if(error||typeof data!=="string")throw error||Error("Registration unconfirmed");
      await load();
      if(selected.registration_mode==="free"){setNotice("Registration confirmed.");setSelected(null);}
      else setNotice("Your place is held for 15 minutes while you complete payment.");
    }catch(e){setError(eventRpcMessage(e,"Registration could not be confirmed. Refresh before trying again."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function withdraw(reg){
    if(lock.current||!reg||!window.confirm("Withdraw from this event? Event payments are non-refundable for customer-initiated withdrawal."))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {error}=await supabase.rpc("berry_event_withdraw",{p_registration:reg.registration_id});
      if(error)throw error;
      await load();setNotice("Registration withdrawn. No refund was issued.");
    }catch(e){setError(eventRpcMessage(e,"Withdrawal could not be confirmed. Refresh your event status before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function payBalance(reg){
    if(lock.current||!reg)return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      if(effectiveEventRegistrationState(reg)==="admin_unpaid"){
        if(!agree)throw Error("Agreement required");
        const prepared=await supabase.rpc("berry_event_prepare_admin_payment",{p_registration:reg.registration_id,p_agreed:true});
        if(prepared.error)throw prepared.error;
      }
      const {data,error}=await supabase.rpc("berry_event_pay_balance",{p_registration:reg.registration_id});
      if(error||data?.success!==true)throw error||Error("Payment unconfirmed");
      await Promise.all([load(),reloadProfile?.()]);setNotice("Event payment confirmed from your account balance.");setSelected(null);
    }catch(e){setError(eventRpcMessage(e,"Balance payment could not be confirmed. Refresh your wallet and event status before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function submitReceipt(reg){
    if(lock.current||!reg||!userId||!receipt)return;
    if(!["image/png","image/jpeg","image/webp"].includes(receipt.type)||!receipt.size||receipt.size>5242880){setError("Choose a PNG, JPEG or WebP receipt up to 5 MB.");return;}
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      if(effectiveEventRegistrationState(reg)==="admin_unpaid"){
        if(!agree)throw Error("Agreement required");
        const prepared=await supabase.rpc("berry_event_prepare_admin_payment",{p_registration:reg.registration_id,p_agreed:true});
        if(prepared.error)throw prepared.error;
      }
      const ext=receipt.type==="image/png"?"png":receipt.type==="image/webp"?"webp":"jpg";
      const path=userId+"/"+reg.registration_id+"/"+crypto.randomUUID()+"."+ext;
      const uploaded=await supabase.storage.from("berry-event-payment-receipts").upload(path,receipt,{contentType:receipt.type,upsert:false});
      if(uploaded.error)throw Error("Receipt upload failed");
      const submitted=await supabase.rpc("berry_event_submit_receipt",{p_registration:reg.registration_id,p_path:path});
      if(submitted.error)throw submitted.error;
      setReceipt(null);await load();setNotice("Receipt submitted. Your place remains reserved while staff verifies the payment.");setSelected(null);
    }catch(e){setError(eventRpcMessage(e,"Receipt submission could not be confirmed. Refresh your event status before uploading again."));}
    finally{lock.current=false;setBusy(false);}
  }

  const panel={background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:20};
  const primary={background:COLORS.pine,color:"#fff",padding:"10px 16px",borderRadius:8,fontWeight:600};
  const secondary={background:"#fff",color:COLORS.onyx,border:"1px solid "+COLORS.border,padding:"9px 14px",borderRadius:8};
  const chosenReg=selected?latestRegistration(selected.id):null;
  const chosenState=effectiveEventRegistrationState(chosenReg,clock);
  const holdSeconds=chosenReg?.expires_at?Math.max(0,Math.ceil((Date.parse(chosenReg.expires_at)-clock)/1000)):0;
  const gcash=methods[0]||null;
  const balanceAmount=Number(chosenReg?.amount||selected?.fee||0);
  const balanceEligible=!!chosenReg&&["held","admin_unpaid"].includes(chosenState)&&balanceReady&&Number(profile?.balance)>=balanceAmount;

  return <section id="events" className="cf-scroll-section" style={{padding:"56px 32px",background:"#fff"}}>
    <div style={{maxWidth:960,margin:"0 auto",display:"grid",gap:20}}>
      <header style={{textAlign:"center"}}><span className="berry-kicker">THE BERRY SMASH / EVENTS</span><h2 className="cf-heading" style={{fontSize:30,margin:"8px 0"}}>Play together.</h2><p style={{color:COLORS.muted,margin:0}}>Open play, community sessions and special court events.</p></header>
      {notice&&<p role="status" style={{...panel,background:COLORS.pineLight}}>{notice}</p>}
      {error&&!selected&&<p role="alert" style={{...panel,color:COLORS.danger}}>{error}</p>}
      {state!=="ready"?<div style={panel}><p role="status">{state==="error"?"Events unavailable.":"Loading events…"}</p><button className="cf-btn" style={secondary} onClick={load}>Refresh</button></div>:
      catalog.length===0?<div style={{...panel,textAlign:"center",color:COLORS.muted}}>No events announced yet.</div>:
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,280px),1fr))",gap:16}}>
        {catalog.map(event=>{
          const reg=latestRegistration(event.id),regState=effectiveEventRegistrationState(reg,clock),locked=event.locked&&!hasValidInvite(event);
          const inviteRequired=event.registration_access==="invitation"||event.locked===true;
          const canRegister=!locked&&event.registration_access==="public"||(!locked&&inviteRequired&&hasValidInvite(event));
          const active=["held","pending_verification","confirmed","admin_unpaid"].includes(regState);
          return <article key={event.id} style={{...panel,display:"grid",gap:12,alignContent:"start"}}>
            <div><div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"flex-start"}}><strong style={{fontSize:18}}>{event.title}</strong>{locked&&<Lock size={16} color={COLORS.muted}/>}</div><p style={{fontSize:13,color:COLORS.muted,margin:"8px 0 0"}}>{event.event_date} · {String(event.start_time).slice(0,5)}–{String(event.end_time).slice(0,5)}</p></div>
            {locked?<p style={{fontSize:13,color:COLORS.muted}}>Private event. Open the valid invitation link and sign in to view details.</p>:<>{event.description&&<p style={{fontSize:14,margin:0,whiteSpace:"pre-wrap"}}>{event.description}</p>}<div style={{fontSize:13,color:COLORS.muted,display:"flex",gap:10,flexWrap:"wrap"}}><span>{event.registration_mode==="paid"?eventMoney(event.fee):"Free"}</span>{event.capacity!=null&&<span>Capacity {event.capacity}</span>}{event.registration_access==="invitation"&&<span>Invitation required</span>}{event.registration_access==="admin_only"&&<span>Admin registration only</span>}{event.registration_access==="disabled"&&<span>Registration closed</span>}</div></>}
            {active?<div style={{display:"grid",gap:8}}><strong style={{fontSize:13,color:regState==="confirmed"?COLORS.pine:COLORS.onyx}}>{eventStateLabel(regState)}</strong>{regState==="held"&&<><small>Payment hold: {fmt(Math.max(0,Math.ceil((Date.parse(reg.expires_at)-clock)/1000)))}</small><button className="cf-btn" style={primary} disabled={busy} onClick={()=>openEvent(event)}>Resume payment</button></>}{regState==="admin_unpaid"&&<button className="cf-btn" style={primary} disabled={busy} onClick={()=>openEvent(event)}>Pay now</button>}{["held","pending_verification","confirmed"].includes(regState)&&eventStartAt(event)>clock&&<button className="cf-btn" style={secondary} disabled={busy} onClick={()=>withdraw(reg)}>Withdraw</button>}</div>:
            locked?<button className="cf-btn" style={secondary} disabled>Invitation required</button>:
            event.registration_access==="admin_only"?<button className="cf-btn" style={secondary} disabled>Contact staff to register</button>:
            event.registration_access==="disabled"?<button className="cf-btn" style={secondary} disabled>Registration unavailable</button>:
            !canRegister?<button className="cf-btn" style={secondary} disabled>Valid invitation required</button>:
            !userId?<button className="cf-btn" style={primary} onClick={onLogin}>Log in to register</button>:
            <button className="cf-btn" style={primary} disabled={busy} onClick={()=>openEvent(event)}>{regState==="expired"||["withdrawn","cancelled","rejected"].includes(regState)?"Register again":"Register"}</button>}
          </article>;
        })}
      </div>}
    </div>

    {selected&&<StudioModal title={selected.title} busy={busy} onClose={()=>!busy&&setSelected(null)}>
      <div style={{display:"grid",gap:16}}>
        {error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}
        {notice&&<p role="status">{notice}</p>}
        <div style={panel}><strong>{selected.event_date} · {String(selected.start_time).slice(0,5)}–{String(selected.end_time).slice(0,5)}</strong>{selected.description&&<p style={{whiteSpace:"pre-wrap"}}>{selected.description}</p>}<p style={{marginBottom:0}}>{selected.registration_mode==="paid"?eventMoney(selected.fee):"Free registration"}</p></div>
        {!chosenReg||!["held","pending_verification","confirmed","admin_unpaid"].includes(chosenState)?<>
          {selected.registration_mode==="paid"&&<label style={{display:"flex",gap:10,alignItems:"flex-start",fontSize:13}}><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/><span>I understand event payments are non-refundable for customer withdrawal, forfeiture or no-show.</span></label>}
          <button className="cf-btn" style={primary} disabled={busy||(selected.registration_mode==="paid"&&!agree)} onClick={register}>{busy?"Registering…":selected.registration_mode==="paid"?"Register and hold my place":"Confirm registration"}</button>
        </>:["held","admin_unpaid"].includes(chosenState)?<>
          {chosenState==="held"?<div style={{...panel,background:"#fff8e8"}}><strong>Payment hold · {fmt(holdSeconds)}</strong><p style={{fontSize:13,marginBottom:0}}>Complete one payment method before the timer expires.</p></div>:<><div style={{...panel,background:"#fff8e8"}}><strong>Payment outstanding · {eventMoney(balanceAmount)}</strong><p style={{fontSize:13,marginBottom:0}}>This registration was added by staff. Complete payment to activate your Valid Pass.</p></div><label style={{display:"flex",gap:10,alignItems:"flex-start",fontSize:13}}><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/><span>I understand event payments are non-refundable for customer withdrawal, forfeiture or no-show.</span></label></>}
          <button className="cf-btn" style={primary} disabled={busy||!balanceEligible||(chosenState==="held"&&holdSeconds<=0)||(chosenState==="admin_unpaid"&&!agree)} onClick={()=>payBalance(chosenReg)}>{!balanceReady?"Balance unavailable":Number(profile?.balance)<balanceAmount?"Insufficient account balance":"Pay "+eventMoney(balanceAmount)+" from account balance"}</button>
          <div style={{...panel,display:"grid",gap:10}}>
            <strong>Pay with GCash</strong>
            {!gcash?<p style={{fontSize:13,color:COLORS.muted}}>GCash instructions are currently unavailable. Use account balance if eligible or contact the court.</p>:<>{(gcash.accountName||gcash.accountNumber)&&<p style={{margin:0}}>{gcash.accountName&&<span style={{display:"block"}}>{gcash.accountName}</span>}{gcash.accountNumber&&<strong>{gcash.accountNumber}</strong>}</p>}{gcash.qrUrl&&<img src={gcash.qrUrl} alt="GCash payment QR code" style={{width:220,maxWidth:"100%",borderRadius:8,border:"1px solid "+COLORS.border}}/>}{gcash.instructions&&<p style={{fontSize:13,whiteSpace:"pre-wrap"}}>{gcash.instructions}</p>}<p style={{fontSize:13}}>Transfer exactly <strong>{eventMoney(balanceAmount)}</strong> once, then upload the receipt{chosenState==="held"?" before the hold expires":""}.</p><label className="cf-label">Payment receipt <small>PNG, JPEG or WebP · max 5 MB</small><input className="cf-input" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const f=e.target.files?.[0]||null;if(f&&(!f.size||f.size>5242880||!["image/png","image/jpeg","image/webp"].includes(f.type))){setReceipt(null);setError("Choose a supported receipt image up to 5 MB.");e.target.value="";}else{setReceipt(f);setError("");}}}/></label><button className="cf-btn" style={primary} disabled={busy||(chosenState==="held"&&holdSeconds<=0)||(chosenState==="admin_unpaid"&&!agree)||!receipt} onClick={()=>submitReceipt(chosenReg)}>Submit receipt for verification</button></>}
          </div>
        </>:chosenState==="pending_verification"?<p role="status">Receipt submitted. Your place is reserved while staff verifies the payment.</p>:chosenState==="confirmed"?<p role="status">Registration confirmed. Your temporary Valid Pass is available in My Account until the event ends.</p>:<p role="status">{eventStateLabel(chosenState)}</p>}
      </div>
    </StudioModal>}
  </section>;
}

function EventAccountPanel({userId,reloadProfile,onResumeEvent}){
  const [registrations,setRegistrations]=useState([]),[passes,setPasses]=useState([]),[refunds,setRefunds]=useState([]),[reschedules,setReschedules]=useState([]);
  const [state,setState]=useState("loading"),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[refundForms,setRefundForms]=useState({});
  const lock=useRef(false),request=useRef(0);
  async function load(){
    const version=++request.current;setState("loading");setError("");
    try{
      const [a,b,c,d]=await Promise.all([
        supabase.rpc("berry_my_event_registrations"),
        supabase.rpc("berry_my_event_passes"),
        supabase.rpc("berry_my_event_refunds"),
        supabase.rpc("berry_my_event_reschedules")
      ]);
      if([a,b,c,d].some(x=>x.error)||![a.data,b.data,c.data,d.data].every(Array.isArray))throw Error("Event account unavailable");
      if(version!==request.current)return false;
      setRegistrations(a.data);setPasses(b.data);setRefunds(c.data);setReschedules(d.data);setState("ready");return true;
    }catch{if(version===request.current){setState("error");setError("Event account information could not be loaded.");}return false;}
  }
  useEffect(()=>{if(userId)load();return()=>{++request.current;};},[userId]);

  async function answer(responseId,accept){
    if(lock.current)return;
    if(!accept&&!window.confirm("Decline the new event schedule? Your registration will be cancelled and the applicable facility-reschedule refund process will begin."))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {data,error}=await supabase.rpc("berry_event_answer_reschedule",{p_response:responseId,p_accept:accept});
      if(error||data!==(accept?"accepted":"declined"))throw error||Error("Response unconfirmed");
      await Promise.all([load(),reloadProfile?.()]);setNotice(accept?"New event schedule accepted.":"Registration cancelled under the event reschedule policy.");
    }catch(e){setError(eventRpcMessage(e,"Your response could not be confirmed. Refresh before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function chooseRefund(row,preference){
    if(lock.current)return;
    const details=refundForms[row.id]?.details?.trim()||"";
    if(["gcash","bank"].includes(preference)&&!details){setError("Enter the receiving GCash or bank details before selecting a manual refund.");return;}
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {data,error}=await supabase.rpc("berry_event_choose_refund",{p_request:row.id,p_preference:preference,p_receiving_details:preference==="balance"?null:{details}});
      if(error||!["credited","manual_refund_pending"].includes(data))throw error||Error("Refund preference unconfirmed");
      await Promise.all([load(),reloadProfile?.()]);setNotice(data==="credited"?"Refund credited to your account balance.":"Refund preference recorded for staff processing.");
    }catch(e){setError(eventRpcMessage(e,"Refund preference could not be confirmed. Refresh before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function withdraw(reg){
    if(lock.current||!window.confirm("Withdraw from this event? Customer-initiated event withdrawals are non-refundable."))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {error}=await supabase.rpc("berry_event_withdraw",{p_registration:reg.registration_id});
      if(error)throw error;await load();setNotice("Event registration withdrawn. No refund was issued.");
    }catch(e){setError(eventRpcMessage(e,"Withdrawal could not be confirmed."));}
    finally{lock.current=false;setBusy(false);}
  }
  const card={border:"1px solid "+COLORS.border,borderRadius:10,padding:16,background:"#fff"};
  if(state!=="ready")return <section className="berry-account-detail"><div className="berry-section-title"><div><Calendar size={18}/><h2>Events</h2></div></div><p role="status">{state==="error"?"Event account information unavailable.":"Loading event registrations…"}</p>{state==="error"&&<button className="cf-btn" onClick={load}>Refresh</button>}</section>;
  return <section className="berry-account-detail"><div className="berry-section-title"><div><Calendar size={18}/><h2>Events</h2></div></div>
    {error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}{notice&&<p role="status">{notice}</p>}
    <div style={{display:"grid",gap:12}}>
      <div style={card}><h3 style={{marginTop:0}}>Valid Passes</h3>{passes.length===0?<p className="berry-empty-small">No active event passes.</p>:passes.map(p=><div key={p.registration_id} style={{padding:"10px 0",borderTop:"1px solid "+COLORS.border}}><strong>Valid Pass — {p.title}</strong><small style={{display:"block",color:COLORS.muted,marginTop:4}}>{p.event_date} · {String(p.start_time).slice(0,5)}–{String(p.end_time).slice(0,5)} · valid until event end</small></div>)}</div>
      {reschedules.filter(r=>r.response===null).length>0&&<div style={card}><h3 style={{marginTop:0}}>Schedule changes requiring your response</h3>{reschedules.filter(r=>r.response===null).map(r=><div key={r.response_id} style={{padding:"12px 0",borderTop:"1px solid "+COLORS.border}}><strong>{r.event_title}</strong><p style={{fontSize:13}}>New schedule: {r.new_date} · {String(r.new_start).slice(0,5)}–{String(r.new_end).slice(0,5)}</p><small style={{color:COLORS.muted}}>Respond by {new Date(r.response_deadline).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</small><div style={{display:"flex",gap:8,marginTop:10}}><button className="cf-btn" disabled={busy} onClick={()=>answer(r.response_id,true)}>Accept</button><button className="cf-btn" disabled={busy} onClick={()=>answer(r.response_id,false)}>Decline</button></div></div>)}</div>}
      {refunds.length>0&&<div style={card}><h3 style={{marginTop:0}}>Event refunds</h3>{refunds.map(r=><div key={r.id} style={{padding:"12px 0",borderTop:"1px solid "+COLORS.border}}><strong>{r.event_title} · {eventMoney(r.amount)}</strong><p style={{fontSize:13,margin:"5px 0"}}>{r.status==="awaiting_preference"?"Claim your refund as account credit or request a GCash refund.":r.status==="reconcile_payment"?"Staff is reconciling the submitted GCash payment.":r.status==="manual_refund_pending"?"Manual refund is awaiting staff processing.":r.status==="credited"?"Credited to account balance.":r.status==="refunded"?"Manual refund completed.":"No refund due."}</p>{r.status==="awaiting_preference"&&<div style={{display:"grid",gap:8,maxWidth:520}}><button className="cf-btn" disabled={busy} onClick={()=>chooseRefund(r,"balance")}>Credit to account balance</button><input className="cf-input" value={refundForms[r.id]?.details||""} placeholder="GCash receiving number and account name" maxLength={500} onChange={e=>setRefundForms(v=>({...v,[r.id]:{...v[r.id],details:e.target.value}}))}/><div style={{display:"flex",gap:8}}><button className="cf-btn" disabled={busy} onClick={()=>chooseRefund(r,"gcash")}>Refund to GCash</button></div><small style={{color:COLORS.muted}}>Your refund remains available until you claim it.</small></div>}</div>)}</div>}
      <div style={card}><h3 style={{marginTop:0}}>Registration history</h3>{registrations.length===0?<p className="berry-empty-small">No event registrations yet.</p>:registrations.map(r=>{const state=effectiveEventRegistrationState(r);return <div key={r.registration_id} style={{padding:"12px 0",borderTop:"1px solid "+COLORS.border}}><strong>{r.event_title}</strong><p style={{fontSize:13,margin:"5px 0"}}>{r.event_date} · {String(r.start_time).slice(0,5)}–{String(r.end_time).slice(0,5)} · {eventStateLabel(state)}</p><small style={{color:COLORS.muted}}>{r.registration_mode==="paid"?eventMoney(r.amount):"Free"}{r.payment_method?" · "+r.payment_method:""}</small>{["held","pending_verification","confirmed","admin_unpaid"].includes(state)&&eventStartAt(r)>Date.now()&&<div style={{marginTop:8}}>{state==="held"&&<button className="cf-btn" disabled={busy} onClick={()=>onResumeEvent?.(r)}>Resume payment</button>}{state==="admin_unpaid"&&<button className="cf-btn" disabled={busy} onClick={()=>onResumeEvent?.(r)}>Pay now</button>}<button className="cf-btn" disabled={busy} onClick={()=>withdraw(r)}>Withdraw</button></div>}</div>})}</div>
      <a href="/#events" style={{color:COLORS.pine,fontWeight:600}}>Browse events</a>
    </div>
  </section>;
}

function HomeView({ customerCourts, selectedCourtName, chooseCustomerCourt, maxBookingDate, availabilityReady, availabilityFailed, selectionValid, slotEditingLocked, checkoutOpen, bookingRestricted, restrictionLabel, restrictionMessage, balanceFrozen, selectedDate, setSelectedDate, isToday, bySection, bookedHours, myHours, selected, toggleSlot, basePrice, handleBookNow, dayClosure, courtSettings, adminViewAuthorized, startHour, endHour }) {
  const [showMonth, setShowMonth] = useState(false);
  const [calendarViewDate, setCalendarViewDate] = useState(selectedDate);
  const { weeks, monthLabel } = useMemo(() => getMonthMatrix(calendarViewDate), [calendarViewDate]);
  const isPastDate = selectedDate < todayStr();

  function cellStatus(slot) {
    if (courtSettings.booking_enabled!==true||!availabilityReady||dayClosure?.fullDay) return "unavailable";
    if (dayClosure?.partialHours?.has(slot.hour)) return "unavailable";
    if (isPastDate || !maxBookingDate || selectedDate>maxBookingDate) return "unavailable";
    if (!slotIsFuture(selectedDate,slot.hour)) return "unavailable";
    if (myHours.includes(slot.hour)) return "mine";
    if (bookedHours.includes(slot.hour)) return "booked";
    if (selected.some((s) => s.id === slot.id)) return "selected";
    return "available";
  }

  const closureTitle = {"Private event":"Closed for a private event","Exclusive booking":"Reserved for an exclusive booking","Tournament":"Tournament in progress","Open play":"Reserved for open play","Maintenance":"Court under maintenance","Holiday":"Closed for the holiday"}[dayClosure?.reason] || "Court temporarily closed";
  if (bookingRestricted) return <div role="status" style={{padding:"100px 24px",maxWidth:540,margin:"0 auto",textAlign:"center"}}><Lock size={36} color={restrictionLabel==="Booking access banned"?"#a43832":COLORS.muted}/><h1 style={{fontFamily:"var(--font-display)",fontSize:26,margin:"20px 0 12px",color:COLORS.onyx}}>{restrictionLabel}</h1><p style={{color:COLORS.muted,lineHeight:1.6}}>{restrictionMessage}</p><p style={{color:COLORS.muted}}>View your account for details.</p></div>;
  if (courtSettings?.status === "maintenance_booking" && !adminViewAuthorized) {
    return (
      <div style={{ padding: "100px 32px", maxWidth: 480, margin: "0 auto", textAlign: "center" }}>
        <Settings size={32} color={COLORS.muted} style={{ marginBottom: 16 }} />
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: 24, color: COLORS.onyx, marginBottom: 8 }}>Court under maintenance</h1>
        <p style={{ fontSize: 14, color: COLORS.muted }}>
          We're temporarily closed for maintenance. Please check back soon — bookings will reopen once work is complete.
        </p>
      </div>
    );
  }

  return (
    <div>
    <section className="berry-booking">
    <header className="berry-booking-heading berry-court-intro"><svg className="berry-intro-lines" viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path pathLength="1" d="M8 8H592V152H8Z"/><path pathLength="1" d="M300 8V152M210 8V152M390 8V152M8 80H210M390 80H592"/></svg><div className="berry-court-intro-copy"><span className="berry-kicker">THE BERRY SMASH / RESERVATIONS</span><h2>Make time for play.</h2><p>Choose your date and reserve up to three hourly slots.</p></div></header>
    <div className="berry-booking-layout"><div className="berry-booking-panel">
    <h3>Choose your date</h3>
      <div className="cf-card berry-date-control" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#fff", border: `1px solid ${COLORS.border}`, padding: "10px 14px", marginBottom: 4 }}>
        <button className="cf-btn" disabled={isToday} onClick={() => setSelectedDate(addDays(selectedDate, -1))} style={{ background: "none", padding: 6, opacity: isToday ? 0.3 : 1 }} aria-label="Previous day">
          <ChevronLeft size={18} color={COLORS.onyx} />
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            className="cf-btn"
            onClick={() => {
              setShowMonth((v) => !v);
              setCalendarViewDate(selectedDate);
            }}
            style={{ background: "none", padding: 4, display: "flex" }}
            aria-label="Open calendar" aria-expanded={showMonth}
          >
            <Calendar size={16} color={COLORS.muted} />
          </button>
          <span style={{ fontSize: 15, fontWeight: 500, color: COLORS.onyx }}>{formatDateLabel(selectedDate)}</span>
          {isToday && <span style={{ background: COLORS.pineLight, color: COLORS.pine, fontSize: 11, padding: "2px 10px", borderRadius: 999 }}>Today</span>}
        </div>
        <button className="cf-btn" disabled={!maxBookingDate||selectedDate>=maxBookingDate} onClick={() => setSelectedDate(addDays(selectedDate, 1))} style={{ background: "none", padding: 6 }} aria-label="Next day">
          <ChevronRight size={18} color={COLORS.onyx} />
        </button>

        {showMonth && (
          <div style={{ position: "absolute", top: "calc(100% + 8px)", left: "50%", transform: "translateX(-50%)", background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 16, boxShadow: "0 8px 24px rgba(0,0,0,0.1)", zIndex: 10, width: 280, maxWidth: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <button className="cf-btn" onClick={() => setCalendarViewDate(addMonths(calendarViewDate, -1))} style={{ background: "none", padding: 4 }} aria-label="Previous month">
                <ChevronLeft size={16} color={COLORS.onyx} />
              </button>
              <p style={{ fontSize: 13, fontWeight: 500, color: COLORS.onyx, textAlign: "center" }}>{monthLabel}</p>
              <button className="cf-btn" disabled={!maxBookingDate||calendarViewDate.slice(0,7)>=maxBookingDate.slice(0,7)} onClick={() => setCalendarViewDate(addMonths(calendarViewDate, 1))} style={{ background: "none", padding: 4 }} aria-label="Next month">
                <ChevronRight size={16} color={COLORS.onyx} />
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", fontSize: 11, color: COLORS.muted, textAlign: "center", marginBottom: 4 }}>
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <span key={d}>{d}</span>)}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 2 }}>
                {week.map((dateStr, di) => {
                  const isPast = dateStr && (dateStr < todayStr() || !maxBookingDate || dateStr>maxBookingDate);
                  return (
                  <button
                    key={di}
                    className="cf-btn"
                    disabled={!dateStr || isPast}
                    onClick={() => {
                      if (!dateStr || isPast) return;
                      setSelectedDate(dateStr);
                      setShowMonth(false);
                    }}
                    style={{
                      height: 30,
                      borderRadius: 6,
                      background: dateStr === selectedDate ? COLORS.onyx : "transparent",
                      color: dateStr === selectedDate ? COLORS.gold : dateStr ? (isPast ? COLORS.border : COLORS.text) : "transparent",
                      fontSize: 12,
                    }}
                  >
                    {dateStr ? parseInt(dateStr.slice(-2), 10) : ""}
                  </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {!maxBookingDate&&<p role="status" style={{fontSize:12,color:COLORS.muted,marginBottom:8}}>Booking window unavailable. Please refresh.</p>}

      {dayClosure?.fullDay ? <div role="status" style={{padding:"70px 20px",textAlign:"center"}}><Calendar size={36} color={COLORS.muted}/><h2 style={{fontFamily:"var(--font-display)",fontSize:26,color:COLORS.onyx,margin:"18px 0 10px"}}>{closureTitle}</h2><p style={{color:COLORS.muted}}>{selectedCourtName} is unavailable on this date. Please choose another date.</p><button className="cf-btn" style={{background:COLORS.onyx,color:"#fff",padding:"12px 20px",borderRadius:8,marginTop:20}} onClick={()=>{setCalendarViewDate(selectedDate);setShowMonth(true);}}>Choose another date</button></div> : <>
      {dayClosure && <div role="status" style={{padding:16,background:"#f0f3f2",borderRadius:10,marginBottom:16}}><strong>Scheduled court activity</strong><p style={{color:COLORS.muted,margin:"6px 0 0"}}>{dayClosure.reason} · Other available hours can still be booked.</p></div>}
      {isPastDate && !dayClosure && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: STATUS.comingSoon.bg, border: `1px solid ${STATUS.comingSoon.border}`, borderRadius: 8, padding: "10px 14px", marginBottom: 16 }}>
          <span style={{ fontSize: 13, color: COLORS.muted }}>This date has already passed.</span>
        </div>
      )}

      {!bookingRestricted&&!availabilityReady&&<p role="status" className="berry-availability-notice">{availabilityFailed?"Unable to confirm availability. Retrying automatically.":"Checking availability…"}</p>}
      {bookingRestricted&&<div role="status" style={{display:"flex",alignItems:"center",justifyContent:"center",gap:12,padding:"20px 16px",margin:"16px 0 20px",borderRadius:10,background:"#f0f3f2",color:COLORS.onyx,textAlign:"center"}}><Lock size={17}/><div><strong style={{fontSize:14}}>{restrictionLabel}</strong><div style={{fontSize:12,marginTop:6,color:COLORS.muted}}>View your account for details.</div></div></div>}
      <div className="berry-matrix-scroll" style={bookingRestricted?{filter:"grayscale(1)",opacity:0.55}:undefined} tabIndex={0} aria-label="Court availability timetable">
        <table className="berry-matrix">
          <colgroup><col className="berry-time-col"/>{COURTS.map(c => <col key={c.id} className="berry-court-col"/>)}</colgroup>
          <thead><tr><th scope="col">Time</th>{COURTS.map(c => {const enabled=customerCourts.some(r=>r.name===c.name&&r.booking_enabled===true);return <th scope="col" key={c.id} className={!enabled?"berry-court-teaser":undefined}>{enabled?<button type="button" className="cf-btn" aria-pressed={selectedCourtName===c.name} disabled={slotEditingLocked||bookingRestricted} onClick={()=>chooseCustomerCourt(c.name)}>{c.name}</button>:c.name}<small>{enabled?(selectedCourtName===c.name?"Selected court":"Select court"):"Coming soon"}</small></th>})}</tr></thead>
          {Object.entries(bySection).map(([section, slots]) => <tbody key={section}>
            <tr className="berry-matrix-section"><th colSpan={COURTS.length+1}>{section}</th></tr>
            {slots.map(slot => {
              const status = cellStatus(slot);
              return <tr key={slot.id}><th scope="row">{slot.label}</th>
                {COURTS.map(c => <td key={c.id} className={c.name!==selectedCourtName ? "berry-inactive berry-court-teaser" : ""}>{c.name===selectedCourtName&&courtSettings.booking_enabled===true ? <button type="button" className="berry-matrix-slot" data-status={status} disabled={slotEditingLocked||bookingRestricted||(status !== "available" && status !== "selected")} aria-pressed={status === "selected"} aria-label={c.name + " " + slot.label + " " + (dayClosure?.hourReasons?.[slot.hour]||STATUS[status].label)} onClick={() => toggleSlot(slot)}>{status === "selected" ? <Check size={13}/> : status === "available" ? <Plus size={13}/> : null}{dayClosure?.partialHours?.has(slot.hour)?(dayClosure.hourReasons?.[slot.hour]||"Closed"):STATUS[status].label}</button> : <span aria-label={customerCourts.some(r=>r.name===c.name&&r.booking_enabled===true)?"Select court to view availability":"Coming soon"}>—</span>}</td>)}
              </tr>;
            })}
          </tbody>)}
        </table>
      </div>
      {customerCourts.filter(r=>r.booking_enabled===true).length<=1&&<div className="berry-future"><Lock size={15}/> Additional courts are reserved for future expansion.</div>}</>}
    </div>
    {!dayClosure?.fullDay&&<aside className="berry-summary">
      <span className="berry-kicker">YOUR RESERVATION</span>
      <h3>Game on.</h3>
      <p>{selectedCourtName} · {formatDateLabel(selectedDate)}</p>
      <div className="berry-summary-slots">
        {selected.length ? [...selected].sort((a,b) => a.hour-b.hour).map(slot => <div key={slot.id}><Clock size={15}/><span>{slot.label}</span></div>) : <p>{bookingRestricted?"Booking is currently restricted.":"Choose your preferred time slots to get started."}</p>}
      </div>
      <p>{selected.length} / 3 hours selected</p>
      <div className="berry-total"><span>Estimated total</span><strong>{quoteLabel(basePrice)}</strong></div>
      <button type="button" className="berry-continue" disabled={checkoutOpen||slotEditingLocked||bookingRestricted||!selectionValid} onClick={handleBookNow}>Continue to booking <ChevronRight size={18}/></button>
      <small>Final amount may vary depending on payment method.</small>
    </aside>}
    </div>
    </section>
    </div>
  );
}

function ProfileRestrictionStatus({restriction}){
 const [open,setOpen]=useState(false);
 const suspended=!!restriction?.suspended_until&&new Date(restriction.suspended_until)>new Date();
 if(!restriction?.banned&&!suspended&&!restriction?.balance_frozen)return null;
 const label=restriction.banned?"Banned":suspended?"Suspended":"Balance frozen";
 return <div style={{position:"relative",display:"inline-flex",alignItems:"center",gap:6,marginTop:4}} onMouseEnter={()=>setOpen(true)} onMouseLeave={()=>setOpen(false)}><span style={{fontSize:12,fontWeight:600,padding:"4px 9px",borderRadius:20,background:restriction.banned?"#fbe5e3":"#fff1db",color:restriction.banned?"#983b35":"#805024"}}>{label}</span><button type="button" aria-label="Account restriction details" aria-expanded={open} onFocus={()=>setOpen(true)} onBlur={e=>{if(!e.currentTarget.parentElement.contains(e.relatedTarget))setOpen(false);}} onClick={()=>setOpen(true)} onKeyDown={e=>{if(e.key==="Escape")setOpen(false)}} style={{width:19,height:19,borderRadius:"50%",border:"1px solid #a68c67",background:"transparent",color:"#805024",fontSize:12,cursor:"pointer"}}>i</button>{open&&<div role="group" aria-label="Restriction details" onBlur={e=>{if(!e.currentTarget.parentElement.contains(e.relatedTarget))setOpen(false);}} style={{position:"absolute",top:"100%",left:0,zIndex:30,width:"min(280px, 65vw)",padding:14,background:"#fff",border:"1px solid "+COLORS.border,borderRadius:10,boxShadow:"0 8px 24px #0002",fontSize:13,lineHeight:1.5,color:COLORS.onyx}}><strong>{label}</strong><p style={{margin:"6px 0"}}>{restriction.banned?"Your booking access is restricted until reinstated by an administrator.":suspended?"Your booking access resumes on "+new Date(restriction.suspended_until).toLocaleString("en-PH",{timeZone:"Asia/Manila",dateStyle:"long",timeStyle:"short"})+" (Philippine time).":"Your account balance is temporarily unavailable for payment."}</p>{restriction.balance_frozen&&(suspended||restriction.banned)&&<p>Your account balance is also frozen.</p>}<p style={{margin:0}}>If you believe this restriction was applied in error, you may submit a dispute through our <a href="#restriction-dispute-form" style={{color:COLORS.pine,textDecoration:"underline",fontWeight:600}} onClick={e=>{e.preventDefault();window.dispatchEvent(new Event("berry:open-dispute-form"));setOpen(false);}}>form</a>.</p></div>}</div>;
}

function NotificationPreferences({userId,emailVerified=false,onVerify}) {
 const [enabled,setEnabled]=useState(null),[saved,setSaved]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const lock=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;setEnabled(null);setSaved(null);setNotice("");async function load(){try{const {data,error}=await supabase.from("berry_notification_preferences").select("booking_reminders").eq("user_id",userId).maybeSingle();if(!mounted.current)return;if(error||(data&&typeof data.booking_reminders!=="boolean"))throw Error("Unavailable");const value=data?.booking_reminders===true;setEnabled(value);setSaved(value);}catch{if(mounted.current)setNotice("Unable to load preferences. Refresh to try again.");}}load();return()=>{mounted.current=false;};},[userId]);
 async function save(){
  if(lock.current||!mounted.current||!emailVerified||typeof enabled!=="boolean"||enabled===saved)return;
  lock.current=true;setBusy(true);setNotice("");
  try{
   const {data:sessionData}=await supabase.auth.getSession();
   if(!mounted.current||sessionData?.session?.user.id!==userId||!sessionData.session.access_token)throw Error("Session changed");
   const {data,error}=await supabase.from("berry_notification_preferences").upsert({user_id:userId,booking_reminders:enabled}).select("user_id,booking_reminders").single();
   if(!mounted.current)return;
   if(error||data?.user_id!==userId||data.booking_reminders!==enabled)throw Error("Save failed");
   setSaved(enabled);setNotice("Preferences saved.");
  }catch{if(mounted.current){setEnabled(null);setSaved(null);setNotice("Preference change could not be confirmed. Refresh your account before retrying.");}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="berry-notification-compact"><div><h3>Email notifications</h3><p>{emailVerified?"Booking reminder · about 1 hour before":"Verify email to unlock reminders"}</p></div><label className="berry-notification-toggle"><input type="checkbox" checked={emailVerified&&enabled===true} disabled={!emailVerified||busy||enabled===null} onChange={e=>{setEnabled(e.target.checked);setNotice("");}}/><span>{enabled?"On":"Off"}</span></label>{!emailVerified&&<button className="cf-btn berry-verify-small" onClick={onVerify}>Verify</button>}{emailVerified&&enabled!==saved&&<button className="cf-btn" disabled={busy||enabled===null} onClick={save}>{busy?"Saving…":"Save"}</button>}{notice&&<small role="status">{notice}</small>}</section>;
}

function AccountView({ restriction, loggedIn, myTab, setMyTab, bookings, bookingHistoryState, maxBookingDate, rescheduleId, setRescheduleId, loadMyBookings, loadAvailability, selectedDate, courtId, daySlots, profile, balanceReady, balanceUncertain, reloadProfile, userId, onLoginClick, bookingActionsDisabled, recoveryVersion, adminViewAuthorized, adminViewToken, autoOpenManual=false, onResumeEvent }) {
  const [rescheduleDate, setRescheduleDate] = useState(selectedDate);
  const [moveAvailability,setMoveAvailability]=useState({key:"",status:"loading",hours:[],closure:null});
  const moveCourtId=bookings.find(b=>b.id===rescheduleId)?.courtId;
  const moveKey=JSON.stringify([rescheduleId,rescheduleDate,moveCourtId,userId]);
  const rescheduleReady=moveAvailability.key===moveKey&&moveAvailability.status==="ready";
  const [clock,setClock]=useState(Date.now());
  const [actionBusy,setActionBusy]=useState(false);
  const [actionNotice,setActionNotice]=useState("");
  const [actionUncertain,setActionUncertain]=useState(false);
  const actionLock=useRef(false);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const [balanceHistory, setBalanceHistory] = useState([]);
  const [balanceHistoryState,setBalanceHistoryState]=useState("loading");
  const ledgerRequest=useRef(0);
  const [activityHistory, setActivityHistory] = useState([]);
  const [activityState,setActivityState]=useState("loading");
  const activityRequest=useRef(0),verificationRequest=useRef(0),verifyLock=useRef(false),nameLock=useRef(false),accountMounted=useRef(false);
  const [emailVerified,setEmailVerified]=useState(false),[verifyBusy,setVerifyBusy]=useState(false),[verifyNotice,setVerifyNotice]=useState("");
  const [editingName,setEditingName]=useState(false),[displayName,setDisplayName]=useState(profile.name||""),[nameBusy,setNameBusy]=useState(false);
  const [accountSection,setAccountSection]=useState("bookings"),[notificationsOpen,setNotificationsOpen]=useState(false);
  const upcomingBookings = bookings.filter((b) => b.status === "booked" && b.startAt > clock);
  const pastBookings = bookings.filter((b) => b.status === "booked" && b.startAt <= clock).reverse();
  const cancelledBookings = bookings.filter((b) => b.status === "cancelled" || b.status === "converted").reverse();

  useEffect(() => {
    if (!userId) return;
    accountMounted.current=true;
    loadBalanceHistory();loadActivityHistory();refreshVerification();
    const refresh=()=>{if(document.visibilityState==="visible"){loadBalanceHistory();loadActivityHistory();if(!verifyLock.current&&!nameLock.current)refreshVerification();}};
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return()=>{accountMounted.current=false;++ledgerRequest.current;++activityRequest.current;++verificationRequest.current;clearInterval(timer);window.removeEventListener("focus",refresh);};
  }, [userId]);

  async function loadActivityHistory(){
    if(!accountMounted.current||!userId)return false;
    const request=++activityRequest.current;
    try{
      const {data,error}=await supabase.rpc("berry_my_activity_history");
      if(!accountMounted.current||request!==activityRequest.current)return false;
      if(error||!Array.isArray(data))throw Error("Activity unavailable");
      setActivityHistory(data);setActivityState("ready");return true;
    }catch{if(accountMounted.current&&request===activityRequest.current)setActivityState("error");return false;}
  }
  async function refreshVerification(){
    if(!accountMounted.current||!userId)return false;
    const request=++verificationRequest.current;
    try{
      const {data,error}=await supabase.rpc("berry_my_email_verified");
      if(!accountMounted.current||request!==verificationRequest.current)return false;
      setEmailVerified(!error&&data===true);return !error&&data===true;
    }catch{if(accountMounted.current&&request===verificationRequest.current)setEmailVerified(false);return false;}
  }

  async function loadBalanceHistory() {
    if(!userId||!accountMounted.current)return false;
    const request=++ledgerRequest.current;
    try{
      const {data,error}=await supabase.from("balance_transactions").select("id,amount,type,description,created_at").eq("user_id",userId).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100);
      if(request!==ledgerRequest.current||!accountMounted.current)return false;
      if(error||!Array.isArray(data)||new Set(data.map(t=>t.id)).size!==data.length||data.some(t=>!t.id||t.amount===null||String(t.amount).trim()===""||!Number.isFinite(Number(t.amount))))throw Error("Ledger unavailable");
      setBalanceHistory(data);setBalanceHistoryState("ready");return true;
    }catch{if(accountMounted.current&&request===ledgerRequest.current)setBalanceHistoryState("error");return false;}
  }

  async function sendVerification(){
    if(verifyLock.current||!accountMounted.current)return;
    verifyLock.current=true;setVerifyBusy(true);setVerifyNotice("");++verificationRequest.current;
    try{
      const {data:sessionData}=await supabase.auth.getSession();
      const session=sessionData?.session;
      if(!accountMounted.current||session?.user.id!==userId||!session.access_token){if(accountMounted.current)setVerifyNotice("Sign in again before requesting verification.");return;}
      const res=await fetch("https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/berry-verify-email",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${session.access_token}`}});
      const data=await res.json();
      if(!accountMounted.current)return;
      if(res.status===429){setVerifyNotice("Please wait a minute before requesting another email.");return;}
      if(!res.ok)throw Error("Unconfirmed");
      if(data?.verified===true){const verified=await refreshVerification();if(accountMounted.current)setVerifyNotice(verified?"Email already verified.":"Email verification could not be confirmed. Refresh your account.");}
      else if(data?.sent===true)setVerifyNotice("Verification email sent. Check your inbox.");
      else throw Error("Unconfirmed");
    }catch{if(accountMounted.current)setVerifyNotice("Verification email could not be confirmed. Check your inbox before trying again.");}
    finally{verifyLock.current=false;if(accountMounted.current)setVerifyBusy(false);}
  }
  async function saveDisplayName(){
    const value=displayName.trim();
    if(nameLock.current||!accountMounted.current||!emailVerified||value.length<2||value.length>60)return;
    nameLock.current=true;setNameBusy(true);setVerifyNotice("");
    try{
      const {data:sessionData}=await supabase.auth.getSession();
      if(!accountMounted.current||sessionData?.session?.user.id!==userId||!sessionData.session.access_token)throw Error("Session changed");
      const {data,error}=await supabase.from("users").update({name:value}).eq("id",userId).select("id,name").maybeSingle();
      if(!accountMounted.current)return;
      if(error||data?.id!==userId||data.name!==value)throw Error("Unconfirmed");
      setEditingName(false);
      if(await reloadProfile()!==true&&accountMounted.current)setVerifyNotice("Name saved. Refresh your account to see the change.");
    }catch{if(accountMounted.current)setVerifyNotice("Display name change could not be confirmed. Refresh your account before retrying.");}
    finally{nameLock.current=false;if(accountMounted.current)setNameBusy(false);}
  }
  useEffect(()=>{
    if(!userId)return;
    const p=new URLSearchParams(window.location.search);
    if(!p.has("email_verify"))return;
    let active=true;
    async function finish(){
      if(p.get("email_verify")==="success"){
        try {
          const {data,error}=await supabase.rpc("berry_my_email_verified");
          if(!active)return;
          const verified=!error&&data===true;
          setEmailVerified(verified);
          setVerifyNotice(verified?"Email verified. Account features are now unlocked.":"Email verification could not be confirmed for this account. Please sign in to the correct account and try again.");
          if(!verified)return;
        } catch {if(active)setVerifyNotice("Unable to confirm email verification. Please refresh.");return;}
      }else setVerifyNotice("That verification link is invalid or expired. Request a new one.");
      if(active){p.delete("email_verify");history.replaceState(null,"",window.location.pathname+(p.toString()?"?"+p.toString():"")+window.location.hash);}
    }
    finish();
    return()=>{active=false;};
  },[userId]);

  function beginReschedule(booking){
    if(actionBusy||actionUncertain||bookingActionsDisabled||bookingHistoryState!=="ready"||!bookingCanChange(booking))return;
    setRescheduleDate(todayStr());setMoveAvailability({key:"",status:"loading",hours:[],closure:null});
    setRescheduleId(booking.id);
  }
  useEffect(()=>{
    if(!rescheduleId||!moveCourtId||!userId)return;
    let active=true,running=false;
    async function refresh(){
      if(running)return;running=true;
      try{
        const [slots,closures,ct]=await Promise.all([
          supabase.rpc("berry_calendar_availability",{p_court:moveCourtId,p_date:rescheduleDate}),

          supabase.from("closures").select("court_id,type,start_date,end_date,day_of_week,start_time,end_time,reason")
            .or(`type.eq.recurring_weekly,and(start_date.lte.${rescheduleDate},end_date.gte.${rescheduleDate}),and(start_date.eq.${rescheduleDate},end_date.is.null)`),
          supabase.from("courts").select("hours_start,hours_end,booking_enabled").eq("id",moveCourtId).single()
        ]);
        if(ct.error||ct.data?.booking_enabled!==true||!validCourtHours(ct.data.hours_start?.slice(0,5),ct.data.hours_end?.slice(0,5))||slots.error||closures.error||!Array.isArray(slots.data)||!Array.isArray(closures.data))throw Error("Availability unavailable");
        if(slots.data.some(r=>!r||typeof r.start_time!=="string"||!/^(0[0-9]|1[0-9]|2[0-2]):00(?::00)?$/.test(r.start_time)||typeof r.is_mine!=="boolean"))throw Error("Invalid availability response");
        const hours=slots.data.map(r=>Number(r.start_time.slice(0,2)));
        if(new Set(hours).size!==hours.length)throw Error("Duplicate availability row");
        if(active)setMoveAvailability({key:moveKey,status:"ready",hours,court:ct.data,closure:calendarClosure(closures.data,moveCourtId,rescheduleDate)});
      }catch{if(active)setMoveAvailability({key:moveKey,status:"error",hours:[],closure:null});}
      finally{running=false;}
    }
    refresh();const timer=setInterval(refresh,10000);
    return()=>{active=false;clearInterval(timer);};
  },[rescheduleId,rescheduleDate,moveCourtId,userId]);

  function targetAvailable(hour,now=Date.now()){
    return rescheduleReady&&!!maxBookingDate&&rescheduleDate>=todayStr()&&rescheduleDate<=maxBookingDate&&
      hour>=openingHour(moveAvailability.court.hours_start)&&hour<Number(moveAvailability.court.hours_end.slice(0,2))&&slotIsFuture(rescheduleDate,hour,now)&&
      !moveAvailability.hours.includes(hour)&&!moveAvailability.closure?.fullDay&&!moveAvailability.closure?.partialHours?.has(hour);
  }
  function actionAllowed(booking){
    return !actionLock.current&&!actionUncertain&&!bookingActionsDisabled&&bookingHistoryState==="ready"&&bookingCanChange(booking);
  }
  async function refreshAfterAction(){
    const [bookingsResult,,profileResult,ledgerResult,activityResult]=await Promise.all([loadMyBookings(),loadAvailability(selectedDate),reloadProfile(),loadBalanceHistory(),loadActivityHistory()]);
    if(bookingsResult!==true||profileResult!==true||ledgerResult!==true||activityResult!==true)throw Error("Refresh incomplete");
  }
  async function performBookingAction(endpoint,body){
    actionLock.current=true;setActionBusy(true);setActionNotice("");
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
      if(!accountMounted.current)return false;
      if(sessionError||sessionData?.session?.user.id!==userId||!sessionData.session?.access_token){setActionNotice("Your session has changed. Sign in again.");return false;}
      const response=await fetch("https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/"+endpoint,{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${sessionData.session.access_token}`,...(adminViewToken?{"x-admin-authorization":`Bearer ${adminViewToken}`}:{})},
        body:JSON.stringify(body)
      });
      const result=await response.json();
      if(!accountMounted.current)return false;
      if(!response.ok||result?.success!==true||(endpoint==="reschedule-booking"&&result.id!==body.slotId)||(endpoint==="convert-to-balance"&&(!validWalletAmount(result.creditAmount)||Number(result.creditAmount)<=0||!validWalletAmount(result.newBalance))))throw Error("Action not confirmed");
      setActionNotice(endpoint==="convert-to-balance"?"Booking converted to account balance.":"Booking rescheduled.");
      setRescheduleId(null);
      try{await refreshAfterAction();}catch{if(accountMounted.current){setActionUncertain(true);setActionNotice("Change confirmed by the server. Reload your account before making another booking change.");}}
      return true;
    }catch{
      if(!accountMounted.current)return false;
      setActionUncertain(true);setRescheduleId(null);
      setActionNotice("The change could not be confirmed. Reload the page and check your bookings and balance before trying again.");
      return false;
    }finally{actionLock.current=false;setActionBusy(false);}
  }
  async function convertToBalance(booking){
    if(!actionAllowed(booking))return;
    if(!confirm(`Convert your booking on ${booking.dateLabel} · ${booking.timeLabel} to account balance? This releases the slot and credits its allocated paid amount for future bookings.`))return;
    if(!actionAllowed(booking))return;
    await performBookingAction("convert-to-balance",{slotId:booking.id});
  }
  async function rescheduleBooking(id,newStart,newEnd,newLabel){
    const booking=bookings.find(b=>b.id===id);
    const hour=Number(newStart.slice(0,2));
    if(id!==rescheduleId||!actionAllowed(booking)||!targetAvailable(hour))return;
    if(!confirm(`Move this booking to ${formatDateLabel(rescheduleDate)} · ${newLabel}? Your current slot will be given up.`))return;
    if(!actionAllowed(booking)||!targetAvailable(hour))return;
    await performBookingAction("reschedule-booking",{slotId:id,slotDate:rescheduleDate,startTime:newStart,endTime:newEnd});
  }

  if (!loggedIn) {
    return (
      <div style={{ padding: "80px 32px", maxWidth: 480, margin: "0 auto", textAlign: "center" }}>
        <p style={{ fontSize: 16, color: COLORS.onyx, marginBottom: 12 }}>Log in to view your account</p>
        <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 20 }}>Your bookings, profile, and history live here once you're signed in.</p>
        <button className="cf-btn" onClick={onLoginClick} style={{ height: 42, padding: "0 20px", borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13 }}>
          Log in
        </button>
      </div>
    );
  }

  if (restriction?.banned) return <div className="berry-account-page" style={{padding:"40px 32px",maxWidth:820,margin:"0 auto"}}>
    <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:24}}>
      <Avatar name={profile.name} avatarUrl={profile.avatar_url} size={84}/>
      <div style={{minWidth:0}}><div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}><h1 style={{fontFamily:"var(--font-display)",fontSize:28,color:COLORS.onyx,margin:0}}>{profile.name||"My account"}</h1><span style={{background:"#fbe5e3",color:"#983b35",borderRadius:20,padding:"4px 10px",fontSize:12,fontWeight:600}}>Banned</span></div><p style={{fontSize:13,color:COLORS.muted,margin:"4px 0",overflowWrap:"anywhere"}}>{profile.email}</p></div>
    </div>
    <div style={{minHeight:420,position:"relative",overflow:"hidden",border:"1px solid "+COLORS.border,borderRadius:14,background:"#f0f2f2",display:"grid",placeItems:"center",padding:24}}>
      <div aria-hidden="true" style={{position:"absolute",inset:24,display:"grid",alignContent:"start",gap:16,opacity:0.45,pointerEvents:"none"}}>{[84,64,48,100,64].map((h,i)=><div key={i} style={{height:h,background:"#dce1e1",borderRadius:10}}/>)}</div>
      <div role="status" style={{position:"relative",textAlign:"center",background:"#f0f2f2",padding:"28px 24px",borderRadius:12}}>
        <div style={{display:"inline-block",border:"3px solid #983b35",borderRadius:5,padding:"10px 18px",color:"#983b35",fontSize:"clamp(19px,4vw,28px)",fontWeight:800,letterSpacing:"0.09em",transform:"rotate(-6deg)"}}>ACCOUNT BANNED</div>
        <p style={{margin:"22px 0 0",fontSize:13,color:COLORS.muted}}> <a href="#restriction-dispute-form" style={{color:"#983b35",fontWeight:600,textDecoration:"underline"}} onClick={e=>{e.preventDefault();window.dispatchEvent(new Event("berry:open-dispute-form"));}}>Submit a dispute</a></p>
      </div>
    </div>
  </div>;

  return (
    <div className="berry-account-page" style={{ padding: "36px 28px", width: "100%", maxWidth: 1480, margin: "0 auto" }}>
      <div className="berry-account-top">
        <div className="berry-account-profile">
          {restriction?.banned?<Avatar name={profile.name} avatarUrl={profile.avatar_url} size={76}/>:<AvatarUploader name={profile.name} avatarUrl={profile.avatar_url} userId={userId} onUploaded={reloadProfile} emailVerified={emailVerified}/>}
          <div className="berry-account-identity">
            <div className="berry-account-name-row">{editingName ? (<div className="berry-name-edit"><input className="cf-input" value={displayName} maxLength={60} onChange={e=>setDisplayName(e.target.value)}/><button className="cf-btn" disabled={nameBusy} onClick={saveDisplayName}>Save</button><button className="cf-btn" disabled={nameBusy} onClick={()=>{setDisplayName(profile.name||"");setEditingName(false)}}>Cancel</button></div>) : (<div className="berry-account-name-display"><h1>{profile.name||"My account"}</h1>{emailVerified&&<button className="cf-btn berry-edit-name" onClick={()=>{setDisplayName(profile.name||"");setEditingName(true);}}>Edit</button>}</div>)}<ProfileRestrictionStatus restriction={restriction}/></div>
            <div className="berry-email-line"><span>✉ {profile.email}</span>{emailVerified?<strong className="berry-verified-badge">✓ Verified Email</strong>:<button className="cf-btn berry-verify-link" disabled={verifyBusy} onClick={sendVerification}>{verifyBusy?"Sending…":"Verify email"}</button>}</div>
            {verifyNotice&&<small className="berry-verify-notice">{verifyNotice}</small>}<div className="berry-member-since">👤 Member since {profile.created_at?formatJoinDate(profile.created_at):"—"}</div>
          </div>
        </div>
        <div className="berry-vip-progress"><div><strong>👑 VIP Progress</strong><span>Coming soon</span></div><div className="berry-vip-track"><i/></div><small>🏆 VIP rewards are being prepared.</small></div>
        <div className="berry-account-wallet"><span>💳 Wallet Balance</span><strong>{walletBalanceLabel(profile.balance,balanceReady)}</strong><button className="cf-btn berry-add-funds" onClick={()=>setAccountSection("wallet")}><WalletCards size={16}/> View wallet</button></div>
        <div className="berry-account-bell-wrap"><button className="cf-btn berry-account-bell" aria-label="Account notifications" aria-expanded={notificationsOpen} onClick={()=>setNotificationsOpen(v=>!v)}><Bell size={20}/>{(activityHistory.length>0||restriction?.suspended_until)&&<i/>}</button>{notificationsOpen&&<div className="berry-notification-popover"><strong>Notifications</strong>{restriction?.suspended_until&&<p>Account access is currently restricted.</p>}{activityState==="ready"&&activityHistory.slice(0,3).map((e,i)=><button key={e.event_type+e.occurred_at+i} onClick={()=>{setAccountSection("activity");setNotificationsOpen(false)}}><span>{e.event_label}</span><small>{new Date(e.occurred_at).toLocaleDateString("en-PH",{month:"short",day:"numeric"})}</small></button>)}{activityState!=="ready"?<p role="status">{activityState==="error"?"Notifications unavailable. Retrying automatically.":"Loading notifications…"}</p>:!activityHistory.length&&!restriction?.suspended_until&&<p>You're all caught up.</p>}</div>}</div>
      </div>

      <nav className="berry-account-nav" aria-label="My account sections">
        {[["bookings","▣","Bookings"],["events","◇","Events"],["rentals","🏓","Rentals"],["wallet","▤","Wallet"],["activity","⌁","Activity"],["settings","⚙","Settings"]].map(([key,icon,label])=><button key={key} className={"cf-btn "+(accountSection===key?"active":"")} aria-pressed={accountSection===key} onClick={()=>setAccountSection(key)}><span className="berry-nav-icon">{icon}</span>{label}</button>)}
      </nav>

      {accountSection==="bookings"&&<section className="berry-account-detail berry-bookings-panel"><div className="berry-section-title"><div><Calendar size={18}/><h2>Bookings</h2></div></div><div className="berry-booking-tabs">{[["upcoming","Upcoming"],["pending","Pending payment"],["past","Past"],["cancelled","Cancelled"]].map(([key,label])=><button key={key} className={"cf-btn cf-tab "+(myTab===key?"active":"")} onClick={()=>setMyTab(key)}>{label}</button>)}</div>
        {actionNotice&&<p role="status">{actionNotice}</p>}
        {myTab!=="pending"&&bookingHistoryState!=="ready"&&<p role="status">{bookingHistoryState==="error"?"Unable to refresh bookings. Retrying automatically.":"Loading booking history…"}</p>}
        {myTab==="pending"&&<><ActiveReservations key={userId+":"+recoveryVersion} showEmpty autoOpen={autoOpenManual} onAvailabilityChanged={()=>{loadAvailability(selectedDate);loadMyBookings();}}/><ManualPaymentHistory/></>}
        {myTab==="upcoming"&&bookingHistoryState==="ready"&&(upcomingBookings.length===0?<p className="berry-empty-small">No upcoming bookings.</p>:<div className="berry-bookings-scroll">{upcomingBookings.map(b=>{const locked=!bookingCanChange(b,clock);return <div key={b.id} className="berry-account-booking"><div className="berry-booking-date-icon"><Calendar size={18}/></div><div className="berry-booking-main"><strong>{b.dateLabel}</strong><span><Clock size={13}/>{b.timeLabel}</span><small>{b.courtName} · ₱{b.price} · {b.paymentStatus==="paid"?"Paid":"Payment not confirmed"}</small></div>{!locked&&!bookingActionsDisabled&&bookingHistoryState==="ready"&&<div><button className="cf-btn" disabled={actionBusy||actionUncertain} onClick={()=>beginReschedule(b)}>Reschedule</button><button className="cf-btn" disabled={actionBusy||actionUncertain} onClick={()=>convertToBalance(b)}>Convert to balance</button></div>}</div>})}</div>)}
        {bookingHistoryState==="ready"&&(myTab==="past"||myTab==="cancelled")&&(()=>{const history=myTab==="past"?pastBookings:cancelledBookings;return history.length===0?<p className="berry-empty-small">No {myTab} bookings yet.</p>:<div className="berry-bookings-scroll">{history.map(b=><div key={b.id} className="berry-account-booking"><div className="berry-booking-date-icon"><Calendar size={18}/></div><div className="berry-booking-main"><strong>{b.dateLabel}</strong><span><Clock size={13}/>{b.timeLabel}</span><small>{b.courtName} · ₱{b.price}</small></div><span className={"berry-booking-status "+(b.status==="converted"?"converted":b.status==="cancelled"?"cancelled":"completed")}>{b.status==="converted"?"Converted to balance":b.status==="cancelled"?"Cancelled":"Completed"}</span></div>)}</div>})()}
        <p className="berry-account-policy">Rescheduling or converting to account balance is available up to 12 hours before your booking.</p>
      </section>}

      {accountSection==="events"&&<EventAccountPanel userId={userId} reloadProfile={reloadProfile} onResumeEvent={onResumeEvent}/>}
      {accountSection==="rentals"&&<section className="berry-account-detail"><div className="berry-section-title"><div><CircleDollarSign size={18}/><h2>Paddle rentals</h2></div></div><div className="berry-coming-feature"><strong>Rental history is coming next.</strong><p>The current system does not yet store customer paddle-rental records separately, so this page will stay empty rather than showing invented history.</p></div></section>}

      {accountSection==="wallet"&&<section className="berry-account-detail"><div className="berry-section-title"><div><WalletCards size={18}/><h2>Wallet</h2></div><strong className="berry-detail-balance">{walletBalanceLabel(profile.balance,balanceReady)}</strong></div><p style={{fontSize:13,color:COLORS.muted}}>Balance can be used for eligible reservations. Online top-ups are not available.</p>{restriction?.balance_frozen&&<p role="alert">Your balance is frozen and cannot be used for payment.</p>}{balanceUncertain&&<p role="alert">Reload and check your bookings before attempting another balance payment.</p>}{!balanceReady&&<p role="status">Balance unavailable. Refresh to check your current balance.</p>}<button className="cf-btn berry-add-funds" onClick={()=>{reloadProfile();loadBalanceHistory();}}>Refresh wallet</button><p style={{fontSize:12,color:COLORS.muted}}>Latest 100 transactions</p><div className="berry-history-scroll">{balanceHistoryState!=="ready"?<p role="status">{balanceHistoryState==="error"?"Transaction history unavailable. Retry using Refresh wallet.":"Loading transactions…"}</p>:balanceHistory.length===0?<p className="berry-empty-small">No balance activity yet.</p>:balanceHistory.map(t=><div className="berry-wallet-row" key={t.id}><div><strong>{t.description}</strong><small>{new Date(t.created_at).toLocaleDateString("en-PH",{month:"short",day:"numeric",year:"numeric"})}</small></div><span className={Number(t.amount)>0?"credit":"debit"}>{Number(t.amount)>0?"+":""}₱{Number(t.amount).toFixed(2)}</span></div>)}</div></section>}

      {accountSection==="activity"&&<section className="berry-account-detail"><div className="berry-section-title"><div><Activity size={18}/><h2>Activity</h2></div></div><div className="berry-history-scroll">{activityState!=="ready"?<p role="status">{activityState==="error"?"Account activity unavailable. Retrying automatically.":"Loading account activity…"}</p>:activityHistory.length===0?<p className="berry-empty-small">No account activity yet.</p>:activityHistory.map((e,i)=><div className="berry-activity-line" key={e.event_type+e.occurred_at+i}><i/><div><strong>{e.event_label}</strong>{e.event_detail&&<span>{e.event_detail}</span>}<small>{new Date(e.occurred_at).toLocaleString("en-PH",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"})}</small></div></div>)}</div></section>}

      {accountSection==="settings"&&<section className="berry-account-detail"><div className="berry-section-title"><div><Settings size={18}/><h2>Account settings</h2></div></div><div className="berry-settings-grid"><div><h3>Profile</h3><p>{emailVerified?"Your verified email unlocks profile changes.":"Verify your email to unlock profile picture and name changes."}</p>{!emailVerified&&<button className="cf-btn berry-add-funds" disabled={verifyBusy} onClick={sendVerification}>Verify email</button>}</div><NotificationPreferences key={userId+":"+emailVerified} userId={userId} emailVerified={emailVerified} onVerify={sendVerification}/></div></section>}
      {rescheduleId && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(18,16,13,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
          <div style={{ width: 360, maxHeight: "80vh", overflowY: "auto", background: COLORS.ivory, borderRadius: 16, padding: 24 }}>
            <p style={{ fontSize: 15, fontWeight: 500, color: COLORS.onyx, marginBottom: 12 }}>Choose a new time</p>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <button className="cf-btn" disabled={actionBusy||rescheduleDate<=todayStr()} onClick={() => setRescheduleDate(addDays(rescheduleDate, -1))} style={{ background: "none", padding: 4 }} aria-label="Previous day">
                <ChevronLeft size={16} color={COLORS.onyx} />
              </button>
              <span style={{ fontSize: 13, fontWeight: 500, color: COLORS.onyx }}>{formatDateLabel(rescheduleDate)}</span>
              <button className="cf-btn" disabled={actionBusy||!maxBookingDate||rescheduleDate>=maxBookingDate} onClick={() => setRescheduleDate(addDays(rescheduleDate, 1))} style={{ background: "none", padding: 4 }} aria-label="Next day">
                <ChevronRight size={16} color={COLORS.onyx} />
              </button>
            </div>

            {!rescheduleReady&&<p role="status">{moveAvailability.key===moveKey&&moveAvailability.status==="error"?"Unable to confirm availability. Retrying…":"Checking available times…"}</p>}
            {(rescheduleReady?generateSlots(openingHour(moveAvailability.court.hours_start),Number(moveAvailability.court.hours_end.slice(0,2))):[]).map((slot) => {
              const disabled = actionBusy||actionUncertain||bookingActionsDisabled||bookingHistoryState!=="ready"||!bookingCanChange(bookings.find(b=>b.id===rescheduleId),clock)||!targetAvailable(slot.hour,clock);
              return (
                <button type="button"
                  key={slot.id}
                  className="cf-btn cf-slot-row"
                  disabled={disabled}
                  style={{width:"100%",...(disabled?{opacity:0.45,cursor:"not-allowed"}:{})}}
                  onClick={() => {
                    if (disabled) return;
                    rescheduleBooking(
                      rescheduleId,
                      `${String(slot.hour).padStart(2, "0")}:00:00`,
                      `${String(slot.hour + 1).padStart(2, "0")}:00:00`,
                      slot.label
                    );
                  }}
                >
                  <span style={{ fontSize: 14 }}>{slot.label}</span>
                  <span style={{ fontSize: 12, color: COLORS.muted }}>{disabled ? "Unavailable" : "Available"}</span>
                </button>
              );
            })}

            <button className="cf-btn" disabled={actionBusy} onClick={() => setRescheduleId(null)} style={{ marginTop: 8, background: "none", fontSize: 13, color: COLORS.muted }}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function adminScheduleMetrics(court,bookings,availability,payments,closures,courtId,date,now=Date.now()){
  const confirmed=bookings.filter(b=>b.bookings?.payment_status!=="test_void");
  const closure=calendarClosure(closures,courtId,date);
  const scheduled=calendarHours(court).filter(h=>court.status==="active"&&!closure?.fullDay&&!closure?.partialHours?.has(h));
  const slots=calendarHours(court,[...confirmed,...availability]).map(h=>{
    const booking=confirmed.find(b=>Number(b.start_time.slice(0,2))===h);
    const held=availability.some(a=>Number(a.start_time.slice(0,2))===h);
    const pending=held&&payments.find(p=>p.status==="awaiting_verification"&&p.court_id===courtId&&p.slot_date===date&&p.hours?.includes(h));
    return {h,booking,pending,status:booking?"Booked":pending?"Pending review":held?"Reserved":!scheduled.includes(h)?"Closed":!slotIsFuture(date,h,now)?"Elapsed":"Available"};
  });
  const occupied=scheduled.filter(h=>confirmed.some(b=>Number(b.start_time.slice(0,2))===h)).length;
  return {slots,bookings:confirmed,utilization:scheduled.length?Math.round(occupied/scheduled.length*100):null};
}
// Validate the full dashboard inputs before using them in metrics or calendars.
function validateAdminAvailability(rows){
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row.start_time!=="string"||!/^(0[0-9]|1[0-9]|2[0-2]):00(?::00)?$/.test(row.start_time)||typeof row.is_mine!=="boolean")||new Set(rows.map(row=>row.start_time.slice(0,2))).size!==rows.length)throw Error("Invalid availability response");
  return rows;
}
function validateWalkInSnapshot(courtId,date,ct,slots,closures,settings){
  const court=ct.data,months=settings.data?.advance_booking_months;
  if(ct.error||slots.error||settings.error||!court||court.booking_enabled!==true||!validMaintenanceMode(court.status)||!validCourtHours(court.hours_start?.slice(0,5),court.hours_end?.slice(0,5))||!validConfiguredRate(court.hourly_rate)||!Number.isInteger(months)||months<1||months>12)throw Error("Availability unavailable");
  return {courtId,date,court,availability:validateAdminAvailability(slots.data),closures:completeFinancialRows(closures,false),months};
}
function validateAdminCalendar(court,bookingRows,availabilityRows,closureRows){
  if(!court||!validMaintenanceMode(court.status)||!validCourtHours(court.hours_start?.slice(0,5),court.hours_end?.slice(0,5)))throw Error("Invalid court schedule");
  const bookings=completeFinancialRows(bookingRows);
  const closures=completeFinancialRows(closureRows,false);
  const validTime=value=>typeof value==="string"&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
  validateAdminAvailability(availabilityRows);
  if(bookings.some(row=>!validTime(row.start_time)||!validTime(row.end_time)||row.end_time<=row.start_time||!["booked","cancelled","converted"].includes(row.status)||!validWalletAmount(row.price)))throw Error("Invalid booking snapshot");
  return {bookings,availability:availabilityRows,closures};
}
function validateAdminQueue(result){
  const rows=result?.data?.payments;
  if(result?.error||result?.data?.success!==true||!Array.isArray(rows)||rows.length>100||rows.some(row=>!row||typeof row.id!=="string"||!row.id||row.status!=="awaiting_verification"||!validWalletAmount(row.amount)||Number(row.amount)<=0||!Array.isArray(row.hours)||row.hours.length<1||row.hours.length>3||new Set(row.hours).size!==row.hours.length||row.hours.some(h=>!Number.isInteger(h)||h<0||h>22)||typeof row.slot_date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(row.slot_date)||!Number.isFinite(Date.parse(row.slot_date))||new Date(row.slot_date).toISOString().slice(0,10)!==row.slot_date||!row.user_id||!row.court_id||!Number.isFinite(Date.parse(row.submitted_at))||row.booking_id!=null)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error("Invalid payment queue");
  return rows;
}
function validateAdminReviewResult(data,confirm){
  if(data?.success!==true||data.status!==(confirm?"confirmed":"rejected")||(confirm&&(typeof data.bookingId!=="string"||!data.bookingId.trim())))throw Error("Review outcome unconfirmed");
}
function validAdminReceipt(url){
  return typeof url==="string"&&/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/[^\s\\]+$/i.test(url);
}
function OperationsHub({courtId,courtName="Court 1",customers,adminDisplayName,onPayments,onBookings,onWalkIn,onSettings,onReports}) {
  const [snapshot,setSnapshot]=useState(null);
  const [failed,setFailed]=useState(false);
  const [selectedHour,setSelectedHour]=useState(null);
  useEffect(()=>{
    if(!courtId)return;
    let active=true,running=false;
    async function refresh(){
      if(running)return;running=true;
      try{
        const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
        const [court,bookings,availability,payments,closures]=await Promise.all([
          supabaseAdmin.from("courts").select("hours_start,hours_end,status").eq("id",courtId).single(),
          supabaseAdmin.from("booking_slots").select("id,start_time,end_time,price,status,bookings(payment_status,guest_name,users(name))",{count:"exact"}).eq("court_id",courtId).eq("slot_date",date).eq("status","booked"),
          supabaseAdmin.rpc("berry_calendar_availability",{p_court:courtId,p_date:date}),
          supabaseAdmin.functions.invoke("berry-review-manual-payment",{body:{action:"list"}}),
          supabaseAdmin.from("closures").select("*",{count:"exact"}).or(`court_id.eq.${courtId},court_id.is.null`)
        ]);
        if(court.error||availability.error||date!==todayStr())throw Error("Unavailable");
        const validated=validateAdminCalendar(court.data,bookings,availability.data,closures);
        const queue=validateAdminQueue(payments);
        if(active){setSnapshot({date,court:court.data,...validated,payments:queue});setFailed(false);}
      }catch{if(active)setFailed(true);}finally{running=false;}
    }
    refresh();const timer=setInterval(refresh,15000);
    return()=>{active=false;clearInterval(timer);};
  },[courtId]);
  const money=n=>Number(n).toLocaleString("en-PH",{style:"currency",currency:"PHP"});
  const card={background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:18,minWidth:0};
  const action={background:COLORS.pine,color:"#fff",borderRadius:8,padding:"10px 14px",fontWeight:600};
  if(!snapshot||failed)return <section style={card} role="status">{failed?"Live overview unavailable. Data will be retried automatically. Use Bookings or Payments to check records.":"Loading live operations..."}</section>;
  const {date,court,availability,payments,closures}=snapshot;
  const {slots,bookings,utilization}=adminScheduleMetrics(court,snapshot.bookings,availability,payments,closures,courtId,date);
  const colors={"Booked":"#477a63","Pending review":"#e8c68d","Reserved":"#d8b978","Closed":"#a0a8af","Elapsed":"#e5e7eb","Available":"#cce8d5"};
  const selected=slots.find(s=>s.h===selectedHour);
  const name=p=>customers.find(c=>c.id===p.user_id)?.name||"Customer";
  return <div style={{display:"grid",gap:16,marginBottom:24}}>
    <div className="berry-hub-heading"><div><h2 style={{margin:0,fontSize:26,overflowWrap:"anywhere"}}>{adminDisplayName?`Hi, ${adminDisplayName} — here's your court overview`:"Operations overview"}</h2><p style={{color:COLORS.muted,margin:"6px 0"}}>{formatDateLabel(date)} · {courtName} · Refreshes every 15 seconds</p></div><button className="cf-btn" style={action} onClick={onWalkIn}>+ Walk-in booking</button></div>
    <div className="berry-hub-metrics">{[["Reserved court value",money(bookings.reduce((s,b)=>s+Number(b.price),0)),"Rental value, not cash received",onReports,CreditCard],["Hours reserved",bookings.length,"View today's reservations",onBookings,Calendar],["Court utilization",utilization===null?"—":utilization+"%","Booked / open operating hours",onBookings,Clock],["Payments to review",payments.length+(payments.length===100?"+":""),"Open verification queue",onPayments,ListChecks]].map(([label,value,description,go,Icon],i)=><button key={label} type="button" className="cf-btn berry-overview-card" onClick={()=>go(date)} style={{...card,background:i===3&&payments.length>0?"#f5e7ce":"#fff",textAlign:"left",color:COLORS.onyx,display:"grid",gap:10,cursor:"pointer"}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}><span style={{background:COLORS.pineLight,color:COLORS.pine,borderRadius:10,padding:10,display:"inline-flex"}}><Icon size={20}/></span><ChevronRight size={17} color={COLORS.muted}/></div><span style={{color:COLORS.muted,fontSize:13}}>{label}</span><strong style={{fontSize:28}}>{value}</strong><span style={{fontSize:12,color:COLORS.muted}}>{description}</span></button>)}</div>
    {payments.length>0&&<div className="berry-hub-heading" style={{...card,background:"#f5e7ce"}}><div><strong>{payments.length}{payments.length===100?"+":""} payments need verification</strong><p style={{margin:"5px 0",fontSize:13}}>{money(payments.reduce((s,p)=>s+Number(p.amount),0))} in displayed queue</p></div><button className="cf-btn" style={action} onClick={onPayments}>Review payments</button></div>}
    <section style={card}><div className="berry-hub-heading"><h3 style={{margin:0}}>Live court schedule</h3><button className="cf-btn" style={action} onClick={onBookings}>View bookings</button></div><div className="berry-hub-slots">{slots.map(s=><button key={s.h} type="button" aria-pressed={selectedHour===s.h} className="cf-btn" style={{background:colors[s.status],color:s.status==="Booked"?"#fff":"#243d32",padding:"14px 6px",borderRadius:6,outline:selectedHour===s.h?"2px solid #24483d":"none"}} onClick={()=>setSelectedHour(s.h)}>{formatHourLabel(s.h)}<br/><small>{s.status}</small></button>)}</div><div style={{display:"flex",flexWrap:"wrap",gap:12,fontSize:11}}>{Object.entries(colors).map(([label,color])=><span key={label}><span style={{display:"inline-block",width:10,height:10,background:color,marginRight:4}}/>{label}</span>)}</div>{selected&&<p role="status" style={{marginBottom:0}}>{formatHourLabel(selected.h)} – {formatHourLabel(selected.h+1)} · {selected.status}{selected.booking?" · "+(selected.booking.bookings?.guest_name||selected.booking.bookings?.users?.name||"Customer"):""}{selected.pending?" · "+name(selected.pending):""}</p>}</section>
    <div className="berry-hub-columns"><section style={card}><h3 style={{marginTop:0}}>Payment verification queue</h3>{payments.length===0?<p className="berry-help">No payments awaiting verification.</p>:payments.slice(0,5).map(p=><div key={p.id} className="berry-hub-heading" style={{padding:"12px 0",borderBottom:"1px solid "+COLORS.border}}><div><strong>{name(p)}</strong><div style={{fontSize:12,color:COLORS.muted}}>{p.payment_details?.label||"Manual payment"} · {p.slot_date}</div></div><strong>{money(p.amount)}</strong></div>)}<button className="cf-btn" style={{...action,marginTop:12}} onClick={onPayments}>Open payment queue</button></section><section style={card}><h3 style={{marginTop:0}}>Upcoming today</h3>{bookings.filter(b=>new Date(date+"T"+b.start_time+"+08:00")>new Date()).sort((a,b)=>a.start_time.localeCompare(b.start_time)).slice(0,5).map(b=><p key={b.id}>{formatHourLabel(Number(b.start_time.slice(0,2)))} · {b.bookings?.guest_name||b.bookings?.users?.name||"Customer"}</p>)}{!bookings.some(b=>new Date(date+"T"+b.start_time+"+08:00")>new Date())&&<p className="berry-help">No upcoming bookings today.</p>}</section></div>
    <section style={card}><h3 style={{marginTop:0}}>Quick actions</h3><div style={{display:"flex",flexWrap:"wrap",gap:10}}>{[["View reservations",onBookings],["Review payments",onPayments],["Manage court hours and closures",onSettings]].map(([label,fn])=><button key={label} className="cf-btn" style={{...action,background:COLORS.pineLight,color:COLORS.pine}} onClick={fn}>{label}</button>)}</div></section>
  </div>;
}

function validateCustomerRestrictionState(state,userId){
 if(!state||state.user_id!==userId||typeof state.banned!=="boolean"||typeof state.balance_frozen!=="boolean"||(state.suspended_until!==null&&(typeof state.suspended_until!=="string"||!Number.isFinite(Date.parse(state.suspended_until)))))throw Error("Invalid account state");
 financialCents(state.balance);
 return state;
}
function validateCustomerHistory(rows,userId){
 if(!Array.isArray(rows)||rows.some(h=>!h||!h.id||h.user_id!==userId||!h.admin_id||!["suspend","ban","reinstate","freeze","unfreeze","credit","deduct"].includes(h.action)||typeof h.reason!=="string"||!Number.isFinite(Date.parse(h.created_at)))||new Set(rows.map(h=>h.id)).size!==rows.length)throw Error("History unavailable");
 rows.forEach(h=>{validateCustomerRestrictionState(h.before_state,userId);validateCustomerRestrictionState(h.after_state,userId);});
 return rows;
}
function validateCustomerActionResult(data,args){
 validateCustomerRestrictionState(data,args.p_user);
 if((args.p_action==="suspend"&&(data.banned||Date.parse(data.suspended_until)!==Date.parse(args.p_until)))||(args.p_action==="ban"&&(!data.banned||data.suspended_until!==null))||(args.p_action==="reinstate"&&(data.banned||data.suspended_until!==null))||(args.p_action==="freeze"&&!data.balance_frozen)||(args.p_action==="unfreeze"&&data.balance_frozen))throw Error("Result uncertain");
}
function mergeCustomerDirectory(users,notes,bookings){
 const records=completeFinancialRows(users,false),orders=completeFinancialRows(bookings,false);
 if(notes.error||!Array.isArray(notes.data)||notes.data.some(n=>!n||!n.user_id||(n.notes!==null&&typeof n.notes!=="string"))||new Set(notes.data.map(n=>n.user_id)).size!==notes.data.length)throw Error("Notes incomplete");
 const byUser=new Map(notes.data.map(n=>[n.user_id,n.notes]));
 if(records.some(u=>!byUser.has(u.id))||byUser.size!==records.length)throw Error("Notes incomplete");
 orders.forEach(o=>{if(!o.user_id)throw Error("Invalid booking");financialCents(o.total_amount);});
 return records.map(u=>{
   financialCents(u.balance);
   const owned=orders.filter(o=>o.user_id===u.id);
   const total=owned.reduce((sum,o)=>sum+financialCents(o.total_amount),0);
   if(!Number.isSafeInteger(total))throw Error("Invalid booking total");
   return {...u,notes:byUser.get(u.id),orderCount:owned.length,totalSpent:total/100};
 });
}
function customerActionArgs(customer,action,reason,until,amount,now=Date.now()){
 if(!customer||typeof customer.id!=="string"||!customer.id)throw Error("Customer unavailable.");
 financialCents(customer.balance);
 const clean=reason.trim();
 if(!clean||clean.length>2000)throw Error("Enter a reason of up to 2,000 characters.");
 if(!["suspend","ban","reinstate","freeze","unfreeze","credit","deduct"].includes(action))throw Error("Invalid action.");
 let expiry=null,value=null;
 if(action==="suspend"){
   const time=Date.parse(until+":00+08:00");
   if(!Number.isFinite(time)||time<=now)throw Error("Choose a future suspension expiry in Philippine time.");
   expiry=new Date(time).toISOString();
 }
 if(["credit","deduct"].includes(action)){
   if(!/^\d+(\.\d{1,2})?$/.test(amount.trim())||!Number.isFinite(Number(amount))||Number(amount)<=0)throw Error("Enter a positive amount with up to two decimal places.");
   const cents=financialCents(amount),balanceCents=financialCents(customer.balance);
   if(cents<=0)throw Error("Enter a positive amount with up to two decimal places.");
   if(action==="deduct"&&cents>balanceCents)throw Error("Insufficient recorded balance.");
   if(action==="credit"&&!Number.isSafeInteger(balanceCents+cents))throw Error("Invalid balance adjustment.");
   value=cents/100;
 }
 return {p_user:customer.id,p_action:action,p_reason:clean,p_until:expiry,p_amount:value};
}
function CustomerRestrictions({customer,onChanged,actionLock,busy,setBusy,uncertain,setUncertain}){
 const [history,setHistory]=useState(null),[action,setAction]=useState("suspend"),[reason,setReason]=useState(""),[until,setUntil]=useState(""),[amount,setAmount]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [historyState,setHistoryState]=useState("loading"),historyRequest=useRef(0);
 async function refresh(){
   const request=++historyRequest.current;
   try{const {data,error}=await supabaseAdmin.rpc("berry_admin_customer_history",{p_user:customer.id});if(request!==historyRequest.current)return false;if(error)throw Error("History unavailable");setHistory(validateCustomerHistory(data,customer.id));setHistoryState("ready");return true;}
   catch{if(request===historyRequest.current)setHistoryState("error");return false;}
 }
 useEffect(()=>{refresh();return()=>{++historyRequest.current;};},[customer.id]);
 const state=history?.[0]?.after_state||{};
 const labels={suspend:"Temporary suspension",ban:"Permanent ban",reinstate:"Reinstate",freeze:"Freeze balance",unfreeze:"Unfreeze balance",credit:"Credit balance",deduct:"Deduct balance"};
 async function submit(e){
   e.preventDefault();if(actionLock.current||busy||uncertain||historyState!=="ready")return;
   setError("");setNotice("");
   let args;
   try{args=customerActionArgs(customer,action,reason,until,amount);}catch(e){setError(e.message);return;}
   if(!confirm(labels[action]+(args.p_amount!==null?" · ₱"+args.p_amount.toFixed(2):"")+" for "+(customer.name||customer.email)+"?"))return;
   actionLock.current=true;setBusy(true);
   try{
     const {data,error}=await supabaseAdmin.rpc("berry_admin_customer_action",args);
     if(error)throw Error("Result uncertain");
     validateCustomerActionResult(data,args);
     setReason("");setAmount("");setNotice("Change recorded.");
     setHistoryState("loading");
     const results=await Promise.allSettled([refresh(),onChanged()]);
     if(results.some(r=>r.status!=="fulfilled"||r.value!==true)){setUncertain(true);setNotice("Change recorded. Reload and verify the current account state before another adjustment.");}
   }catch{setUncertain(true);setError("Change could not be confirmed. Reload and review the audit history and balance before another adjustment.");}
   finally{actionLock.current=false;setBusy(false);}
 }
 const suspended=!!state.suspended_until&&new Date(state.suspended_until)>new Date();
 const restricted=state.banned||suspended;
 const field={display:"grid",gap:7,fontSize:13,fontWeight:600};
 const tile={padding:16,border:"1px solid "+COLORS.border,borderRadius:12,background:"#fff"};
 const money=n=>Number(n||0).toLocaleString("en-PH",{style:"currency",currency:"PHP"});
 return <section style={{borderTop:"1px solid "+COLORS.border,marginTop:28,paddingTop:24,display:"grid",gap:20}}>
 <div><h3 style={{fontSize:20,margin:"0 0 5px"}}>Account controls</h3><p style={{fontSize:13,color:COLORS.muted,margin:0}}>Manage booking privileges and account credit. Existing paid reservations are retained.</p></div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
 <div style={tile}><small style={{color:COLORS.muted}}>Booking access</small><div style={{fontWeight:700,fontSize:16,marginTop:8,color:restricted?"#a33b32":COLORS.pine}}>{historyState!=="ready"?"Unavailable":state.banned?"Permanently banned":suspended?"Suspended":"Active"}</div>{suspended&&<small>Until {new Date(state.suspended_until).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</small>}</div>
 <div style={tile}><small style={{color:COLORS.muted}}>Account balance</small><div style={{fontWeight:700,fontSize:22,marginTop:5}}>{money(customer.balance)}</div><small style={{color:state.balance_frozen?"#a33b32":COLORS.pine}}>{historyState!=="ready"?"Unavailable":state.balance_frozen?"Frozen":"Available"}</small></div></div>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,320px),1fr))",gap:16,alignItems:"start"}}>
 <form onSubmit={submit} style={{...tile,background:"#f7faf9",display:"grid",gap:14}}><div><h4 style={{margin:"0 0 4px",fontSize:16}}>Manage account</h4><small style={{color:COLORS.muted}}>All changes require a reason and are recorded.</small></div>
 <label style={field}>Action<select className="cf-input" value={action} disabled={busy} onChange={e=>setAction(e.target.value)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {action==="suspend"&&<label style={field}>Suspension ends (Philippine time)<input className="cf-input" type="datetime-local" required value={until} onChange={e=>setUntil(e.target.value)}/></label>}
 {["credit","deduct"].includes(action)&&<label style={field}>Amount (PHP)<input className="cf-input" type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
 <label style={field}>Reason <textarea className="cf-input" style={{minHeight:88,padding:12,resize:"vertical"}} placeholder="Explain why this action is necessary…" required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <div style={{display:"flex",justifyContent:"flex-end"}}><button className="cf-btn" style={{background:["ban","deduct","suspend","freeze"].includes(action)?"#a33b32":COLORS.pine,color:"#fff",padding:"11px 18px",borderRadius:8,fontWeight:600,opacity:busy||uncertain||historyState!=="ready"||!reason.trim()?0.5:1}} disabled={busy||uncertain||historyState!=="ready"||!reason.trim()} type="submit">{busy?"Saving…":labels[action]}</button></div>{error&&<p role="alert" style={{color:"#a33b32",margin:0,fontSize:13}}>{error}</p>}{notice&&<p role="status">{notice}</p>}{uncertain&&<p role="alert">Reload the page to review the recorded change before continuing.</p>}</form>
 <div style={tile}><h4 style={{margin:"0 0 5px",fontSize:16}}>Activity history</h4><p style={{fontSize:12,color:COLORS.muted,margin:"0 0 16px"}}>Administrative changes to this account</p>{historyState!=="ready"&&<p role="status">{historyState==="error"?"History unavailable. Retry loading it.":"Loading history…"}</p>}{historyState==="error"&&<button className="cf-btn" disabled={busy} onClick={refresh}>Refresh history</button>}{historyState==="ready"&&history?.length===0&&<div style={{textAlign:"center",padding:"32px 12px",background:"#f7faf9",borderRadius:8}}><strong style={{fontSize:14}}>No account changes yet</strong><p style={{fontSize:12,color:COLORS.muted,margin:"6px 0 0"}}>Future actions will appear here.</p></div>}<div style={{maxHeight:420,overflowY:"auto"}}>{historyState==="ready"&&history?.map(h=><div key={h.id} style={{borderTop:"1px solid "+COLORS.border,padding:"14px 0",overflowWrap:"anywhere"}}><strong style={{fontSize:14}}>{labels[h.action]||h.action}</strong><div style={{fontSize:12,color:COLORS.muted,margin:"4px 0 8px"}}>{new Date(h.created_at).toLocaleString("en-PH",{timeZone:"Asia/Manila"})}</div><div style={{fontSize:13}}>{h.reason}</div>{["credit","deduct"].includes(h.action)&&<div style={{fontSize:13,fontWeight:600,marginTop:6}}>{money(h.before_state.balance)} → {money(h.after_state.balance)}</div>}<small style={{color:COLORS.muted,fontSize:10}}>Admin: {h.admin_id}</small></div>)}</div></div></div></section>;
}

function customerNoteArgs(customers,id,notes,previous){
  if(typeof id!=="string"||!id||typeof notes!=="string"||typeof previous!=="string"||notes.length>10000||previous.length>10000)throw Error("Invalid note");
  const customer=customers.find(c=>c.id===id);
  if(!customer||(customer.notes||"")!==previous)throw Error("Note changed");
  if(notes===previous)return null;
  return {p_user:id,p_notes:notes,p_previous:previous};
}
function CustomerDirectory({customers,search,setSearch,saveNote,savingNoteId,onChanged,loadState,actionLock,actionBusy,setActionBusy,actionUncertain,setActionUncertain}){
  const [selected,setSelected]=useState(null);
  const [note,setNote]=useState("");
  const [noteBaseline,setNoteBaseline]=useState("");
  const [sort,setSort]=useState("recent");
  const [page,setPage]=useState(0);
  const money=n=>Number(n||0).toLocaleString("en-PH",{style:"currency",currency:"PHP"});
  const customer=customers.find(c=>c.id===selected);
  const filtered=customers.filter(c=>[c.name,c.email,c.phone].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase()))).sort((a,b)=>sort==="name"?String(a.name||"").localeCompare(String(b.name||"")):sort==="bookings"?b.orderCount-a.orderCount:String(b.created_at).localeCompare(String(a.created_at)));
  const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/15)-1));
  const panel={background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:20,minWidth:0};
  const primary={background:COLORS.pine,color:"#fff",padding:"10px 16px",borderRadius:8,fontWeight:600};
  function choose(c){if(actionLock.current||savingNoteId)return;if(customer&&note!==noteBaseline&&!confirm("Discard unsaved note changes?"))return;setSelected(c.id);setNote(c.notes||"");setNoteBaseline(c.notes||"");}
  async function submitNote(){
    if(!customer||actionLock.current||savingNoteId)return;
    const draft=note;
    if(await saveNote(customer.id,draft,noteBaseline))setNoteBaseline(draft);
  }
  return <div style={{display:"grid",gap:20}}>
    <div><h2 style={{fontSize:26,margin:"0 0 6px"}}>Customer management</h2><p style={{margin:0,color:COLORS.muted}}>Customer directory, account balances and internal notes.</p></div>
    {actionUncertain&&<p role="alert">A customer change requires verification. Reload and review the account before making further adjustments.</p>}
    {loadState!=="ready"?<section style={panel}><p role="status">{loadState==="error"?"Customer records unavailable. Refresh to retry.":"Loading customer records…"}</p><button className="cf-btn" disabled={actionBusy||!!savingNoteId} onClick={onChanged}>Refresh records</button></section>:<><div className="berry-hub-metrics">{[["Customer records",customers.length],["Customers with bookings",customers.filter(c=>c.orderCount>0).length],["Recorded account balances",money(customers.reduce((s,c)=>s+Number(c.balance||0),0))]].map(([label,value])=><div key={label} style={panel}><div style={{fontSize:12,color:COLORS.muted}}>{label}</div><strong style={{display:"block",fontSize:24,marginTop:8}}>{value}</strong></div>)}</div>
    <section style={panel}><div className="berry-hub-heading" style={{marginBottom:18}}><div><h3 style={{margin:"0 0 4px"}}>Customer directory</h3><small style={{color:COLORS.muted}}>{filtered.length} matching records</small></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><input aria-label="Search customers" className="cf-input" placeholder="Search name, email or phone" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/><select aria-label="Sort customers" className="cf-input" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="recent">Newest first</option><option value="name">Name A–Z</option><option value="bookings">Most bookings</option></select></div></div>
    {filtered.length===0?<div style={{padding:"40px 12px",textAlign:"center",color:COLORS.muted}}>No matching customer records.</div>:<div style={{overflowX:"auto"}}><table className="berry-directory-table"><thead><tr>{["Customer","Phone","Joined","Booking records","Account balance",""].map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{filtered.slice(currentPage*15,currentPage*15+15).map(c=><tr key={c.id}><td><div style={{display:"flex",alignItems:"center",gap:12}}><Avatar name={c.name} avatarUrl={c.avatar_url} size={36}/><div><strong>{c.name||"Unnamed customer"}</strong><div style={{fontSize:12,color:COLORS.muted}}>{c.email||"—"}</div></div></div></td><td>{c.phone||"—"}</td><td>{formatJoinDate(c.created_at)}</td><td>{c.orderCount}</td><td style={{fontVariantNumeric:"tabular-nums"}}>{money(c.balance)}</td><td><button className="cf-btn" style={{...primary,background:COLORS.pineLight,color:COLORS.pine}} onClick={()=>choose(c)}>View profile</button></td></tr>)}</tbody></table></div>}
    <div className="berry-hub-heading" style={{marginTop:16,fontSize:12,color:COLORS.muted}}><span>{filtered.length?currentPage*15+1:0}–{Math.min((currentPage+1)*15,filtered.length)} of {filtered.length}</span><div style={{display:"flex",gap:12}}><button className="cf-btn" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous</button><button className="cf-btn" disabled={(currentPage+1)*15>=filtered.length} onClick={()=>setPage(currentPage+1)}>Next</button></div></div></section>
    {customer&&<StudioModal title="Customer profile" busy={!!savingNoteId||actionBusy} onClose={()=>{if(actionLock.current||savingNoteId)return;if(note===noteBaseline||confirm("Discard unsaved note changes?"))setSelected(null);}}><div style={{display:"flex",alignItems:"center",gap:16,paddingBottom:20}}><Avatar name={customer.name} avatarUrl={customer.avatar_url} size={60}/><div style={{minWidth:0}}><h3 style={{margin:"0 0 4px",fontSize:21}}>{customer.name||"Customer profile"}</h3><div style={{color:COLORS.muted,overflowWrap:"anywhere",fontSize:13}}>{customer.email}</div><small style={{color:COLORS.muted}}>Member since {formatJoinDate(customer.created_at)} · {customer.phone||"No phone recorded"}</small></div></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10,marginBottom:24}}>{[["Booking records",customer.orderCount,"Recorded reservations"],["Paddle rentals","—","Tracking not yet enabled"],["Account balance",money(customer.balance),"Recorded credit"]].map(([label,value,description])=><div key={label} style={{background:"#f5f7f8",border:"1px solid "+COLORS.border,borderRadius:10,padding:14}}><small style={{color:COLORS.muted}}>{label}</small><strong style={{display:"block",fontSize:22,margin:"8px 0"}}>{value}</strong><small style={{color:COLORS.muted}}>{description}</small></div>)}</div><section style={{border:"1px solid "+COLORS.border,borderRadius:12,padding:18}}><h3 style={{margin:"0 0 6px",fontSize:16}}>Internal customer notes</h3><p style={{fontSize:12,color:COLORS.muted,marginBottom:12}}>Visible to staff only.</p><textarea aria-label="Internal customer notes" className="cf-input" style={{display:"block",width:"100%",minHeight:100,padding:12,resize:"vertical"}} value={note} disabled={!!savingNoteId||actionBusy} onChange={e=>setNote(e.target.value)}/><div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button className="cf-btn" style={primary} disabled={!!savingNoteId||actionBusy||note===noteBaseline} onClick={submitNote}>{savingNoteId?"Saving…":"Save note"}</button></div></section><CustomerRestrictions key={customer.id} customer={customer} onChanged={onChanged} actionLock={actionLock} busy={actionBusy||!!savingNoteId} setBusy={setActionBusy} uncertain={actionUncertain} setUncertain={setActionUncertain}/></StudioModal>}</>}
  </div>;
}

function completeFinancialRows(result,needsBooking=true){
  if(result.error||!Array.isArray(result.data)||!Number.isSafeInteger(result.count)||result.count!==result.data.length||new Set(result.data.map(r=>r.id)).size!==result.data.length||result.data.some(r=>!r.id||(needsBooking&&!r.bookings?.payment_status)))throw Error("Incomplete records");
  return result.data;
}
function financialCents(value){
  if(value===null||value===undefined||String(value).trim()==="")throw Error("Missing amount");
  const n=Number(value),cents=Math.round(n*100);
  if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(cents)||Math.abs(n*100-cents)>0.000001)throw Error("Invalid amount");
  return cents;
}
function prepareRevenueReport(slots,payments){
  const reserved=completeFinancialRows(slots).filter(s=>s.bookings.payment_status!=="test_void");
  const verified=completeFinancialRows(payments).filter(p=>p.bookings.payment_status!=="test_void");
  if(reserved.some(s=>s.status!=="booked"||s.bookings.payment_status!=="paid"))throw Error("Unverified reserved value");
  reserved.forEach(s=>financialCents(s.price));
  verified.forEach(p=>{if(p.status!=="confirmed"||!p.booking_id||!Number.isFinite(Date.parse(p.reviewed_at))||financialCents(p.amount)!==financialCents(p.rental_amount)+financialCents(p.processing_fee))throw Error("Invalid payment record");});
  return {slots:reserved,payments:verified};
}
function RevenueReports({courtId}) {
  const [date,setDate]=useState(()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()));
  const [period,setPeriod]=useState(1);
  const from=addDays(date,1-period);
  const [refresh,setRefresh]=useState(0);
  const [snapshot,setSnapshot]=useState(null);
  const reportKey=JSON.stringify([courtId,date,period,refresh]);
  const report=snapshot?.key===reportKey?snapshot.report:null;
  const error=snapshot?.key===reportKey&&snapshot.error;
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const [slots,payments]=await Promise.all([
          supabaseAdmin.from("booking_slots").select("id,slot_date,price,status,bookings(payment_status,payment_method)",{count:"exact"}).eq("court_id",courtId).gte("slot_date",from).lte("slot_date",date).eq("status","booked").limit(1000),
          supabaseAdmin.from("berry_manual_payments").select("id,reviewed_at,amount,rental_amount,processing_fee,status,booking_id,bookings(payment_status)",{count:"exact"}).eq("court_id",courtId).gte("reviewed_at",from+"T00:00:00+08:00").lt("reviewed_at",addDays(date,1)+"T00:00:00+08:00").eq("status","confirmed").limit(1000)
        ]);
        const report=prepareRevenueReport(slots,payments);
        if(active)setSnapshot({key:reportKey,report});
      }catch{if(active)setSnapshot({key:reportKey,error:true});}
    }
    if(courtId)load();return()=>{active=false;};
  },[courtId,date,period,refresh]);
  const money=n=>Number(n).toLocaleString("en-PH",{style:"currency",currency:"PHP"});
  const sum=(rows,key)=>rows.reduce((s,r)=>s+financialCents(r[key]),0)/100;
  const panel={background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:18};
  const methods=[["cash","Cash walk-ins"],["manual","Manual payment"],["balance","Account balance"],["gcash","GCash gateway"],["qrph","QR Ph gateway"]];
  return <div style={{display:"grid",gap:18}}>
    <div className="berry-hub-heading"><div><h2 style={{fontSize:26,margin:"0 0 6px"}}>Revenue &amp; reports</h2><p style={{margin:0,color:COLORS.muted}}>Operating summary · Philippine time</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><select aria-label="Report period" className="cf-input" style={{width:150}} value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={1}>Daily</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select><input aria-label="Report end date" type="date" className="cf-input" style={{width:155}} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/><button className="cf-btn" onClick={()=>setRefresh(v=>v+1)}>Refresh</button></div></div>
    {error?<p role="alert" style={panel}>Report could not be verified. Refresh to retry.</p>:!report?<p role="status">Loading report…</p>:<>
      <section style={panel}><h3 style={{margin:"0 0 6px"}}>Verified manual payment activity</h3><p style={{fontSize:13,color:COLORS.muted,marginBottom:18}}>Amounts by verification date · not a complete cash ledger</p>{(()=>{const days=Array.from({length:period},(_,i)=>{const d=addDays(from,i);return {d,value:sum(report.payments.filter(p=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(p.reviewed_at))===d),"amount")};});const max=Math.max(1,...days.map(d=>d.value));return <div style={{overflowX:"auto"}}><div style={{display:"flex",alignItems:"end",gap:12,minWidth:Math.max(280,days.length*78),padding:"8px 4px"}}>{days.map(d=><div key={d.d} style={{flex:1,minWidth:64,textAlign:"center"}}><div style={{height:160,display:"flex",flexDirection:"column",justifyContent:"end",gap:6}}><small style={{fontSize:11,fontWeight:600}}>{money(d.value)}</small><div title={d.d+" · "+money(d.value)} style={{height:Math.max(2,d.value/max*125),background:COLORS.pine,borderRadius:"5px 5px 0 0"}}/></div><small style={{display:"block",borderTop:"1px solid "+COLORS.border,paddingTop:8,color:COLORS.muted}}>{d.d.slice(5)}</small></div>)}</div></div>;})()}</section>
      <section style={panel}><h3 style={{marginTop:0}}>Court usage · {formatDateLabel(from)} – {formatDateLabel(date)}</h3><div className="berry-hub-metrics">{[["Reserved court value",money(sum(report.slots,"price"))],["Hours reserved",report.slots.length],["Cash walk-in rental value",money(sum(report.slots.filter(s=>s.bookings.payment_method==="cash"),"price"))]].map(([label,value])=><div key={label} style={panel}><small style={{color:COLORS.muted}}>{label}</small><strong style={{display:"block",fontSize:24,marginTop:8}}>{value}</strong></div>)}</div><p className="berry-help">Based on active booked slots for the selected playing dates, not the date money was received.</p>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}><thead><tr style={{textAlign:"left"}}><th>Payment method</th><th>Hours</th><th style={{textAlign:"right"}}>Rental value</th></tr></thead><tbody>{[...methods,["other","Unclassified method"]].map(([key,label])=>{const rows=report.slots.filter(s=>key==="other"?!methods.some(m=>m[0]===s.bookings.payment_method):s.bookings.payment_method===key);return <tr key={key} style={{borderTop:"1px solid "+COLORS.border}}><td style={{padding:"12px 0"}}>{label}</td><td>{rows.length}</td><td style={{textAlign:"right"}}>{money(sum(rows,"price"))}</td></tr>;})}</tbody></table></section>
      <section style={panel}><h3 style={{marginTop:0}}>Manual payments verified in this period</h3><div className="berry-hub-metrics">{[["Verified payments",report.payments.length],["Rental component",money(sum(report.payments,"rental_amount"))],["Processing fees",money(sum(report.payments,"processing_fee"))],["Verified total",money(sum(report.payments,"amount"))]].map(([label,value])=><div key={label} style={panel}><small style={{color:COLORS.muted}}>{label}</small><strong style={{display:"block",fontSize:24,marginTop:8}}>{value}</strong></div>)}</div><p className="berry-help">Grouped by administrator verification date. Excludes simulated void transactions. Do not add these totals to court usage figures; the same booking may appear in both sections. This is not a bank reconciliation or complete cash ledger.</p></section>
    </>}
  </div>;
}

function AdminEvents({courtId}) {
  const initial=()=>({title:"",description:"",event_type:"open_play",event_date:addDays(todayStr(),1),start_time:"08:00",end_time:"10:00",capacity:10,reserve_court:true,registration_mode:"free",fee:"",visibility:"public",registration_access:"public",registration_deadline:"",award_vip:false,vip_points:1,poster_path:null});
  const [form,setForm]=useState(initial),[editingId,setEditingId]=useState(null),[view,setView]=useState("upcoming"),[events,setEvents]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  const [formOpen,setFormOpen]=useState(false),[poster,setPoster]=useState(null),[posterPreview,setPosterPreview]=useState("");
  const [manageEvent,setManageEvent]=useState(null),[participants,setParticipants]=useState([]),[customers,setCustomers]=useState([]),[refunds,setRefunds]=useState([]),[manageLoading,setManageLoading]=useState(false);
  const [capacityDraft,setCapacityDraft]=useState("10"),[rescheduleDate,setRescheduleDate]=useState(""),[rescheduleStart,setRescheduleStart]=useState(""),[rescheduleEnd,setRescheduleEnd]=useState(""),[cancelReason,setCancelReason]=useState("");
  const [participantForm,setParticipantForm]=useState({kind:"customer",user_id:"",guest_name:"",guest_contact:"",fee_mode:"standard",adjusted_amount:"",reason:"",payment_state:"unpaid"});
  const [refundProofs,setRefundProofs]=useState({});
  const lock=useRef(false),uploadedPoster=useRef(null),request=useRef(0);
  useEffect(()=>{if(!poster){setPosterPreview("");return;}const url=URL.createObjectURL(poster);setPosterPreview(url);return()=>URL.revokeObjectURL(url);},[poster]);

  function resetForm(){setForm(initial());setEditingId(null);setPoster(null);uploadedPoster.current=null;setPosterPreview("");}
  function closeForm(){if(lock.current)return;if(!window.confirm("Discard unsaved event details?"))return;resetForm();setError("");setFormOpen(false);}
  function choosePoster(e){const file=e.target.files?.[0];if(!file)return;if(!["image/jpeg","image/png"].includes(file.type)||file.size>5242880){setError("Choose a JPG or PNG image up to 5 MB.");e.target.value="";return;}setError("");uploadedPoster.current=null;setPoster(file);}
  function clearPoster(){setPoster(null);uploadedPoster.current=null;setForm(f=>({...f,poster_path:null}));}
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));

  async function load(){
    const version=++request.current;setLoading(true);setError("");setNotice("");
    try{
      const {data,error}=await supabaseAdmin.from("berry_events").select("*").eq("court_id",courtId).order("event_date").order("start_time");
      if(error||!Array.isArray(data))throw Error("Load failed");
      if(version!==request.current)return false;
      setEvents(data);setLoading(false);return true;
    }catch{if(version===request.current){setEvents([]);setLoading(false);setError("Events could not be loaded. Refresh before making changes.");}return false;}
  }
  useEffect(()=>{if(courtId)load();return()=>{++request.current;};},[courtId]);

  function editDraft(row){
    if(lock.current||row.status!=="draft")return;
    setEditingId(row.id);setPoster(null);uploadedPoster.current=row.poster_path||null;
    setForm({
      title:row.title||"",description:row.description||"",event_type:row.event_type||"other",event_date:row.event_date,
      start_time:String(row.start_time).slice(0,5),end_time:String(row.end_time).slice(0,5),capacity:row.capacity??10,
      reserve_court:!!row.reserve_court,registration_mode:row.registration_mode==="paid"?"paid":"free",fee:row.fee||"",
      visibility:row.visibility||"public",registration_access:row.registration_access||"disabled",
      registration_deadline:row.registration_deadline?new Date(row.registration_deadline).toLocaleString("sv-SE",{timeZone:"Asia/Manila"}).slice(0,16):"",
      award_vip:!!row.award_vip,vip_points:row.vip_points||1,poster_path:row.poster_path||null
    });
    setError("");setFormOpen(true);
  }
  async function save(e){
    e.preventDefault();if(lock.current||!courtId)return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      let path=uploadedPoster.current;
      if(poster&&!path){
        path=crypto.randomUUID()+(poster.type==="image/png"?".png":".jpg");
        const upload=await supabaseAdmin.storage.from("berry-event-posters").upload(path,poster,{contentType:poster.type,upsert:false});
        if(upload.error)throw upload.error;
        uploadedPoster.current=path;
      }
      const capacity=form.registration_access==="disabled"?null:Number(form.capacity);
      if(form.registration_access!=="disabled"&&(!Number.isInteger(capacity)||capacity<1))throw Error("Enter a positive capacity.");
      const deadline=form.registration_deadline?new Date(form.registration_deadline+":00+08:00").toISOString():null;
      const payload={...form,court_id:courtId,capacity,fee:form.registration_mode==="paid"?Number(form.fee):0,vip_points:form.award_vip?Number(form.vip_points):0,registration_deadline:deadline,poster_path:path||null};
      const result=editingId
        ?await supabaseAdmin.rpc("berry_edit_event_draft",{p_id:editingId,p_event:payload})
        :await supabaseAdmin.rpc("berry_save_event_draft",{p_event:payload});
      if(result.error||typeof result.data!=="string")throw result.error||Error("Save unconfirmed");
      resetForm();setFormOpen(false);setView("drafts");await load();setNotice(editingId?"Draft updated.":"Draft saved.");
    }catch(e){setError(eventRpcMessage(e,"Draft save could not be confirmed. Refresh events before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function publish(id){
    if(lock.current||!window.confirm("Publish this event? If court reservation is enabled, the event hours will be blocked from regular bookings."))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const {data,error}=await supabaseAdmin.rpc("berry_publish_event",{p_id:id});
      if(error||data!==id)throw error||Error("Publication unconfirmed");
      setView("upcoming");await load();setNotice("Event published.");
    }catch(e){setError(eventRpcMessage(e,"Publication could not be confirmed. Refresh and review the event before retrying."));}
    finally{lock.current=false;setBusy(false);}
  }
  function inviteEligible(row){return row.visibility!=="hidden"&&(row.visibility==="private"||row.visibility==="unlisted"||row.registration_access==="invitation");}
  function inviteUrl(token){return window.location.origin+"/?event_invite="+encodeURIComponent(token)+"#events";}
  async function copyInvite(row,rotate=false){
    if(lock.current||!inviteEligible(row))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      let token=null;
      if(!rotate){
        const current=await supabaseAdmin.rpc("berry_admin_event_invite",{p_event:row.id});
        if(current.error)throw current.error;token=current.data;
      }
      if(!token){
        const generated=await supabaseAdmin.rpc("berry_rotate_event_invite",{p_event:row.id});
        if(generated.error||typeof generated.data!=="string")throw generated.error||Error("Invite unavailable");
        token=generated.data;
      }
      const url=inviteUrl(token);
      try{await navigator.clipboard.writeText(url);setNotice(rotate?"New invitation link copied. Previous link is invalid.":"Invitation link copied.");}
      catch{setNotice("Invitation link: "+url);}
    }catch(e){setError(eventRpcMessage(e,"Invitation link could not be confirmed."));}
    finally{lock.current=false;setBusy(false);}
  }
  async function revokeInvite(row){
    if(lock.current||!inviteEligible(row)||!window.confirm("Revoke the current invitation link? Anyone using the old link will lose access."))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{const {error}=await supabaseAdmin.rpc("berry_revoke_event_invite",{p_event:row.id});if(error)throw error;setNotice("Invitation link revoked.");}
    catch{setError("Invitation revocation could not be confirmed.");}
    finally{lock.current=false;setBusy(false);}
  }

  async function loadManage(row=manageEvent){
    if(!row)return false;
    setManageLoading(true);setError("");
    try{
      const [p,c,r]=await Promise.all([
        supabaseAdmin.rpc("berry_admin_event_participants",{p_event:row.id}),
        supabaseAdmin.from("users").select("id,name,email").eq("is_admin",false).order("name"),
        supabaseAdmin.rpc("berry_admin_event_refunds")
      ]);
      if(p.error||c.error||r.error||!Array.isArray(p.data)||!Array.isArray(c.data)||!Array.isArray(r.data))throw Error("Management data unavailable");
      setParticipants(p.data);setCustomers(c.data);setRefunds(r.data.filter(x=>x.event_id===row.id));return true;
    }catch{setParticipants([]);setCustomers([]);setRefunds([]);setError("Event management data could not be loaded.");return false;}
    finally{setManageLoading(false);}
  }
  async function openManage(row){
    setManageEvent(row);setCapacityDraft(String(row.capacity??10));setRescheduleDate(row.event_date);setRescheduleStart(String(row.start_time).slice(0,5));setRescheduleEnd(String(row.end_time).slice(0,5));setCancelReason("");setParticipantForm({kind:"customer",user_id:"",guest_name:"",guest_contact:"",fee_mode:"standard",adjusted_amount:"",reason:"",payment_state:"unpaid"});setRefundProofs({});setNotice("");await loadManage(row);
  }
  async function setCapacity(){
    const value=Number(capacityDraft);if(lock.current||!manageEvent||!Number.isInteger(value)||value<1)return;
    lock.current=true;setBusy(true);setError("");try{
      const {data,error}=await supabaseAdmin.rpc("berry_event_set_capacity",{p_event:manageEvent.id,p_capacity:value});
      if(error||data!==value)throw error||Error("Capacity unconfirmed");
      const next={...manageEvent,capacity:value};setManageEvent(next);await Promise.all([load(),loadManage(next)]);setNotice("Capacity updated.");
    }catch(e){setError(eventRpcMessage(e,"Capacity change could not be confirmed."));}finally{lock.current=false;setBusy(false);}
  }
  async function addParticipant(){
    if(lock.current||!manageEvent)return;
    const f=participantForm;
    if(f.kind==="customer"&&!f.user_id){setError("Choose a customer.");return;}
    if(f.kind==="guest"&&(!f.guest_name.trim()||!f.guest_contact.trim())){setError("Enter the guest name and contact.");return;}
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const args={p_event:manageEvent.id,p_user:f.kind==="customer"?f.user_id:null,p_guest_name:f.kind==="guest"?f.guest_name.trim():null,p_guest_contact:f.kind==="guest"?f.guest_contact.trim():null,p_fee_mode:f.fee_mode,p_adjusted_amount:f.fee_mode==="adjusted"?Number(f.adjusted_amount):null,p_reason:["adjusted","waived"].includes(f.fee_mode)?f.reason.trim():null,p_payment_state:f.payment_state};
      const {data,error}=await supabaseAdmin.rpc("berry_event_admin_add_participant",args);
      if(error||typeof data!=="string")throw error||Error("Participant unconfirmed");
      setParticipantForm({kind:"customer",user_id:"",guest_name:"",guest_contact:"",fee_mode:"standard",adjusted_amount:"",reason:"",payment_state:"unpaid"});await loadManage();setNotice("Participant added.");
    }catch(e){setError(eventRpcMessage(e,"Participant could not be added."));}finally{lock.current=false;setBusy(false);}
  }
  async function settleParticipant(registrationId,settlement){
    if(lock.current)return;let reason=null;if(settlement==="complimentary"){reason=window.prompt("Reason for complimentary entry:")?.trim();if(!reason)return;}
    lock.current=true;setBusy(true);setError("");try{
      const {error}=await supabaseAdmin.rpc("berry_event_admin_settle_participant",{p_registration:registrationId,p_settlement:settlement,p_reason:reason});
      if(error)throw error;await loadManage();setNotice(settlement==="paid"?"Participant marked paid.":"Participant marked complimentary.");
    }catch(e){setError(eventRpcMessage(e,"Settlement could not be confirmed."));}finally{lock.current=false;setBusy(false);}
  }
  async function viewReceipt(path){
    if(!path)return;setError("");
    try{const {data,error}=await supabaseAdmin.storage.from("berry-event-payment-receipts").createSignedUrl(path,300);if(error||!data?.signedUrl)throw Error("Receipt unavailable");window.open(data.signedUrl,"_blank","noopener,noreferrer");}
    catch{setError("Receipt could not be opened.");}
  }
  async function verifyPayment(registrationId,approve){
    if(lock.current)return;const reason=approve?null:window.prompt("Reason for rejecting this payment:")?.trim();if(!approve&&!reason)return;
    lock.current=true;setBusy(true);setError("");try{
      const {error}=await supabaseAdmin.rpc("berry_event_verify_payment",{p_registration:registrationId,p_approve:approve,p_reason:reason});
      if(error)throw error;await loadManage();setNotice(approve?"Payment approved.":"Payment rejected.");
    }catch(e){setError(eventRpcMessage(e,"Payment verification could not be confirmed."));}finally{lock.current=false;setBusy(false);}
  }
  async function reschedule(){
    if(lock.current||!manageEvent||!rescheduleDate||!rescheduleStart||!rescheduleEnd)return;
    if(!window.confirm("Reschedule this event? Confirmed participants will be asked to accept or decline the new schedule."))return;
    lock.current=true;setBusy(true);setError("");try{
      const {error}=await supabaseAdmin.rpc("berry_event_reschedule",{p_event:manageEvent.id,p_new_date:rescheduleDate,p_new_start:rescheduleStart,p_new_end:rescheduleEnd});
      if(error)throw error;await load();const refreshed=(await supabaseAdmin.from("berry_events").select("*").eq("id",manageEvent.id).single()).data;if(refreshed)setManageEvent(refreshed);await loadManage(refreshed||manageEvent);setNotice("Event rescheduled. Participant responses are now pending.");
    }catch(e){setError(eventRpcMessage(e,"Reschedule could not be confirmed. Check court conflicts and pending participant responses."));}finally{lock.current=false;setBusy(false);}
  }
  async function cancelFacility(){
    if(lock.current||!manageEvent||!cancelReason.trim()||!window.confirm("Cancel this event for a facility reason? Court hours will be released and applicable refunds will be created."))return;
    lock.current=true;setBusy(true);setError("");try{
      const {error}=await supabaseAdmin.rpc("berry_event_cancel_facility",{p_event:manageEvent.id,p_reason:cancelReason.trim()});
      if(error)throw error;setManageEvent(null);await load();setNotice("Event cancelled. Refund and notification records were created where applicable.");
    }catch(e){setError(eventRpcMessage(e,"Event cancellation could not be confirmed."));}finally{lock.current=false;setBusy(false);}
  }
  async function reconcileRefund(row,wasPaid){
    if(lock.current)return;const reason=window.prompt(wasPaid?"Where was the payment verified?":"Why is no refund due?")?.trim();if(!reason)return;
    lock.current=true;setBusy(true);setError("");try{
      const {data,error}=await supabaseAdmin.rpc("berry_event_reconcile_cancelled_gcash",{p_refund:row.refund_id,p_was_paid:wasPaid,p_reason:reason});
      if(error||!["awaiting_preference","closed_no_refund"].includes(data))throw error||Error("Reconciliation unconfirmed");
      await loadManage();setNotice(wasPaid?"Payment reconciled. Customer refund choice is now open.":"Reconciliation closed with no refund due.");
    }catch(e){setError(eventRpcMessage(e,"GCash reconciliation could not be confirmed."));}finally{lock.current=false;setBusy(false);}
  }
  async function completeRefund(row){
    const f=refundProofs[row.refund_id]||{};if(lock.current||!f.file||!f.reference?.trim())return;
    if(!["image/png","image/jpeg","image/webp"].includes(f.file.type)||!f.file.size||f.file.size>5242880){setError("Choose a PNG, JPEG or WebP refund proof up to 5 MB.");return;}
    lock.current=true;setBusy(true);setError("");
    try{
      const auth=await supabaseAdmin.auth.getUser();const adminId=auth.data?.user?.id;if(auth.error||!adminId)throw Error("Admin session unavailable");
      const ext=f.file.type==="image/png"?"png":f.file.type==="image/webp"?"webp":"jpg";
      const path=adminId+"/"+row.refund_id+"/"+crypto.randomUUID()+"."+ext;
      const up=await supabaseAdmin.storage.from("berry-event-refund-proofs").upload(path,f.file,{contentType:f.file.type,upsert:false});if(up.error)throw up.error;
      const done=await supabaseAdmin.rpc("berry_event_complete_manual_refund",{p_request:row.refund_id,p_reference:f.reference.trim(),p_proof_path:path});if(done.error)throw done.error;
      setRefundProofs(v=>{const n={...v};delete n[row.refund_id];return n;});await loadManage();setNotice("Manual refund marked complete with proof.");
    }catch(e){setError(eventRpcMessage(e,"Refund completion could not be confirmed. Check the refund record before retrying."));}finally{lock.current=false;setBusy(false);}
  }

  const panel={background:COLORS.card,border:"1px solid "+COLORS.border,borderRadius:12,padding:20};
  const primary={background:COLORS.pine,color:"#fff",padding:"11px 16px",borderRadius:8};
  const secondary={background:COLORS.card,color:COLORS.text,border:"1px solid "+COLORS.border,padding:"10px 14px",borderRadius:8};
  const fields={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,220px),1fr))",gap:16};
  const field=(label,key,type="text",extra={})=><label style={{display:"grid",gap:6,fontSize:14}}>{label}<input className="cf-input" type={type} value={form[key]??""} onChange={e=>change(key,e.target.value)} required {...extra}/></label>;
  const visible=events.filter(e=>view==="drafts"?e.status==="draft":view==="upcoming"?e.status==="published"&&e.event_date>=todayStr():e.status==="completed"||e.status==="cancelled"||(e.status==="published"&&e.event_date<todayStr()));

  return <section style={{maxWidth:1040,display:"grid",gap:20}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><div><h2 style={{fontSize:26,margin:"0 0 6px"}}>Events</h2><p style={{margin:0,color:COLORS.muted}}>Plan events, registrations, participant payments and facility changes.</p></div>{!formOpen&&<div style={{display:"flex",gap:8}}><button className="cf-btn" style={secondary} disabled={busy||loading} onClick={load}>Refresh events</button><button className="cf-btn" style={primary} disabled={busy||loading||!courtId} onClick={()=>{resetForm();setError("");setFormOpen(true);}}>+ Create event</button></div>}</header>
    {notice&&!formOpen&&!manageEvent&&<p role="status" style={{...panel,background:COLORS.pineLight}}>{notice}</p>}
    {error&&!formOpen&&!manageEvent&&<p role="alert" style={{color:COLORS.danger,margin:0}}>{error}</p>}

    {formOpen&&<StudioModal title={editingId?"Edit event draft":"Create event"} busy={busy} onClose={closeForm} wide><form onSubmit={save} style={{display:"grid",gap:16}}>{error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}<fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0,display:"grid",gap:16}}>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>Event details</h3><div style={fields}>{field("Event name","title","text",{maxLength:160})}<label style={{display:"grid",gap:6}}>Event type<select className="cf-input" value={form.event_type} onChange={e=>change("event_type",e.target.value)}>{[["open_play","Open play"],["tournament","Tournament"],["coaching_clinic","Coaching clinic"],["community","Community event"],["promotional","Promotional event"],["other","Other"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div><label style={{display:"grid",gap:6,marginTop:16}}>Description<textarea className="cf-input" rows={4} style={{minHeight:110,resize:"vertical"}} value={form.description} onChange={e=>change("description",e.target.value)}/></label></section>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>Visibility and registration access</h3><div style={fields}><label style={{display:"grid",gap:6}}>Event visibility<select className="cf-input" value={form.visibility} onChange={e=>change("visibility",e.target.value)}><option value="public">Public</option><option value="private">Private — visible but locked</option><option value="unlisted">Unlisted — invitation URL only</option><option value="hidden">Hidden — admin only</option></select></label><label style={{display:"grid",gap:6}}>Registration access<select className="cf-input" value={form.registration_access} onChange={e=>change("registration_access",e.target.value)}><option value="public">Public registration</option><option value="invitation">Invitation link</option><option value="admin_only">Admin only</option><option value="disabled">Disabled</option></select></label></div><p style={{fontSize:13,color:COLORS.muted}}>Visibility and registration access are separate controls. Private events remain visible as locked date/time listings.</p></section>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>Event poster <span style={{fontWeight:400,fontSize:13,color:COLORS.muted}}>(optional)</span></h3>{posterPreview?<div style={{display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}><img src={posterPreview} alt="Selected event poster" style={{maxWidth:"100%",width:180,maxHeight:220,objectFit:"contain",borderRadius:8}}/><div><p style={{overflowWrap:"anywhere"}}>{poster?.name}</p><button type="button" className="cf-btn" style={secondary} disabled={busy} onClick={clearPoster}>Remove image</button></div></div>:form.poster_path?<div><p style={{fontSize:13}}>Existing poster retained.</p><button type="button" className="cf-btn" style={secondary} onClick={clearPoster}>Remove existing poster</button><label style={{display:"block",marginTop:12}}>Replace poster<input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={choosePoster}/></label></div>:<label style={{display:"grid",justifyItems:"center",gap:10,padding:24,border:"1px dashed "+COLORS.border,borderRadius:10,textAlign:"center",cursor:"pointer"}}><Camera size={26}/><strong>Choose event poster</strong><span style={{fontSize:13,color:COLORS.muted}}>JPG or PNG · Up to 5 MB</span><input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={choosePoster} style={{maxWidth:"100%"}}/></label>}</section>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>Schedule</h3><div style={fields}>{field("Date","event_date","date",{min:todayStr()})}{field("Start time","start_time","time",{step:3600})}{field("End time","end_time","time",{step:3600})}</div><label style={{display:"flex",gap:10,alignItems:"center",marginTop:18}}><input type="checkbox" checked={form.reserve_court} onChange={e=>change("reserve_court",e.target.checked)}/> Reserve the court for this event</label><p style={{color:COLORS.muted,fontSize:13}}>Court hours are blocked only when the event is published. Publishing and rescheduling are rejected if they conflict with bookings, active holds or other closures.</p></section>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>Registration and payment</h3><div style={fields}><label style={{display:"grid",gap:6}}>Payment<select className="cf-input" value={form.registration_mode} onChange={e=>change("registration_mode",e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label>{form.registration_access!=="disabled"&&field("Maximum participants","capacity","number",{min:1,step:1})}{form.registration_mode==="paid"&&field("Fee per participant (₱)","fee","number",{min:0.01,step:0.01})}{form.registration_access!=="disabled"&&<label style={{display:"grid",gap:6}}>Registration deadline (optional)<input className="cf-input" type="datetime-local" value={form.registration_deadline||""} onChange={e=>change("registration_deadline",e.target.value)}/></label>}</div><p style={{fontSize:13,color:COLORS.muted}}>Capacity defaults to 10. Paid customers receive a 15-minute place hold. GCash proof stops the timer while staff verifies payment; account-balance payment confirms immediately.</p></section>
      <section style={panel}><h3 style={{margin:"0 0 16px",fontSize:17}}>VIP rewards</h3><label style={{display:"flex",gap:10,alignItems:"center"}}><input type="checkbox" checked={form.award_vip} onChange={e=>change("award_vip",e.target.checked)}/> Prepare VIP points for this event</label><p style={{fontSize:13,color:COLORS.muted,margin:"8px 0 0"}}>VIP point awarding remains deferred; this preserves the existing event metadata only.</p>{form.award_vip&&<div style={{marginTop:16,maxWidth:240}}>{field("Points per participant","vip_points","number",{min:1,step:1})}</div>}</section>
      </fieldset><div style={{display:"flex",gap:12,justifyContent:"flex-end",flexWrap:"wrap",position:"sticky",bottom:0,background:COLORS.card,padding:"12px 0"}}><button type="button" className="cf-btn" style={secondary} disabled={busy} onClick={closeForm}>Cancel</button><button className="cf-btn" style={primary} disabled={busy||!courtId||!form.title.trim()||!form.event_date}>{busy?"Saving…":editingId?"Save draft changes":"Save draft"}</button></div>
    </form></StudioModal>}

    <nav aria-label="Event status" style={{display:"flex",gap:8,flexWrap:"wrap"}}>{[["upcoming","Upcoming events"],["drafts","Drafts"],["past","Past events"]].map(([v,l])=><button key={v} className="cf-btn" aria-pressed={view===v} style={view===v?primary:secondary} onClick={()=>{setView(v);setError("");setNotice("");}}>{l}</button>)}</nav>
    <div style={panel}>{loading?<p>Loading events…</p>:visible.length===0?<p style={{color:COLORS.muted,textAlign:"center",padding:24}}>No {view==="drafts"?"draft":view} events yet.</p>:visible.map(row=><article key={row.id} style={{display:"grid",gap:10,padding:"16px 0",borderBottom:"1px solid "+COLORS.border}}><div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}><div><strong>{row.title}</strong><p style={{margin:"6px 0",color:COLORS.muted,fontSize:14}}>{row.event_date} · {String(row.start_time).slice(0,5)}–{String(row.end_time).slice(0,5)} · {row.capacity==null?"No customer registration":row.capacity+" participants"}</p><span style={{fontSize:13}}>{row.visibility} · {row.registration_access} · {row.registration_mode==="paid"?eventMoney(row.fee):"Free"}</span></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{row.status==="draft"&&<><button className="cf-btn" style={secondary} disabled={busy} onClick={()=>editDraft(row)}>Edit draft</button><button className="cf-btn" style={primary} disabled={busy} onClick={()=>publish(row.id)}>Publish event</button></>}{row.status==="published"&&<button className="cf-btn" style={primary} disabled={busy} onClick={()=>openManage(row)}>Manage event</button>}</div></div>{inviteEligible(row)&&row.status==="published"&&<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="cf-btn" style={secondary} disabled={busy} onClick={()=>copyInvite(row,false)}>Copy invitation link</button><button className="cf-btn" style={secondary} disabled={busy} onClick={()=>copyInvite(row,true)}>Regenerate invitation</button><button className="cf-btn" style={secondary} disabled={busy} onClick={()=>revokeInvite(row)}>Revoke invitation</button></div>}</article>)}</div>

    {manageEvent&&<StudioModal title={"Manage event — "+manageEvent.title} busy={busy} onClose={()=>!busy&&setManageEvent(null)} wide>
      <div style={{display:"grid",gap:16}}>{error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}{notice&&<p role="status">{notice}</p>}{manageLoading?<p>Loading event management…</p>:<>
        <section style={panel}><h3 style={{marginTop:0}}>Capacity</h3><div style={{display:"flex",gap:8,alignItems:"end",flexWrap:"wrap"}}><label>Maximum participants<input className="cf-input" type="number" min="1" step="1" value={capacityDraft} onChange={e=>setCapacityDraft(e.target.value)}/></label><button className="cf-btn" style={primary} disabled={busy||manageEvent.capacity==null} onClick={setCapacity}>Save capacity</button></div><p style={{fontSize:12,color:COLORS.muted}}>Capacity cannot be reduced below active registrations, holds or pending-verification participants.</p></section>
        <section style={panel}><h3 style={{marginTop:0}}>Participants</h3>{participants.length===0?<p style={{color:COLORS.muted}}>No participants yet.</p>:participants.map(p=><div key={p.registration_id} style={{padding:"12px 0",borderTop:"1px solid "+COLORS.border,display:"grid",gap:7}}><div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><strong>{p.customer_name||p.guest_name||"Participant"}</strong><span>{eventStateLabel(effectiveEventRegistrationState(p))}</span></div><small style={{color:COLORS.muted}}>{p.customer_email||p.guest_contact||""} · {eventMoney(p.amount)}{p.payment_method?" · "+p.payment_method:""}</small><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{p.receipt_path&&<button className="cf-btn" onClick={()=>viewReceipt(p.receipt_path)}>View receipt</button>}{p.state==="pending_verification"&&<><button className="cf-btn" disabled={busy} onClick={()=>verifyPayment(p.registration_id,true)}>Approve payment</button><button className="cf-btn" disabled={busy} onClick={()=>verifyPayment(p.registration_id,false)}>Reject payment</button></>}{p.state==="admin_unpaid"&&<><button className="cf-btn" disabled={busy} onClick={()=>settleParticipant(p.registration_id,"paid")}>Mark paid</button><button className="cf-btn" disabled={busy} onClick={()=>settleParticipant(p.registration_id,"complimentary")}>Make complimentary</button></>}</div></div>)}</section>
        <section style={panel}><h3 style={{marginTop:0}}>Add participant</h3><div style={fields}><label>Participant type<select className="cf-input" value={participantForm.kind} onChange={e=>setParticipantForm(v=>({...v,kind:e.target.value}))}><option value="customer">Existing customer</option><option value="guest">Manual guest</option></select></label>{participantForm.kind==="customer"?<label>Customer<select className="cf-input" value={participantForm.user_id} onChange={e=>setParticipantForm(v=>({...v,user_id:e.target.value}))}><option value="">Choose customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name||c.email} · {c.email}</option>)}</select></label>:<><label>Guest name<input className="cf-input" value={participantForm.guest_name} onChange={e=>setParticipantForm(v=>({...v,guest_name:e.target.value}))}/></label><label>Guest contact<input className="cf-input" value={participantForm.guest_contact} onChange={e=>setParticipantForm(v=>({...v,guest_contact:e.target.value}))}/></label></>}<label>Fee<select className="cf-input" value={participantForm.fee_mode} onChange={e=>setParticipantForm(v=>({...v,fee_mode:e.target.value}))}><option value="standard">Standard</option><option value="adjusted">Adjusted</option><option value="waived">Waived</option></select></label>{participantForm.fee_mode==="adjusted"&&<label>Adjusted amount<input className="cf-input" type="number" min="0" step=".01" value={participantForm.adjusted_amount} onChange={e=>setParticipantForm(v=>({...v,adjusted_amount:e.target.value}))}/></label>}{["adjusted","waived"].includes(participantForm.fee_mode)&&<label>Required reason<input className="cf-input" value={participantForm.reason} onChange={e=>setParticipantForm(v=>({...v,reason:e.target.value}))}/></label>}<label>Payment status<select className="cf-input" value={participantForm.payment_state} onChange={e=>setParticipantForm(v=>({...v,payment_state:e.target.value}))}><option value="unpaid">Unpaid</option><option value="paid">Paid</option>{participantForm.fee_mode==="waived"&&<option value="complimentary">Complimentary</option>}</select></label></div><button className="cf-btn" style={{...primary,marginTop:12}} disabled={busy} onClick={addParticipant}>Add participant</button></section>
        <section style={panel}><h3 style={{marginTop:0}}>Reschedule event</h3><div style={fields}><label>New date<input className="cf-input" type="date" min={todayStr()} value={rescheduleDate} onChange={e=>setRescheduleDate(e.target.value)}/></label><label>Start<input className="cf-input" type="time" step="3600" value={rescheduleStart} onChange={e=>setRescheduleStart(e.target.value)}/></label><label>End<input className="cf-input" type="time" step="3600" value={rescheduleEnd} onChange={e=>setRescheduleEnd(e.target.value)}/></label></div><button className="cf-btn" style={{...primary,marginTop:12}} disabled={busy} onClick={reschedule}>Reschedule</button><p style={{fontSize:12,color:COLORS.muted}}>Participants have up to three hours to respond, or until the event starts if sooner. No response cancels the registration. Balance payments are restored automatically; verified GCash payments remain available to claim, and eligible manual payments enter the refund queue.</p></section>
        {refunds.length>0&&<section style={panel}><h3 style={{marginTop:0}}>Refund queue</h3>{refunds.map(r=><div key={r.refund_id} style={{padding:"12px 0",borderTop:"1px solid "+COLORS.border,display:"grid",gap:8}}><strong>{r.customer_name||r.guest_name||"Participant"} · {eventMoney(r.amount)} · {r.status}</strong>{r.status==="reconcile_payment"&&<div style={{display:"flex",gap:8}}><button className="cf-btn" disabled={busy} onClick={()=>reconcileRefund(r,true)}>Payment was received</button><button className="cf-btn" disabled={busy} onClick={()=>reconcileRefund(r,false)}>No payment received</button></div>}{r.status==="manual_refund_pending"&&<div style={{display:"grid",gap:8,maxWidth:520}}><input className="cf-input" placeholder="Refund reference" value={refundProofs[r.refund_id]?.reference||""} onChange={e=>setRefundProofs(v=>({...v,[r.refund_id]:{...v[r.refund_id],reference:e.target.value}}))}/><input className="cf-input" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setRefundProofs(v=>({...v,[r.refund_id]:{...v[r.refund_id],file:e.target.files?.[0]||null}}))}/><button className="cf-btn" disabled={busy||!refundProofs[r.refund_id]?.reference?.trim()||!refundProofs[r.refund_id]?.file} onClick={()=>completeRefund(r)}>Complete refund with proof</button></div>}</div>)}</section>}
        <section style={{...panel,borderColor:"#d9aaa4"}}><h3 style={{marginTop:0,color:COLORS.danger}}>Facility cancellation</h3><textarea className="cf-input" style={{minHeight:80}} placeholder="Required reason" value={cancelReason} onChange={e=>setCancelReason(e.target.value)}/><button className="cf-btn" style={{...primary,background:COLORS.danger,marginTop:12}} disabled={busy||!cancelReason.trim()} onClick={cancelFacility}>Cancel event</button></section>
      </>}</div>
    </StudioModal>}
  </section>;
}
function StudioModal({title,busy=false,onClose,children,wide=false}){
  const ref=useRef(null);
  useEffect(()=>{const el=ref.current;const previous=document.activeElement;el.showModal();return()=>{el.close();previous?.focus?.();};},[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} style={{position:"fixed",inset:0,margin:"auto",height:"fit-content",border:0,borderRadius:18,padding:0,width:wide?"min(960px,94vw)":"min(680px,94vw)",maxHeight:"calc(100dvh - 48px)",overflow:"hidden",background:"#fff",color:COLORS.text,boxShadow:"0 24px 80px #102b3540"}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"20px 24px",borderBottom:"1px solid "+COLORS.border}}><h2 style={{margin:0,fontSize:19}}>{title}</h2><button type="button" className="cf-btn" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={18}/></button></header>
    <div style={{padding:24,maxHeight:"calc(100dvh - 130px)",overflowY:"auto",overscrollBehavior:"contain"}}>{children}</div>
  </dialog>;
}

function PaddleLaunchCampaignAdmin(){
 const [settings,setSettings]=useState(null);
 const [status,setStatus]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const lock=useRef(false),request=useRef(0);
 const [loading,setLoading]=useState(true);
 async function load(){
  const version=++request.current;setLoading(true);setSettings(null);
  try{
   const [campaign,rental]=await Promise.all([supabaseAdmin.from("berry_paddle_launch_campaign").select("confirmed_at").eq("id",1).maybeSingle(),supabaseAdmin.from("berry_paddle_rental_settings").select("public_enabled,booking_addon_enabled").eq("id",1).single()]);
   if(campaign.error||rental.error||typeof rental.data?.public_enabled!=="boolean"||typeof rental.data?.booking_addon_enabled!=="boolean")throw Error("Launch settings unavailable");
   const states=["queued","sending","sent","skipped","review"];
   const counts=await Promise.all(states.map(state=>supabaseAdmin.from("berry_paddle_launch_delivery").select("user_id",{count:"exact",head:true}).eq("status",state)));
   if(counts.some(c=>c.error||!Number.isSafeInteger(c.count)||c.count<0))throw Error("Delivery status unavailable");
   if(version!==request.current)return false;
   setSettings(rental.data);setStatus({campaign:campaign.data,counts:Object.fromEntries(states.map((state,i)=>[state,counts[i].count]))});return true;
  }catch{if(version===request.current){setStatus(null);setNotice("Launch notification status is unavailable.");}return false;}
  finally{if(version===request.current)setLoading(false);}
 }
 useEffect(()=>{load();return()=>{++request.current;};},[]);
 const ready=!!settings?.public_enabled&&!!settings?.booking_addon_enabled;
 async function confirmLaunch(){
  if(lock.current||loading||!ready||!status||status.campaign)return;
  if(!window.confirm("Confirm the official paddle rental launch? This queues a one-time announcement to eligible subscribers. This action cannot be repeated."))return;
  lock.current=true;setBusy(true);setNotice("");
  try{
   const {data,error}=await supabaseAdmin.rpc("berry_confirm_paddle_launch");
   if(error||!Number.isSafeInteger(data)||data<0)throw Error("Launch result unavailable");
   setNotice(data+" announcement(s) queued. Delivery depends on the configured email worker.");
  }catch{setNotice("Launch could not be confirmed. Refresh the status before trying again.");}
  finally{await load();setBusy(false);lock.current=false;}
 }
 return <section className="berry-rental-admin-catalog berry-rental-announcement">
  <div className="berry-rental-catalog-head"><div><h3><Bell size={25} aria-hidden="true"/> Launch Announcement</h3><p>Send a one-time email to eligible subscribers about the paddle rental launch.</p></div></div>
  <div className="berry-rental-announcement-message"><span className="berry-rental-mail-icon" aria-hidden="true">✉</span><div><strong>Paddle Rentals — {status?.campaign?"Launch confirmed":"Coming Soon"}</strong><p>{status?.campaign?"Launch confirmed.":!ready?"Publish the catalog and enable rental checkout before confirming the announcement.":"Ready for administrator confirmation."}</p></div><span className="berry-rental-campaign-state">{status===null?"Unavailable":status.campaign?"Confirmed":"Draft"}</span></div>
  {status&&<div className="berry-rental-delivery-counts">{[["queued","Queued"],["sending","Sending"],["sent","Sent"],["skipped","Skipped"],["review","Needs review"]].map(([key,label])=><div key={key}><small>{label}</small><div><strong>{status.counts[key]}</strong></div></div>)}</div>}
  <div className="berry-rental-panel-actions"><button type="button" className="cf-btn berry-rental-outline" disabled={busy||loading} onClick={load}>Refresh status</button><button type="button" className="cf-btn berry-rental-primary" disabled={busy||loading||!ready||!status||!!status.campaign} onClick={confirmLaunch}>{busy?"Confirming…":status?.campaign?"Launch already confirmed":"Confirm launch announcement"}</button></div>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}

function PaddleLaunchSubscribersAdmin(){
 const [result,setResult]=useState({count:null,rows:[],error:""}),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
 const request=useRef(0);
 async function load(){
  const version=++request.current;setBusy(true);
  try{
   const {data,error,count}=await supabaseAdmin.from("berry_paddle_launch_subscriptions").select("user_id,subscribed_at",{count:"exact"}).order("subscribed_at",{ascending:false}).limit(50);
   if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count<0||data.length!==Math.min(count,50))throw Error("Incomplete subscriber list");
   const ids=data.map(r=>r.user_id);
   if(new Set(ids).size!==ids.length||ids.some(id=>!id))throw Error("Invalid subscribers");
   const profiles=ids.length?await supabaseAdmin.from("users").select("id,name,email").in("id",ids):{data:[]};
   if(profiles.error)throw profiles.error;
   const byId=new Map((profiles.data||[]).map(p=>[p.id,p]));
   if(version===request.current)setResult({count,rows:data.map(r=>({...r,profile:byId.get(r.user_id)})),error:""});
  }catch{if(version===request.current)setResult({count:null,rows:[],error:"Subscriber information is temporarily unavailable."});}
  finally{if(version===request.current)setBusy(false);}
 }
 useEffect(()=>{load();return()=>{++request.current;};},[]);
 return <section className="berry-rental-admin-catalog berry-rental-subscribers">
  <div className="berry-rental-catalog-head"><div><h3><Users size={25} aria-hidden="true"/> Launch Subscribers</h3><p>Customers who want to be notified when paddle rentals go live.</p></div><button type="button" className="cf-btn" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide list":"View all"}</button></div>
  <div className="berry-rental-subscriber-summary"><div><strong>{result.count===null?"—":result.count}</strong><small>Subscribers</small></div><div className="berry-rental-notify"><span className="berry-rental-mail-icon" aria-hidden="true">✉</span><span><strong>Notify on Launch</strong><small>Send a one-time update to eligible subscribers.</small></span></div></div>
  <div className="berry-rental-subscriber-footer"><small>Publishing alone does not send launch emails.</small><button type="button" className="cf-btn berry-rental-refresh" disabled={busy} onClick={load}>{busy?"Loading…":"Refresh"}</button></div>
  {result.error?<p role="alert">{result.error}</p>:result.count===0?<div className="berry-rental-empty">No subscribers yet.</div>:expanded&&result.rows.length>0?<div className="berry-rental-table-scroll"><table className="berry-rental-table"><thead><tr><th>Customer</th><th>Account email</th><th>Subscribed</th></tr></thead><tbody>{result.rows.map(r=><tr key={r.user_id}><td style={{padding:"10px 8px"}}>{r.profile?.name||"Customer"}</td><td style={{padding:"10px 8px"}}>{r.profile?.email||"Unavailable"}</td><td style={{padding:"10px 8px"}}>{new Date(r.subscribed_at).toLocaleDateString("en-PH",{timeZone:"Asia/Manila"})}</td></tr>)}</tbody></table>{result.count>50&&<p>Showing the latest 50 subscribers.</p>}</div>:null}
 </section>;
}

function PaddleRentalAdmin(){
 const [settings,setSettings]=useState(null),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[editing,setEditing]=useState(null),[modalOpen,setModalOpen]=useState(false);
 const empty={name:"",brand:"",model:"",description:"",image_url:"",price:"",pricing_unit:"hour",quantity:1,skill_level:"",play_style:"",face_material:"",core:"",weight:"",shape:"",rental_instructions:"",damage_fee:"",active:false};
 const [form,setForm]=useState(empty);
 const [catalogReady,setCatalogReady]=useState(false),[catalogError,setCatalogError]=useState("");
 const catalogLock=useRef(false);
 const [catalogSearch,setCatalogSearch]=useState(""),[catalogFilter,setCatalogFilter]=useState("all");
 const visibleRows=rows.filter(r=>(catalogFilter==="all"||(catalogFilter==="active"?r.active===true:r.active!==true))&&[r.name,r.brand,r.model,r.description].some(value=>String(value??"").toLowerCase().includes(catalogSearch.trim().toLowerCase())));
 async function load(){setCatalogReady(false);setCatalogError("");try{const [s,p]=await Promise.all([supabaseAdmin.from("berry_paddle_rental_settings").select("*").eq("id",1).single(),supabaseAdmin.from("berry_paddles").select("*").order("sort_order").order("name")]);if(s.error||p.error||!s.data||!Array.isArray(p.data))throw Error("Catalog unavailable");setSettings(s.data);setRows(p.data);setCatalogReady(true);}catch{setSettings(null);setRows([]);setCatalogError("Catalog could not be loaded. Refresh before making changes.");}}
 useEffect(()=>{load();},[]);
 async function toggle(key,value){if(catalogLock.current||!catalogReady)return;catalogLock.current=true;setBusy(true);setCatalogError("");try{const {data,error}=await supabaseAdmin.from("berry_paddle_rental_settings").update({[key]:value,updated_at:new Date().toISOString()}).eq("id",1).select("*").single();if(error||data?.[key]!==value)throw Error("Unconfirmed");setSettings(data);}catch{setCatalogReady(false);setSettings(null);setCatalogError("Catalog change could not be confirmed. Refresh and review the current settings before retrying.");}finally{catalogLock.current=false;setBusy(false);}}
 async function changePaddleVisibility(row){
  if(catalogLock.current||!catalogReady||modalOpen||!row?.id||typeof row.active!=="boolean")return;
  const current=rows.find(r=>r.id===row.id);
  if(!current||current.active!==row.active)return;
  const next=!row.active;
  catalogLock.current=true;setBusy(true);setCatalogError("");
  try{
   const {data,error}=await supabaseAdmin.from("berry_paddles").update({active:next,updated_at:new Date().toISOString()}).eq("id",row.id).eq("active",row.active).select("id,active,updated_at").single();
   if(error||data?.id!==row.id||data.active!==next||typeof data.updated_at!=="string"||!Number.isFinite(Date.parse(data.updated_at)))throw Error("Unconfirmed visibility");
   setRows(previous=>previous.map(r=>r.id===data.id?{...r,active:data.active,updated_at:data.updated_at}:r));
  }catch{setCatalogReady(false);setSettings(null);setCatalogError("Paddle visibility could not be confirmed. Refresh the catalog before trying again.");}
  finally{catalogLock.current=false;setBusy(false);}
 }
 function add(){setEditing(null);setForm(empty);setModalOpen(true)}
 function edit(row){setEditing(row.id);setForm({...row,play_style:(row.play_style||[]).join(", "),damage_fee:row.damage_fee??""});setModalOpen(true);}
 async function save(e){e.preventDefault();if(catalogLock.current||!catalogReady||!form.name.trim())return;catalogLock.current=true;setBusy(true);setCatalogError("");try{const payload={...form,name:form.name.trim(),price:Number(form.price||0),quantity:Number(form.quantity||0),damage_fee:form.damage_fee===""?null:Number(form.damage_fee),play_style:String(form.play_style||"").split(",").map(x=>x.trim()).filter(Boolean),updated_at:new Date().toISOString()};delete payload.id;delete payload.created_at;const q=editing?supabaseAdmin.from("berry_paddles").update(payload).eq("id",editing):supabaseAdmin.from("berry_paddles").insert(payload);const {data,error}=await q.select("id").single();if(error||!data?.id||(editing&&data.id!==editing))throw Error("Unconfirmed");setModalOpen(false);setEditing(null);setForm(empty);await load();}catch{setCatalogReady(false);setSettings(null);setCatalogError("Paddle save could not be confirmed. Close the form and refresh the catalog before retrying.");}finally{catalogLock.current=false;setBusy(false);}}
 return <section className="berry-rental-admin berry-rental-workspace">
 <header className="berry-rental-hero"><div className="berry-rental-hero-copy"><small>RENTALS MANAGEMENT</small><h2>Paddle Rentals</h2><p>Manage rental items, pricing and catalog availability.</p>
 <div className="berry-admin-rental-metrics"><div><span className="berry-admin-rental-metric-icon"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 15l-5 5a2 2 0 0 1-3-3l5-5M6 12c-1-3 1-7 4-9 3-2 7-2 9 1s1 6-1 9-6 5-9 2z"/></svg></span><div><small>Rental Items</small><strong>{catalogReady?rows.length:"—"}</strong><span>Total in catalog</span></div></div><div><span className="berry-admin-rental-metric-icon"><Eye size={28} aria-hidden="true"/></span><div><small>Active Items</small><strong>{catalogReady?rows.filter(r=>r.active).length:"—"}</strong><span>Marked active</span></div></div><div><span className="berry-admin-rental-metric-icon"><EyeOff size={28} aria-hidden="true"/></span><div><small>Hidden Items</small><strong>{catalogReady?rows.filter(r=>!r.active).length:"—"}</strong><span>Not active</span></div></div></div></div><img src="/paddle-rentals-editorial-hd.webp" alt="" className="berry-rental-hero-art"/></header>
 {catalogError&&<p role="alert">{catalogError}</p>}
 <details className="berry-rental-about"><summary><span className="berry-rental-about-label"><span aria-hidden="true">ⓘ</span> About paddle rentals</span><ChevronDown size={17} aria-hidden="true"/></summary><div><p>Catalog publication makes prepared active items visible to customers. Booking add-ons: <strong>{!catalogReady?"Unavailable":settings?.booking_addon_enabled?"Enabled":"Disabled"}</strong>. Rental checkout remains locked until integration.</p></div></details>
 <div className="berry-rental-workspace-grid berry-rental-catalog-only">
 <section className="berry-rental-admin-catalog berry-rental-main berry-rental-gallery-section"><div className="berry-rental-catalog-head"><div><h3>Rental Catalog</h3></div><button className="cf-btn berry-rental-add berry-rental-primary" disabled={busy||!catalogReady} onClick={add}><Plus size={16} aria-hidden="true"/> Add Paddle</button></div>
 <div className="berry-rental-gallery-toolbar"><div className="berry-rental-gallery-filters"><label className="berry-rental-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input className="cf-input" type="search" aria-label="Search paddles" placeholder="Search paddles..." value={catalogSearch} onChange={e=>setCatalogSearch(e.target.value)}/></label><select className="cf-input" aria-label="Filter paddles by status" value={catalogFilter} onChange={e=>setCatalogFilter(e.target.value)}><option value="all">All status</option><option value="active">Active</option><option value="hidden">Hidden</option></select></div><div className="berry-rental-gallery-publish"><span className="berry-rental-state" aria-label="Customer catalog status">{!catalogReady?"Unavailable":settings?.public_enabled?"Live":"Coming Soon"}</span><button type="button" className="cf-btn berry-rental-icon-action" aria-label="Refresh catalog" title="Refresh catalog" disabled={busy} onClick={load}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5 9a7.5 7.5 0 0 1 13-3l2 6M19 15a7.5 7.5 0 0 1-13 3l-2-6"/></svg></button><button className="cf-btn berry-rental-outline" disabled={busy||!catalogReady||!settings} onClick={()=>toggle("public_enabled",!settings.public_enabled)}>{settings?.public_enabled?"Hide catalog":"Publish catalog"}</button></div></div>
 {!catalogReady?<p role="status">Catalog unavailable. Refresh to continue.</p>:rows.length===0?<div className="berry-rental-empty"><strong>No paddles prepared yet</strong><p>Add the actual rental paddles here. Nothing is public until you publish the catalog.</p><button className="cf-btn" disabled={busy||!catalogReady} onClick={add}>Add first paddle</button></div>:visibleRows.length===0?<div className="berry-rental-empty" role="status"><strong>No matching paddles</strong><p>Try another search or status.</p></div>:<div className="berry-rental-gallery">{visibleRows.map(r=><article className="berry-rental-gallery-card" key={r.id}><div className="berry-rental-gallery-photo">{r.image_url?<img src={r.image_url} alt={r.name}/>:<div className="berry-rental-gallery-placeholder">No product photo</div>}<span className={"berry-rental-state"+(r.active?" is-active":"")}><span aria-hidden="true">●</span> {r.active?"Active":"Hidden"}</span></div><div className="berry-rental-gallery-body"><h4>{r.name}</h4><p>{r.description||"No description yet."}</p><small>{r.brand||"No brand"} · Qty {r.quantity}</small><div className="berry-rental-gallery-bottom"><div className="berry-rental-gallery-price"><strong>₱{Number(r.price).toFixed(2)}</strong><small> / {r.pricing_unit}</small></div><div className="berry-rental-gallery-actions"><button type="button" role="switch" aria-checked={r.active===true} aria-label={"Active paddle: "+r.name} className="berry-rental-visibility" disabled={busy||!catalogReady||modalOpen||typeof r.active!=="boolean"} onClick={()=>changePaddleVisibility(r)}><span className="berry-rental-visibility-track" aria-hidden="true"><span/></span><span>{r.active?"Active":"Hidden"}</span></button><button type="button" className="cf-btn berry-rental-gallery-edit" aria-label={"Edit "+r.name} title={"Edit "+r.name} disabled={busy||!catalogReady} onClick={()=>edit(r)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14 5 5 5M4 20l4-1L20 7l-4-4L4 15z"/></svg> Edit</button></div></div></div></article>)}</div>}
 </section></div>
 {modalOpen&&<div className="berry-rental-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setModalOpen(false)}}><div className="berry-rental-modal" role="dialog" aria-modal="true" aria-label={editing?"Edit paddle":"Add paddle"}><div className="berry-rental-modal-head"><div><small>RENTAL CATALOG</small><h2>{editing?"Edit paddle":"Add paddle"}</h2></div><button type="button" className="cf-btn" onClick={()=>!busy&&setModalOpen(false)} aria-label="Close">×</button></div><form onSubmit={save}>{catalogError&&<p role="alert">{catalogError}</p>}<div className="berry-rental-form-grid">{[["name","Paddle name"],["brand","Brand"],["model","Model"],["image_url","Product image URL"],["skill_level","Skill level"],["play_style","Play styles"],["face_material","Face material"],["core","Core"],["weight","Weight"],["shape","Shape"]].map(([k,l])=><label key={k} className="cf-label">{l}<input className="cf-input" required={k==="name"} placeholder={k==="play_style"?"Control, Power, All-court":""} value={form[k]||""} onChange={e=>setForm(v=>({...v,[k]:e.target.value}))}/></label>)}</div><label className="cf-label">Description<textarea className="cf-input" value={form.description||""} onChange={e=>setForm(v=>({...v,description:e.target.value}))}/></label><div className="berry-rental-form-grid berry-rental-form-three"><label className="cf-label">Rental price<input className="cf-input" type="number" min="0" step=".01" value={form.price} onChange={e=>setForm(v=>({...v,price:e.target.value}))}/></label><label className="cf-label">Price unit<select className="cf-input" value={form.pricing_unit} onChange={e=>setForm(v=>({...v,pricing_unit:e.target.value}))}><option value="hour">Per hour</option><option value="booking">Per booking</option><option value="session">Per session</option><option value="day">Per day</option></select></label><label className="cf-label">Quantity<input className="cf-input" type="number" min="0" value={form.quantity} onChange={e=>setForm(v=>({...v,quantity:e.target.value}))}/></label></div><div className="berry-rental-form-grid"><label className="cf-label">Damage / replacement fee<input className="cf-input" type="number" min="0" step=".01" value={form.damage_fee} onChange={e=>setForm(v=>({...v,damage_fee:e.target.value}))}/></label><label className="cf-label">Rental instructions<input className="cf-input" value={form.rental_instructions||""} onChange={e=>setForm(v=>({...v,rental_instructions:e.target.value}))}/></label></div><label className="berry-rental-active-check"><input type="checkbox" checked={!!form.active} onChange={e=>setForm(v=>({...v,active:e.target.checked}))}/><span><strong>Active paddle</strong><small>Show this paddle when the customer catalog is eventually published.</small></span></label><div className="berry-rental-modal-actions"><button type="button" className="cf-btn" onClick={()=>!busy&&setModalOpen(false)}>Cancel</button><button className="cf-btn" disabled={busy||!catalogReady||!form.name.trim()}>{busy?"Saving…":editing?"Save changes":"Add paddle"}</button></div></form></div></div>}</section>;
}

function walkInChoices(snapshot,courtId,date,today,now=Date.now()){
  if(!snapshot||snapshot.courtId!==courtId||snapshot.date!==date||snapshot.court.status!=="active"||!Number.isInteger(snapshot.months)||snapshot.months<0||date<today||date>addMonths(today,snapshot.months))return [];
  const closure=calendarClosure(snapshot.closures,courtId,date);
  const occupied=new Set(snapshot.availability.map(r=>Number(r.start_time.slice(0,2))));
  return calendarHours(snapshot.court).filter(h=>slotIsFuture(date,h,now)&&!occupied.has(h)&&!closure?.fullDay&&!closure?.partialHours?.has(h));
}
function walkInDurations(hours,start){
  return [1,2,3].filter(n=>Array.from({length:n},(_,i)=>start+i).every(h=>hours.includes(h)));
}
const MAINTENANCE_MODES=Object.freeze({active:"Off",maintenance_booking:"Admin View",maintenance_full:"Full Maintenance",maintenance_login_only:"Login Only"});
function validMaintenanceMode(mode){return typeof mode==="string"&&Object.prototype.hasOwnProperty.call(MAINTENANCE_MODES,mode);}
function validCourtHours(start,end){
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(end)&&start<end&&end<="23:00"&&openingHour(start)<Number(end.slice(0,2));
}
function validClosureDate(date){
  return typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
}
function validHourlyRate(value){return validConfiguredRate(value);}
function closureDraft(courtId,type,date,start,end,weekday,reason,today){
  if(!courtId||!reason.trim())throw Error("Select a public closure reason.");
  const row={court_id:courtId,type,reason:reason.trim()};
  if(type==="recurring_weekly"){
    if(!["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].includes(weekday))throw Error("Select a valid weekday.");
    return {...row,day_of_week:weekday};
  }
  if(!["single_date","partial_time"].includes(type)||!validClosureDate(date)||date<today)throw Error("Choose today or a future closure date.");
  row.start_date=date;
  if(type==="partial_time"){
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||start>=end)throw Error("Closure end time must be after its start time.");
    Object.assign(row,{start_time:start,end_time:end});
  }
  return row;
}
function AdminView({ courtId, adminId }) {
  // Facility maintenance and payment settings retain the primary court identity.
  const [operationalCourtId,setOperationalCourtId]=useState(courtId);
  const [operationalCourts,setOperationalCourts]=useState([]);
  useEffect(()=>{let active=true;setOperationalCourtId(courtId);supabaseAdmin.from("courts").select("id,name,booking_enabled").order("name").then(({data,error})=>{if(active)setOperationalCourts(!error&&Array.isArray(data)?data:[]);},()=>{if(active)setOperationalCourts([]);});return()=>{active=false;};},[courtId]);
  const [adminDisplayName,setAdminDisplayName]=useState("");
  useEffect(()=>{
    let active=true;
    setAdminDisplayName("");
    if(!adminId)return;
    async function loadName(){
      try{
        const {data:authData,error:authError}=await supabaseAdmin.auth.getUser();
        if(!active||authError||authData?.user?.id!==adminId)return;
        const {data,error}=await supabaseAdmin.from("users").select("id,name,is_admin").eq("id",adminId).single();
        if(active&&!error&&data?.id===adminId&&data.is_admin===true){
          const name=typeof data.name==="string"?data.name.trim():"";
          setAdminDisplayName(name&&name!=="Invited user"?name:"");
        }
      }catch{}
    }
    loadName();
    return()=>{active=false;};
  },[adminId]);
  const [adminTab, setAdminTab] = useState("dashboard");
  const [settingsPage,setSettingsPage]=useState(null);
  const [bookingMode, setBookingMode] = useState(null);
  const [savedMonths,setSavedMonths]=useState(null);
  const [draftMonths,setDraftMonths]=useState(3);
  const [windowSaving,setWindowSaving]=useState(false);
  const windowLock=useRef(false);
  const [windowMessage,setWindowMessage]=useState("");
  async function saveBookingWindow(){
    if(windowLock.current||modeLock.current||bookingModeError||savedMonths===null||draftMonths===savedMonths||!Number.isInteger(draftMonths)||draftMonths<1||draftMonths>12)return;
    if(!confirm("Change the advance booking window? Existing reservations remain unchanged."))return;
    windowLock.current=true;setWindowSaving(true);setWindowMessage("");
    try{const {data,error}=await supabaseAdmin.rpc("berry_set_advance_booking_months",{p_months:draftMonths});if(error||data!==draftMonths)throw Error("Save failed");setSavedMonths(data);setWindowMessage("Booking window saved.");}
    catch{setSavedMonths(null);setWindowMessage("Change could not be confirmed. Reopen Settings to check the current booking window.");}
    finally{windowLock.current=false;setWindowSaving(false);}
  }
  const [bookingModeError, setBookingModeError] = useState(false);
  const [draftMode,setDraftMode]=useState(null);
  const [modeSaving,setModeSaving]=useState(false);
  const [modeMessage,setModeMessage]=useState("");
  const modeLock=useRef(false);
  async function saveBookingMode(){
    if(modeLock.current||windowLock.current||bookingModeError||!["automatic","manual_approval","admin_only"].includes(bookingMode)||!["automatic","manual_approval","admin_only"].includes(draftMode)||draftMode===bookingMode)return;
    if(!window.confirm("Change booking mode? This affects new reservations. Existing reservations and payments remain unchanged."))return;
    modeLock.current=true;setModeSaving(true);setModeMessage("");
    try{
      const {data,error}=await supabaseAdmin.functions.invoke("berry-set-booking-mode",{body:{mode:draftMode}});
      if(error||data?.success!==true||data.mode!==draftMode)throw new Error("Save failed");
      setBookingMode(data.mode);setModeMessage("Booking mode saved.");
    }catch{
      setModeMessage("Change could not be confirmed. Ensure a payment method is enabled for manual mode, then reopen Settings to check the current mode.");
      setBookingModeError(true);
    }finally{modeLock.current=false;setModeSaving(false);}
  }
  useEffect(() => {
    if (adminTab !== "settings") return;
    let active = true;
    setBookingMode(null);setSavedMonths(null);
    setBookingModeError(false);
    supabaseAdmin.from("berry_booking_settings").select("mode,advance_booking_months").eq("id", 1).single().then(({ data, error }) => {
      if (!active) return;
      if (error || !data||!["automatic","manual_approval","admin_only"].includes(data.mode)||!Number.isInteger(data.advance_booking_months)||data.advance_booking_months<1||data.advance_booking_months>12) setBookingModeError(true);
      else {setBookingMode(data.mode);setDraftMode(data.mode);setModeMessage("");setSavedMonths(data.advance_booking_months);setDraftMonths(data.advance_booking_months);setWindowMessage("");}
    }, () => { if (active) setBookingModeError(true); });
    return () => { active = false; };
  }, [adminTab]);

  const [allBookings, setAllBookings] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [savingNoteId, setSavingNoteId] = useState(null);
  const [customerLoadState,setCustomerLoadState]=useState("loading");
  const customerRequest=useRef(0),customerActionLock=useRef(false),noteLock=useRef(false);
  const [customerActionBusy,setCustomerActionBusy]=useState(false),[customerActionUncertain,setCustomerActionUncertain]=useState(false);
  const [search, setSearch] = useState("");
  const [bookingDate,setBookingDate]=useState(()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Manila",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()));
  const [bookingFilter,setBookingFilter]=useState("all");
  const [bookingLoad,setBookingLoad]=useState("loading");
  const [bookingRefresh,setBookingRefresh]=useState(0);
  const [bookingSnapshotDate,setBookingSnapshotDate]=useState(null);
  const bookingKey=JSON.stringify([operationalCourtId,bookingDate,bookingRefresh]);
  const bookingSnapshotReady=bookingLoad==="ready"&&bookingSnapshotDate===bookingKey;
  const cancelBookingLock=useRef(false);
  const [cancelBookingBusy,setCancelBookingBusy]=useState(false);
  const [bookingAvailability,setBookingAvailability]=useState(null);
  const [bookingCourt,setBookingCourt]=useState(null);
  const [bookingClosures,setBookingClosures]=useState([]);
  useEffect(()=>{
    if(adminTab!=="bookings"||!operationalCourtId)return;
    let active=true;
    setBookingLoad("loading");setBookingAvailability(null);setBookingSnapshotDate(null);
    Promise.all([
      supabaseAdmin.from("booking_slots").select("id, slot_date, start_time, end_time, price, status, bookings(payment_status, payment_method, guest_name, guest_phone, users(name, email))",{count:"exact"}).eq("court_id",operationalCourtId).eq("slot_date",bookingDate).order("start_time").order("id"),
      supabaseAdmin.rpc("berry_calendar_availability",{p_court:operationalCourtId,p_date:bookingDate}),
      supabaseAdmin.from("courts").select("hours_start,hours_end,status").eq("id",operationalCourtId).single(),
      supabaseAdmin.from("closures").select("*",{count:"exact"}).or(`court_id.eq.${operationalCourtId},court_id.is.null`)
    ]).then(([b,v,ct,cl])=>{if(!active)return;if(v.error||ct.error)throw Error("Calendar unavailable");const validated=validateAdminCalendar(ct.data,b,v.data,cl);setAllBookings(validated.bookings);setBookingAvailability(validated.availability);setBookingCourt(ct.data);setBookingClosures(validated.closures);setBookingSnapshotDate(bookingKey);setBookingLoad("ready");}).catch(()=>{if(active)setBookingLoad("error");});
    return()=>{active=false;};
  },[adminTab,operationalCourtId,bookingDate,bookingRefresh]);
  const [closures, setClosures] = useState([]);
  const [closureState,setClosureState]=useState("loading"),[closureBusy,setClosureBusy]=useState(false),[closureNotice,setClosureNotice]=useState("");
  const closureLock=useRef(false),closureRequest=useRef(0);
  const [newClosureOpen, setNewClosureOpen] = useState(false);
  const [newClosureType, setNewClosureType] = useState("single_date");
  const [newClosureDate, setNewClosureDate] = useState("");
  const [newClosureStartTime, setNewClosureStartTime] = useState("");
  const [newClosureEndTime, setNewClosureEndTime] = useState("");
  const [newClosureDayOfWeek, setNewClosureDayOfWeek] = useState("Monday");
  const [newClosureReason, setNewClosureReason] = useState("");

  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInDate, setWalkInDate] = useState(todayStr());
  const [walkInHour, setWalkInHour] = useState(6);
  const [walkInDuration, setWalkInDuration] = useState(1);
  const [walkInSaving,setWalkInSaving]=useState(false);
  const walkInLock=useRef(false);
  const [walkSnapshot,setWalkSnapshot]=useState(null);
  const [walkLoad,setWalkLoad]=useState("loading");
  const [walkRefresh,setWalkRefresh]=useState(0);
  const [walkCashReceived,setWalkCashReceived]=useState(false);
  const [walkUncertain,setWalkUncertain]=useState(false);
  const [walkNotice,setWalkNotice]=useState("");
  const [walkClock,setWalkClock]=useState(Date.now());
  const [configCourts,setConfigCourts]=useState([]),[configCourtId,setConfigCourtId]=useState(null),[configListError,setConfigListError]=useState(false);
  useEffect(()=>{
    if(settingsPage!=="hours")return;
    let active=true;
    setConfigListError(false);
    supabaseAdmin.from("courts").select("id,name,booking_enabled").order("name").then(({data,error})=>{
      if(!active)return;
      if(error||!Array.isArray(data)){setConfigListError(true);setConfigCourts([]);return;}
      setConfigCourts(data);
    }).catch(()=>{if(active)setConfigListError(true);});
    return()=>{active=false;};
  },[settingsPage]);
  const [activationBusy,setActivationBusy]=useState(false),[activationNotice,setActivationNotice]=useState("");
  const activationLock=useRef(false);
  async function changeCourtActivation(row,enabled){
    if(activationLock.current||courtWriteLock.current||walkInLock.current||closureLock.current||walkInOpen||walkUncertain||newClosureOpen||!row||typeof row.booking_enabled!=="boolean"||row.booking_enabled===enabled||rateSaving||savingCourt)return;
    activationLock.current=true;setActivationBusy(true);setActivationNotice("");
    let confirmed=false;
    try{
      const {data,error}=await supabaseAdmin.rpc("berry_set_court_booking_enabled",{p_court:row.id,p_expected:row.booking_enabled,p_enabled:enabled});
      confirmed=!error&&data===enabled;
    }catch{}
    finally{
      try{
        const {data,error}=await supabaseAdmin.from("courts").select("id,name,booking_enabled").order("name");
        if(error||!Array.isArray(data))throw Error("Unavailable");
        setConfigCourts(data);setOperationalCourts(data);setConfigListError(false);
        setConfigCourtId(current=>data.some(c=>c.id===current&&c.booking_enabled)?current:null);
        setActivationNotice(confirmed&&data.some(c=>c.id===row.id&&c.booking_enabled===enabled)?"Court availability updated.":"Change not confirmed. Review current availability before retrying.");
      }catch{setConfigListError(true);setConfigCourts([]);setActivationNotice("Availability readback failed. Refresh settings before retrying.");}
      setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);
      activationLock.current=false;setActivationBusy(false);
    }
  }
  const [courtReady,setCourtReady]=useState(false);
  const [courtLoadError,setCourtLoadError]=useState(false),[hoursNotice,setHoursNotice]=useState("");
  const courtRequest=useRef(0),courtWriteLock=useRef(false);
  const [savedHours,setSavedHours]=useState(null);
  const [savedHourlyRate,setSavedHourlyRate]=useState(null);
  const [draftHourlyRate,setDraftHourlyRate]=useState("");
  const [draftPeriods,setDraftPeriods]=useState([]);
  const [savedPeriods,setSavedPeriods]=useState(null);
  const [draftRules,setDraftRules]=useState([]),[savedRules,setSavedRules]=useState([]);
  const [rateSaving,setRateSaving]=useState(false);
  const [rateMessage,setRateMessage]=useState("");
  const [rateSupported,setRateSupported]=useState(false);

  const [courtHoursStart, setCourtHoursStart] = useState("06:00");
  const [courtHoursEnd, setCourtHoursEnd] = useState("23:00");
  const [courtStatus, setCourtStatus] = useState(null);
  const [savingCourt, setSavingCourt] = useState(false);
  const [courtSaved, setCourtSaved] = useState(false);
  const [maintenanceSaving, setMaintenanceSaving] = useState(false);
  const [maintenanceNotice,setMaintenanceNotice]=useState("");
  const [draftMaintenance,setDraftMaintenance]=useState(null);
  const [testAccounts,setTestAccounts]=useState([]);
  const [testEmail,setTestEmail]=useState("");
  const [testAccountError,setTestAccountError]=useState("");
  const [testAccountBusy,setTestAccountBusy]=useState(false);
  const [testAccountState,setTestAccountState]=useState("loading");
  const testAccountLock=useRef(false);
  const testAccountRequest=useRef(0);
  async function loadTestAccounts(expectedEmail,expectedPresent){
    const request=++testAccountRequest.current;
    setTestAccountState("loading");
    try{
      const {data,error,count}=await supabaseAdmin.from("berry_admin_view_test_accounts").select("email",{count:"exact"}).order("email");
      if(request!==testAccountRequest.current)return false;
      const rows=validateTestAccountList({data,error,count});
      setTestAccounts(rows);setTestAccountState("ready");setTestAccountError("");return typeof expectedEmail!=="string"||rows.some(r=>r.email===expectedEmail)===expectedPresent;
    }catch{
      if(request===testAccountRequest.current){setTestAccounts([]);setTestAccountState("error");setTestAccountError("Unable to load approved test accounts. Refresh before making changes.");}
      return false;
    }
  }
  useEffect(()=>{loadTestAccounts();return()=>{++testAccountRequest.current;};},[]);
  async function changeTestAccount(email,remove=false){
    if(testAccountLock.current||testAccountState!=="ready")return;
    const normalized=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)||normalized.length>254){setTestAccountError("Enter a valid email address.");return;}
    if(testAccounts.some(a=>a.email===normalized)!==remove){setTestAccountError(remove?"Account no longer listed. Refresh.":"This account is already approved.");return;}
    testAccountLock.current=true;setTestAccountBusy(true);setTestAccountError("");
    try{
      const table=supabaseAdmin.from("berry_admin_view_test_accounts");
      const {data,error}=await (remove?table.delete().eq("email",normalized):table.insert({email:normalized})).select("email").single();
      if(error||data?.email!==normalized)throw Error("Unconfirmed change");
      if(!await loadTestAccounts(normalized,!remove))throw Error("Unconfirmed allowlist");
      setTestEmail("");
    }catch{
      await loadTestAccounts();
      setTestAccountError("Change could not be confirmed. Review the refreshed list before retrying.");
    }finally{testAccountLock.current=false;setTestAccountBusy(false);}
  }

  useEffect(() => {
    loadCustomers();
  }, []);

  useEffect(() => {
    loadCourtSettings();
  }, [courtId]);

  async function loadCourtSettings() {
    const request=++courtRequest.current;
    setCourtReady(false);setCourtLoadError(false);
    if(!courtId)return false;
    try{
      const {data,error}=await supabaseAdmin.from("courts").select("hours_start,hours_end,status,hourly_rate,rate_editing_enabled,daily_rate_periods,advanced_rate_rules").eq("id",courtId).single();
      if(request!==courtRequest.current)return false;
      if(error||!data||!validMaintenanceMode(data.status)||!validCourtHours(data.hours_start.slice(0,5),data.hours_end.slice(0,5))||!validHourlyRate(data.hourly_rate)||typeof data.rate_editing_enabled!=="boolean")throw Error("Court settings unavailable");
      setCourtHoursStart(data.hours_start.slice(0,5));setCourtHoursEnd(data.hours_end.slice(0,5));setCourtStatus(data.status);setDraftMaintenance(data.status);
      setSavedHourlyRate(Number(data.hourly_rate));setDraftHourlyRate(String(data.hourly_rate));setRateSupported(data.rate_editing_enabled===true);
      setSavedRules(data.advanced_rate_rules);setDraftRules(data.advanced_rate_rules);setSavedPeriods(data.daily_rate_periods);setDraftPeriods(data.daily_rate_periods??[{start:Number(data.hours_start.slice(0,2)),end:Number(data.hours_end.slice(0,2)),rate:Number(data.hourly_rate)}]);setSavedHours([data.hours_start.slice(0,5),data.hours_end.slice(0,5)]);setCourtReady(true);return true;
    }catch{if(request===courtRequest.current){setCourtLoadError(true);setRateSupported(false);}return false;}
  }
  const walkReady=walkLoad==="ready"&&walkSnapshot?.courtId===operationalCourtId&&walkSnapshot?.date===walkInDate;
  const walkHours=walkReady?walkInChoices(walkSnapshot,operationalCourtId,walkInDate,todayStr(),walkClock):[];
  const walkDurations=walkInDurations(walkHours,walkInHour);
  const walkRate=walkReady?configuredDateSlotsPrice(walkSnapshot.court.hourly_rate,walkSnapshot.court.daily_rate_periods,walkSnapshot.court.advanced_rate_rules,walkInDate,Array.from({length:walkInDuration},(_,i)=>walkInHour+i)):NaN;
  const walkMaxDate=walkReady?addMonths(todayStr(),walkSnapshot.months):undefined;
  const walkCanSave=walkReady&&!walkInSaving&&!walkUncertain&&walkCashReceived&&!!walkInName.trim()&&Number.isFinite(walkRate)&&walkRate>0&&walkDurations.includes(walkInDuration);
  function openWalkIn(date=todayStr()){
    if(walkInLock.current)return;
    setWalkInDate(date<todayStr()?todayStr():date);setWalkInHour(-1);setWalkInDuration(1);
    setWalkSnapshot(null);setWalkLoad("loading");setWalkCashReceived(false);setWalkNotice("");setWalkInOpen(true);
  }
  useEffect(()=>{
    if(!walkInOpen||!operationalCourtId)return;
    let active=true,running=false;
    setWalkLoad("loading");setWalkSnapshot(null);setWalkCashReceived(false);
    async function refresh(){
      if(running||walkInLock.current)return;running=true;
      try{
        const [ct,slots,closures,settings]=await Promise.all([
          supabaseAdmin.from("courts").select("hours_start,hours_end,status,hourly_rate,daily_rate_periods,advanced_rate_rules,booking_enabled").eq("id",operationalCourtId).single(),
          supabaseAdmin.rpc("berry_calendar_availability",{p_court:operationalCourtId,p_date:walkInDate}),
          supabaseAdmin.from("closures").select("*",{count:"exact"}).or(`court_id.eq.${operationalCourtId},court_id.is.null`),
          supabaseAdmin.from("berry_booking_settings").select("advance_booking_months").eq("id",1).single()
        ]);
        const snapshot=validateWalkInSnapshot(operationalCourtId,walkInDate,ct,slots,closures,settings);
        if(active){setWalkSnapshot(snapshot);setWalkLoad("ready");setWalkClock(Date.now());}
      }catch{if(active){setWalkLoad("error");setWalkCashReceived(false);}}
      finally{running=false;}
    }
    refresh();const poll=setInterval(refresh,10000),tick=setInterval(()=>setWalkClock(Date.now()),1000);
    return()=>{active=false;clearInterval(poll);clearInterval(tick);};
  },[walkInOpen,operationalCourtId,walkInDate,walkRefresh]);
  useEffect(()=>{
    if(!walkInOpen)return;
    if(!walkHours.includes(walkInHour)){setWalkInHour(walkHours[0]??-1);setWalkInDuration(1);setWalkCashReceived(false);}
    else if(!walkDurations.includes(walkInDuration)){setWalkInDuration(1);setWalkCashReceived(false);}
  },[walkInOpen,walkHours.join(","),walkInHour,walkInDuration]);
  useEffect(()=>{setWalkCashReceived(false);},[walkInDate,walkInHour,walkInDuration,walkRate,walkInName,walkInPhone]);

  async function saveHourlyRate() {
    if (!courtId || !courtReady || !rateSupported || courtWriteLock.current) return;
    const rate=Number(draftHourlyRate);
    if (!/^\d+(\.\d{1,2})?$/.test(draftHourlyRate.trim()) || !validHourlyRate(rate)) {setRateMessage("Enter a positive rate with up to two decimal places within the supported payment storage range.");return;}
    if(rate===savedHourlyRate)return;
    if(!window.confirm("Change the hourly rate for new bookings to ₱"+rate.toFixed(2)+"? Existing payment quotations and bookings retain their recorded amounts."))return;
    courtWriteLock.current=true;setRateSaving(true);setRateMessage("");
    try {
      const {data,error}=await supabaseAdmin.from("courts").update({hourly_rate:rate}).eq("id",courtId).eq("hourly_rate",savedHourlyRate).eq("rate_editing_enabled",true).select("hourly_rate").single();
      if(error||Number(data?.hourly_rate)!==rate){setRateMessage("Rate change could not be confirmed. Check refreshed settings.");setWalkRefresh(v=>v+1);await loadCourtSettings();return;}
      setSavedHourlyRate(rate);setDraftHourlyRate(String(rate));setWalkRefresh(v=>v+1);setRateMessage("Hourly rate saved.");
    } catch {setRateMessage("Rate change could not be confirmed. Check refreshed settings.");setWalkRefresh(v=>v+1);await loadCourtSettings();}
    finally {courtWriteLock.current=false;setRateSaving(false);}
  }

  const [configCourtReady,setConfigCourtReady]=useState(false);
  const [configCourtLoadError,setConfigCourtLoadError]=useState(false);
  const [configRateSupported,setConfigRateSupported]=useState(false);
  const [configCourtHoursStart,setConfigCourtHoursStart]=useState("05:00");
  const [configCourtHoursEnd,setConfigCourtHoursEnd]=useState("23:00");
  const [configSavedHours,setConfigSavedHours]=useState(null);
  const [configSavedHourlyRate,setConfigSavedHourlyRate]=useState(null);
  const [configDraftHourlyRate,setConfigDraftHourlyRate]=useState("");
  const [configSavedPeriods,setConfigSavedPeriods]=useState(null);
  const [configDraftPeriods,setConfigDraftPeriods]=useState([]);
  const [configSavedRules,setConfigSavedRules]=useState([]);
  const [configDraftRules,setConfigDraftRules]=useState([]);
  const [configRateMessage,setConfigRateMessage]=useState("");
  const configRequest=useRef(0);
  const configContext=useRef(null);
  configContext.current=adminTab==="settings"&&settingsPage==="hours"?configCourtId:null;
  async function loadConfigCourtSettings(){
    if(!configCourtId||configContext.current!==configCourtId)return false;
    const request=++configRequest.current;
    setConfigCourtReady(false);setConfigCourtLoadError(false);setConfigRateSupported(false);
    if(!configCourtId)return false;
    try{
      const {data,error}=await supabaseAdmin.from("courts").select("hours_start,hours_end,hourly_rate,rate_editing_enabled,daily_rate_periods,advanced_rate_rules").eq("id",configCourtId).single();
      if(request!==configRequest.current||configContext.current!==configCourtId)return false;
      if(error||!data||!validCourtHours(data.hours_start.slice(0,5),data.hours_end.slice(0,5))||!validHourlyRate(data.hourly_rate)||!Array.isArray(data.advanced_rate_rules))throw Error("Configuration unavailable");
      setConfigCourtHoursStart(data.hours_start.slice(0,5));setConfigCourtHoursEnd(data.hours_end.slice(0,5));
      setConfigSavedHours([data.hours_start.slice(0,5),data.hours_end.slice(0,5)]);
      setConfigSavedHourlyRate(Number(data.hourly_rate));setConfigDraftHourlyRate(String(data.hourly_rate));
      setConfigSavedPeriods(data.daily_rate_periods);setConfigDraftPeriods(data.daily_rate_periods??[{start:Number(data.hours_start.slice(0,2)),end:Number(data.hours_end.slice(0,2)),rate:Number(data.hourly_rate)}]);
      setConfigSavedRules(data.advanced_rate_rules);setConfigDraftRules(data.advanced_rate_rules);setConfigRateSupported(data.rate_editing_enabled===true);setConfigCourtReady(true);return true;
    }catch{if(request===configRequest.current)setConfigCourtLoadError(true);return false;}
  }
  useEffect(()=>{
    if(adminTab==="settings"&&settingsPage==="hours"&&configCourtId){setConfigRateMessage("");loadConfigCourtSettings();}
    return()=>{configRequest.current++;};
  },[adminTab,settingsPage,configCourtId]);
  async function saveDailySchedule(){
    if(!configCourtId||configContext.current!==configCourtId||!configCourtReady||!configRateSupported||courtWriteLock.current||!configSavedHours)return;
    const periods=configDraftPeriods.map(p=>({start:Number(p.start),end:Number(p.end),rate:Number(p.rate)}));
    if(!validCourtHours(configCourtHoursStart,configCourtHoursEnd)||!validDailySchedule(periods,Number(configCourtHoursStart.slice(0,2)),Number(configCourtHoursEnd.slice(0,2)))){setConfigRateMessage("Pricing periods must cover operating hours exactly, without gaps or overlaps.");return;}
    if(!validAdvancedRates(configDraftRules,Number(configCourtHoursStart.slice(0,2)),Number(configCourtHoursEnd.slice(0,2)))){setConfigRateMessage("Special rates must be valid and non-overlapping.");return;}
    if(!confirm("Save operating hours and pricing for new bookings? Existing reservations retain their recorded amounts."))return;
    courtWriteLock.current=true;setRateSaving(true);setConfigRateMessage("");
    try{
      let query=supabaseAdmin.from("courts").update({hours_start:configCourtHoursStart,hours_end:configCourtHoursEnd,daily_rate_periods:periods,advanced_rate_rules:configDraftRules}).eq("id",configCourtId).eq("rate_editing_enabled",true).eq("hours_start",configSavedHours[0]+":00").eq("hours_end",configSavedHours[1]+":00");
      query=query.eq("advanced_rate_rules",JSON.stringify(configSavedRules));
      query=configSavedPeriods===null?query.is("daily_rate_periods",null):query.eq("daily_rate_periods",JSON.stringify(configSavedPeriods));
      const {data,error}=await query.select("id").single();
      if(error||!data?.id)throw Error("Save uncertain");
      setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);
      if(configContext.current!==configCourtId)return;
      if(!await loadConfigCourtSettings())throw Error("Readback failed");setConfigRateMessage("Pricing schedule saved.");
    }catch{setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);if(configContext.current===configCourtId){await loadConfigCourtSettings();setConfigRateMessage("Save could not be confirmed. Review refreshed settings.");}}
    finally{courtWriteLock.current=false;setRateSaving(false);}
  }
  async function saveCourtHours(){
    if(!courtId||!courtReady||courtWriteLock.current||!savedHours)return;
    if(!validCourtHours(courtHoursStart,courtHoursEnd)){setHoursNotice("Operating hours must include at least one full hourly slot and end by 11 PM.");return;}
    if(courtHoursStart===savedHours[0]&&courtHoursEnd===savedHours[1])return;
    if(!confirm("Change operating hours? Existing bookings and pending reservations are not cancelled. Check affected reservations before changing the schedule."))return;
    courtWriteLock.current=true;setSavingCourt(true);setCourtSaved(false);setHoursNotice("");
    try{
      const {data,error}=await supabaseAdmin.from("courts").update({hours_start:courtHoursStart,hours_end:courtHoursEnd}).eq("id",courtId).eq("hours_start",savedHours[0]+":00").eq("hours_end",savedHours[1]+":00").select("hours_start,hours_end").single();
      if(error||data?.hours_start?.slice(0,5)!==courtHoursStart||data?.hours_end?.slice(0,5)!==courtHoursEnd)throw Error("Change uncertain");
      setSavedHours([courtHoursStart,courtHoursEnd]);setCourtSaved(true);setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);setHoursNotice("Operating hours saved.");
    }catch{setHoursNotice("Hours change could not be confirmed. Review refreshed settings before retrying.");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);await loadCourtSettings();}
    finally{courtWriteLock.current=false;setSavingCourt(false);}
  }

  async function setMaintenanceMode(mode) {
    if(!courtId||!courtReady||courtWriteLock.current||!validMaintenanceMode(courtStatus)||!validMaintenanceMode(mode)||mode===courtStatus)return;
    if(!window.confirm("Change website access from "+MAINTENANCE_MODES[courtStatus]+" to "+MAINTENANCE_MODES[mode]+"? This affects customers on the live website. Existing bookings and payment records are retained."))return;
    courtWriteLock.current=true;setMaintenanceSaving(true);setMaintenanceNotice("");
    try{
      const {data,error}=await supabaseAdmin.from("courts").update({status:mode}).eq("id",courtId).eq("status",courtStatus).select("status").maybeSingle();
      if(error||data?.status!==mode)throw Error("Mode change uncertain");
      setCourtStatus(mode);setDraftMaintenance(mode);setMaintenanceNotice("Maintenance mode saved.");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);
    }catch{setMaintenanceNotice("Mode change could not be confirmed. Review the refreshed setting before trying again.");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);await loadCourtSettings();}
    finally{courtWriteLock.current=false;setMaintenanceSaving(false);}
  }

  useEffect(()=>{loadClosures();return()=>{++closureRequest.current;};},[operationalCourtId]);
  async function loadClosures(){
    const request=++closureRequest.current;setClosureState("loading");setClosures([]);
    if(!operationalCourtId)return false;
    try{
      const result=await supabaseAdmin.from("closures").select("*",{count:"exact"}).or(`court_id.eq.${operationalCourtId},court_id.is.null`).order("start_date",{ascending:true}).order("id");
      if(request!==closureRequest.current)return false;
      setClosures(completeFinancialRows(result,false));setClosureState("ready");return true;
    }catch{if(request===closureRequest.current)setClosureState("error");return false;}
  }
  async function addClosure(){
    if(closureLock.current||closureState!=="ready"||!operationalCourtId)return;
    let row;
    try{row=closureDraft(operationalCourtId,newClosureType,newClosureDate,newClosureStartTime,newClosureEndTime,newClosureDayOfWeek,newClosureReason,todayStr());}
    catch(e){setClosureNotice(e.message);return;}
    if(!confirm("Add this closure? Existing bookings and pending reservations are retained. Review affected reservations before closing the court."))return;
    closureLock.current=true;setClosureBusy(true);setClosureNotice("");
    try{
      const {data,error}=await supabaseAdmin.from("closures").insert(row).select("id").single();
      if(error||!data?.id)throw Error("Closure uncertain");
      setNewClosureDate("");setNewClosureStartTime("");setNewClosureEndTime("");setNewClosureReason("");setNewClosureOpen(false);
      setClosureNotice("Closure saved.");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);await loadClosures();
    }catch{setClosureState("error");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);setClosureNotice("Closure could not be confirmed. Refresh and review the list before retrying.");}
    finally{closureLock.current=false;setClosureBusy(false);}
  }
  async function deleteClosure(id){
    if(closureLock.current||closureState!=="ready"||!closures.some(c=>c.id===id&&(c.court_id===operationalCourtId||c.court_id===null)))return;
    if(!confirm("Remove this closure? Unreserved hours may become available to customers."))return;
    closureLock.current=true;setClosureBusy(true);setClosureNotice("");
    try{
      const {data,error}=await supabaseAdmin.from("closures").delete().eq("id",id).or(`court_id.eq.${operationalCourtId},court_id.is.null`).select("id").single();
      if(error||data?.id!==id)throw Error("Removal uncertain");
      setClosureNotice("Closure removed.");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);await loadClosures();
    }catch{setClosureState("error");setBookingRefresh(v=>v+1);setWalkRefresh(v=>v+1);setClosureNotice("Removal could not be confirmed. Refresh the list before retrying.");}
    finally{closureLock.current=false;setClosureBusy(false);}
  }

  async function loadCustomers(expectedId,expectedNote){
    const request=++customerRequest.current;
    try{
      const [users,notes,bookings]=await Promise.all([
        supabaseAdmin.from("users").select("id,name,email,phone,created_at,avatar_url,balance",{count:"exact"}).eq("is_admin",false).order("created_at",{ascending:false}),
        supabaseAdmin.rpc("berry_admin_customer_notes"),
        supabaseAdmin.from("bookings").select("id,user_id,total_amount",{count:"exact"}).neq("payment_status","test_void").not("user_id","is",null)
      ]);
      if(request!==customerRequest.current)return false;
      const merged=mergeCustomerDirectory(users,notes,bookings);
      setCustomers(merged);setCustomerLoadState("ready");
      return typeof expectedId!=="string"||merged.some(u=>u.id===expectedId&&(u.notes||"")===expectedNote);
    }catch{if(request===customerRequest.current)setCustomerLoadState("error");return false;}
  }

  async function saveCustomerNote(id,notes,previous){
    if(noteLock.current||customerActionLock.current||customerLoadState!=="ready")return false;
    if(typeof notes==="string"&&notes.length>10000){alert("Notes must be at most 10,000 characters.");return false;}
    let args;
    try{args=customerNoteArgs(customers,id,notes,previous);}catch{alert("Note change could not be confirmed. Refresh the customer record before retrying.");return false;}
    if(!args)return false;
    noteLock.current=true;customerActionLock.current=true;setSavingNoteId(id);
    try{
      const {data,error}=await supabaseAdmin.rpc("berry_admin_save_customer_note",args);
      if(error||data!==true)throw Error("Note change uncertain");
      if(!await loadCustomers(id,notes)){alert("Note change could not be confirmed. Refresh the customer record before retrying.");return false;}
      return true;
    }catch{alert("Note change could not be confirmed. Refresh the customer record before retrying.");await loadCustomers();return false;}
    finally{noteLock.current=false;customerActionLock.current=false;setSavingNoteId(null);}
  }

  async function adminCancelBooking(booking) {
    if(cancelBookingLock.current||!bookingSnapshotReady||booking.status!=="booked"||booking.bookings?.payment_status!=="paid"||!allBookings.some(b=>b.id===booking.id&&b.status==="booked")||booking.slot_date!==bookingDate)return;
    if (!confirm("Cancel this hourly reservation? This does not process a refund or credit.")) return;
    cancelBookingLock.current=true;setCancelBookingBusy(true);
    try{
      const {data,error}=await supabaseAdmin.from("booking_slots").update({status:"cancelled"}).eq("id",booking.id).eq("court_id",operationalCourtId).eq("slot_date",bookingDate).eq("start_time",booking.start_time).eq("end_time",booking.end_time).eq("status","booked").select("id").maybeSingle();
      if(error||data?.id!==booking.id)throw Error("Cancellation unconfirmed");
    }catch{alert("Cancellation could not be confirmed. Refresh and review the reservation before retrying.");}
    finally{setBookingRefresh(v=>v+1);setCancelBookingBusy(false);cancelBookingLock.current=false;}
  }

  async function addWalkIn(){
    if(walkInLock.current||!walkCanSave||!operationalCourtId||!walkInDurations(walkInChoices(walkSnapshot,operationalCourtId,walkInDate,todayStr()),walkInHour).includes(walkInDuration))return;
    const expected=walkRate;
    if(!Number.isFinite(expected)||expected<=0){setWalkNotice("Current rate unavailable. Refresh before recording cash.");return;}
    walkInLock.current=true;setWalkInSaving(true);setWalkNotice("");
    try{
      const {data,error}=await supabaseAdmin.rpc("berry_admin_walkin_multi_quoted",{
        p_court:operationalCourtId,p_date:walkInDate,p_hour:walkInHour,p_duration:walkInDuration,
        p_name:walkInName.trim(),p_phone:walkInPhone.trim()||null,p_expected:expected
      });
      if(error?.message==="Payment price changed"){setWalkCashReceived(false);setWalkLoad("loading");setWalkRefresh(v=>v+1);setWalkNotice("The hourly rate changed. Review the new cash total before saving.");return;}
      if(error||typeof data!=="string"||!data)throw Error("Booking result not confirmed");
      setWalkInOpen(false);setWalkInName("");setWalkInPhone("");setWalkCashReceived(false);
      setBookingDate(walkInDate);setBookingFilter("all");setSearch("");setAdminTab("bookings");setBookingRefresh(v=>v+1);
      setWalkNotice("Cash booking recorded. The selected date is displayed in Bookings.");
    }catch{
      setWalkUncertain(true);setWalkCashReceived(false);setWalkNotice("Booking could not be confirmed. Close this form, check the calendar and reload the page before attempting another cash booking.");
      setBookingDate(walkInDate);setBookingRefresh(v=>v+1);
    }finally{walkInLock.current=false;setWalkInSaving(false);}
  }

  const filteredBookings = allBookings.filter((b) => {
    if(b.slot_date!==bookingDate||b.bookings?.payment_status==="test_void"||(bookingFilter!=="all"&&b.status!==bookingFilter))return false;
    if (!search) return true;
    const name = b.bookings?.guest_name || b.bookings?.users?.name || "";
    const email = b.bookings?.users?.email || "";
    const q = search.toLowerCase();
    return name.toLowerCase().includes(q) || email.toLowerCase().includes(q);
  });

  const tabs = [
    { id: "dashboard", label: "Overview", icon: LayoutDashboard },
    { id: "bookings", label: "Bookings", icon: ListChecks },
    { id: "requests", label: "Payments", icon: ListChecks },
    { id: "events", label: "Events", icon: Calendar },
    { id: "rentals", label: "Paddle Rentals", icon: ListChecks },
    { id: "customers", label: "Customers", icon: Users },
    { id: "reports", label: "Revenue & Reports", icon: ListChecks },
    { id: "feedback", label: "Feedback", icon: MessageSquare },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="berry-admin-shell" style={{"--brand-primary":"var(--palette-deep-sage)","--brand-primary-dark":"var(--palette-deep-sage)","--brand-secondary-dark":"var(--palette-deep-sage)","--brand-secondary":"var(--palette-sage)"}}>
      <nav className="berry-admin-nav" aria-label="Administration"><p className="berry-admin-nav-label">WORKSPACE</p>
        {tabs.map((t) => (
          <Fragment key={t.id}>
          {t.id==="bookings"&&<p className="berry-admin-nav-label">DAILY OPERATIONS</p>}
          {t.id==="customers"&&<p className="berry-admin-nav-label">BUSINESS MANAGEMENT</p>}
          <button type="button"
            key={t.id}
            aria-current={adminTab===t.id?"page":undefined}
            disabled={customerActionBusy||!!savingNoteId} onClick={() => {setSettingsPage(null);setAdminTab(t.id);if(t.id==="customers")loadCustomers();}}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 8, cursor: "pointer", marginBottom: 4, background: adminTab === t.id ? "var(--palette-berry)" : "transparent", color: adminTab === t.id ? "var(--palette-white)" : "var(--palette-ink)", fontWeight: adminTab === t.id ? 600 : 400, fontSize: 14 }}
          >
            <t.icon size={16} />
            {t.label}
          </button>
          </Fragment>
        ))}
      </nav>

      <main className="berry-admin-main">
        {(["dashboard","bookings"].includes(adminTab)||(adminTab==="settings"&&settingsPage==="closures"))&&operationalCourts.filter(c=>c.booking_enabled===true).length>1&&<label className="cf-label">Operational court <select className="cf-input" value={operationalCourtId} disabled={walkInOpen||walkInSaving||walkUncertain||newClosureOpen||closureBusy||cancelBookingBusy} onChange={e=>{const id=e.target.value;if(walkInLock.current||closureLock.current||cancelBookingLock.current||walkInOpen||newClosureOpen||walkUncertain||!operationalCourts.some(c=>c.id===id&&c.booking_enabled===true))return;++closureRequest.current;setClosureState("loading");setClosures([]);setOperationalCourtId(id);setWalkSnapshot(null);setWalkCashReceived(false);setBookingRefresh(v=>v+1);}}>{operationalCourts.filter(c=>c.booking_enabled===true||c.id===operationalCourtId).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}

        {!walkInOpen&&walkNotice&&<p role="status">{walkNotice}</p>}
{walkInOpen ? (
              <StudioModal title={"Walk-in booking · "+(operationalCourts.find(c=>c.id===operationalCourtId)?.name||"Court 1")} busy={walkInSaving} onClose={()=>{if(!walkInSaving&&window.confirm("Discard unsaved booking details?"))setWalkInOpen(false);}}>
                <label className="cf-label" htmlFor="berry-field-walk-in-name">Customer name</label>
                <input id="berry-field-walk-in-name" className="cf-input" style={{ marginBottom: 12 }} value={walkInName} onChange={(e) => setWalkInName(e.target.value)} placeholder="Juan Dela Cruz" />
                <label className="cf-label" htmlFor="berry-field-walk-in-phone">Phone</label>
                <input id="berry-field-walk-in-phone" className="cf-input" style={{ marginBottom: 12 }} value={walkInPhone} onChange={(e) => setWalkInPhone(e.target.value)} placeholder="09XX XXX XXXX" />
                <label className="cf-label" htmlFor="berry-field-walk-in-date">Date</label>
                <input id="berry-field-walk-in-date" className="cf-input" style={{ marginBottom: 12 }} type="date" min={todayStr()} max={walkMaxDate} disabled={walkInSaving} value={walkInDate} onChange={(e) => {if(e.target.value){setWalkLoad("loading");setWalkCashReceived(false);setWalkInDate(e.target.value);}}} />
                <label className="cf-label" htmlFor="berry-field-walk-in-hour">Start hour</label>
                <select id="berry-field-walk-in-hour" className="cf-input" style={{ marginBottom: 12 }} value={walkInHour} disabled={walkInSaving||!walkHours.length} onChange={(e) => { setWalkInHour(Number(e.target.value)); setWalkInDuration(1);setWalkCashReceived(false); }}>
                  {!walkHours.length&&<option value={-1}>No available start time</option>}
                  {walkHours.map((h) => (
                    <option key={h} value={h}>{formatHourLabel(h)}</option>
                  ))}
                </select>
                <label className="cf-label" htmlFor="berry-field-walk-in-duration">Duration</label>
                <select id="berry-field-walk-in-duration" className="cf-input" style={{ marginBottom: 12 }} value={walkInDuration} disabled={walkInSaving||!walkDurations.length} onChange={(e) => {setWalkInDuration(Number(e.target.value));setWalkCashReceived(false);}}>
                  {walkDurations.map(n => <option key={n} value={n}>{n} {n === 1 ? "hour" : "hours"}</option>)}
                </select>
                <p role="status" style={{fontSize:13}}>{walkLoad==="error"?"Availability unavailable. Retrying automatically.":!walkReady?"Checking available hours…":!walkHours.length?"No eligible hours available on this date.":""}</p>
                {walkReady&&walkDurations.includes(walkInDuration)&&<><p style={{fontSize:13,marginBottom:12}}>End time: {formatHourLabel(walkInHour+walkInDuration)} · Cash total: {quoteLabel(walkRate)}</p><label style={{display:"flex",gap:8,marginBottom:16,fontSize:13}}><input type="checkbox" checked={walkCashReceived} disabled={walkInSaving||walkUncertain} onChange={e=>setWalkCashReceived(e.target.checked)}/>I have received the full cash amount.</label></>}
                {walkNotice&&<p role="alert">{walkNotice}</p>}
                {walkUncertain&&<p role="alert">Reload and verify the booking before recording another cash payment.</p>}
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="cf-btn" onClick={addWalkIn} disabled={!walkCanSave} style={{ height: 36, padding: "0 14px", borderRadius: 8, background: COLORS.pine, color: "#fff", fontSize: 13 }}>
                    {walkInSaving?"Saving…":"Save booking"}
                  </button>
                  <button className="cf-btn" disabled={walkInSaving} onClick={() => {if(window.confirm("Discard unsaved booking details?"))setWalkInOpen(false);}} style={{ height: 36, padding: "0 14px", borderRadius: 8, background: "none", fontSize: 13, color: COLORS.muted }}>
                    Cancel
                  </button>
                </div>
              </StudioModal>
            ) : null}
        {adminTab === "dashboard" && (
          <div>
            <OperationsHub key={operationalCourtId} courtId={operationalCourtId} courtName={operationalCourts.find(c=>c.id===operationalCourtId)?.name||"Court 1"} customers={customers} adminDisplayName={adminDisplayName} onPayments={()=>setAdminTab("requests")} onBookings={()=>{setBookingDate(todayStr());setBookingFilter("all");setSearch("");setAdminTab("bookings");}} onReports={()=>setAdminTab("reports")} onWalkIn={()=>openWalkIn(todayStr())} onSettings={()=>setAdminTab("settings")} />
            
          </div>
        )}

        {adminTab === "bookings" && (
          <div>
            <div className="berry-hub-heading"><div><h2 style={{fontSize:26,margin:"0 0 6px"}}>Bookings &amp; calendar</h2><p style={{color:COLORS.muted,margin:0}}>Manage hourly reservations by date · Philippine time</p></div><button className="cf-btn" style={{background:COLORS.pine,color:"#fff",padding:"12px 16px",borderRadius:8}} onClick={()=>openWalkIn(bookingDate)}>+ Walk-in booking</button></div>
            <section style={{background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:18,margin:"20px 0"}}>
              <div className="berry-hub-heading"><h3 style={{margin:0}}>Daily calendar</h3><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><button className="cf-btn" onClick={()=>setBookingDate(addDays(bookingDate,-1))}>Previous</button><input aria-label="Booking date" type="date" className="cf-input" style={{width:155}} value={bookingDate} onChange={e=>{if(e.target.value)setBookingDate(e.target.value);}}/><button className="cf-btn" onClick={()=>setBookingDate(addDays(bookingDate,1))}>Next</button><button className="cf-btn" onClick={()=>setBookingRefresh(v=>v+1)}>Refresh</button></div></div>
              {bookingSnapshotReady&&bookingAvailability&&bookingCourt?<><div className="berry-hub-slots">{adminScheduleMetrics(bookingCourt,allBookings.filter(b=>b.slot_date===bookingDate&&b.status==="booked"),bookingAvailability,[],bookingClosures,operationalCourtId,bookingDate).slots.map(({h,status})=>{const booked=status==="Booked";return <div key={h} style={{textAlign:"center",padding:12,borderRadius:6,background:({Booked:"#477a63",Reserved:"#e8c68d",Closed:"#a0a8af",Elapsed:"#e5e7eb",Available:"#cce8d5"})[status],color:booked?"#fff":COLORS.onyx}}>{formatHourLabel(h)}<br/><small>{status}</small></div>;})}</div><p style={{fontSize:12,color:COLORS.muted}}>Availability is a snapshot. Refresh before booking; final validation remains server-side.</p></>:<p role="status">{bookingLoad==="error"?"Calendar could not be loaded. Refresh to retry.":"Loading calendar…"}</p>}
            </section>
            <div className="berry-hub-heading" style={{marginBottom:16}}><h3 style={{margin:0}}>Hourly reservations</h3><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><input className="cf-input" style={{width:240,maxWidth:"100%"}} placeholder="Search name or email" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Reservation status" className="cf-input" style={{width:155}} value={bookingFilter} onChange={e=>setBookingFilter(e.target.value)}><option value="all">All statuses</option><option value="booked">Booked</option><option value="cancelled">Cancelled</option><option value="converted">Converted</option></select></div></div>
            {bookingSnapshotReady&&<div style={{background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:16,overflowX:"auto"}}>{filteredBookings.length===0?<p>No matching reservations for this date.</p>:
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: COLORS.muted, borderBottom: `1px solid ${COLORS.border}` }}>
                  <th style={{ padding: "8px 0" }}>Date / time</th>
                  <th>Customer</th>
                  <th>Court amount</th>
                  <th>Payment method</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.map((b) => {
                  const customerName = b.bookings?.guest_name || b.bookings?.users?.name || "—";
                  const cancelled = b.status === "cancelled";
                  const booked = b.status === "booked";
                  const statusLabel = ({booked:"Booked",cancelled:"Cancelled",converted:"Converted to balance"})[b.status] || b.status || "Unknown";
                  const methodLabel = ({qrph:"QR Ph",gcash:"GCash",balance:"Account balance",cash:"Cash",manual:"Manual payment"})[b.bookings?.payment_method] || b.bookings?.payment_method || "—";
                  return (
                    <tr key={b.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                      <td style={{ padding: "10px 0" }}>{b.slot_date} · {formatHourLabel(Number(b.start_time.slice(0, 2)))} – {formatHourLabel(Number(b.end_time.slice(0, 2)))}</td>
                      <td>{customerName}</td>
                      <td>₱{b.price}</td>
                      <td>{methodLabel}</td>
                      <td>
                        <span style={{ background: booked ? COLORS.successBg : cancelled ? COLORS.dangerBg : COLORS.warnBg, color: booked ? COLORS.success : cancelled ? COLORS.danger : COLORS.warn, fontSize: 11, padding: "2px 8px", borderRadius: 6 }}>
                          {statusLabel}
                        </span>
                      </td>
                      <td>
                        {booked && (
                          <button
                            className="cf-btn"
                            disabled={cancelBookingBusy||b.bookings?.payment_status!=="paid"}
                            onClick={() => adminCancelBooking(b)}
                            style={{ height: 28, padding: "0 10px", borderRadius: 6, border: `1px solid ${COLORS.border}`, background: "transparent", fontSize: 12, color: COLORS.danger }}
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>}</div>}
          </div>
        )}

        {adminTab === "events" && <AdminEvents courtId={courtId} />}
        {adminTab === "rentals" && <PaddleRentalAdmin />}
        {adminTab === "reports" && <RevenueReports courtId={courtId} />}
        {adminTab === "customers" && <CustomerDirectory customers={customers} search={customerSearch} setSearch={setCustomerSearch} saveNote={saveCustomerNote} savingNoteId={savingNoteId} onChanged={loadCustomers} loadState={customerLoadState} actionLock={customerActionLock} actionBusy={customerActionBusy} setActionBusy={setCustomerActionBusy} actionUncertain={customerActionUncertain} setActionUncertain={setCustomerActionUncertain} />}

        {adminTab === "requests" && <PaymentVerification customers={customers} courtId={courtId} />}
        {adminTab === "feedback" && <FeedbackInbox />}
        {adminTab === "settings" && (
          <div className="berry-settings"><header><h2 style={{fontSize:26,margin:"0 0 6px"}}>Settings</h2><p style={{color:COLORS.muted,margin:"0 0 24px"}}>Manage how your court operates.</p></header>
{!settingsPage?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,280px),1fr))",gap:16}}>
{[["booking","Booking preferences","Choose how customers reserve your court.",Calendar,bookingMode==="automatic"?"Automatic booking":bookingMode==="manual_approval"?"Manual payment verification":bookingMode==="admin_only"?"Admin-only booking":"View settings"],["payments","Payment methods","Choose where customers send payments.",CreditCard,"Manage payments"],["hours","Calendar Configuration","Manage court availability, operating hours, pricing and advance booking.",Clock,courtReady?courtHoursStart+" – "+courtHoursEnd:"Unavailable"],["closures","Scheduled closures","Plan private events, tournaments and other closures.",Calendar,closureState==="ready"?closures.length+" scheduled":"Unavailable"],["maintenance","Maintenance mode","Temporarily limit access to the website.",Lock,courtReady?MAINTENANCE_MODES[courtStatus]:"Unavailable"],["email","Email announcements","Manage paddle rental launch subscribers and announcements.",Bell,"Manage announcements"]].map(([id,name,description,Icon,status])=><button key={id} type="button" className="cf-btn" onClick={()=>{setSettingsPage(id);if(id==="hours"||id==="maintenance")loadCourtSettings();if(id==="maintenance")setMaintenanceNotice("");if(id==="closures")loadClosures();}} style={{display:"flex",flexDirection:"column",alignItems:"stretch",textAlign:"left",gap:12,padding:22,background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,minHeight:170,color:COLORS.onyx}}><span style={{display:"grid",placeItems:"center",width:44,height:44,borderRadius:10,background:COLORS.pineLight,color:COLORS.pine}}><Icon size={23}/></span><strong style={{fontSize:17}}>{name}</strong><span style={{fontSize:14,color:COLORS.muted,flex:1}}>{description}</span><span style={{display:"flex",justifyContent:"space-between",alignItems:"center",borderTop:"1px solid "+COLORS.border,paddingTop:12,fontSize:13}}>{status}<ChevronRight size={16}/></span></button>)}</div>:<button type="button" className="cf-btn" disabled={rateSaving} onClick={()=>{setConfigCourtId(null);setSettingsPage(null);loadCourtSettings();}} style={{display:"flex",alignItems:"center",gap:8,marginBottom:20,padding:"10px 14px",border:"1px solid "+COLORS.border,borderRadius:8,background:"#fff"}}><ChevronLeft size={16}/> All settings</button>}
{settingsPage==="booking"&&<><section style={{ background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 16, marginBottom: 24, maxWidth: 760 }}>
              <h2 style={{ fontSize: 20, color: COLORS.onyx, margin: "0 0 8px" }}>Booking mode</h2>
              <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 16 }}>Manage how customers reserve your court.</p>
              {bookingModeError ? <p role="alert">Unable to load booking mode. Reopen Settings to retry.</p> : !bookingMode ? <p>Loading current mode...</p> : null}
              {[
                ["automatic", "Automatic booking", "Customers select schedules and complete available checkout options."],
                ["manual_approval", "Manual payment verification", "Customers send payment and staff verify receipt before confirming."],
                ["admin_only", "Admin-only booking", "Customers view availability; staff create reservations."]
              ].map(([value, label, description]) => (
                <label key={value} style={{ display: "flex", gap: 12, alignItems: "flex-start", border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 12, marginBottom: 8 }}>
                  <input type="radio" name="booking-mode-preview" checked={draftMode === value} disabled={modeSaving||bookingModeError||!bookingMode} onChange={()=>setDraftMode(value)} />
                  <span><strong>{label}{bookingMode === value ? " — Current" : ""}</strong><span style={{ display: "block", fontSize: 13, color: COLORS.muted, marginTop: 4 }}>{description}</span></span>
                </label>
              ))}
              <p style={{fontSize:12,color:COLORS.muted,marginTop:12}}>Changes apply to new reservations only. Enable a payment method before selecting manual mode. Automatic gateway payments are currently unavailable.</p>
              {modeMessage&&<p role="status">{modeMessage}</p>}
              <button className="cf-btn" disabled={modeSaving||bookingModeError||!bookingMode||!draftMode||draftMode===bookingMode} onClick={saveBookingMode} style={{background: COLORS.pine, color: "#fff",padding:"10px 14px",borderRadius:8,opacity:modeSaving||bookingModeError||draftMode===bookingMode?0.5:1}}>{modeSaving?"Saving...":"Save booking mode"}</button>
            </section>
            </>}
{settingsPage==="payments"&&<><h3 style={{marginBottom:16}}>Payment methods</h3><PaymentSettings courtId={courtId}/></>}
{settingsPage==="email"&&<section className="berry-rental-workspace berry-rental-email-settings"><h3>Email announcements</h3><div className="berry-rental-email-grid"><PaddleLaunchSubscribersAdmin/><PaddleLaunchCampaignAdmin/></div></section>}
{settingsPage==="hours"&&<><h3>Calendar Configuration</h3><div className="berry-court-layout"><section className="berry-court-availability"><h3>Court availability</h3>{configListError&&<p role="alert">Court availability unavailable.</p>}{COURTS.map(c=>{const row=configCourts.find(r=>r.name===c.name);return <div className="berry-court-availability-row" key={c.id}><span>{c.name}</span><input type="checkbox" role="switch" aria-label={c.name+" availability"} checked={row?.booking_enabled===true} disabled onChange={e=>changeCourtActivation(row,e.target.checked)}/><button className="cf-btn" disabled={!row?.booking_enabled||rateSaving} onClick={()=>{setConfigCourtReady(false);setConfigCourtId(row.id);}}>Configure ›</button></div>})}<p>Activation controls remain locked until the compatible release is verified.</p>{activationNotice&&<p role="status">{activationNotice}</p>}</section>{configCourtId&&<section className="berry-court-config"><div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h3>{configCourts.find(c=>c.id===configCourtId)?.name} Configuration</h3><button className="cf-btn" aria-label="Close configuration" disabled={rateSaving} onClick={()=>setConfigCourtId(null)}>×</button></div><CourtPricingEditor open={configCourtHoursStart} close={configCourtHoursEnd} setOpen={setConfigCourtHoursStart} setClose={setConfigCourtHoursEnd} periods={configDraftPeriods} setPeriods={setConfigDraftPeriods} rules={configDraftRules} setRules={setConfigDraftRules} disabled={!configCourtReady||!configRateSupported||rateSaving||savingCourt} saving={rateSaving} onSave={saveDailySchedule}/>{!configRateSupported&&<p>Rate editing is locked until the compatible pricing release is enabled.</p>}{configRateMessage&&<p role="status">{configRateMessage}</p>}{configCourtLoadError&&<p role="alert">Court settings unavailable. <button className="cf-btn" onClick={loadConfigCourtSettings}>Refresh settings</button></p>}<p>Existing reservations retain their recorded amounts.</p></section>}</div><section style={{background:COLORS.card,border:`1px solid ${COLORS.border}`,borderRadius:10,padding:20,marginBottom:24,maxWidth:760}}><h2 style={{fontSize:20,color:COLORS.onyx,margin:"0 0 8px"}}>Advance booking</h2><p style={{fontSize:13,color:COLORS.muted}}>Choose how far ahead customers can reserve. Existing reservations stay unchanged.</p><label style={{display:"block",marginTop:16,fontSize:13}}>Booking window<select disabled={savedMonths===null||bookingModeError||windowSaving} value={draftMonths} onChange={e=>setDraftMonths(Number(e.target.value))} style={{display:"block",marginTop:8,padding:10,border:`1px solid ${COLORS.border}`,borderRadius:8,width:"100%",maxWidth:260}}>{Array.from({length:12},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"month":"months"}</option>)}</select></label><p style={{fontSize:13,color:COLORS.muted,margin:"12px 0"}}>Bookable through {formatJoinDate(addMonths(todayStr(),draftMonths)+"T00:00:00")}</p><button className="cf-btn" disabled={savedMonths===null||bookingModeError||windowSaving||draftMonths===savedMonths} onClick={saveBookingWindow} style={{background: COLORS.pine, color: "#fff",padding:"10px 14px",borderRadius:8}}>{windowSaving?"Saving…":"Save booking window"}</button>{windowMessage&&<p role="status">{windowMessage}</p>}</section>

            </>}
{settingsPage==="maintenance"&&<><div style={{ background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 16, marginBottom: 20, maxWidth: 640 }}>
              <p style={{ fontSize: 13, fontWeight: 500, color: COLORS.onyx, margin: "0 0 12px" }}>Maintenance mode</p>
              {[
                { value: "active", label: "Off", desc: "Site operates normally." },
                { value: "maintenance_booking", label: "Admin View", desc: "Public visitors see maintenance while this authorized admin can privately test the customer website." },
                { value: "maintenance_full", label: "Full Maintenance", desc: "Customer website and accounts are locked. Admin dashboard remains accessible." },
                { value: "maintenance_login_only", label: "Login Only", desc: "Customers can log in and view their account. Booking is disabled." },
              ].map((opt, i) => (
                <label
                  key={opt.value}
                  style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 0", borderTop: i === 0 ? "none" : `1px solid ${COLORS.border}`, cursor: "pointer" }}
                >
                  <input type="radio" name="maintenanceMode" checked={courtReady&&draftMaintenance===opt.value} disabled={!courtReady||maintenanceSaving||savingCourt||rateSaving} onChange={() => setDraftMaintenance(opt.value)} style={{ marginTop: 2 }} />
                  <span>
                    <p style={{ fontSize: 13, fontWeight: 500, color: COLORS.onyx, margin: "0 0 2px" }}>{opt.label}{courtReady&&courtStatus===opt.value?" — Current":""}</p>
                    <p style={{ fontSize: 11, color: COLORS.muted, margin: 0 }}>{opt.desc}</p>
                  </span>
                </label>
              ))}
              {!courtReady&&<p role="status">{courtLoadError?"Current mode unavailable.":"Loading current mode…"}</p>}
              <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}><button className="cf-btn" disabled={!courtReady||maintenanceSaving||savingCourt||rateSaving||draftMaintenance===courtStatus||!validMaintenanceMode(draftMaintenance)} onClick={()=>setMaintenanceMode(draftMaintenance)}>{maintenanceSaving?"Saving…":"Apply maintenance mode"}</button><button className="cf-btn" disabled={maintenanceSaving||savingCourt||rateSaving} onClick={loadCourtSettings}>Refresh current mode</button></div>
              <p role="status" style={{fontSize:12,color:COLORS.muted}}>{maintenanceNotice||"Selecting a mode does not change website access until you apply and confirm it."}</p>
            </div>
            <div style={{background:"#fff",border:`1px solid ${COLORS.border}`,borderRadius:10,padding:16,maxWidth:640}}>
              <h3 style={{margin:"0 0 8px",fontSize:14}}>Authorized test accounts</h3>
              <p style={{fontSize:12,color:COLORS.muted}}>Manage approved customer emails for Admin View during booking maintenance. Changes affect the shared allowlist.</p>
              {testAccountState!=="ready"&&<p role="status">{testAccountState==="loading"?"Loading approved accounts…":"Approved accounts unavailable."}</p>}
              <button className="cf-btn" disabled={testAccountBusy||testAccountState==="loading"} onClick={loadTestAccounts}>Refresh approved accounts</button>
              {testAccountState==="ready"&&testAccounts.map(account=><div key={account.email} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"10px 0",borderBottom:`1px solid ${COLORS.border}`}}><span style={{overflowWrap:"anywhere"}}>{account.email}</span><button className="cf-btn" disabled={testAccountBusy||testAccountState!=="ready"} onClick={()=>changeTestAccount(account.email,true)}>Remove</button></div>)}
              <form onSubmit={e=>{e.preventDefault();changeTestAccount(testEmail);}} style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:12}}>
                <input type="email" required value={testEmail} onChange={e=>setTestEmail(e.target.value)} placeholder="Test account email" style={{flex:1,minWidth:160,padding:10,border:`1px solid ${COLORS.border}`,borderRadius:8}}/>
                <button className="cf-btn" disabled={testAccountBusy||testAccountState!=="ready"} style={{background:COLORS.pine,color:"#fff",padding:"8px 14px",borderRadius:8}}>Add test account</button>
              </form>
              {testAccountError&&<p role="alert" style={{fontSize:12,color:"#b91c1c"}}>{testAccountError}</p>}
            </div>
            </>}
{settingsPage==="closures"&&<><h3 style={{margin:"24px 0 12px"}}>Scheduled closures</h3>{closureNotice&&<p role="status">{closureNotice}</p>}{closureState!=="ready"&&<p role="status">{closureState==="error"?"Closures unavailable.":"Loading closures…"} <button className="cf-btn" disabled={closureBusy} onClick={loadClosures}>Refresh closures</button></p>}{closureState==="ready"&&closures.length===0&&<p style={{color:COLORS.muted}}>No scheduled closures.</p>}
            {closureState==="ready"&&closures.map((c) => {
              const label =
                c.type === "recurring_weekly"
                  ? `Every ${c.day_of_week}`
                  : c.type === "partial_time"
                  ? `${c.start_date} · ${c.start_time?.slice(0, 5)}–${c.end_time?.slice(0, 5)}`
                  : c.end_date&&c.end_date!==c.start_date?`${c.start_date} – ${c.end_date}`:c.start_date;
              return (
                <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: "12px 16px", marginBottom: 8, background: "#fff" }}>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 500, color: COLORS.onyx, margin: "0 0 2px" }}>{label}</p>
                    <p style={{ fontSize: 12, color: COLORS.muted, margin: 0 }}>{c.reason}</p>
                  </div>
                  <button className="cf-btn" disabled={closureBusy} onClick={() => deleteClosure(c.id)} style={{ background: "none" }} aria-label="Remove closure">
                    <Trash2 size={15} color={COLORS.muted} />
                  </button>
                </div>
              );
            })}

            {newClosureOpen ? (
              <div style={{ background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 16, marginTop: 8, maxWidth: 640 }}>
                <label className="cf-label" htmlFor="berry-field-new-closure-type">Type</label>
                <select id="berry-field-new-closure-type" className="cf-input" style={{ marginBottom: 12 }} value={newClosureType} onChange={(e) => setNewClosureType(e.target.value)}>
                  <option value="single_date">Single date (full day)</option>
                  <option value="partial_time">Partial time range</option>
                  <option value="recurring_weekly">Recurring weekly</option>
                </select>

                {(newClosureType === "single_date" || newClosureType === "partial_time") && (
                  <>
                    <label className="cf-label" htmlFor="berry-field-new-closure-date">Date</label>
                    <input id="berry-field-new-closure-date" className="cf-input" style={{ marginBottom: 12 }} type="date" min={todayStr()} disabled={closureBusy} value={newClosureDate} onChange={(e) => setNewClosureDate(e.target.value)} />
                  </>
                )}

                {newClosureType === "partial_time" && (
                  <>
                    <label className="cf-label" htmlFor="berry-field-new-closure-start-time">From</label>
                    <input id="berry-field-new-closure-start-time" className="cf-input" style={{ marginBottom: 12 }} type="time" value={newClosureStartTime} onChange={(e) => setNewClosureStartTime(e.target.value)} />
                    <label className="cf-label" htmlFor="berry-field-new-closure-end-time">To</label>
                    <input id="berry-field-new-closure-end-time" className="cf-input" style={{ marginBottom: 12 }} type="time" value={newClosureEndTime} onChange={(e) => setNewClosureEndTime(e.target.value)} />
                  </>
                )}

                {newClosureType === "recurring_weekly" && (
                  <>
                    <label className="cf-label" htmlFor="berry-field-new-closure-day-of-week">Day of week</label>
                    <select id="berry-field-new-closure-day-of-week" className="cf-input" style={{ marginBottom: 12 }} value={newClosureDayOfWeek} onChange={(e) => setNewClosureDayOfWeek(e.target.value)}>
                      {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </>
                )}

                <label className="cf-label" htmlFor="berry-field-new-closure-reason">Reason (shown to customers)</label>
                <select id="berry-field-new-closure-reason" className="cf-input" aria-label="Public reason for closure" style={{ marginBottom: 12 }} value={newClosureReason} onChange={(e) => setNewClosureReason(e.target.value)}>
                  <option value="">Select a reason</option>
                  {["Private event", "Exclusive booking", "Tournament", "Open play", "Maintenance", "Holiday", "Other"].map(reason => <option key={reason} value={reason}>{reason}</option>)}
                </select>
                {newClosureReason && <p style={{fontSize:12,color:COLORS.muted,marginBottom:12}}>Public notice: Court closed {newClosureType==="partial_time"?"during selected hours":"for the day"} due to: {newClosureReason}.</p>}
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="cf-btn" disabled={closureBusy||closureState!=="ready"||!newClosureReason} onClick={addClosure} style={{ height: 36, padding: "0 14px", borderRadius: 8, background: COLORS.pine, color: "#fff", fontSize: 13 }}>
                    Add closure
                  </button>
                  <button className="cf-btn" disabled={closureBusy} onClick={() => setNewClosureOpen(false)} style={{ height: 36, padding: "0 14px", borderRadius: 8, background: "none", fontSize: 13, color: COLORS.muted }}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button className="cf-btn" disabled={closureBusy||closureState!=="ready"} onClick={() => setNewClosureOpen(true)} style={{ marginTop: 8, height: 38, padding: "0 16px", borderRadius: 8, border: `1px solid ${COLORS.border}`, background: "transparent", fontSize: 13, color: COLORS.onyx, display: "flex", alignItems: "center", gap: 6 }}>
                <Plus size={14} /> Add closure
              </button>
            )}
            </>}
          </div>
        )}
      </main>
    </div>
  );
}

function AdminApp() {
  const [checking, setChecking] = useState(true);
  const [authorized, setAuthorized] = useState(null);
  const adminSession=useRef({id:null,generation:0});
  const adminActionLock=useRef(false);
  const adminCheckRequest=useRef(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [courtId, setCourtId] = useState(null);

  async function checkAdmin() {
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser();
    const userId = authData?.user?.id;
    if (authError || !userId || authData.user.is_anonymous) return null;

    const { data, error: profileError } = await supabaseAdmin
      .from("users")
      .select("is_admin")
      .eq("id", userId)
      .single();

    return !profileError && data?.is_admin === true ? userId : null;
  }

  useEffect(() => {
    supabase
      .from("courts")
      .select("id")
      .eq("name","Court 1")
      .single()
      .then(({ data }) => {
        if (data) setCourtId(data.id);
      });
  }, []);

  async function refreshAdmin(){
    if(adminActionLock.current)return;
    const request=++adminCheckRequest.current;
    const identity=adminSession.current;
    if(!identity.id){setAuthorized(null);setChecking(false);return;}
    try{
      const id=await checkAdmin();
      if(request!==adminCheckRequest.current||adminSession.current!==identity)return;
      setAuthorized(id&&id===identity.id?id:null);
    }catch{if(request===adminCheckRequest.current&&adminSession.current===identity)setAuthorized(null);}
    finally{if(request===adminCheckRequest.current&&adminSession.current===identity)setChecking(false);}
  }
  useEffect(()=>{
    let active=true,timer;
    const {data:listener}=supabaseAdmin.auth.onAuthStateChange((_event,session)=>{
      if(!active)return;
      const id=session?.user?.id??null;
      if(adminSession.current.id!==id){
        adminSession.current={id,generation:adminSession.current.generation+1};
        ++adminCheckRequest.current;setAuthorized(null);setChecking(!!id);
      }
      clearTimeout(timer);
      if(!id){setChecking(false);return;}
      timer=setTimeout(()=>{if(active)refreshAdmin();},0);
    });
    const poll=setInterval(refreshAdmin,30000);
    window.addEventListener("focus",refreshAdmin);
    return()=>{active=false;++adminCheckRequest.current;clearTimeout(timer);clearInterval(poll);listener.subscription.unsubscribe();window.removeEventListener("focus",refreshAdmin);};
  },[]);
  async function handleAdminLogin(e){
    e.preventDefault();if(adminActionLock.current)return;
    adminActionLock.current=true;++adminCheckRequest.current;setError("");setLoading(true);
    let identity=null;
    try{
      const {data,error:signInError}=await supabaseAdmin.auth.signInWithPassword({email:email.trim(),password});
      if(signInError||!data?.session||!data.user?.id||data.session.user?.id!==data.user.id)throw Error("Unable to sign in. Check your credentials.");
      identity=adminSession.current;
      if(identity.id!==data.user.id)return;
      const request=++adminCheckRequest.current;
      const id=await checkAdmin();
      if(adminSession.current!==identity||request!==adminCheckRequest.current)return;
      if(id!==identity.id){
        setAuthorized(null);
        const {error:logoutError}=await supabaseAdmin.auth.signOut({scope:"local"});
        if(logoutError)throw logoutError;
        if(adminSession.current===identity){adminSession.current={id:null,generation:identity.generation+1};++adminCheckRequest.current;}
        setError("This account does not have admin access.");return;
      }
      setPassword("");setAuthorized(id);
    }catch{setError("Unable to sign in to the administrator account. Check your credentials and connection.");}
    finally{
      adminActionLock.current=false;setLoading(false);
      if(adminSession.current.id&&adminSession.current!==identity){await refreshAdmin();}
      else setChecking(false);
    }
  }
  async function handleAdminLogout(){
    if(adminActionLock.current)return;
    adminActionLock.current=true;++adminCheckRequest.current;setLoading(true);setError("");
    const identity=adminSession.current;
    let failed=false;
    try{
      const {error}=await supabaseAdmin.auth.signOut({scope:"local"});
      if(error)throw error;
      if(adminSession.current===identity){adminSession.current={id:null,generation:identity.generation+1};}
      ++adminCheckRequest.current;setAuthorized(null);setPassword("");
    }catch{failed=true;setError("Unable to log out. Please try again.");}
    finally{
      adminActionLock.current=false;setLoading(false);
      if(adminSession.current.id&&(failed||adminSession.current!==identity))await refreshAdmin();
      else setChecking(false);
    }
  }

  if (checking) {
    return <div style={{ padding: 40, fontFamily: "'Inter', sans-serif" }}>Loading...</div>;
  }

  if (!authorized) {
    return (
      <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: "var(--palette-blush)", padding:24, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 400, maxWidth:"100%", background: "#fff", border:"1px solid var(--palette-sage)", borderRadius: 16, padding: 32, boxShadow:"0 12px 40px #343D380d" }}>
          <p style={{ fontFamily: "var(--font-display)", fontSize: 24, color: "var(--palette-ink)", marginBottom: 8, lineHeight:1.3 }}>The Berry Smash admin</p>
          <p style={{ fontSize: 13, color: "var(--palette-deep-sage)", marginBottom: 28, lineHeight:1.5 }}>Staff access only.</p>
          <form onSubmit={handleAdminLogin}>
            {error && (
              <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                {error}
              </div>
            )}
            <label className="cf-label" htmlFor="admin-email">Email</label>
            <input className="cf-input" style={{ marginBottom: 20 }} id="admin-email" autoComplete="username" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="cf-label" htmlFor="admin-password">Password</label>
            <input className="cf-input" style={{ marginBottom: 24 }} id="admin-password" autoComplete="current-password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button
              type="submit"
              className="cf-btn"
              disabled={loading}
              style={{ width: "100%", height: 46, borderRadius: 8, background: "var(--palette-deep-sage)", color: "#fff", fontSize: 14, fontWeight: 500, opacity: loading ? 0.6 : 1 }}
            >
              {loading ? "Please wait..." : "Log in"}
            </button>
          </form>
          <style>{`
            .cf-btn { cursor: pointer; border: none; font-family: inherit; }
            .cf-input { width: 100%; height: 40px; border-radius: 8px; border: 1px solid ${COLORS.border}; padding: 0 12px; font-size: 14px; box-sizing: border-box; background: #fff; font-family: inherit; }
            .cf-label { font-size: 12px; color: ${COLORS.muted}; display: block; margin-bottom: 8px; }
          `}</style>
        </div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", color: COLORS.text }}>
      <style>{`
        .cf-btn { cursor: pointer; border: none; font-family: inherit; }
        .cf-input { width: 100%; height: 40px; border-radius: 8px; border: 1px solid ${COLORS.border}; padding: 0 12px; font-size: 14px; box-sizing: border-box; background: #fff; font-family: inherit; }
        .cf-label { font-size: 12px; color: ${COLORS.muted}; display: block; margin-bottom: 4px; }
      `}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 32px", background:"var(--palette-white)", borderBottom: `1px solid ${COLORS.border}` }}>
        <div style={{ fontFamily: "var(--font-display)", fontSize: 20, color: COLORS.onyx, letterSpacing: 0.5 }}>The Berry Smash admin</div>
        <button className="cf-btn" disabled={loading} onClick={handleAdminLogout} style={{ background: "none", fontSize: 13, color: COLORS.muted }}>
          {loading?"Logging out…":"Log out"}
        </button>
      </div>
      <style>{`
dialog::backdrop{background:#102b3599}
.berry-overview-card{transition:box-shadow .15s,border-color .15s}.berry-overview-card:hover{border-color:var(--palette-deep-sage)!important;box-shadow:0 5px 18px #142e3212}.berry-overview-card:focus-visible{outline:2px solid var(--palette-deep-sage);outline-offset:3px}
.berry-admin-shell{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:calc(100vh - 65px);width:100%;max-width:none}
.berry-admin-nav{background:var(--palette-blush);border-right:1px solid var(--palette-sage);padding:26px 16px;min-width:0}
.berry-admin-nav-label{font-size:10px;letter-spacing:1.4px;color:var(--palette-deep-sage);margin:26px 14px 12px}.berry-admin-nav-label:first-child{margin-top:0}.berry-admin-nav button:hover{background:var(--palette-sage)!important;color:var(--palette-ink)!important}.berry-admin-nav button[aria-current="page"]:hover{background:var(--palette-berry)!important;color:#fff!important}.berry-admin-nav button:focus-visible{outline:2px solid var(--palette-deep-sage);outline-offset:2px}
.berry-admin-nav button{width:100%;border:0;text-align:left;font-family:inherit;white-space:nowrap}
.berry-admin-main{min-width:0;padding:32px;overflow-x:auto;background:var(--palette-blush)}
.berry-admin-main section,.berry-admin-main details{box-sizing:border-box}
.berry-admin-main p{line-height:1.55;margin-block:8px 12px}.berry-admin-main h2,.berry-admin-main h3,.berry-admin-main h4{line-height:1.35;margin-bottom:10px}.berry-admin-main label{line-height:1.5}.berry-admin-main label>strong{display:block;margin-bottom:6px}.berry-admin-main .cf-label{margin-bottom:8px}.berry-admin-main .cf-input{min-height:42px}.berry-admin-main p+table{margin-top:12px}.berry-admin-main p+.cf-btn{margin-top:6px}.berry-admin-main p.berry-help{font-size:12px;line-height:1.6;color:var(--palette-deep-sage);margin:10px 0 14px}
.berry-settings{max-width:1100px}
.berry-settings-group{background:#fff;border:1px solid ${COLORS.border};border-radius:12px;margin-bottom:16px;overflow:hidden}
.berry-settings-group>summary{cursor:pointer;list-style:none;padding:20px 48px 20px 22px;position:relative}
.berry-settings-group>summary::-webkit-details-marker{display:none}
.berry-settings-group>summary:after{content:"+";position:absolute;right:22px;top:24px;font-size:22px;color:${COLORS.pine}}
.berry-settings-group[open]>summary:after{content:"−"}
.berry-settings-group>summary strong{display:block;font-size:16px;margin-bottom:5px}
.berry-settings-group>summary span{font-size:13px;color:${COLORS.muted}}
.berry-settings-body{padding:22px;border-top:1px solid ${COLORS.border};background:#f8faf9}
.berry-settings-body .cf-btn:disabled{cursor:not-allowed;opacity:.55}
@media(max-width:760px){.berry-settings-body{padding:12px}.berry-settings-group>summary{padding:16px 42px 16px 16px}}
.berry-payment-workspace{display:grid;grid-template-columns:minmax(190px,0.8fr) minmax(0,2.2fr);gap:16px;align-items:start}
.berry-payment-detail{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px}
@media(max-width:1100px){.berry-payment-detail{grid-template-columns:1fr}}
@media(max-width:760px){.berry-payment-workspace{grid-template-columns:1fr}}
.berry-directory-table{width:100%;border-collapse:collapse;font-size:13px;text-align:left;min-width:760px}
.berry-directory-table th{font-size:11px;font-weight:600;color:${COLORS.muted};background:${COLORS.ivory};padding:12px}
.berry-directory-table td{padding:16px 12px;border-bottom:1px solid ${COLORS.border};vertical-align:middle}
.berry-directory-table tbody tr:hover{background:#f6f9f7}
.berry-hub-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.berry-hub-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.berry-hub-columns{display:grid;grid-template-columns:1.4fr 1fr;gap:16px}
.berry-hub-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px;margin:16px 0}
@media(max-width:760px){.berry-hub-columns{grid-template-columns:1fr}}
@media(max-width:760px){.berry-admin-shell{grid-template-columns:minmax(0,1fr)}.berry-admin-nav{display:flex;overflow-x:auto;gap:4px;padding:8px;border-right:0;border-bottom:1px solid ${COLORS.border}}.berry-admin-nav-label{display:none}.berry-admin-nav button{width:auto;flex-shrink:0}.berry-admin-main{padding:16px}.berry-admin-main table{min-width:620px}}
`}</style>{error&&<p role="alert" style={{padding:"0 24px",color:COLORS.danger}}>{error}</p>}<AdminView key={authorized} courtId={courtId} adminId={authorized} />
    </div>
  );
}

function PaymentReturn() {
  const [status, setStatus] = useState("checking");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let stopped = false;
    let timer;
    let attempts = 0;
    const controller = new AbortController();
    const intentId = sessionStorage.getItem("cf_pending_intent");

    async function run() {
      if (stopped) return;
      if (!intentId) {
        setStatus("failed");
        setMessage("No pending payment was found. If you completed a payment, check My bookings before contacting support.");
        return;
      }
      attempts += 1;
      try {
        const { data } = await supabase.auth.getSession();
        if (stopped) return;
        const token = data.session?.access_token;
        if (!token) {
          setStatus("failed");
          setMessage("Sign in to check your booking. Do not pay again until the payment status is resolved.");
          return;
        }
        const res = await fetch(
          "https://uxmhsigqahdsgianqlof.supabase.co/functions/v1/finalize-booking-v2",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ intentId }),
            signal: controller.signal,
          }
        );
        const result = await res.json();
        if (stopped) return;
        if (res.ok && result.success === true) {
          if (sessionStorage.getItem("cf_pending_intent") === intentId) sessionStorage.removeItem("cf_pending_intent");
          setStatus("success");
          return;
        }
        if (!(res.status === 202 || res.status >= 500 || res.status === 429 || (res.ok && ["pending", "not_paid"].includes(result.status)))) {
          setStatus("failed");
          setMessage("Payment status needs review. Check My bookings or contact support before paying again.");
          return;
        }
      } catch {
        if (stopped) return;
      }
      if (attempts < 8) {
        timer = setTimeout(run, 4000);
      } else {
        setStatus("pending");
        setMessage("Your payment may still be processing. Check My bookings or check the payment status again. Do not make another payment until this one is resolved.");
      }
    }
    run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ width: 360, textAlign: "center", padding: 24 }}>
        {status === "checking" && (
          <p style={{ fontSize: 14, color: COLORS.muted }}>Confirming your payment...</p>
        )}
        {status === "success" && (
          <>
            <div style={{ width: 56, height: 56, borderRadius: "50%", background: COLORS.successBg, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
              <Check size={26} color={COLORS.success} />
            </div>
            <p style={{ fontSize: 16, fontWeight: 500, color: COLORS.onyx, marginBottom: 6 }}>Booking confirmed</p>
            <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 24 }}>Your payment went through and your slot is booked.</p>
            <a href="/account" style={{ display: "inline-block", height: 42, lineHeight: "42px", padding: "0 20px", borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13, textDecoration: "none" }}>
              View my bookings
            </a>
          </>
        )}
        {(status === "failed" || status === "pending") && (
          <>
            <p style={{ fontSize: 16, fontWeight: 500, color: COLORS.onyx, marginBottom: 6 }}>{status === "pending" ? "Payment confirmation pending" : "Payment status not confirmed"}</p>
            <p style={{ fontSize: 13, color: COLORS.muted, marginBottom: 24 }}>{message}</p>
            <a href="/account" style={{ display: "inline-block", height: 42, lineHeight: "42px", padding: "0 20px", borderRadius: 8, background: COLORS.onyx, color: COLORS.gold, fontSize: 13, textDecoration: "none" }}>
              View my bookings
            </a>
            <button className="cf-btn" onClick={() => window.location.reload()} style={{ display: "block", margin: "12px auto 0", background: "transparent", color: COLORS.onyx, fontSize: 13 }}>
              Check payment status again
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const resetLock=useRef(false);
  const [signedOut,setSignedOut]=useState(false);
  const [setupProfile,setSetupProfile]=useState(null);
  const [profileChecking,setProfileChecking]=useState(true);
  const [displayName,setDisplayName]=useState("");
  const [passwordSaved,setPasswordSaved]=useState(false);
  useEffect(()=>{
    let active=true;
    async function inspectProfile(){
      try{
        const {data:authData,error:authError}=await supabase.auth.getUser();
        const id=authData?.user?.id;
        if(authError||!id)throw Error("Invalid session");
        const {data,error}=await supabase.from("users").select("id,name,is_admin").eq("id",id).single();
        if(error||data?.id!==id)throw Error("Profile unavailable");
        if(active)setSetupProfile({id,needsName:data.is_admin===true&&data.name==="Invited user"});
      }catch{if(active)setError("Unable to verify your setup session. Open a fresh invitation or password reset link.");}
      finally{if(active)setProfileChecking(false);}
    }
    inspectProfile();
    return()=>{active=false;};
  },[]);
  async function finishRecovery(){
    try {
      const {error:logoutError}=await supabase.auth.signOut({scope:"local"});
      const {data,error:sessionError}=await supabase.auth.getSession();
      if(sessionError||data?.session||!data)throw Error("Session not cleared");
      setSignedOut(true);
      if(logoutError)setError("You are signed out on this device, but server sign-out could not be confirmed.");
    } catch {setError("Your password was updated, but sign-out could not be confirmed. Retry sign-out before continuing.");}
  }
  async function retrySignOut(){if(resetLock.current)return;resetLock.current=true;setLoading(true);setError("");try{await finishRecovery();}finally{resetLock.current=false;setLoading(false);}}

  async function handleReset(e) {
    e.preventDefault();
    if(resetLock.current||done||profileChecking||!setupProfile)return;
    setError("");
    const name=displayName.trim();
    if(setupProfile.needsName&&(name.length<2||name.length>60||name.toLowerCase()==="invited user")){
      setError("Enter a display name between 2 and 60 characters.");return;
    }
    if (!passwordSaved && password.length < MIN_NEW_PASSWORD_LENGTH) {
      setError(NEW_PASSWORD_ERROR);
      return;
    }
    if (!passwordSaved && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    resetLock.current=true;setLoading(true);
    try {
      const {data:authData,error:authError}=await supabase.auth.getUser();
      if(authError||authData?.user?.id!==setupProfile.id)throw Error("Session changed");
      if(!passwordSaved){
        const {data,error: updateErr } = await supabase.auth.updateUser({ password });
        if (updateErr) { setError(authFailureMessage(updateErr,"reset")); return; }
        if(data?.user?.id!==setupProfile.id){setError("Password update could not be confirmed. Request a new reset link if needed.");return;}
        setPasswordSaved(true);setPassword("");setConfirmPassword("");
      }
      if(setupProfile.needsName){
        const {data:current,error:profileError}=await supabase.from("users").select("id,is_admin").eq("id",setupProfile.id).single();
        if(profileError||current?.id!==setupProfile.id||current.is_admin!==true)throw Error("Admin permission changed");
        const {data,error}=await supabase.from("users").update({name}).eq("id",setupProfile.id).eq("is_admin",true).select("id,name").maybeSingle();
        if(error||data?.id!==setupProfile.id||data.name!==name){
          setError("Your password is saved, but your display name could not be confirmed. Retry saving your name.");return;
        }
      }
      setDone(true);
      await finishRecovery();
    } catch { setError("Unable to complete account setup. Check your session and retry, or request a new reset link."); }
    finally { resetLock.current=false;setLoading(false); }
  }

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.ivory, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <style>{`
        .cf-btn { cursor: pointer; border: none; font-family: inherit; }
        .cf-input { width: 100%; height: 40px; border-radius: 8px; border: 1px solid ${COLORS.border}; padding: 0 12px; font-size: 14px; box-sizing: border-box; background: #fff; font-family: inherit; }
        .cf-label { font-size: 12px; color: ${COLORS.muted}; display: block; margin-bottom: 4px; }
      `}</style>
      <div style={{ width: 360, background: "#fff", borderRadius: 16, padding: 28 }}>
        <p style={{ fontFamily: "var(--font-display)", fontSize: 20, color: COLORS.onyx, marginBottom: 16 }}>{setupProfile?.needsName?"Set up your account":"Reset your password"}</p>
        {done ? (
          <>
            <p role="status" style={{ fontSize: 14, color: COLORS.muted, marginBottom: 16 }}><strong>Password successfully updated.</strong>{signedOut?" Please sign in using your new password.":loading?" Ending your recovery session…":""}</p>
            {error&&<p role="alert" style={{fontSize:12,color:COLORS.danger,marginBottom:12}}>{error}</p>}
            {signedOut?<a href={setupProfile?.needsName?"/admin":"/?login=1"} style={{ display:"block",textAlign:"center",height:42,lineHeight:"42px",borderRadius:8,background:COLORS.pine,color:"#fff",fontSize:14,fontWeight:500,textDecoration:"none" }}>Sign in</a>:<button type="button" className="cf-btn" disabled={loading} onClick={retrySignOut} style={{width:"100%",height:42,borderRadius:8,background:COLORS.pine,color:"#fff"}}>{loading?"Signing out…":"Retry sign-out"}</button>}
          </>
        ) : (
          <form onSubmit={handleReset}>
            {error && (
              <div style={{ background: COLORS.dangerBg, color: COLORS.danger, fontSize: 12, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                {error}
              </div>
            )}
            {profileChecking&&<p role="status">Checking your setup session…</p>}
            {setupProfile?.needsName&&<>
              <label className="cf-label" htmlFor="berry-admin-display-name">Display name</label>
              <input id="berry-admin-display-name" className="cf-input" style={{marginBottom:6}} autoComplete="nickname" maxLength={60} required value={displayName} disabled={loading} onChange={e=>setDisplayName(e.target.value)} placeholder="e.g. Bonnie"/>
              <p style={{fontSize:12,color:COLORS.muted,margin:"0 0 16px"}}>This is how we'll greet you in your admin dashboard.</p>
            </>}
            {!passwordSaved&&<>
            <label className="cf-label" htmlFor="berry-field-password">New password</label>
            <input id="berry-field-password" className="cf-input" style={{ marginBottom: 12 }} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <label className="cf-label" htmlFor="berry-field-confirm-password">Confirm new password</label>
            <input id="berry-field-confirm-password" className="cf-input" style={{ marginBottom: 16 }} type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </>}
            <button
              type="submit"
              className="cf-btn"
              disabled={loading||profileChecking||!setupProfile}
              style={{ width: "100%", height: 42, borderRadius: 8, background: COLORS.pine, color: "#fff", fontSize: 14, fontWeight: 500, opacity: loading ? 0.6 : 1 }}
            >
              {loading ? "Saving..." : setupProfile?.needsName?"Complete setup":"Set new password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  useEffect(()=>{const show=()=>{setCategory("problem");setStatus("");setOpen(true);};window.addEventListener("berry:open-dispute-form",show);return()=>window.removeEventListener("berry:open-dispute-form",show);},[]);
  const [category, setCategory] = useState("problem");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  useEffect(()=>{if(!open)return;let active=true;supabase.auth.getSession().then(({data})=>{if(active&&data?.session?.user?.email)setEmail(v=>v||data.session.user.email);}).catch(()=>{});return()=>{active=false;};},[open]);
  const busy = useRef(false);
  const [images, setImages] = useState([]);
  const [errorText, setErrorText] = useState("");
  const [previews, setPreviews] = useState([]);
  useEffect(() => {
    const urls = images.map(file => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [images]);
  async function chooseImages(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (busy.current) return;
    setErrorText("");
    if (images.length + files.length > 3 || files.some(f => !["image/jpeg","image/png","image/webp"].includes(f.type) || f.size > 5242880 || !f.size)) {
      setErrorText("Choose up to 3 JPG, PNG or WebP images, each no larger than 5 MB."); return;
    }
    const { data } = await supabase.auth.getSession();
    if (!data?.session) { setErrorText("Please log in to attach images. You can still send text feedback."); return; }
    setImages(current => current.length + files.length <= 3 ? [...current, ...files] : current);
  }
  async function submit(e) {
    e.preventDefault();
    if (busy.current || !message.trim()) return;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())){setErrorText("Enter a valid email address so we can respond.");return;}
    busy.current = true;
    setStatus("sending"); setErrorText("");
    try {
      if (images.length) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session) {setErrorText("Please log in again to attach images, or remove the images to send text feedback.");setStatus("error");return;}
        const form = new FormData();
        form.append("category", category); form.append("message", message.trim()); form.append("email", email.trim());
        images.forEach(file => form.append("images", file));
        const { data, error } = await supabase.functions.invoke("berry-submit-feedback-images", { body: form });
        if (error || data?.success!==true) throw Error("Submission unconfirmed");
      } else {
        const { error } = await supabase.from("berry_feedback").insert({ category, message: message.trim(), email: email.trim() });
        if (error) throw error;
      }
      setImages([]);
      setMessage(""); setEmail(""); setStatus("sent");
    } catch { setErrorText("Feedback submission could not be confirmed. Your draft is retained. Check your connection before retrying; the original message may have been received."); setStatus("error"); }
    finally { busy.current = false; }
  }
  const field = { width: "100%", boxSizing: "border-box", padding: 10, border: `1px solid ${COLORS.border}`, borderRadius: 8, font: "inherit", minWidth:0, maxWidth:"100%", display:"block", marginTop:5 };
  return <div style={{ position: "fixed", right: 16, bottom: 16, zIndex: 40, fontFamily: "Inter, system-ui, sans-serif" }}>
    {open && <section aria-label="Feedback form" style={{ width: "min(380px, calc(100vw - 32px))", maxHeight: "min(75vh, 680px)", overflowY: "auto", overflowX: "hidden", background: COLORS.card, color: COLORS.text, padding: 20, boxSizing: "border-box", border: `1px solid ${COLORS.border}`, borderRadius: 14, boxShadow: "0 8px 30px #0002", marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><strong style={{fontSize:18}}>Contact us</strong><button type="button" aria-label="Close feedback" onClick={() => setOpen(false)} style={{ border: 0, background: "transparent", cursor: "pointer" }}><X size={20}/></button></div>
      {status === "sent" ? <div role="status" style={{ textAlign: "center", padding: "20px 4px 4px" }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: COLORS.pineLight, color: COLORS.pine, display: "grid", placeItems: "center", margin: "0 auto 14px" }}><Check size={27} strokeWidth={2.5} /></div>
        <h3 style={{ fontSize: 19, color: COLORS.onyx, margin: "0 0 8px" }}>Message sent</h3>
        <p style={{ fontSize: 13, lineHeight: 1.6, color: COLORS.muted, margin: "0 0 20px" }}>Thank you for reaching out.</p>
        <button type="button" onClick={() => { setOpen(false); setStatus(""); }} style={{ width: "100%", padding: "12px 16px", border: 0, borderRadius: 8, background: COLORS.pine, color: "#fff", font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Done</button>
        <button type="button" onClick={() => setStatus("")} style={{ background: "transparent", border: 0, color: COLORS.pine, font: "inherit", fontSize: 12, cursor: "pointer", padding: "12px 8px 2px" }}>Send another response</button>
      </div> :
      <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 16, fontSize: 13, minWidth: 0, gridTemplateColumns:"minmax(0,1fr)" }}>
        <label>Category<select style={field} value={category} onChange={e => setCategory(e.target.value)}><option value="problem">Report a problem</option><option value="suggestion">Suggestion</option><option value="general">General feedback</option></select></label>
        <label>Message<textarea style={field} rows={4} placeholder="How can we help?" required maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} /></label>
        <div>
          <label style={{ display: "block", marginBottom: 5 }}>Attachments (optional)</label>
          <label style={{ display: "flex", alignItems:"center", justifyContent:"center", gap: 8, padding: 12, position:"relative", border: `1px dashed ${COLORS.border}`, borderRadius: 9, color: COLORS.pine, cursor: "pointer", textAlign: "center" }}>
            <Camera size={17}/><strong>Add images</strong>
            <input aria-label="Add feedback images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={status === "sending" || images.length >= 3} onChange={chooseImages} style={{ position:"absolute", inset:0, width:"100%", height:"100%", opacity:0, cursor:"pointer" }}/>
          </label>
          <small style={{ color: COLORS.muted }}>Up to 3 images · 5 MB each · Login required</small>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>{images.map((file,index) => <div key={index} style={{ position: "relative" }}><img src={previews[index]} alt={file.name} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 7 }}/><button type="button" disabled={status === "sending"} aria-label={`Remove image ${index+1}`} onClick={() => setImages(v => v.filter((_,i) => i !== index))} style={{ position: "absolute", top: 2, right: 2, background: COLORS.card, border: 0, borderRadius: "50%", cursor: "pointer", padding: 3 }}><X size={14}/></button></div>)}</div>
        </div>
        <label>Email address<input required style={field} type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
        <small style={{color:COLORS.muted}}>We will use this email address to respond to your message.</small>
        <small><span style={{color:COLORS.muted,fontSize:11}}>For your privacy, avoid sharing sensitive information.</span></small>
        {errorText && <p role="alert" style={{ color: COLORS.danger, margin: 0 }}>{errorText}</p>}
        <button disabled={status === "sending" || !message.trim()} style={{ padding: 12, border: 0, borderRadius: 8, background: COLORS.pine, color: "#fff", fontWeight:600, opacity:status==="sending"||!message.trim()?0.5:1, cursor: "pointer" }}>{status === "sending" ? "Sending..." : "Send message"}</button>
      </form>}
    </section>}
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", padding: "10px 15px", borderRadius: 24, border: 0, background: COLORS.pine, color: "#fff", cursor: "pointer", boxShadow: "0 2px 12px #0002" }}><MessageSquare size={17}/> Feedback</button>
  </div>;
}

function PaymentHelp({children}) {
  const [open,setOpen]=useState(false);
  return <span style={{display:"inline-flex",position:"relative",verticalAlign:"middle",marginLeft:8}}><button type="button" aria-label="More information" aria-expanded={open} onClick={()=>setOpen(!open)} style={{border:"1px solid "+COLORS.border,borderRadius:"50%",width:22,height:22,background:"#fff",color:COLORS.muted,cursor:"pointer"}}>i</button>{open&&<span role="note" style={{position:"absolute",top:28,right:0,width:"min(250px,65vw)",zIndex:5,background:COLORS.onyx,color:"#fff",padding:12,borderRadius:8,fontSize:13,fontWeight:400,boxShadow:"0 4px 16px #0002"}}>{children}</span>}</span>;
}

function validPaymentQrPath(id,path){
  return typeof id==="string"&&typeof path==="string"&&path.startsWith(id+"/")&&/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(path.slice(id.length+1));
}
function validPaymentQrFile(file){
  return !!file&&["image/png","image/jpeg","image/webp"].includes(file.type)&&Number.isInteger(file.size)&&file.size>=12&&file.size<=5242880;
}
function validPaymentFee(type,value){return validConfiguredFee(type,value);}
function validatePaymentSettingsSnapshot(channels,settings){
  const rows=completeFinancialRows(channels,false);
  if(settings.error||!Number.isInteger(settings.data?.manual_payment_minutes)||settings.data.manual_payment_minutes<5||settings.data.manual_payment_minutes>60||rows.some(r=>typeof r.id!=="string"||typeof r.kind!=="string"||typeof r.label!=="string"||!r.label.trim()||typeof r.enabled!=="boolean"||[r.account_name,r.account_number,r.instructions].some(v=>v!==null&&typeof v!=="string")||(r.qr_path!==null&&!validPaymentQrPath(r.id,r.qr_path))||!validPaymentFee(r.fee_type,r.fee_value)))throw Error("Invalid payment settings");
  return rows;
}
function validatePaymentChannelReadback(row,body){
  const clean=v=>v.trim()||null;
  if(!row||row.id!==body.id||row.label!==body.label.trim()||row.account_name!==clean(body.accountName)||row.account_number!==clean(body.accountNumber)||row.instructions!==clean(body.instructions)||row.enabled!==body.enabled)throw Error("Channel unconfirmed");
  return row;
}
function validateTestAccountList(result){
  const {data,error,count}=result;
  if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count!==data.length||data.some(r=>!r||typeof r.email!=="string"||r.email!==r.email.trim().toLowerCase()||r.email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(r.email)||r.email.split("@").length!==2)||new Set(data.map(r=>r.email)).size!==data.length)throw Error("Incomplete allowlist");
  return data;
}
function PaymentSettings({courtId}) {
  const [exampleRate,setExampleRate]=useState(null);
  const [channels, setChannels] = useState([]);
  const [expanded,setExpanded]=useState(null);
  const [minutes, setMinutes] = useState("15");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const settingsLock=useRef(false);
  async function load() {
    setLoading(true); setError(""); setReady(false); setNotice("");
    try {
      const [a,b,rateResult] = await Promise.all([
        supabaseAdmin.from("berry_payment_channels").select("id,label,kind,enabled,account_name,account_number,instructions,qr_path,fee_type,fee_value",{count:"exact"}).order("label"),
        supabaseAdmin.from("berry_booking_settings").select("manual_payment_minutes").eq("id",1).single(),
        supabaseAdmin.from("courts").select("hourly_rate").eq("id",courtId).single()
      ]);
      setExampleRate(!rateResult.error&&validConfiguredRate(rateResult.data?.hourly_rate)?Number(rateResult.data.hourly_rate):null);
      setChannels(validatePaymentSettingsSnapshot(a,b)); setMinutes(String(b.data.manual_payment_minutes)); setReady(true);
    } catch { setError("Unable to load payment settings. Please retry."); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [courtId]);
  function edit(id,key,value) {
    setNotice(""); setChannels(prev => prev.map(c => c.id === id ? {...c,[key]:value} : c));
  }
  async function save(key,body) {
    if(settingsLock.current || !ready) return;
    if(body.action==="fee"&&!validConfiguredFee(body.feeType,body.feeValue)){setError("Invalid processing fee.");return;}
    settingsLock.current=true;setBusy(key); setNotice(""); setError("");
    try {
      const {data,error:err} = await supabaseAdmin.functions.invoke("berry-save-payment-settings",{body});
      if(err || data?.success !== true) throw new Error("Save failed");
      if(body.action==="fee"){
        if(data.fee?.id!==body.id||data.fee?.fee_type!==body.feeType||Number(data.fee?.fee_value)!==body.feeValue)throw new Error("Fee verification failed");
        setChannels(prev=>prev.map(c=>c.id===body.id?{...c,fee_type:data.fee.fee_type,fee_value:data.fee.fee_value}:c));
        setNotice("Processing fee saved and verified: "+(body.feeType==="none"?"No fee":body.feeType==="fixed"?"₱"+body.feeValue.toFixed(2):body.feeValue+"%"));
      }else if(body.action==="deadline"){
        if(data.value!==body.minutes)throw Error("Deadline unconfirmed");
        setNotice("Payment time limit saved.");
      }else if(body.action==="channel"){
        if(data.value!==body.id)throw Error("Channel unconfirmed");
        const stored=await supabaseAdmin.from("berry_payment_channels").select("id,label,account_name,account_number,instructions,enabled").eq("id",body.id).single();
        if(stored.error)throw Error("Channel unconfirmed");
        const row=validatePaymentChannelReadback(stored.data,body);
        setChannels(prev=>prev.map(c=>c.id===body.id?{...c,...row}:c));
        setNotice("Payment method saved.");
      }else throw Error("Unknown result");
    } catch { setReady(false);setExpanded(null);setError("Save could not be confirmed. Reload payment settings and review the stored values before retrying."); }
    finally { settingsLock.current=false;setBusy(""); }
  }
  async function changeQr(id,action,file) {
    if(settingsLock.current || !ready || !channels.some(c=>c.id===id)||!["upload","remove"].includes(action)||(action==="upload"&&!validPaymentQrFile(file))) return false;
    settingsLock.current=true;setBusy("qr:"+id); setNotice(""); setError("");
    try {
      const body=new FormData();
      body.append("channelId",id); body.append("action",action);
      if(file) body.append("file",file);
      const {data,error:err}=await supabaseAdmin.functions.invoke("berry-manage-payment-qr",{body});
      if(err || data?.success!==true||(action==="remove"?data.qrPath!==null:!validPaymentQrPath(id,data.qrPath))) throw new Error("QR change failed");
      const stored=await supabaseAdmin.from("berry_payment_channels").select("id,qr_path").eq("id",id).single();
      if(stored.error||stored.data?.id!==id||stored.data.qr_path!==data.qrPath)throw Error("QR change unconfirmed");
      setChannels(prev=>prev.map(c=>c.id===id?{...c,qr_path:data.qrPath}:c));
      setNotice(action==="remove"?"QR code removed.":"QR code saved.");
      return true;
    } catch {setReady(false);setExpanded(null);setError("QR change could not be confirmed. Reload settings before retrying. To remove a QR code, first save an account number or disable the payment method.");return false;}
    finally {settingsLock.current=false;setBusy("");}
  }
  const panel = {background:"#fff",border:`1px solid ${COLORS.border}`,borderRadius:10,padding:16,marginBottom:16};
  return <div style={{maxWidth:900,width:"100%"}}>
    <p className="berry-help">Manage where customers send manual payments. These settings do not activate manual booking.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading ? <p>Loading payment settings...</p> : !ready ? <button className="cf-btn" onClick={load}>Retry</button> : <>
      {channels.map(c => <section key={c.id} style={{...panel,padding:20}}>
<div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}><div style={{width:46,height:46,borderRadius:12,background:COLORS.pineLight,color:COLORS.pine,display:"grid",placeItems:"center"}}><CreditCard size={23}/></div><div style={{flex:1,minWidth:120}}><strong style={{fontSize:16}}>{c.label}</strong><div style={{fontSize:13,color:COLORS.muted,marginTop:4}}>{c.enabled?"Enabled (save to apply edits)":"Disabled"}</div></div><button type="button" className="cf-btn" disabled={!!busy} aria-expanded={expanded===c.id} style={{border:"1px solid "+COLORS.border,borderRadius:8,padding:"10px 16px",background:"#fff",color:COLORS.onyx}} onClick={()=>{setNotice("");setError("");setExpanded(c.id);}}>Configure</button></div>
{expanded===c.id&&<StudioModal title={"Configure "+c.label} busy={!!busy} onClose={()=>{if(busy)return;if(!window.confirm("Close configuration? Unsaved changes will be discarded. Saved changes are retained."))return;setExpanded(null);load();}}>{error&&<p role="alert" style={{color:COLORS.danger,marginBottom:12}}>{error}</p>}{notice&&<p role="status" style={{marginBottom:12}}>{notice}</p>}
<label style={{display:"flex",gap:8,alignItems:"center",marginBottom:12}}><input type="checkbox" checked={c.enabled} disabled={!!busy} onChange={e=>edit(c.id,"enabled",e.target.checked)}/> Accept payments</label>
        {[["label","Payment method name",80],["account_name","Account holder name",150],["account_number","Account number",100]].map(([key,label,max])=><label key={key} style={{display:"block",marginBottom:12}}><span className="cf-label">{label}</span><input className="cf-input" style={{width:"100%",boxSizing:"border-box"}} maxLength={max} disabled={!!busy} value={c[key]||""} onChange={e=>edit(c.id,key,e.target.value)}/></label>)}
        <PaymentQrControl path={c.qr_path} disabled={!!busy} onChange={(action,file)=>changeQr(c.id,action,file)}/><details style={{margin:"16px 0",borderTop:`1px solid ${COLORS.border}`,paddingTop:12}}><summary style={{cursor:"pointer",fontWeight:600,marginBottom:12}}>Advanced settings — fees and instructions</summary><label style={{display:"block",marginBottom:12}}><span className="cf-label">Payment instructions (optional)</span><textarea className="cf-input" style={{width:"100%",boxSizing:"border-box",minHeight:64}} maxLength={2000} disabled={!!busy} value={c.instructions||""} onChange={e=>edit(c.id,"instructions",e.target.value)}/></label>
        <section style={{borderTop:"1px solid "+COLORS.border,paddingTop:12,marginBottom:16}}>
          <div style={{display:"flex",alignItems:"center",marginBottom:14}}><strong>Processing fee</strong><PaymentHelp>Optional charge added to court rental. Save the fee separately. Applies to new reservations only.</PaymentHelp></div>
          <div style={{display:"grid",gap:8,marginBottom:16}}>{[["none","No additional fee"],["fixed","Fixed amount (₱)"],["percentage","Percentage (%)"]].map(([type,label])=><label key={type} style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",border:"1px solid "+(c.fee_type===type?COLORS.pine:COLORS.border),background:c.fee_type===type?COLORS.pineLight:"#fff",borderRadius:8}}><input type="radio" name={"fee-"+c.id} checked={c.fee_type===type} disabled={!!busy} onChange={()=>{setNotice("");setChannels(prev=>prev.map(x=>x.id===c.id?{...x,fee_type:type,fee_value:0}:x));}}/>{label}</label>)}</div>
{c.fee_type!=="none"&&<label style={{display:"block",marginBottom:16}}>{c.fee_type==="fixed"?"Fee amount (₱)":"Fee percentage (%)"}<input className="cf-input" type="number" min="0" max={c.fee_type==="fixed"?900:100} step="0.01" value={c.fee_value} disabled={!!busy} onChange={e=>edit(c.id,"fee_value",e.target.value)}/></label>}
{(()=>{const rental=configuredBasePrice(exampleRate,1);const total=computeTotal(rental,{fee_type:c.fee_type,fee_value:c.fee_type==="none"?0:c.fee_value});return <div style={{background:"#f4f7f6",borderRadius:10,padding:16,marginBottom:16,maxWidth:480}}><p style={{fontSize:12,color:COLORS.muted,margin:"0 0 12px"}}>Example customer payment — 1 hour</p>{[["Court rental",rental],["Processing fee",total-rental],["Total payment",total]].map(([label,amount],i)=><div key={label} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderTop:i===2?"1px solid "+COLORS.border:"none",fontWeight:i===2?700:400}}><span>{label}</span><span>{quoteLabel(amount)}</span></div>)}</div>;})()}
<button className="cf-btn" type="button" style={{padding:"10px 14px",borderRadius:8,background: COLORS.pine, color: "#fff",opacity:busy?0.6:1}} disabled={!!busy || !["none","fixed","percentage"].includes(c.fee_type) || (c.fee_type!=="none" && (String(c.fee_value).trim()==="" || !Number.isFinite(Number(c.fee_value)) || Number(c.fee_value)<0 || Number(c.fee_value)>(c.fee_type==="fixed"?900:100) || Math.abs(Number(c.fee_value)*100-Math.round(Number(c.fee_value)*100))>0.000001))} onClick={()=>{const value=c.fee_type==="none"?0:Number(c.fee_value);if(value>0&&!window.confirm("Save this processing fee for future reservations? Customers will pay this in addition to court rental."))return;save("fee:"+c.id,{action:"fee",id:c.id,feeType:c.fee_type,feeValue:value});}}>{busy==="fee:"+c.id?"Saving...":"Save processing fee"}</button>
          {notice.startsWith("Processing fee saved and verified:")&&<p role="status" style={{fontSize:13,color:COLORS.muted}}>{notice}</p>}
          
        </section></details>
        <button className="cf-btn" style={{padding:"10px 14px",borderRadius:8,background: COLORS.pine, color: "#fff"}} disabled={!!busy || !c.label.trim() || (c.enabled && ((!c.account_name?.trim() && !(c.kind==="gcash" && c.qr_path)) || (!c.account_number?.trim() && !c.qr_path)))} onClick={()=>save(c.id,{action:"channel",id:c.id,label:c.label,accountName:c.account_name||"",accountNumber:c.account_number||"",instructions:c.instructions||"",enabled:c.enabled})}>{busy===c.id?"Saving...":"Save payment method"}</button>
      </StudioModal>}</section>)}
      <section style={panel}>
        <label style={{display:"block"}}><strong>Payment submission time limit</strong><p className="berry-help">How long customers have to send payment and submit proof.</p><input className="cf-input" type="number" min={5} max={60} step={1} value={minutes} disabled={!!busy} onChange={e=>{setMinutes(e.target.value);setNotice("");}}/> minutes</label>
        <button className="cf-btn" style={{marginTop:12,padding:"10px 14px",borderRadius:8}} disabled={!!busy || !Number.isInteger(Number(minutes)) || Number(minutes)<5 || Number(minutes)>60} onClick={()=>save("deadline",{action:"deadline",minutes:Number(minutes)})}>{busy==="deadline"?"Saving...":"Save time limit"}</button>
      </section>
    </>}
  </div>;
}

function PaymentQrControl({path,disabled,onChange}) {
  const [file,setFile]=useState(null);
  const [preview,setPreview]=useState("");
  const [savedUrl,setSavedUrl]=useState("");
  const [error,setError]=useState("");
  const [confirmRemove,setConfirmRemove]=useState(false);
  const inputRef=useRef(null);
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  useEffect(()=>{
    let active=true;setSavedUrl("");setConfirmRemove(false);
    if(path) supabaseAdmin.storage.from("berry-payment-qr").createSignedUrl(path,300).then(({data,error})=>{
      if(active){if(error)setError("Unable to display saved QR code. Reopen Settings to retry.");else setSavedUrl(data.signedUrl);}
    }).catch(()=>{if(active)setError("Unable to display saved QR code.");});
    return ()=>{active=false;};
  },[path]);
  function clear(){setFile(null);if(inputRef.current)inputRef.current.value="";}
  function choose(e){
    const f=e.target.files?.[0];setError("");setConfirmRemove(false);
    if(!f){clear();return;}
    if(!validPaymentQrFile(f)){clear();setError("Choose a PNG, JPEG or WebP image up to 5 MB.");return;}
    setFile(f);
  }
  return <section style={{borderTop:`1px solid ${COLORS.border}`,paddingTop:12,marginBottom:16}}>
    <div style={{display:"flex",alignItems:"center",marginBottom:12}}><strong>Payment QR code</strong><PaymentHelp>Upload the QR code for your receiving account. Verify the recipient before saving. PNG, JPEG or WebP, up to 5 MB.</PaymentHelp></div>
    {(preview||savedUrl)&&<img src={preview||savedUrl} alt={file?"New QR code preview":"Saved payment QR code"} style={{display:"block",maxWidth:"100%",width:200,maxHeight:240,objectFit:"contain",margin:"12px 0"}} onError={()=>setError("Image preview unavailable. Check the file or reopen Settings.")}/>}
    <p style={{fontSize:12,color:COLORS.muted}}>{file?"New image — not saved":path?"QR code saved":"No QR code configured"}</p>
    {error&&<p role="alert">{error}</p>}
    <label style={{display:"flex",flexDirection:"column",alignItems:"center",gap:8,fontSize:13,margin:"12px 0",border:"1px dashed "+COLORS.border,borderRadius:12,padding:20,background:"#f8faf9",cursor:disabled?"not-allowed":"pointer"}}><CreditCard size={28} color={COLORS.muted}/><strong>{path?"Replace payment QR":"Upload payment QR"}</strong><span style={{color:COLORS.muted,fontSize:12}}>PNG, JPG or WebP · up to 5 MB</span><span style={{display:"inline-block",border:"1px solid "+COLORS.border,borderRadius:8,padding:"10px 16px",cursor:disabled?"not-allowed":"pointer",background:"#fff"}}>{path?"Replace QR image":"Choose QR image"}</span><input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={choose} style={{position:"absolute",width:1,height:1,opacity:0}}/></label>
    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      {file&&<><p style={{fontSize:13,color:COLORS.warn,width:"100%"}}>Verify the recipient before saving.</p><button className="cf-btn" style={{minHeight:42,padding:"10px 18px",borderRadius:8,fontSize:13,fontWeight:600,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.6:1,background:"var(--palette-deep-sage)",color:"#fff",border:"1px solid var(--palette-deep-sage)"}} disabled={disabled} onClick={async()=>{if(await onChange("upload",file)){clear();setError("");}}}>Save QR code</button><button className="cf-btn" style={{minHeight:42,padding:"10px 18px",borderRadius:8,fontSize:13,fontWeight:600,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.6:1,background:"#fff",color:"var(--palette-ink)",border:"1px solid var(--palette-sage)"}} disabled={disabled} onClick={clear}>Cancel image</button></>}
      {path&&!file&&<button className="cf-btn" style={{minHeight:42,padding:"10px 18px",borderRadius:8,fontSize:13,fontWeight:600,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.6:1,background:"#fff",color:"#9D334A",border:"1px solid #E5B9C3"}} disabled={disabled} onClick={()=>setConfirmRemove(true)}>Remove QR code</button>}
    </div>
    {confirmRemove&&<div><p>Remove the current payment QR code?</p><button className="cf-btn" disabled={disabled} onClick={async()=>{if(await onChange("remove")){setConfirmRemove(false);setError("");}}}>Confirm removal</button> <button className="cf-btn" disabled={disabled} onClick={()=>setConfirmRemove(false)}>Cancel</button></div>}
  </section>;
}

function PaymentVerification({customers,courtId}) {
  const [rows,setRows]=useState([]);
  const [courtNames,setCourtNames]=useState({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState(null);
  const [receipt,setReceipt]=useState("");
  const [amount,setAmount]=useState("");
  const [verified,setVerified]=useState(false);
  const [reason,setReason]=useState("");
  const lock=useRef(false);
  const [reviewUncertain,setReviewUncertain]=useState(false);
  const queueReady=useRef(false),queueRequest=useRef(0);
  const [receiptUntil,setReceiptUntil]=useState(0);
  const [clock,setClock]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
  async function api(body) {
    const {data,error}=await supabaseAdmin.functions.invoke("berry-review-manual-payment",{body});
    if(error||data?.success!==true)throw new Error("Request unsuccessful");
    return data;
  }
  async function load(){
    const request=++queueRequest.current;queueReady.current=false;
    setLoading(true);setError("");setSelected(null);setReceipt("");setVerified(false);setAmount("");setReason("");
    try{const [data,registry]=await Promise.all([api({action:"list"}),supabaseAdmin.from("courts").select("id,name")]);const payments=validateAdminQueue({data});if(registry.error||!Array.isArray(registry.data))throw Error("Court registry unavailable");const names=Object.fromEntries(registry.data.map(c=>[c.id,c.name]));if(payments.some(p=>!names[p.court_id]))throw Error("Payment court unavailable");if(request!==queueRequest.current)return false;setCourtNames(names);setRows(payments);setReviewUncertain(false);queueReady.current=true;return true;}
    catch{if(request===queueRequest.current){setRows([]);setError("Unable to load payments. Please refresh.");}return false;}
    finally{if(request===queueRequest.current)setLoading(false);}
  }
  useEffect(()=>{load();return()=>{++queueRequest.current;queueReady.current=false;};},[]);
  async function open(row){
    if(lock.current||!queueReady.current||reviewUncertain||loading||!rows.includes(row))return;lock.current=true;setBusy(true);setError("");setNotice("");setSelected(row.id);setReceipt("");setAmount("");setVerified(false);setReason("");
    try{const requestedAt=Date.now();const data=await api({action:"receipt",paymentId:row.id});if(!validAdminReceipt(data.receiptUrl))throw Error("Receipt unavailable");setReceipt(data.receiptUrl);setReceiptUntil(requestedAt+295000);setClock(Date.now());}
    catch{setError("Unable to display receipt. Reopen the payment to retry.");}
    finally{lock.current=false;setBusy(false);}
  }
  async function review(row,confirm){
    if(lock.current||!queueReady.current||reviewUncertain||loading||!rows.includes(row)||row.id!==selected||row.status!=="awaiting_verification")return;
    if(confirm&&(!verified||!amount||!validWalletAmount(amount)||Number(amount)<=0||Number(amount)!==Number(row.amount)||!validAdminReceipt(receipt)||Date.now()>=receiptUntil))return;
    if(!confirm&&(reason.trim().length<3||reason.trim().length>1000||!window.confirm("Reject this payment and release the reserved slots? Only proceed if funds were not received.")))return;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try{
      const result=await api(confirm?{action:"confirm",paymentId:row.id,receivedAmount:Number(amount),fundsVerified:true}:{action:"reject",paymentId:row.id,reason:reason.trim()});
      validateAdminReviewResult(result,confirm);
      await load();setNotice(confirm?"Payment verified and booking confirmed.":"Payment rejected and reserved slots released.");
    }catch{queueReady.current=false;setReviewUncertain(true);setError("Review could not be confirmed. Close this review and refresh the queue before retrying.");setVerified(false);setReceipt("");}
    finally{lock.current=false;setBusy(false);}
  }
  const money=n=>Number(n).toLocaleString("en-PH",{style:"currency",currency:"PHP"});
  const hour=h=> (h%12||12)+":00 "+(h<12?"AM":"PM");
  const row=rows.find(p=>p.id===selected);
  const customer=p=>customers.find(c=>c.id===p.user_id);
  const dateLabel=d=>new Date(d+"T12:00:00+08:00").toLocaleDateString("en-PH",{timeZone:"Asia/Manila",weekday:"short",month:"short",day:"numeric",year:"numeric"});
  const panel={background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:18,minWidth:0,overflowWrap:"anywhere"};
  const primary={background:COLORS.pine,color:"#fff",padding:"12px 16px",borderRadius:8,fontWeight:600};
  const canConfirm=!!row&&!busy&&!loading&&!reviewUncertain&&!!receipt&&clock<receiptUntil&&verified&&!!amount&&Number(amount)===Number(row.amount);
  return <section style={{minWidth:0,color:COLORS.text}}>
    <div className="berry-hub-heading"><div><h2 style={{fontSize:26,margin:"0 0 8px"}}>Payment verification</h2><p style={{fontSize:13,color:COLORS.muted,margin:0}}>Verify actual funds received before confirming a booking.</p></div><button className="cf-btn" style={primary} disabled={busy||loading} onClick={()=>{if(lock.current)return;setNotice("");load();}}>Refresh queue</button></div>
    <div style={{...panel,background:rows.length?"#f5e7ce":"#fff",margin:"18px 0"}}><strong>{loading?"Loading queue…":error&&!rows.length?"Queue unavailable":rows.length+(rows.length===100?"+":"")+" awaiting verification"}</strong></div>
    {error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!loading&&!error&&rows.length===0&&<div style={{...panel,textAlign:"center",padding:"48px 20px"}}><div style={{margin:"0 auto 16px",width:48,height:48,borderRadius:"50%",background:COLORS.pineLight,color:COLORS.pine,display:"grid",placeItems:"center"}}><Check size={24}/></div><h3 style={{margin:"0 0 8px"}}>You’re all caught up</h3><p style={{color:COLORS.muted,margin:0}}>New payment submissions will appear here when customers upload their receipts.</p></div>}
    {!loading&&(rows.length>0||error)&&<div>
      <aside style={panel} aria-label="Pending payments"><h3 style={{marginTop:0}}>Pending review</h3>{!rows.length&&!error&&<p className="berry-help">No payments awaiting verification.</p>}{rows.map(p=><button key={p.id} type="button" className="cf-btn" disabled={busy||reviewUncertain} aria-pressed={selected===p.id} onClick={()=>open(p)} style={{display:"block",width:"100%",textAlign:"left",padding:12,marginBottom:8,borderRadius:8,background:selected===p.id?COLORS.pineLight:COLORS.ivory,color:COLORS.onyx,border:"1px solid "+COLORS.border}}><strong>{customer(p)?.name||"Customer"}</strong><div style={{marginTop:5}}>{money(p.amount)} · {p.payment_details?.label||"Manual payment"}</div><small>{dateLabel(p.slot_date)}</small></button>)}</aside>
      {row&&<StudioModal title="Review payment" wide busy={busy} onClose={()=>{if(lock.current)return;if((amount||verified||reason)&&!window.confirm("Discard unsaved review details?"))return;setSelected(null);setReceipt("");setAmount("");setVerified(false);setReason("");setError("");}}>{error&&<p role="alert" style={{color:COLORS.danger}}>{error}</p>}
        <div className="berry-hub-heading"><div><h3 style={{margin:"0 0 6px"}}>{customer(row)?.name||"Customer"}</h3><small>{customer(row)?.email||""} {customer(row)?.phone||""}</small></div><strong style={{fontSize:22}}>{money(row.amount)}</strong></div>
        <div className="berry-payment-detail">
          <div><h4>Submitted receipt</h4>{receipt&&clock<receiptUntil?<a href={receipt} target="_blank" rel="noopener noreferrer" style={{display:"block",textAlign:"center"}}><img src={receipt} alt="Submitted payment receipt" style={{width:"100%",maxHeight:420,objectFit:"contain",background:COLORS.ivory,borderRadius:8}}/><span>Open full receipt</span></a>:<p>{busy?"Loading receipt…":"Receipt unavailable"}</p>}<button className="cf-btn" disabled={busy||reviewUncertain} style={{...primary,marginTop:12}} onClick={()=>open(row)}>Reload receipt</button></div>
          <div><h4>Reservation details</h4><p>{courtNames[row.court_id]||"Court unavailable"} · {dateLabel(row.slot_date)}</p><p>{(row.hours||[]).map(h=>hour(h)+" – "+hour(h+1)).join(", ")}</p><p>Method: {row.payment_details?.label||"Manual payment"}</p><p>Reference: {row.transaction_reference}</p><p style={{fontSize:12}}>Submitted: {new Date(row.submitted_at).toLocaleString("en-PH",{timeZone:"Asia/Manila"})} (PHT)</p><details style={{fontSize:12,marginBottom:16}}><summary>Technical references</summary><p>Reservation: {row.id}</p><p>Customer: {row.user_id}</p></details>
          <div style={{background:COLORS.ivory,padding:12,borderRadius:8,marginBottom:12}}>Expected total <strong style={{float:"right"}}>{money(row.amount)}</strong></div>
          <label className="cf-label">Actual amount received (PHP)<input className="cf-input" type="number" min="0" step="0.01" value={amount} disabled={busy} onChange={e=>{setAmount(e.target.value);setVerified(false);}}/></label>
          {amount&&Number(amount)!==Number(row.amount)&&<p role="status" style={{color:COLORS.danger,fontSize:12}}>Amount must match the expected total.</p>}
          <label style={{display:"flex",gap:8,alignItems:"flex-start",margin:"14px 0",fontSize:13}}><input type="checkbox" checked={verified} disabled={busy} onChange={e=>setVerified(e.target.checked)}/>I checked the receiving account and verified that the funds were received.</label>
          <button className="cf-btn" disabled={!canConfirm} style={{...primary,width:"100%",opacity:canConfirm?1:0.45}} onClick={()=>review(row,true)}>Confirm payment &amp; booking</button>
          <details style={{marginTop:20}}><summary style={{color:COLORS.danger,cursor:"pointer"}}>Reject payment</summary><label className="cf-label" style={{marginTop:10}}>Rejection reason<textarea className="cf-input" style={{height:90,padding:10}} maxLength={1000} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label><button className="cf-btn" disabled={busy||reviewUncertain||reason.trim().length<3} onClick={()=>review(row,false)} style={{color:COLORS.danger,padding:10,background:COLORS.dangerBg,borderRadius:8}}>Reject payment &amp; release slots</button></details>
          </div>
        </div>
      </StudioModal>}
    </div>}
  </section>;
}

function FeedbackInbox() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("loading");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("loading");
    supabaseAdmin.from("berry_feedback").select("id,category,message,email,created_at,read_at,attachment_paths").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100).then(({ data, error }) => {
      if (!active) return;
      if(error||!Array.isArray(data)||new Set(data.map(row=>row.id)).size!==data.length||data.some(row=>!row.id||typeof row.message!=="string"||!Number.isFinite(Date.parse(row.created_at))||(row.attachment_paths!=null&&!Array.isArray(row.attachment_paths)))){setStatus("error");return;}
      setRows(data);setStatus("ready");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [refresh]);
  const categories = { problem: { label: "Problem", bg: COLORS.dangerBg, color: COLORS.danger }, suggestion: { label: "Suggestion", bg: COLORS.pineLight, color: COLORS.pine }, general: { label: "General feedback", bg: COLORS.ivory, color: COLORS.muted } };
  const [opened, setOpened] = useState(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [categoryFilter,setCategoryFilter]=useState("all");
  const [readError, setReadError] = useState("");
  async function openMessage(row) {
    setOpened(row.id);
    setReadError("");
    if (row.read_at) return;
    try {
      const { data, error } = await supabaseAdmin.from("berry_feedback").update({ read_at: new Date().toISOString() }).eq("id", row.id).is("read_at", null).select("id,read_at");
      if (error) throw error;
      if (data?.length) setRows(v => v.map(item => item.id === row.id ? { ...item, read_at: data[0].read_at } : item));
      else setRefresh(v => v + 1);
    } catch { setReadError("Unable to save read status. Reopen the message to retry."); }
  }
  const selected = rows.find(row => row.id === opened);
  const [response,setResponse]=useState("");
  const [replyState,setReplyState]=useState({owner:null,status:"loading",record:null});
  const uncertainReplies=useRef(new Set());
  const inboxMounted=useRef(false);
  useEffect(()=>{inboxMounted.current=true;return()=>{inboxMounted.current=false;};},[]);
  const [replyRefresh,setReplyRefresh]=useState(0);
  const [replyError,setReplyError]=useState("");
  const replyLock=useRef(false);
  useEffect(()=>{
    setResponse("");setReplyError("");
  },[opened]);
  useEffect(()=>{
    let active=true;setReplyState({owner:opened,status:"loading",record:null});
    if(!opened)return;
    supabaseAdmin.from("berry_feedback_replies").select("id,feedback_id,message,status,created_at,accepted_at,recipient").eq("feedback_id",opened).maybeSingle().then(({data,error})=>{
      if(!active)return;
      const invalid=error||(data&&(!data.id||data.feedback_id!==opened||!["sending","accepted","uncertain"].includes(data.status)||typeof data.message!=="string"||!Number.isFinite(Date.parse(data.created_at))));
      setReplyState({owner:opened,status:invalid?"error":"ready",record:invalid?null:data});
    }).catch(()=>{if(active)setReplyState({owner:opened,status:"error",record:null});});
    return()=>{active=false;};
  },[opened,replyRefresh]);
  const canReply=status==="ready"&&!!selected?.email&&replyState.owner===selected.id&&replyState.status==="ready"&&!replyState.record&&!uncertainReplies.current.has(selected.id);
  async function sendReply(){
    if(replyLock.current||!canReply||!response.trim()||response.trim().length>4000)return;
    if(!confirm("Send this response to "+selected.email+"?"))return;
    replyLock.current=true;setReplyError("");setReplyState(v=>({...v,status:"sending"}));
    try{
      const {data,error}=await supabaseAdmin.functions.invoke("berry-reply-feedback",{body:{feedback_id:selected.id,message:response.trim()}});
      if(error||data?.success!==true||data.status!=="accepted")throw Error("Unconfirmed");
      uncertainReplies.current.add(selected.id);
      if(inboxMounted.current)setResponse("");
    }catch{uncertainReplies.current.add(selected.id);if(inboxMounted.current)setReplyError("Sending could not be confirmed. Check the recorded status before attempting another response.");}
    finally{replyLock.current=false;if(inboxMounted.current)setReplyRefresh(v=>v+1);}
  }

  const [attachments, setAttachments] = useState({ id: null, urls: [], status: "idle" });
  useEffect(() => {
    let active = true;
    const paths = selected?.attachment_paths || [];
    if (!paths.length) { setAttachments({ id: opened, urls: [], status: "idle" }); return; }
    setAttachments({ id: opened, urls: [], status: "loading" });
    supabaseAdmin.storage.from("berry-feedback-images").createSignedUrls(paths, 300).then(({data,error}) => {
      if (!active) return;
      const urls = (data || []).filter(item => item.signedUrl && !item.error).map(item => item.signedUrl);
      setAttachments({ id: opened, urls, status: error || urls.length !== paths.length ? "error" : "ready" });
    }).catch(() => { if (active) setAttachments({ id: opened, urls: [], status: "error" }); });
    return () => { active = false; };
  }, [opened, selected?.attachment_paths]);
  const visible = rows.filter(row => (filter === "all" || !row.read_at) && (categoryFilter==="all"||row.category===categoryFilter) && [row.email || "Anonymous", categories[row.category]?.label, row.message].join(" ").toLowerCase().includes(search.toLowerCase()));
  const buttonStyle = { padding: "8px 12px", border: `1px solid ${COLORS.border}`, borderRadius: 7, background: COLORS.card, color: COLORS.pine, font: "inherit", fontSize: 13, cursor: "pointer" };
  const formatTime = value => new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  return <section style={{ minWidth: 0, color: COLORS.text }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 }}><div><h2 style={{ fontSize: 26, color: COLORS.onyx, margin: "0 0 6px" }}>Feedback inbox</h2><p style={{margin:0,color:COLORS.muted,fontSize:13}}>Review customer concerns, suggestions and submitted images.</p></div><button type="button" style={buttonStyle} disabled={status === "loading"} onClick={() => setRefresh(v => v + 1)}>Refresh</button></div>
    {status==="ready"&&<div className="berry-hub-metrics" style={{marginBottom:20}}>{[["Recent submissions",rows.length],["Unread",rows.filter(r=>!r.read_at).length],["Reported problems",rows.filter(r=>r.category==="problem").length]].map(([label,value])=><div key={label} style={{background:"#fff",border:"1px solid "+COLORS.border,borderRadius:12,padding:18}}><div style={{fontSize:12,color:COLORS.muted}}>{label}</div><strong style={{display:"block",fontSize:24,marginTop:8}}>{value}</strong></div>)}</div>}
    {readError && <p role="alert" style={{ color: COLORS.danger, fontSize: 13 }}>{readError}</p>}
    {selected && <StudioModal title="Customer feedback" busy={replyState.status==="sending"} onClose={()=>{if(!response.trim()||confirm("Discard your unsent response?"))setOpened(null);}}>

      <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:24}}>
        <div aria-hidden="true" style={{width:44,height:44,borderRadius:"50%",background:COLORS.pineLight,color:COLORS.pine,display:"grid",placeItems:"center",fontWeight:700,flexShrink:0}}>{(selected.email||"A").charAt(0).toUpperCase()}</div>
        <div style={{flex:"1 1 180px",minWidth:0}}><strong style={{display:"block",overflowWrap:"anywhere",fontSize:15}}>{selected.email||"Anonymous"}</strong><time style={{display:"block",fontSize:12,color:COLORS.muted,marginTop:4}} dateTime={selected.created_at}>{formatTime(selected.created_at)}</time></div>
        <span style={{fontSize:12,fontWeight:600,padding:"5px 10px",borderRadius:20,color:(categories[selected.category]||categories.general).color,background:(categories[selected.category]||categories.general).bg}}>{categories[selected.category]?.label||"Feedback"}</span>
      </div>
      <section style={{marginBottom:16}}><h3 style={{fontSize:14,marginBottom:8}}>Customer's message</h3><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.7,background:"#f5f7f8",borderRadius:10,padding:16,margin:0}}>{selected.message}</p></section>
      {!!selected.attachment_paths?.length && <section style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 12 }}><strong style={{ fontSize: 13 }}>Attachments ({selected.attachment_paths.length})</strong>{attachments.id === opened && <><div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>{attachments.urls.map((url,index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" style={{ color: COLORS.pine, fontSize: 12 }}><img src={url} alt={`Feedback attachment ${index+1}`} style={{ display: "block", width: 120, height: 90, objectFit: "cover", borderRadius: 8, border: `1px solid ${COLORS.border}` }}/><span>View image {index+1}</span></a>)}</div>{attachments.status === "loading" && <p role="status">Loading images...</p>}{attachments.status === "error" && <p role="alert">Some images could not be loaded. Reopen the message to retry.</p>}</>}</section>}
      <section style={{borderTop:"1px solid "+COLORS.border,marginTop:24,paddingTop:20}}>
        <h3 style={{fontSize:16,marginBottom:8}}>Your response</h3>
        {!selected.email?<p style={{color:COLORS.muted,fontSize:13}}>No email address was provided with this submission.</p>:<p style={{fontSize:13,color:COLORS.muted,overflowWrap:"anywhere"}}>Recipient: {selected.email}</p>}
        {replyState.status==="loading"&&<p role="status">Checking response history…</p>}
        {replyState.status==="error"&&<p role="alert">Response service unavailable. <button className="cf-btn" onClick={()=>setReplyRefresh(v=>v+1)}>Retry</button></p>}
        {replyState.owner===opened&&replyState.record&&<div style={{marginTop:16}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:10}}><span style={{fontSize:12,fontWeight:600,color:replyState.record.status==="accepted"?"#166534":"#92400e"}}>{replyState.record.status==="accepted"?"✓ Accepted by email server":"Sending outcome requires verification"}</span><time style={{fontSize:12,color:COLORS.muted}}>{formatTime(replyState.record.accepted_at||replyState.record.created_at)}</time></div><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.7,border:"1px solid "+COLORS.border,borderRadius:10,padding:16,margin:0}}>{replyState.record.message}</p></div>}
        {(canReply||(replyState.owner===opened&&replyState.status==="sending"))&&<><textarea aria-label="Email response" className="cf-input" placeholder="Write your response to the customer…" maxLength={4000} value={response} disabled={replyState.status==="sending"} onChange={e=>setResponse(e.target.value)} style={{width:"100%",minHeight:140,marginTop:12,padding:12}}/><div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button className="cf-btn" disabled={!canReply||!response.trim()} style={{background:COLORS.pine,color:"#fff",padding:"10px 18px",borderRadius:8}} onClick={sendReply}>{replyState.status==="sending"?"Sending…":"Send email response"}</button></div></>}
        {(replyError||(selected&&uncertainReplies.current.has(selected.id)&&!replyState.record&&replyState.status==="ready"))&&<p role="alert" style={{color:COLORS.danger,fontSize:13}}>{replyError||"Response outcome requires verification. Reload and review the recorded status before retrying."}</p>}
      </section>
    </StudioModal>}
    <>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}><input aria-label="Search feedback" placeholder="Search feedback..." value={search} onChange={e => setSearch(e.target.value)} style={{ flex: "1 1 180px", minWidth: 0, padding: "9px 12px", border: `1px solid ${COLORS.border}`, borderRadius: 7, font: "inherit", fontSize: 13 }}/><select aria-label="Feedback category" className="cf-input" style={{width:180}} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">All categories</option>{Object.entries(categories).map(([key,v])=><option key={key} value={key}>{v.label}</option>)}</select>{["all","unread"].map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} style={{ ...buttonStyle, background: filter === f ? COLORS.pineLight : COLORS.card }}>{f === "all" ? `All (${rows.length})` : `Unread (${rows.filter(row => !row.read_at).length})`}</button>)}</div>
      <div style={{ background: COLORS.card, border: `1px solid ${COLORS.border}`, borderRadius: 10, overflow: "hidden" }}>
        {status !== "ready" || !visible.length ? <p role="status" style={{ padding: "40px 20px", textAlign:"center", color: COLORS.muted, fontSize: 13 }}>{status === "loading" ? "Loading feedback..." : status === "error" ? "Unable to load feedback. Try refreshing." : rows.length===0?"No feedback yet. Customer submissions will appear here.":"No matching feedback. Try changing the filters."}</p> : visible.map(row => {
          const unread = !row.read_at;
          const category = categories[row.category] || categories.general;
          return <button key={row.id} type="button" onClick={() => openMessage(row)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minWidth: 0, textAlign: "left", border: 0, borderBottom: `1px solid ${COLORS.border}`, padding: "16px", flexWrap:"wrap", background: unread ? COLORS.pineLight : COLORS.card, color: COLORS.text, font: "inherit", fontSize: 13, cursor: "pointer" }}>
            <span aria-label={unread ? "Unread" : "Read"} style={{ width: 7, height: 7, flexShrink: 0, borderRadius: "50%", background: unread ? COLORS.pine : "transparent" }}/>
            <span style={{ flex: "0 1 140px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: unread ? 600 : 400 }}>{row.email || "Anonymous"}</span>
            <span style={{ flexShrink: 0, fontSize: 11, color: category.color, background: category.bg, borderRadius: 12, padding: "3px 7px" }}>{category.label}</span>
            <span style={{ flex: "1 1 100px", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: unread ? 600 : 400 }}>{row.message}</span>
            {!!row.attachment_paths?.length && <span title={`${row.attachment_paths.length} attachments`} style={{ display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0, color: COLORS.muted }}><Paperclip size={13}/>{row.attachment_paths.length}</span>}
            <time dateTime={row.created_at} style={{ fontSize: 11, color: COLORS.muted, flexShrink: 0 }}>{formatTime(row.created_at)}</time>
          </button>;
        })}
      </div><p style={{ fontSize: 11, color: COLORS.muted }}>Private · Latest 100 submissions · Read status shared across administrators</p>
    </>
  </section>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="/payment-return" element={<PaymentReturn />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/*" element={<><CustomerApp /><FeedbackWidget /></>} />
      </Routes>
    </BrowserRouter>
  );
}
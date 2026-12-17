import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

const BADGE_STYLES = {
  Concert: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  Comedy: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Sports: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  UPCOMING: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  CANCELLED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  VALID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  USED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  REFUNDED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  PAID: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  ALREADY_SCANNED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  INVALID: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  TRANSFERRED_OLD_QR: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function StatusBadge({ status, label, className = '' }) {
  const style = BADGE_STYLES[status] || 'bg-slate-700/50 text-slate-300 border-slate-600';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style} ${className}`}
    >
      {label || status}
    </span>
  );
}

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const Icon =
          t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        const colors =
          t.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
            : t.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/40 text-rose-100'
              : 'bg-slate-900/95 border-indigo-500/40 text-slate-100';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-2xl backdrop-blur ${colors}`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="text-sm leading-snug flex-1">{t.message}</p>
            <button
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-white transition"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

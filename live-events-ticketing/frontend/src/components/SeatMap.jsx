import React, { useMemo } from 'react';
import { Accessibility, Lock, Ban } from 'lucide-react';

export function SeatMap({
  sections = [],
  seats = [],
  orphanSeatIds = new Set(),
  onToggleSeat,
  disabled = false,
}) {
  const grouped = useMemo(() => {
    const seatsBySection = new Map();
    for (const sec of sections) {
      seatsBySection.set(sec.id, new Map());
    }
    for (const seat of seats) {
      if (!seatsBySection.has(seat.section_id)) {
        seatsBySection.set(seat.section_id, new Map());
      }
      const rowMap = seatsBySection.get(seat.section_id);
      if (!rowMap.has(seat.row_label)) rowMap.set(seat.row_label, []);
      rowMap.get(seat.row_label).push(seat);
    }

    return sections.map((sec) => {
      const rowMap = seatsBySection.get(sec.id) || new Map();
      const rows = Array.from(rowMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([rowLabel, rowSeats]) => ({
          rowLabel,
          seats: [...rowSeats].sort((a, b) => a.seat_number - b.seat_number),
        }));
      return { section: sec, rows };
    });
  }, [sections, seats]);

  return (
    <div className="space-y-6">
      {/* Stage indicator */}
      <div className="relative flex flex-col items-center">
        <div className="w-3/4 max-w-md h-10 rounded-b-full bg-gradient-to-b from-indigo-500/30 to-violet-500/10 border-x border-b border-indigo-400/40 flex items-center justify-center shadow-[0_10px_35px_-10px_rgba(99,102,241,0.5)]">
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-indigo-200">
            Stage / Court Front
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-300 bg-slate-900/70 border border-slate-800 rounded-xl px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded bg-emerald-500/20 border border-emerald-400/70" />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded bg-indigo-500 border border-indigo-300 shadow-sm shadow-indigo-500/50" />
          Held by You (8m)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded bg-amber-500/30 border border-amber-400/70" />
          Held by Other
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded bg-slate-700 border border-slate-600" />
          Sold
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded bg-hatched border border-slate-700" />
          Blocked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Accessibility className="w-4 h-4 text-sky-400" />
          Accessible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded border-2 border-orange-400 animate-pulse" />
          Orphan Gap
        </span>
      </div>

      {/* Sections */}
      <div className="space-y-5">
        {grouped.map(({ section, rows }) => (
          <div
            key={section.id}
            className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-800/80">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: section.color || '#6366f1' }}
                />
                <h3 className="font-semibold text-white">{section.name}</h3>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {section.category_name}
                </span>
              </div>
              <span className="text-sm font-bold text-emerald-400">
                ${Number(section.price).toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-400">/ seat</span>
              </span>
            </div>

            <div className="space-y-2.5 overflow-x-auto pb-1">
              {rows.map(({ rowLabel, seats: rowSeats }) => (
                <div key={rowLabel} className="flex items-center gap-2 min-w-max">
                  <span className="w-7 text-xs font-mono font-semibold text-slate-400 text-right shrink-0">
                    {rowLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {rowSeats.map((seat) => {
                      const isOrphan = orphanSeatIds.has(seat.id);
                      const isMine = seat.status === 'HELD_ME';
                      const isAvail = seat.status === 'AVAILABLE';
                      const isOther = seat.status === 'HELD_OTHER';
                      const isSold = seat.status === 'SOLD';
                      const isBlocked = seat.status === 'BLOCKED';
                      const clickable = !disabled && (isAvail || isMine);

                      let classes =
                        'relative w-9 h-9 rounded-lg text-[11px] font-semibold flex items-center justify-center transition-all select-none border ';
                      if (isBlocked) {
                        classes +=
                          'bg-hatched border-slate-700/80 text-slate-600 cursor-not-allowed';
                      } else if (isSold) {
                        classes +=
                          'bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed';
                      } else if (isOther) {
                        classes +=
                          'bg-amber-500/20 border-amber-400/60 text-amber-300 cursor-not-allowed';
                      } else if (isMine) {
                        classes +=
                          'bg-indigo-600 border-indigo-300 text-white shadow-md shadow-indigo-500/40 scale-105 cursor-pointer hover:bg-indigo-500';
                      } else {
                        classes += seat.is_accessible
                          ? 'bg-sky-500/15 border-sky-400/60 text-sky-200 hover:bg-sky-500/30 cursor-pointer'
                          : 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/30 cursor-pointer';
                      }

                      if (isOrphan) {
                        classes += ' ring-2 ring-orange-400 ring-offset-2 ring-offset-slate-950 animate-pulse';
                      }

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={!clickable}
                          onClick={() => clickable && onToggleSeat(seat)}
                          title={`${seat.label} — $${Number(seat.price).toFixed(2)} (${seat.status}${
                            seat.is_accessible ? ', Accessible' : ''
                          }${isOrphan ? ' — Orphan Gap Warning!' : ''})`}
                          className={classes}
                        >
                          {isBlocked ? (
                            <Ban className="w-3.5 h-3.5" />
                          ) : isSold ? (
                            <Lock className="w-3 h-3" />
                          ) : seat.is_accessible && !isMine ? (
                            <Accessibility className="w-4 h-4 text-sky-300" />
                          ) : (
                            <span>{seat.seat_number}</span>
                          )}
                          {seat.is_accessible && isMine && (
                            <Accessibility className="w-2.5 h-2.5 absolute -top-1 -right-1 bg-sky-500 text-white rounded-full p-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import React, { useEffect } from 'react';
import { Users, Clock, ShieldCheck, FastForward, UserPlus } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function WaitingRoomPanel({ event, queueState, onRefresh }) {
  const { notify } = useApp();

  useEffect(() => {
    if (queueState?.status === 'NOT_JOINED') {
      api.joinWaitingRoom(event.id).then(onRefresh).catch(() => {});
    }
  }, [event.id, queueState?.status, onRefresh]);

  const handleSimulate = async () => {
    try {
      await api.simulateQueueTraffic(event.id, 3);
      notify.info('Added 3 simulated buyers to the waiting room.');
      onRefresh();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleAdmitNext = async () => {
    try {
      const res = await api.admitNextInQueue(event.id, 1);
      if (res.admitted_count > 0) {
        notify.success('Admitted next buyer in queue!');
      } else {
        notify.info('Queue is already empty.');
      }
      onRefresh();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const position = queueState?.position || 1;
  const totalWaiting = Math.max(position, queueState?.total_waiting || 1);
  const progressPct = Math.max(10, Math.round(((totalWaiting - position + 1) / totalWaiting) * 100));

  return (
    <div className="max-w-2xl mx-auto bg-slate-900/90 border border-indigo-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold">
          <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping" />
          High-Demand Virtual Waiting Room
        </div>
        <span className="text-xs text-slate-400">Auto-admitting every ~6s</span>
      </div>

      <h2 className="text-2xl font-bold text-white mb-2">{event.title}</h2>
      <p className="text-sm text-slate-400 mb-8">
        High-demand queue mode is active. You are in an ordered waiting room and will be
        automatically admitted to the interactive seat map as capacity opens.
      </p>

      <div className="grid grid-cols-3 gap-4 mb-6">
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-center">
          <p className="text-xs text-slate-400 mb-1">Your Position</p>
          <p className="text-3xl font-extrabold text-indigo-400">#{position}</p>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400 mb-1">
            <Users className="w-3.5 h-3.5" /> Ahead of You
          </div>
          <p className="text-3xl font-extrabold text-white">{queueState?.ahead_count ?? 0}</p>
        </div>
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-slate-400 mb-1">
            <Clock className="w-3.5 h-3.5" /> Est. Wait
          </div>
          <p className="text-3xl font-extrabold text-emerald-400">
            ~{queueState?.estimated_wait_seconds ?? 6}s
          </p>
        </div>
      </div>

      <div className="mb-8">
        <div className="flex justify-between text-xs text-slate-400 mb-2">
          <span>Queue Progress (Ticket #{queueState?.queue_number || 1})</span>
          <span>{progressPct}%</span>
        </div>
        <div className="h-3 w-full bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400 transition-all duration-700"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-slate-800">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Seat map unlocks automatically upon admission
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSimulate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Simulate +3 Queue
          </button>
          <button
            type="button"
            onClick={handleAdmitNext}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition"
          >
            <FastForward className="w-3.5 h-3.5" />
            Admit Next (Demo)
          </button>
        </div>
      </div>
    </div>
  );
}

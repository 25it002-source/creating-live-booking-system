import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Ticket, Compass, Mail } from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { TicketCard } from '../components/TicketCard';

export function MyTicketsPage() {
  const { activeBuyer, notify } = useApp();
  const [emailFilter, setEmailFilter] = useState(activeBuyer.email);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setEmailFilter(activeBuyer.email);
  }, [activeBuyer.email]);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTickets(emailFilter);
      setTickets(res.tickets || []);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [emailFilter, notify]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <Ticket className="w-7 h-7 text-indigo-400" />
            My E-Tickets
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Scannable QR passes and ticket transfers (transfers blocked within 2 hours of showtime).
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
          <Mail className="w-4 h-4 text-slate-400" />
          <input
            type="email"
            value={emailFilter}
            onChange={(e) => setEmailFilter(e.target.value)}
            aria-label="Filter tickets by owner email"
            className="bg-transparent text-xs text-white focus:outline-none w-48"
            placeholder="Lookup by email..."
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-400">Loading your tickets...</div>
      ) : tickets.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-12 text-center space-y-3">
          <p className="text-slate-300 font-medium">
            No tickets found for <span className="text-indigo-300">{emailFilter}</span>.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
          >
            <Compass className="w-4 h-4" /> Browse Live Events
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {tickets.map((t) => (
            <TicketCard key={t.id} ticket={t} onTransferred={loadTickets} />
          ))}
        </div>
      )}
    </div>
  );
}

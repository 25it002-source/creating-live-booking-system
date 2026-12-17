import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  MapPin,
  Search,
  Sparkles,
  Users,
  ArrowRight,
  Filter,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';

export function HomePage() {
  const { notify } = useApp();
  const [events, setEvents] = useState([]);
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);

  const [city, setCity] = useState('ALL');
  const [genre, setGenre] = useState('ALL');
  const [date, setDate] = useState('');
  const [query, setQuery] = useState('');

  const loadFilters = useCallback(async () => {
    try {
      const meta = await api.getFilterMeta();
      setCities(meta.cities || []);
    } catch {
      // ignore
    }
  }, []);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEvents({ city, genre, date, q: query });
      setEvents(res.events || []);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [city, genre, date, query, notify]);

  useEffect(() => {
    loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const resetFilters = () => {
    setCity('ALL');
    setGenre('ALL');
    setDate('');
    setQuery('');
  };

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 border border-indigo-500/20 p-6 sm:p-10 shadow-2xl">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Real-Time Seat Holds &bull; Transactional Checkout &bull; QR E-Tickets
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
            Discover Live Concerts, Comedy &amp; Championship Sports
          </h1>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl">
            Pick your exact seats on interactive venue maps with 8-minute hold protection, fair
            virtual waiting rooms for high-demand drops, and instant transferable QR tickets.
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-indigo-400" /> Filter Events
          </span>
          {(city !== 'ALL' || genre !== 'ALL' || date || query) && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300"
            >
              <RotateCcw className="w-3 h-3" /> Reset filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search show or venue..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            aria-label="Filter by City"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Genre"
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Genres</option>
            <option value="Concert">Concert</option>
            <option value="Comedy">Comedy</option>
            <option value="Sports">Sports</option>
          </select>

          <input
            type="date"
            aria-label="Filter by Date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-indigo-500"
          />
        </div>
      </section>

      {/* Event Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-72 rounded-3xl bg-slate-900/60 border border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="text-center py-16 bg-slate-900/50 border border-slate-800 rounded-3xl">
          <p className="text-slate-300 font-medium">No events match your current filters.</p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-3 px-4 py-2 rounded-xl bg-indigo-600 text-xs font-semibold text-white"
          >
            Show All Events
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((ev) => {
            const isCancelled = ev.status === 'CANCELLED';
            return (
              <div
                key={ev.id}
                className="group bg-slate-900/80 border border-slate-800 hover:border-indigo-500/40 rounded-3xl p-6 flex flex-col justify-between transition shadow-lg hover:shadow-indigo-500/10"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={ev.genre} />
                      <StatusBadge status={ev.status} />
                    </div>
                    {ev.waiting_room_enabled && !isCancelled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <Users className="w-3 h-3" /> Queue Active
                      </span>
                    )}
                  </div>

                  <h2 className="text-xl font-bold text-white group-hover:text-indigo-300 transition">
                    {ev.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                    {ev.description}
                  </p>

                  <div className="mt-4 space-y-1.5 text-xs text-slate-300">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>{new Date(ev.starts_at).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>
                        {ev.venue_name} &bull; {ev.city}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-400">From</p>
                    <p className="text-lg font-extrabold text-white">
                      ${Number(ev.min_price || 0).toFixed(0)}
                      <span className="text-xs font-normal text-slate-400 ml-1.5">
                        &bull; {ev.available_seats} left
                      </span>
                    </p>
                  </div>
                  <Link
                    to={`/events/${ev.id}`}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                      isCancelled
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/25'
                    }`}
                  >
                    {isCancelled
                      ? 'View Details'
                      : ev.waiting_room_enabled
                        ? 'Enter Queue'
                        : 'Select Seats'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

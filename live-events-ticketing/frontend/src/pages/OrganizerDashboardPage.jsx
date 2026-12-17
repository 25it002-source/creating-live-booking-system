import React, { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  DollarSign,
  Ticket,
  PackageOpen,
  RotateCcw,
  Users,
  AlertOctagon,
  Plus,
  FastForward,
  UserPlus,
  Clock,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/StatusBadge';

export function OrganizerDashboardPage() {
  const { role, notify } = useApp();
  const [overview, setOverview] = useState(null);
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newEvent, setNewEvent] = useState({
    venue_id: '',
    title: '',
    genre: 'Concert',
    description: '',
    starts_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
    max_tickets_per_user: 6,
    waiting_room_enabled: false,
  });

  const loadData = useCallback(async () => {
    try {
      const [ov, ven] = await Promise.all([api.getOrganizerOverview(), api.getVenues()]);
      setOverview(ov);
      setVenues(ven.venues || []);
      if (ven.venues?.length > 0) {
        setNewEvent((prev) => (prev.venue_id ? prev : { ...prev, venue_id: ven.venues[0].id }));
      }
    } catch (err) {
      notify.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 6000);
    return () => clearInterval(timer);
  }, [loadData]);

  const handleToggleWaitingRoom = async (ev) => {
    try {
      await api.updateEventSettings(ev.id, {
        waiting_room_enabled: !ev.waiting_room_enabled,
      });
      notify.success(
        `Virtual Waiting Room ${!ev.waiting_room_enabled ? 'ENABLED' : 'DISABLED'} for ${ev.title}`
      );
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleUpdateMaxTickets = async (ev, nextLimit) => {
    try {
      await api.updateEventSettings(ev.id, { max_tickets_per_user: nextLimit });
      notify.success(`Max tickets per user updated to ${nextLimit}.`);
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleSetShowInOneHour = async (ev) => {
    try {
      const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      await api.updateEventSettings(ev.id, { starts_at: inOneHour });
      notify.info(`Showtime moved to +1 hour from now (2-hour transfer cutoff is now active!).`);
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleAdmitNext = async (eventId) => {
    try {
      const res = await api.admitNextInQueue(eventId, 1);
      notify.success(`Admitted ${res.admitted_count} buyer(s) from waiting room.`);
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleSimulateQueue = async (eventId) => {
    try {
      await api.simulateQueueTraffic(eventId, 3);
      notify.info('Added 3 simulated buyers to queue.');
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleConfirmCancelRefund = async () => {
    if (!cancelTarget) return;
    try {
      const res = await api.cancelAndRefundEvent(cancelTarget.event.id);
      notify.success(
        `Cancelled "${cancelTarget.event.title}" — Refunded ${res.refunded_orders_count} order(s) totaling $${res.total_refunded_amount.toFixed(2)}.`
      );
      setCancelTarget(null);
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    try {
      await api.createEvent(newEvent);
      notify.success(`Created event "${newEvent.title}".`);
      setShowCreateModal(false);
      setNewEvent((prev) => ({ ...prev, title: '', description: '' }));
      loadData();
    } catch (err) {
      notify.error(err.message);
    }
  };

  if (role !== 'ORGANIZER') {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center text-sm text-slate-300">
        Switch to <strong>Event Organizer</strong> in the navbar to access revenue analytics,
        waiting room controls, and bulk refunds.
      </div>
    );
  }

  if (loading || !overview) {
    return <div className="py-16 text-center text-slate-400">Loading organizer analytics...</div>;
  }

  const { totals, events } = overview;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <LayoutDashboard className="w-7 h-7 text-indigo-400" />
            Organizer Dashboard &amp; Refunds
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time revenue, category sales, queue management, and one-click event cancellation.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25"
        >
          <Plus className="w-4 h-4" /> Create Event
        </button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Net Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">
            ${Number(totals.total_net_revenue).toFixed(2)}
          </p>
          <p className="text-xs text-slate-400 mt-1">{totals.total_orders} paid orders</p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Tickets Sold</span>
            <Ticket className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">{totals.total_sold}</p>
          <p className="text-xs text-slate-400 mt-1">Active confirmed seats</p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Remaining Inventory</span>
            <PackageOpen className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-3xl font-extrabold text-white">{totals.total_remaining}</p>
          <p className="text-xs text-slate-400 mt-1">Available sellable seats</p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Total Refunded</span>
            <RotateCcw className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-3xl font-extrabold text-rose-300">
            ${Number(totals.total_refunded).toFixed(2)}
          </p>
          <p className="text-xs text-slate-400 mt-1">Bulk &amp; cancelled orders</p>
        </div>
      </div>

      {/* Per-event Breakdown */}
      <div className="space-y-6">
        {events.map((item) => {
          const { event, inventory, revenue, category_sales: categories, waiting_room: wr } = item;
          const isCancelled = event.status === 'CANCELLED';

          return (
            <div
              key={event.id}
              className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <StatusBadge status={event.genre} />
                    <StatusBadge status={event.status} />
                    <span className="text-xs text-slate-400">
                      {event.venue_name} &bull; {new Date(event.starts_at).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-white">{event.title}</h2>
                </div>

                {!isCancelled && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(item)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold text-rose-200 transition"
                  >
                    <AlertOctagon className="w-4 h-4 text-rose-400" />
                    Cancel Event &amp; Bulk Refund
                  </button>
                )}
              </div>

              {/* Metrics row */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <p className="text-slate-400">Net Revenue</p>
                  <p className="text-lg font-bold text-emerald-400">
                    ${revenue.net_revenue.toFixed(2)}
                  </p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <p className="text-slate-400">Sold / Sellable</p>
                  <p className="text-lg font-bold text-white">
                    {inventory.sold_seats} / {inventory.sellable_seats}
                  </p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <p className="text-slate-400">Remaining</p>
                  <p className="text-lg font-bold text-sky-300">{inventory.remaining_seats}</p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <p className="text-slate-400">Active Holds</p>
                  <p className="text-lg font-bold text-amber-300">{inventory.held_seats}</p>
                </div>
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <p className="text-slate-400">Promo Discounts</p>
                  <p className="text-lg font-bold text-slate-200">
                    -${revenue.promo_discounts.toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Category-wise sales */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-2 pr-4 font-semibold">Category / Section</th>
                      <th className="py-2 pr-4 font-semibold">Price</th>
                      <th className="py-2 pr-4 font-semibold">Sold</th>
                      <th className="py-2 pr-4 font-semibold">Remaining</th>
                      <th className="py-2 pr-4 font-semibold">Revenue</th>
                      <th className="py-2 font-semibold w-40">Sell-Through</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {categories.map((cat) => {
                      const pct =
                        cat.sellable_seats > 0
                          ? Math.round((cat.sold_count / cat.sellable_seats) * 100)
                          : 0;
                      return (
                        <tr key={cat.section_name} className="text-slate-200">
                          <td className="py-2.5 pr-4 font-medium">
                            {cat.category_name}{' '}
                            <span className="text-slate-500">({cat.section_name})</span>
                          </td>
                          <td className="py-2.5 pr-4">${Number(cat.unit_price).toFixed(2)}</td>
                          <td className="py-2.5 pr-4 font-semibold">{cat.sold_count}</td>
                          <td className="py-2.5 pr-4">{cat.remaining_seats}</td>
                          <td className="py-2.5 pr-4 text-emerald-400 font-semibold">
                            ${Number(cat.category_revenue).toFixed(2)}
                          </td>
                          <td className="py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-indigo-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="w-9 text-right text-slate-400">{pct}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Event Controls: Waiting Room + Max Tickets + Cutoff test */}
              {!isCancelled && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggleWaitingRoom(event)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold transition ${
                        wr.enabled
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                          : 'bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Waiting Room: {wr.enabled ? `ON (${wr.waiting_count} waiting)` : 'OFF'}
                    </button>

                    {wr.enabled && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSimulateQueue(event.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          <UserPlus className="w-3.5 h-3.5" /> +3 Queue
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdmitNext(event.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
                        >
                          <FastForward className="w-3.5 h-3.5" /> Admit Next
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-slate-300">
                      Max / User:
                      <select
                        value={event.max_tickets_per_user}
                        onChange={(e) => handleUpdateMaxTickets(event, Number(e.target.value))}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                      >
                        {[2, 4, 6, 8, 10].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleSetShowInOneHour(event)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                      title="Move showtime to 1 hour from now to test the 2-hour ticket transfer cutoff"
                    >
                      <Clock className="w-3.5 h-3.5 text-amber-400" /> Test 2h Transfer Cutoff
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bulk Refund Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-lg">
              <AlertOctagon className="w-6 h-6" />
              Confirm Cancel &amp; Bulk Refund
            </div>
            <p className="text-sm text-slate-300">
              Cancelling <strong>{cancelTarget.event.title}</strong> will atomically:
            </p>
            <ul className="text-xs text-slate-300 space-y-1.5 bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
              <li>
                &bull; Refund <strong>{cancelTarget.revenue.paid_orders}</strong> paid order(s)
              </li>
              <li>
                &bull; Void <strong>{cancelTarget.inventory.sold_seats}</strong> active E-Ticket(s)
              </li>
              <li>
                &bull; Issue total refund of{' '}
                <strong className="text-rose-300">
                  ${cancelTarget.revenue.net_revenue.toFixed(2)}
                </strong>
              </li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Keep Event
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelRefund}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
              >
                Cancel Event &amp; Refund All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Event Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white">Create New Event</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateEvent} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Venue</label>
                <select
                  required
                  value={newEvent.venue_id}
                  onChange={(e) => setNewEvent((p) => ({ ...p, venue_id: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.city})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Event Title</label>
                  <input
                    type="text"
                    required
                    value={newEvent.title}
                    onChange={(e) => setNewEvent((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Electric Horizons Festival"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Genre</label>
                  <select
                    value={newEvent.genre}
                    onChange={(e) => setNewEvent((p) => ({ ...p, genre: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  >
                    <option value="Concert">Concert</option>
                    <option value="Comedy">Comedy</option>
                    <option value="Sports">Sports</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Max Tickets / User</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={newEvent.max_tickets_per_user}
                    onChange={(e) =>
                      setNewEvent((p) => ({ ...p, max_tickets_per_user: Number(e.target.value) }))
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Showtime</label>
                  <input
                    type="datetime-local"
                    required
                    value={newEvent.starts_at}
                    onChange={(e) => setNewEvent((p) => ({ ...p, starts_at: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={newEvent.description}
                    onChange={(e) => setNewEvent((p) => ({ ...p, description: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={newEvent.waiting_room_enabled}
                  onChange={(e) =>
                    setNewEvent((p) => ({ ...p, waiting_room_enabled: e.target.checked }))
                  }
                />
                Enable High-Demand Virtual Waiting Room at launch
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                >
                  Publish Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

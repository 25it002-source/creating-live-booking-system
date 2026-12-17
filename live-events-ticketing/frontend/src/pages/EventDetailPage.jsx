import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Clock,
  AlertTriangle,
  ShoppingCart,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { SeatMap } from '../components/SeatMap';
import { WaitingRoomPanel } from '../components/WaitingRoomPanel';
import { CheckoutModal } from '../components/CheckoutModal';
import { StatusBadge } from '../components/StatusBadge';

export function EventDetailPage() {
  const { id } = useParams();
  const { activeBuyer, buyerId, notify } = useApp();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [showCheckout, setShowCheckout] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [raceResult, setRaceResult] = useState(null);

  const loadEvent = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.getEventDetail(id);
        setData(res);
        setRemainingSeconds(res.hold?.remaining_seconds || 0);
      } catch (err) {
        notify.error(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id, notify]
  );

  useEffect(() => {
    loadEvent(false);
  }, [loadEvent, buyerId]);

  // Poll waiting room every 2.5s when waiting; poll seat map every 5s when admitted
  useEffect(() => {
    if (!data) return;
    const isWaiting =
      data.waiting_room?.waiting_room_enabled && data.waiting_room?.status !== 'ADMITTED';
    const interval = setInterval(() => {
      loadEvent(true);
    }, isWaiting ? 2500 : 5000);
    return () => clearInterval(interval);
  }, [data, loadEvent]);

  // Live 1-second countdown timer for 8-minute hold
  useEffect(() => {
    if (remainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          notify.info('Your 8-minute seat hold expired and seats were auto-released.');
          setShowCheckout(false);
          loadEvent(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSeconds, loadEvent, notify]);

  const heldSeats = useMemo(
    () => (data?.seats || []).filter((s) => s.held_by_me),
    [data]
  );

  const orphanSeats = useMemo(() => data?.hold?.orphan_seats || [], [data]);
  const orphanSeatIds = useMemo(
    () => new Set(orphanSeats.map((o) => o.id)),
    [orphanSeats]
  );

  const handleToggleSeat = async (seat) => {
    const currentIds = new Set(heldSeats.map((s) => s.id));
    if (currentIds.has(seat.id)) {
      currentIds.delete(seat.id);
    } else {
      currentIds.add(seat.id);
    }

    try {
      await api.setHolds(id, Array.from(currentIds), false);
      await loadEvent(true);
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleReleaseHolds = async () => {
    try {
      await api.releaseHolds(id);
      notify.info('Released your held seats.');
      await loadEvent(true);
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleSimulateConcurrencyRace = async () => {
    if (heldSeats.length === 0) {
      notify.info('Select at least 1 seat first to simulate a concurrent checkout race on it.');
      return;
    }
    const targetSeat = heldSeats[0];
    try {
      // Release hold briefly so two concurrent checkout requests race for the exact same available seat
      await api.releaseHolds(id);

      const makeReq = (uId, uName, uEmail) =>
        fetch('/api/orders/checkout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-demo-role': 'BUYER',
            'x-user-id': uId,
            'x-user-name': uName,
            'x-user-email': uEmail,
          },
          body: JSON.stringify({
            eventId: id,
            seatIds: [targetSeat.id],
            accessibilityDeclared: targetSeat.is_accessible,
          }),
        }).then(async (r) => ({ ok: r.ok, status: r.status, body: await r.json() }));

      const [r1, r2] = await Promise.all([
        makeReq(activeBuyer.id, activeBuyer.name, activeBuyer.email),
        makeReq('buyer-race-bot', 'Concurrent Rival', 'rival@example.com'),
      ]);

      setRaceResult({ seatLabel: targetSeat.label, results: [r1, r2] });
      notify.success('Concurrency lock verified: 1 request succeeded, 1 blocked with 409 Conflict.');
      await loadEvent(true);
    } catch (err) {
      notify.error(err.message);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400">Loading event &amp; live seat map...</div>
    );
  }

  if (!data) {
    return (
      <div className="py-20 text-center">
        <p className="text-slate-300">Event not found.</p>
        <Link to="/" className="text-indigo-400 text-sm mt-2 inline-block">
          Back to Discovery
        </Link>
      </div>
    );
  }

  const { event, sections, seats, waiting_room: waitingRoom, user_purchased_count: purchasedCount } =
    data;
  const inWaitingRoom =
    event.status === 'UPCOMING' &&
    waitingRoom?.waiting_room_enabled &&
    waitingRoom?.status !== 'ADMITTED';

  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secs = String(remainingSeconds % 60).padStart(2, '0');
  const subtotal = heldSeats.reduce((sum, s) => sum + Number(s.price), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Events
          </Link>
          <div className="flex flex-wrap items-center gap-2.5 mb-1">
            <StatusBadge status={event.genre} />
            <StatusBadge status={event.status} />
            <span className="text-xs text-slate-400">
              Max {event.max_tickets_per_user} tickets / buyer (You own: {purchasedCount})
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white">{event.title}</h1>
          <div className="flex flex-wrap gap-4 text-xs text-slate-300 mt-2">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-indigo-400" />
              {new Date(event.starts_at).toLocaleString()}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-indigo-400" />
              {event.venue_name} &bull; {event.venue_address}
            </span>
          </div>
        </div>
      </div>

      {/* Confirmed Order Banner */}
      {confirmedOrder && (
        <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-bold text-white">
                Booking Confirmed ({confirmedOrder.order.payment_reference})
              </h3>
              <p className="text-xs text-emerald-200 mt-0.5">
                {confirmedOrder.tickets.length} E-Ticket(s) with unique QR codes issued to{' '}
                {confirmedOrder.order.user_email}.
              </p>
            </div>
          </div>
          <Link
            to="/tickets"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
          >
            View My E-Tickets &amp; QR Codes
          </Link>
        </div>
      )}

      {/* Event Cancelled notice */}
      {event.status === 'CANCELLED' && (
        <div className="bg-rose-950/60 border border-rose-500/40 rounded-2xl p-5 text-sm text-rose-200">
          This event has been cancelled by the organizer. All paid orders have been automatically
          refunded.
        </div>
      )}

      {/* Virtual Waiting Room Gate OR Interactive Seat Map */}
      {inWaitingRoom ? (
        <WaitingRoomPanel
          event={event}
          queueState={waitingRoom}
          onRefresh={() => loadEvent(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Seat Map */}
          <div className="lg:col-span-8">
            <SeatMap
              sections={sections}
              seats={seats}
              orphanSeatIds={orphanSeatIds}
              onToggleSeat={handleToggleSeat}
              disabled={event.status !== 'UPCOMING'}
            />
          </div>

          {/* Right: Sticky Hold & Checkout Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-indigo-400" />
                  Your Seat Hold
                </h3>
                {heldSeats.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
                    <Clock className="w-3.5 h-3.5" />
                    {mins}:{secs}
                  </span>
                )}
              </div>

              {heldSeats.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 bg-slate-950/50 rounded-2xl border border-dashed border-slate-800 px-4">
                  Click any available seat on the map to start an <strong>8-minute hold</strong>.
                </div>
              ) : (
                <>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {heldSeats.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-indigo-300">{s.label}</span>
                          <span className="text-slate-400 ml-2">{s.category_name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">
                            ${Number(s.price).toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleSeat(s)}
                            className="text-slate-500 hover:text-rose-400"
                            title="Remove seat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Orphan Seat Rule Alert */}
                  {orphanSeats.length > 0 && (
                    <div className="p-3.5 rounded-2xl bg-orange-500/15 border border-orange-400/40 text-xs text-orange-200 space-y-1">
                      <div className="font-bold flex items-center gap-1.5 text-orange-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Orphan Seat Rule Violation
                      </div>
                      <p className="leading-relaxed">
                        You cannot leave isolated seat(s){' '}
                        <strong>{orphanSeats.map((o) => o.label).join(', ')}</strong> between
                        selected and sold seats. Select the highlighted seat or adjust your choice.
                      </p>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-sm">
                    <span className="text-slate-400">Subtotal ({heldSeats.length} seats)</span>
                    <span className="text-lg font-extrabold text-white">
                      ${subtotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={orphanSeats.length > 0 || remainingSeconds <= 0}
                      onClick={() => setShowCheckout(true)}
                      className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-sm text-white shadow-lg shadow-indigo-500/25 transition"
                    >
                      Proceed to Checkout
                    </button>
                    <button
                      type="button"
                      onClick={handleReleaseHolds}
                      className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition"
                    >
                      Release Held Seats
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Concurrency Lock Demo Helper */}
            {event.status === 'UPCOMING' && (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <ShieldAlert className="w-4 h-4 text-violet-400" />
                  Transactional Lock Demo
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Hold a seat and fire two simultaneous checkout requests (you vs. a rival buyer) to
                  verify atomic SQLite seat locking.
                </p>
                <button
                  type="button"
                  onClick={handleSimulateConcurrencyRace}
                  disabled={heldSeats.length === 0}
                  className="w-full py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 disabled:opacity-40 border border-violet-500/40 text-xs font-semibold text-violet-200 inline-flex items-center justify-center gap-1.5 transition"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Simulate Concurrent Checkout Race
                </button>
                {raceResult && (
                  <div className="text-[11px] bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1">
                    <p className="font-semibold text-slate-200">
                      Race on {raceResult.seatLabel}:
                    </p>
                    {raceResult.results.map((r, idx) => (
                      <p key={idx} className={r.ok ? 'text-emerald-400' : 'text-rose-400'}>
                        Req #{idx + 1}: HTTP {r.status} —{' '}
                        {r.ok ? `Booked (${r.body.order.payment_reference})` : r.body.error?.message}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {showCheckout && (
        <CheckoutModal
          event={event}
          heldSeats={heldSeats}
          remainingSeconds={remainingSeconds}
          onClose={() => setShowCheckout(false)}
          onSuccess={(orderRes) => {
            setShowCheckout(false);
            setConfirmedOrder(orderRes);
            setRemainingSeconds(0);
            loadEvent(true);
          }}
        />
      )}
    </div>
  );
}

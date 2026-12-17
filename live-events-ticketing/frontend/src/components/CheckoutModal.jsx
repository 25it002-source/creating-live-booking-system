import React, { useState, useEffect } from 'react';
import {
  X,
  Tag,
  Accessibility,
  CreditCard,
  Clock,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function CheckoutModal({
  event,
  heldSeats,
  remainingSeconds,
  onClose,
  onSuccess,
}) {
  const { activeBuyer, notify } = useApp();
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [availablePromos, setAvailablePromos] = useState([]);
  const [accessibilityDeclared, setAccessibilityDeclared] = useState(false);
  const [cardName, setCardName] = useState(activeBuyer.name);
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('12/29');
  const [cvc, setCvc] = useState('888');
  const [submitting, setSubmitting] = useState(false);

  const hasAccessibleSeat = heldSeats.some((s) => s.is_accessible);
  const subtotal = Math.round(heldSeats.reduce((sum, s) => sum + Number(s.price), 0) * 100) / 100;
  const serviceFee = Math.round(subtotal * 0.08 * 100) / 100;
  const discountAmount = appliedPromo ? Number(appliedPromo.discount_amount) : 0;
  const total = Math.max(0, Math.round((subtotal + serviceFee - discountAmount) * 100) / 100);

  useEffect(() => {
    api.getPromos().then((res) => setAvailablePromos(res.promos || [])).catch(() => {});
  }, []);

  const handleApplyPromo = async (codeOverride) => {
    const codeToTry = (codeOverride ?? promoInput).trim().toUpperCase();
    if (!codeToTry) {
      setAppliedPromo(null);
      return;
    }
    try {
      const res = await api.validatePromo(codeToTry, subtotal);
      setPromoInput(codeToTry);
      setAppliedPromo(res);
      notify.success(`Promo ${res.promo.code} applied: -$${res.discount_amount.toFixed(2)}`);
    } catch (err) {
      setAppliedPromo(null);
      notify.error(err.message);
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    if (hasAccessibleSeat && !accessibilityDeclared) {
      notify.error('Please confirm the accessibility seating declaration before paying.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.checkout({
        eventId: event.id,
        seatIds: heldSeats.map((s) => s.id),
        promoCode: appliedPromo?.promo?.code || undefined,
        accessibilityDeclared,
        buyerName: cardName || activeBuyer.name,
        buyerEmail: activeBuyer.email,
        paymentMethod: 'CARD_SIMULATED',
      });
      notify.success(`Payment successful! ${res.tickets.length} E-Ticket(s) generated.`);
      onSuccess(res);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const secs = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-3xl max-w-xl w-full p-6 shadow-2xl my-8">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h2 className="text-xl font-bold text-white">Complete Checkout</h2>
            <p className="text-xs text-slate-400 mt-0.5">{event.title}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
              <Clock className="w-3.5 h-3.5" />
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleCheckout} className="space-y-5 mt-5">
          {/* Seats summary */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
            <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Selected Seats ({heldSeats.length})
            </p>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {heldSeats.map((s) => (
                <div key={s.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-200 flex items-center gap-2">
                    <span className="font-mono font-semibold text-indigo-300">{s.label}</span>
                    <span className="text-xs text-slate-400">{s.category_name}</span>
                    {s.is_accessible && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                        <Accessibility className="w-3 h-3" /> Accessible
                      </span>
                    )}
                  </span>
                  <span className="font-medium text-white">${Number(s.price).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Promo code */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Promo Code
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder="Enter code (e.g. MUSIC15)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="button"
                onClick={() => handleApplyPromo()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition"
              >
                Apply
              </button>
            </div>
            {availablePromos.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {availablePromos.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handleApplyPromo(p.code)}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/20 transition"
                  >
                    {p.code} (
                    {p.discount_type === 'PERCENT'
                      ? `${p.discount_value}% off`
                      : `$${p.discount_value} off`}
                    )
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Accessibility Declaration */}
          {hasAccessibleSeat && (
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 cursor-pointer">
              <input
                type="checkbox"
                checked={accessibilityDeclared}
                onChange={(e) => setAccessibilityDeclared(e.target.checked)}
                className="mt-1 rounded border-sky-400 text-sky-500 focus:ring-sky-500"
              />
              <div className="text-xs text-sky-100 leading-relaxed">
                <span className="font-semibold flex items-center gap-1.5 text-sky-300 mb-0.5">
                  <Accessibility className="w-4 h-4" /> Mandatory Accessibility Declaration
                </span>
                I confirm that at least one attendee in my party requires accessible seating or
                companion accommodation.
              </div>
            </label>
          )}

          {/* Simulated Payment */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-indigo-400" /> Simulated Payment
              </span>
              <span className="text-[11px] text-emerald-400 font-medium">Instant Demo Auth</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                placeholder="Cardholder Name"
                required
                className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={cardNumber}
                onChange={(e) => setCardNumber(e.target.value)}
                placeholder="Card Number"
                required
                className="sm:col-span-2 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
                placeholder="MM/YY"
                required
                className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={cvc}
                onChange={(e) => setCvc(e.target.value)}
                placeholder="CVC"
                required
                className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Totals */}
          <div className="space-y-1.5 text-sm border-t border-slate-800 pt-4">
            <div className="flex justify-between text-slate-400">
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Platform &amp; Venue Fee (8%)</span>
              <span>${serviceFee.toFixed(2)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-400">
                <span>Promo ({appliedPromo?.promo?.code})</span>
                <span>-${discountAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-white pt-1.5 border-t border-slate-800/80">
              <span>Total Due</span>
              <span>${total.toFixed(2)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || remainingSeconds <= 0}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 font-semibold text-white flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 transition"
          >
            {submitting ? (
              'Processing Atomic Checkout...'
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5" />
                Pay ${total.toFixed(2)} &amp; Issue E-Tickets
                <Sparkles className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

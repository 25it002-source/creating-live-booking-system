import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Send,
  Copy,
  Download,
  Calendar,
  MapPin,
  Accessibility,
  History,
  AlertTriangle,
  X,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function TicketCard({ ticket, onTransferred }) {
  const { notify } = useApp();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [transferring, setTransferring] = useState(false);

  useEffect(() => {
    QRCode.toDataURL(ticket.qr_token, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [ticket.qr_token]);

  const msUntilShow = new Date(ticket.event_starts_at).getTime() - Date.now();
  const hoursUntilShow = msUntilShow / (1000 * 60 * 60);
  const transferBlockedByCutoff = hoursUntilShow <= 2;
  const canTransfer = ticket.status === 'VALID' && ticket.event_status === 'UPCOMING';

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(ticket.qr_token);
      notify.success('Copied QR token to clipboard for scanner testing.');
    } catch {
      notify.info(`QR Token: ${ticket.qr_token}`);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${ticket.seat_label}-${ticket.qr_token}.png`;
    link.click();
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    setTransferring(true);
    try {
      const res = await api.transferTicket(ticket.id, recipientEmail, recipientName);
      notify.success(
        `Ticket transferred to ${res.transfer.to_email}. Old QR invalidated and new QR issued!`
      );
      setShowTransfer(false);
      setRecipientEmail('');
      setRecipientName('');
      onTransferred();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-3xl overflow-hidden flex flex-col sm:flex-row">
      {/* Left: QR code panel */}
      <div className="sm:w-56 bg-slate-950/80 p-5 flex flex-col items-center justify-center border-b sm:border-b-0 sm:border-r border-slate-800 gap-3">
        {qrDataUrl ? (
          <div className="bg-white p-2.5 rounded-2xl shadow-lg">
            <img
              src={qrDataUrl}
              alt={`QR Code for ${ticket.seat_label}`}
              className={`w-36 h-36 ${ticket.status === 'REFUNDED' ? 'opacity-25 grayscale' : ''}`}
            />
          </div>
        ) : (
          <div className="w-36 h-36 bg-slate-800 rounded-2xl animate-pulse" />
        )}
        <p className="text-[11px] font-mono text-slate-400 text-center break-all">
          {ticket.qr_token}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyToken}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
          >
            <Copy className="w-3 h-3" /> Copy
          </button>
          <button
            type="button"
            onClick={handleDownloadQr}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition"
          >
            <Download className="w-3 h-3" /> PNG
          </button>
        </div>
      </div>

      {/* Right: Ticket details */}
      <div className="flex-1 p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <StatusBadge status={ticket.status} />
              <StatusBadge status={ticket.event_genre} />
              <span className="text-xs text-slate-400 font-mono">v{ticket.qr_version}</span>
            </div>
            <span className="text-lg font-bold text-white">${Number(ticket.price).toFixed(2)}</span>
          </div>

          <h3 className="text-xl font-bold text-white">{ticket.event_title}</h3>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 mt-1.5">
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              {new Date(ticket.event_starts_at).toLocaleString()}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-indigo-400" />
              {ticket.venue_name}, {ticket.venue_city}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3.5">
            <div>
              <p className="text-[11px] text-slate-400">Seat</p>
              <p className="text-base font-bold font-mono text-indigo-300 flex items-center gap-1.5">
                {ticket.seat_label}
                {ticket.is_accessible && <Accessibility className="w-4 h-4 text-sky-400" />}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Section / Category</p>
              <p className="text-sm font-medium text-white">{ticket.category_name}</p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[11px] text-slate-400">Attendee</p>
              <p className="text-xs font-medium text-slate-200 truncate">{ticket.owner_email}</p>
            </div>
          </div>

          {ticket.status === 'USED' && ticket.scanned_at && (
            <p className="mt-2.5 text-xs text-sky-300">
              Scanned at <strong>{ticket.scanned_gate}</strong> on{' '}
              {new Date(ticket.scanned_at).toLocaleString()}
            </p>
          )}

          {ticket.transfers?.length > 0 && (
            <div className="mt-3 text-xs text-slate-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-violet-400" />
              Transferred {ticket.transfers.length}x (last from {ticket.transfers[0].from_email}; old QR invalidated)
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
          <span className="text-xs text-slate-500 font-mono">Order Ref: {ticket.payment_reference}</span>
          {canTransfer && (
            <button
              type="button"
              onClick={() => setShowTransfer(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-semibold text-indigo-300 transition"
            >
              <Send className="w-3.5 h-3.5" />
              Transfer Ticket
            </button>
          )}
        </div>
      </div>

      {/* Transfer Modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white">Transfer Ticket ({ticket.seat_label})</h3>
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {transferBlockedByCutoff && (
              <div className="mt-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Transfers are blocked within 2 hours of showtime. Attempting transfer will be
                  rejected by the server policy.
                </span>
              </div>
            )}

            <p className="text-xs text-slate-400 mt-4 leading-relaxed">
              Transferring immediately invalidates your current QR code (
              <span className="font-mono text-slate-300">{ticket.qr_token}</span>) and issues a
              brand-new QR code to the recipient.
            </p>

            <form onSubmit={handleTransferSubmit} className="space-y-3 mt-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Recipient Email
                </label>
                <input
                  type="email"
                  required
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="priya@example.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Recipient Name (optional)
                </label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Priya Nair"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTransfer(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferring}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                >
                  {transferring ? 'Transferring...' : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState, useCallback, useRef } from 'react';
import jsQR from 'jsqr';
import {
  QrCode,
  Camera,
  CameraOff,
  Upload,
  Wifi,
  WifiOff,
  RefreshCw,
  DownloadCloud,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ScanLine,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';
import { StatusBadge } from '../components/StatusBadge';

const OFFLINE_QUEUE_KEY = 'uc12_gate_offline_queue';
const manifestKey = (eventId) => `uc12_gate_manifest_${eventId}`;

export function GateScannerPage() {
  const { role, notify } = useApp();
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [gateName, setGateName] = useState('Gate A - Main');
  const [qrInput, setQrInput] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [recentScans, setRecentScans] = useState([]);
  const [manifestTickets, setManifestTickets] = useState([]);

  // Offline support
  const [offlineMode, setOfflineMode] = useState(!navigator.onLine);
  const [cachedManifest, setCachedManifest] = useState(null);
  const [offlineQueue, setOfflineQueue] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [syncReport, setSyncReport] = useState(null);

  // Camera scanning
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastCameraTokenRef = useRef({ token: '', ts: 0 });

  const loadEventsAndHistory = useCallback(async () => {
    try {
      const evRes = await api.getEvents();
      const evList = evRes.events || [];
      setEvents(evList);
      const targetId = selectedEventId || evList[0]?.id || '';
      if (!selectedEventId && targetId) setSelectedEventId(targetId);

      if (targetId) {
        const [scansRes, manRes] = await Promise.all([
          api.getGateScans(targetId).catch(() => ({ scans: [] })),
          api.getGateManifest(targetId).catch(() => null),
        ]);
        setRecentScans(scansRes.scans || []);
        if (manRes) setManifestTickets(manRes.tickets || []);
      }
    } catch {
      // ignore when offline
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadEventsAndHistory();
  }, [loadEventsAndHistory]);

  // Load cached manifest from localStorage when event changes
  useEffect(() => {
    if (!selectedEventId) return;
    try {
      const raw = localStorage.getItem(manifestKey(selectedEventId));
      setCachedManifest(raw ? JSON.parse(raw) : null);
    } catch {
      setCachedManifest(null);
    }
  }, [selectedEventId]);

  useEffect(() => {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
  }, [offlineQueue]);

  useEffect(() => {
    const onOnline = () => notify.info('Network restored — you can now sync offline scans.');
    const onOffline = () => {
      setOfflineMode(true);
      notify.info('Network disconnected — switched to Offline Manifest Mode.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notify]);

  const handleCacheManifest = async () => {
    if (!selectedEventId) return;
    try {
      const manifest = await api.getGateManifest(selectedEventId);
      localStorage.setItem(manifestKey(selectedEventId), JSON.stringify(manifest));
      setCachedManifest(manifest);
      setManifestTickets(manifest.tickets || []);
      notify.success(`Cached ${manifest.tickets.length} ticket(s) offline for this event.`);
    } catch (err) {
      notify.error(err.message);
    }
  };

  const evaluateOfflineScan = useCallback(
    (token) => {
      if (!cachedManifest) {
        return {
          valid: false,
          status: 'INVALID',
          message: 'No offline manifest cached for this event. Connect online and cache first.',
        };
      }
      const nowIso = new Date().toISOString();
      const cleaned = token.trim();

      const oldTransfer = (cachedManifest.invalidated_tokens || []).find(
        (t) => t.old_qr_token === cleaned
      );
      if (oldTransfer) {
        return {
          valid: false,
          status: 'TRANSFERRED_OLD_QR',
          message: `Invalidated QR (Offline Cache): transferred to ${oldTransfer.to_email}.`,
          qr_token: cleaned,
          gate_name: gateName,
          scanned_at: nowIso,
        };
      }

      const idx = (cachedManifest.tickets || []).findIndex((t) => t.qr_token === cleaned);
      if (idx === -1) {
        return {
          valid: false,
          status: 'INVALID',
          message: 'QR token not found in cached event manifest.',
          qr_token: cleaned,
          gate_name: gateName,
          scanned_at: nowIso,
        };
      }

      const ticket = cachedManifest.tickets[idx];
      if (ticket.status === 'REFUNDED') {
        return {
          valid: false,
          status: 'REFUNDED',
          message: 'Ticket refunded / void (Offline Cache).',
          ticket,
        };
      }
      if (ticket.status === 'USED') {
        return {
          valid: false,
          status: 'ALREADY_SCANNED',
          message: 'Already Scanned (Offline Cache)',
          first_scanned_at: ticket.scanned_at,
          first_scanned_gate: ticket.scanned_gate,
          ticket,
        };
      }

      // Mark USED in localStorage manifest immediately so offline duplicate scans are caught
      const updatedManifest = {
        ...cachedManifest,
        tickets: cachedManifest.tickets.map((t, i) =>
          i === idx ? { ...t, status: 'USED', scanned_at: nowIso, scanned_gate: gateName } : t
        ),
      };
      localStorage.setItem(manifestKey(selectedEventId), JSON.stringify(updatedManifest));
      setCachedManifest(updatedManifest);

      setOfflineQueue((prev) => [
        ...prev,
        {
          clientScanId: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          eventId: selectedEventId,
          qrToken: cleaned,
          gateName,
          scannedAt: nowIso,
        },
      ]);

      return {
        valid: true,
        status: 'VALID',
        message: `Entry Approved (Offline) — ${ticket.seat_label} queued for sync`,
        scanned_at: nowIso,
        scanned_gate: gateName,
        ticket,
      };
    },
    [cachedManifest, gateName, selectedEventId]
  );

  const handleValidateToken = useCallback(
    async (rawToken) => {
      const token = String(rawToken || qrInput).trim();
      if (!token) {
        notify.error('Enter or scan a QR token first.');
        return;
      }
      setQrInput(token);

      if (offlineMode) {
        const res = evaluateOfflineScan(token);
        setScanResult(res);
        return;
      }

      try {
        const res = await api.scanTicket({
          qrToken: token,
          gateName,
          eventId: selectedEventId || null,
        });
        setScanResult(res);
        loadEventsAndHistory();
      } catch (err) {
        // Fallback to offline cache if network error
        if (err.name === 'TypeError' && cachedManifest) {
          setOfflineMode(true);
          setScanResult(evaluateOfflineScan(token));
        } else {
          notify.error(err.message);
        }
      }
    },
    [qrInput, offlineMode, evaluateOfflineScan, gateName, selectedEventId, loadEventsAndHistory, cachedManifest, notify]
  );

  const handleSyncOfflineScans = async () => {
    if (offlineQueue.length === 0) {
      notify.info('No pending offline scans to sync.');
      return;
    }
    try {
      const res = await api.syncOfflineScans(offlineQueue);
      setSyncReport(res);
      setOfflineQueue([]);
      notify.success(
        `Synced ${res.synced_count} scan(s): ${res.approved_count} approved, ${res.conflict_count} conflict(s).`
      );
      loadEventsAndHistory();
      if (selectedEventId) await handleCacheManifest();
    } catch (err) {
      notify.error(`Sync failed: ${err.message}`);
    }
  };

  const handleUploadQrImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          notify.success(`Decoded QR from image: ${code.data}`);
          handleValidateToken(code.data);
        } else {
          notify.error('Could not detect a QR code in that image.');
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      notify.error('Camera API not supported in this browser. Use QR upload or token paste.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        const scanFrame = () => {
          const video = videoRef.current;
          if (!video || !streamRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              const now = Date.now();
              if (
                code.data !== lastCameraTokenRef.current.token ||
                now - lastCameraTokenRef.current.ts > 3000
              ) {
                lastCameraTokenRef.current = { token: code.data, ts: now };
                handleValidateToken(code.data);
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      }, 150);
    } catch (err) {
      notify.error(`Unable to start camera: ${err.message}`);
    }
  };

  useEffect(() => () => stopCamera(), [stopCamera]);

  if (role !== 'GATE_STAFF' && role !== 'ORGANIZER') {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center text-sm text-slate-300">
        Switch to <strong>Gate Staff</strong> or <strong>Event Organizer</strong> in the navbar to
        validate entry QR codes.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Offline Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <QrCode className="w-7 h-7 text-indigo-400" />
            Gate Validation Scanner
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Validate attendee QR passes, catch duplicate scans, and work seamlessly offline with
            sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCacheManifest}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
          >
            <DownloadCloud className="w-4 h-4 text-sky-400" />
            Cache Manifest ({cachedManifest ? cachedManifest.tickets?.length : 0})
          </button>

          <button
            type="button"
            onClick={() => setOfflineMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              offlineMode
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            }`}
          >
            {offlineMode ? <WifiOff className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
            {offlineMode ? 'Offline Mode ON' : 'Online Mode'}
          </button>

          <button
            type="button"
            onClick={handleSyncOfflineScans}
            disabled={offlineQueue.length === 0 || offlineMode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-xs font-semibold text-white"
          >
            <RefreshCw className="w-4 h-4" />
            Sync Offline ({offlineQueue.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Scanner Controls */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Event Gate Scope</label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Scanner Gate</label>
                <select
                  value={gateName}
                  onChange={(e) => setGateName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="Gate A - Main">Gate A - Main</option>
                  <option value="Gate B - VIP">Gate B - VIP</option>
                  <option value="Gate C - Accessible">Gate C - Accessible</option>
                </select>
              </div>
            </div>

            {/* Manual QR Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleValidateToken(qrInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste or scan QR token (e.g. TKT-...)"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white inline-flex items-center gap-1.5"
              >
                <ScanLine className="w-4 h-4" /> Validate
              </button>
            </form>

            {/* Camera & Upload PNG */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                  cameraActive
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
              >
                {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                {cameraActive ? 'Stop Camera' : 'Scan via Webcam'}
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer">
                <Upload className="w-4 h-4" />
                Upload QR PNG
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadQrImage}
                  className="hidden"
                />
              </label>

              {manifestTickets.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) handleValidateToken(e.target.value);
                  }}
                  className="ml-auto bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-indigo-300"
                >
                  <option value="">Quick Pick Demo Ticket QR...</option>
                  {manifestTickets.map((t) => (
                    <option key={t.id} value={t.qr_token}>
                      {t.seat_label} — {t.owner_name} [{t.status}]
                    </option>
                  ))}
                </select>
              )}
            </div>

            {cameraActive && (
              <div className="rounded-2xl overflow-hidden border border-indigo-500/40 bg-black">
                <video ref={videoRef} className="w-full max-h-64 object-cover" muted playsInline />
              </div>
            )}
          </div>

          {/* Scan Result Banner */}
          {scanResult && (
            <div
              className={`rounded-3xl border p-6 shadow-xl ${
                scanResult.valid
                  ? 'bg-emerald-950/60 border-emerald-500/50'
                  : scanResult.status === 'ALREADY_SCANNED'
                    ? 'bg-amber-950/60 border-amber-500/50'
                    : 'bg-rose-950/60 border-rose-500/50'
              }`}
            >
              <div className="flex items-start gap-3.5">
                {scanResult.valid ? (
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                ) : scanResult.status === 'ALREADY_SCANNED' ? (
                  <AlertTriangle className="w-8 h-8 text-amber-400 shrink-0" />
                ) : (
                  <XCircle className="w-8 h-8 text-rose-400 shrink-0" />
                )}
                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={scanResult.status} />
                    <span className="text-xs font-mono text-slate-300">{scanResult.qr_token}</span>
                  </div>
                  <h3 className="text-lg font-bold text-white">{scanResult.message}</h3>
                  {scanResult.status === 'ALREADY_SCANNED' && (
                    <p className="text-xs text-amber-200">
                      First scanned at <strong>{scanResult.first_scanned_gate}</strong> on{' '}
                      {new Date(scanResult.first_scanned_at).toLocaleString()}
                    </p>
                  )}
                  {scanResult.ticket && (
                    <p className="text-xs text-slate-300 pt-1">
                      Seat <strong>{scanResult.ticket.seat_label}</strong> ({scanResult.ticket.category_name}) &bull; Attendee:{' '}
                      {scanResult.ticket.owner_name} ({scanResult.ticket.owner_email})
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {syncReport && (
            <div className="bg-slate-900 border border-indigo-500/30 rounded-2xl p-4 text-xs space-y-2">
              <p className="font-bold text-indigo-300">
                Offline Sync Report: {syncReport.approved_count} approved,{' '}
                {syncReport.conflict_count} conflict(s)
              </p>
              {syncReport.results.map((r, i) => (
                <div key={i} className="flex justify-between text-slate-300">
                  <span className="font-mono">{r.qr_token}</span>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Recent Scan Log */}
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-3xl p-5 space-y-3">
          <h2 className="font-bold text-white text-sm">Recent Gate Validation Log</h2>
          {recentScans.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No scans recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
              {recentScans.map((s) => (
                <div
                  key={s.id}
                  className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={s.result} />
                      <span className="font-mono text-slate-200">{s.seat_label || 'Unknown'}</span>
                      {Boolean(s.synced_from_offline) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300">
                          Synced
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {s.gate_name} &bull; {new Date(s.scanned_at).toLocaleTimeString()}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 truncate max-w-[110px]">
                    {s.qr_token}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

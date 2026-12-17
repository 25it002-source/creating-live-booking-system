import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  MapPin,
  Plus,
  Accessibility,
  Ban,
  Check,
  DollarSign,
  Layers,
  Save,
} from 'lucide-react';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

export function VenueManagerPage() {
  const { notify, role } = useApp();
  const [venues, setVenues] = useState([]);
  const [selectedVenueId, setSelectedVenueId] = useState('');
  const [venueDetail, setVenueDetail] = useState(null);
  const [paintMode, setPaintMode] = useState('ACCESSIBLE'); // ACCESSIBLE | BLOCKED | STANDARD

  // New venue form
  const [newVenue, setNewVenue] = useState({ name: '', city: '', address: '' });

  // New section form
  const [newSection, setNewSection] = useState({
    name: '',
    code: '',
    rows: 'A,B',
    seats_per_row: 8,
    default_price: 85,
    color: '#6366f1',
  });

  // Per-show pricing editor
  const [selectedEventId, setSelectedEventId] = useState('');
  const [pricingDraft, setPricingDraft] = useState([]);

  const loadVenues = useCallback(async () => {
    try {
      const res = await api.getVenues();
      setVenues(res.venues || []);
      if (res.venues?.length > 0) {
        setSelectedVenueId((prev) => prev || res.venues[0].id);
      }
    } catch (err) {
      notify.error(err.message);
    }
  }, [notify]);

  const loadVenueDetail = useCallback(async () => {
    if (!selectedVenueId) return;
    try {
      const detail = await api.getVenueDetail(selectedVenueId);
      setVenueDetail(detail);
      const firstEv = detail.events?.[0]?.id || '';
      setSelectedEventId((prev) =>
        detail.events?.some((e) => e.id === prev) ? prev : firstEv
      );
    } catch (err) {
      notify.error(err.message);
    }
  }, [selectedVenueId, notify]);

  useEffect(() => {
    loadVenues();
  }, [loadVenues]);

  useEffect(() => {
    loadVenueDetail();
  }, [loadVenueDetail]);

  useEffect(() => {
    if (!venueDetail || !selectedEventId) {
      setPricingDraft([]);
      return;
    }
    const existing = venueDetail.event_pricing?.[selectedEventId] || [];
    const bySec = new Map(existing.map((p) => [p.section_id, p]));
    setPricingDraft(
      venueDetail.sections.map((sec) => {
        const match = bySec.get(sec.id);
        return {
          section_id: sec.id,
          section_name: sec.name,
          category_name: match?.category_name || sec.name,
          price: match?.price ?? sec.default_price,
        };
      })
    );
  }, [venueDetail, selectedEventId]);

  const groupedSections = useMemo(() => {
    if (!venueDetail) return [];
    const bySection = new Map();
    for (const s of venueDetail.seats) {
      if (!bySection.has(s.section_id)) bySection.set(s.section_id, new Map());
      const rows = bySection.get(s.section_id);
      if (!rows.has(s.row_label)) rows.set(s.row_label, []);
      rows.get(s.row_label).push(s);
    }
    return venueDetail.sections.map((sec) => {
      const rowMap = bySection.get(sec.id) || new Map();
      const rows = Array.from(rowMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([rowLabel, seats]) => ({
          rowLabel,
          seats: [...seats].sort((a, b) => a.seat_number - b.seat_number),
        }));
      return { section: sec, rows };
    });
  }, [venueDetail]);

  const handleCreateVenue = async (e) => {
    e.preventDefault();
    try {
      const res = await api.createVenue(newVenue);
      notify.success(`Created venue "${res.venue.name}"`);
      setNewVenue({ name: '', city: '', address: '' });
      await loadVenues();
      setSelectedVenueId(res.venue.id);
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleAddSection = async (e) => {
    e.preventDefault();
    if (!selectedVenueId) return;
    try {
      await api.addVenueSection(selectedVenueId, newSection);
      notify.success(`Added section "${newSection.name}" with generated seats.`);
      setNewSection({
        name: '',
        code: '',
        rows: 'A,B',
        seats_per_row: 8,
        default_price: 85,
        color: '#6366f1',
      });
      await loadVenueDetail();
      await loadVenues();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handlePaintSeat = async (seat) => {
    let payload = {};
    if (paintMode === 'ACCESSIBLE') {
      payload = { is_accessible: !seat.is_accessible, is_blocked: false };
    } else if (paintMode === 'BLOCKED') {
      payload = { is_blocked: !seat.is_blocked, is_accessible: false };
    } else {
      payload = { is_accessible: false, is_blocked: false };
    }

    try {
      await api.updateSeat(seat.id, payload);
      await loadVenueDetail();
    } catch (err) {
      notify.error(err.message);
    }
  };

  const handleSaveShowPricing = async () => {
    if (!selectedEventId) return;
    try {
      await api.updateEventPricing(selectedEventId, pricingDraft);
      notify.success('Updated per-show price categories.');
      await loadVenueDetail();
    } catch (err) {
      notify.error(err.message);
    }
  };

  if (role !== 'VENUE_MANAGER' && role !== 'ORGANIZER') {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center text-sm text-slate-300">
        Switch to <strong>Venue Manager</strong> or <strong>Event Organizer</strong> in the top
        navbar to edit venue layouts.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <MapPin className="w-7 h-7 text-indigo-400" />
            Venue &amp; Seat Map Configurator
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Define sections, rows, seats, mark accessibility/blocked seats, and assign per-show
            price categories.
          </p>
        </div>

        <select
          aria-label="Select Venue"
          value={selectedVenueId}
          onChange={(e) => setSelectedVenueId(e.target.value)}
          className="bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-medium text-white focus:outline-none focus:border-indigo-500"
        >
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.city}) — {v.seat_count} seats
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Create Venue, Add Section, Per-Show Pricing */}
        <div className="lg:col-span-4 space-y-6">
          {/* Add Section */}
          <form
            onSubmit={handleAddSection}
            className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3"
          >
            <h2 className="font-bold text-white text-sm flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" /> Add Section &amp; Generate Rows
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="Section Name (e.g. Balcony)"
                value={newSection.name}
                onChange={(e) => setNewSection((s) => ({ ...s, name: e.target.value }))}
                className="col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                placeholder="Code (e.g. BAL)"
                value={newSection.code}
                onChange={(e) => setNewSection((s) => ({ ...s, code: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white uppercase"
              />
              <input
                type="number"
                required
                min="1"
                placeholder="Base Price ($)"
                value={newSection.default_price}
                onChange={(e) => setNewSection((s) => ({ ...s, default_price: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                placeholder="Rows (e.g. A,B,C)"
                value={newSection.rows}
                onChange={(e) => setNewSection((s) => ({ ...s, rows: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                required
                min="1"
                max="30"
                placeholder="Seats/Row"
                value={newSection.seats_per_row}
                onChange={(e) => setNewSection((s) => ({ ...s, seats_per_row: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Add Section to Venue
            </button>
          </form>

          {/* Per-Show Price Categories */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-white text-sm flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-400" /> Assign Price Categories Per Show
            </h2>
            {venueDetail?.events?.length === 0 ? (
              <p className="text-xs text-slate-400">No events scheduled at this venue yet.</p>
            ) : (
              <>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                >
                  {(venueDetail?.events || []).map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.genre})
                    </option>
                  ))}
                </select>
                <div className="space-y-2.5">
                  {pricingDraft.map((item, idx) => (
                    <div
                      key={item.section_id}
                      className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2"
                    >
                      <p className="text-[11px] font-semibold text-slate-400">
                        Section: {item.section_name}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={item.category_name}
                          onChange={(e) =>
                            setPricingDraft((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, category_name: e.target.value } : p
                              )
                            )
                          }
                          placeholder="Category Name"
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.price}
                          onChange={(e) =>
                            setPricingDraft((prev) =>
                              prev.map((p, i) => (i === idx ? { ...p, price: e.target.value } : p))
                            )
                          }
                          placeholder="Price ($)"
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSaveShowPricing}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Save Show Pricing
                </button>
              </>
            )}
          </div>

          {/* Create New Venue */}
          <form
            onSubmit={handleCreateVenue}
            className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3"
          >
            <h2 className="font-bold text-white text-sm">Create New Venue</h2>
            <input
              type="text"
              required
              placeholder="Venue Name"
              value={newVenue.name}
              onChange={(e) => setNewVenue((v) => ({ ...v, name: e.target.value }))}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="City"
                value={newVenue.city}
                onChange={(e) => setNewVenue((v) => ({ ...v, city: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Street Address"
                value={newVenue.address}
                onChange={(e) => setNewVenue((v) => ({ ...v, address: e.target.value }))}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
            >
              Create Venue
            </button>
          </form>
        </div>

        {/* Right column: Interactive Seat Map Paint Editor */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-300">
              Click seats below to configure layout:
            </span>
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setPaintMode('ACCESSIBLE')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  paintMode === 'ACCESSIBLE'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Accessibility className="w-3.5 h-3.5" /> Toggle Accessible
              </button>
              <button
                type="button"
                onClick={() => setPaintMode('BLOCKED')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  paintMode === 'BLOCKED'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Ban className="w-3.5 h-3.5" /> Toggle Blocked
              </button>
              <button
                type="button"
                onClick={() => setPaintMode('STANDARD')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  paintMode === 'STANDARD'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Check className="w-3.5 h-3.5" /> Reset Standard
              </button>
            </div>
          </div>

          {groupedSections.length === 0 ? (
            <div className="bg-slate-900/50 border border-dashed border-slate-800 rounded-2xl p-12 text-center text-sm text-slate-400">
              This venue has no sections yet. Add a section on the left to generate rows and seats.
            </div>
          ) : (
            groupedSections.map(({ section, rows }) => (
              <div
                key={section.id}
                className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5"
              >
                <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: section.color }}
                    />
                    <h3 className="font-bold text-white">{section.name}</h3>
                    <span className="text-xs font-mono text-slate-400">({section.code})</span>
                  </div>
                  <span className="text-xs text-slate-400">
                    Default: ${Number(section.default_price).toFixed(2)}
                  </span>
                </div>

                <div className="space-y-2 overflow-x-auto">
                  {rows.map(({ rowLabel, seats }) => (
                    <div key={rowLabel} className="flex items-center gap-2 min-w-max">
                      <span className="w-6 text-xs font-mono text-slate-400 text-right">
                        {rowLabel}
                      </span>
                      <div className="flex gap-1.5">
                        {seats.map((seat) => (
                          <button
                            key={seat.id}
                            type="button"
                            onClick={() => handlePaintSeat(seat)}
                            title={`${seat.label} (${
                              seat.is_blocked
                                ? 'Blocked'
                                : seat.is_accessible
                                  ? 'Accessible'
                                  : 'Standard'
                            })`}
                            className={`w-9 h-9 rounded-lg text-xs font-semibold border flex items-center justify-center transition ${
                              seat.is_blocked
                                ? 'bg-hatched border-rose-500/50 text-rose-300'
                                : seat.is_accessible
                                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
                            }`}
                          >
                            {seat.is_blocked ? (
                              <Ban className="w-3.5 h-3.5" />
                            ) : seat.is_accessible ? (
                              <Accessibility className="w-4 h-4" />
                            ) : (
                              seat.seat_number
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

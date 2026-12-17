import { DEMO_BUYERS } from '../context/AppContext';

function getActorHeaders() {
  const role = localStorage.getItem('uc12_role') || 'BUYER';
  const buyerId = localStorage.getItem('uc12_buyer_id') || 'buyer-alex';
  const buyer = DEMO_BUYERS.find((b) => b.id === buyerId) || DEMO_BUYERS[0];
  return {
    'x-demo-role': role,
    'x-user-id': buyer.id,
    'x-user-name': buyer.name,
    'x-user-email': buyer.email,
  };
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...getActorHeaders(),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data?.error?.code || 'API_ERROR';
    err.details = data?.error?.details || null;
    throw err;
  }
  return data;
}

export const api = {
  // Events & Discovery
  getFilterMeta: () => apiRequest('/events/meta/filters'),
  getEvents: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'ALL') qs.set(k, v);
    });
    const query = qs.toString();
    return apiRequest(`/events${query ? `?${query}` : ''}`);
  },
  getEventDetail: (id) => apiRequest(`/events/${id}`),

  // Holds
  getHolds: (eventId) => apiRequest(`/events/${eventId}/holds`),
  setHolds: (eventId, seatIds, strictOrphan = false) =>
    apiRequest(`/events/${eventId}/holds`, {
      method: 'PUT',
      body: { seatIds, strictOrphan },
    }),
  releaseHolds: (eventId) => apiRequest(`/events/${eventId}/holds`, { method: 'DELETE' }),

  // Waiting Room
  getWaitingRoom: (eventId) => apiRequest(`/events/${eventId}/waiting-room`),
  joinWaitingRoom: (eventId) =>
    apiRequest(`/events/${eventId}/waiting-room/join`, { method: 'POST' }),
  admitNextInQueue: (eventId, count = 1) =>
    apiRequest(`/events/${eventId}/waiting-room/admit`, {
      method: 'POST',
      body: { count },
    }),
  simulateQueueTraffic: (eventId, count = 3) =>
    apiRequest(`/events/${eventId}/waiting-room/simulate`, {
      method: 'POST',
      body: { count },
    }),
  getQueueEntries: (eventId) => apiRequest(`/events/${eventId}/waiting-room/entries`),

  // Promos & Checkout
  getPromos: () => apiRequest('/promos'),
  validatePromo: (code, subtotal) =>
    apiRequest('/promos/validate', { method: 'POST', body: { code, subtotal } }),
  checkout: (payload) => apiRequest('/orders/checkout', { method: 'POST', body: payload }),
  getOrders: (email) =>
    apiRequest(`/orders${email ? `?email=${encodeURIComponent(email)}` : ''}`),

  // Tickets & Transfers
  getTickets: (email) =>
    apiRequest(`/tickets${email ? `?email=${encodeURIComponent(email)}` : ''}`),
  transferTicket: (ticketId, recipientEmail, recipientName) =>
    apiRequest(`/tickets/${ticketId}/transfer`, {
      method: 'POST',
      body: { recipientEmail, recipientName },
    }),

  // Venues (Venue Manager)
  getVenues: () => apiRequest('/venues'),
  getVenueDetail: (id) => apiRequest(`/venues/${id}`),
  createVenue: (payload) => apiRequest('/venues', { method: 'POST', body: payload }),
  addVenueSection: (venueId, payload) =>
    apiRequest(`/venues/${venueId}/sections`, { method: 'POST', body: payload }),
  updateSeat: (seatId, payload) =>
    apiRequest(`/venues/seats/${seatId}`, { method: 'PATCH', body: payload }),
  updateEventPricing: (eventId, pricing) =>
    apiRequest(`/venues/events/${eventId}/pricing`, { method: 'PUT', body: { pricing } }),

  // Organizer
  getOrganizerOverview: () => apiRequest('/organizer/overview'),
  createEvent: (payload) => apiRequest('/organizer/events', { method: 'POST', body: payload }),
  updateEventSettings: (eventId, payload) =>
    apiRequest(`/organizer/events/${eventId}`, { method: 'PATCH', body: payload }),
  cancelAndRefundEvent: (eventId) =>
    apiRequest(`/organizer/events/${eventId}/cancel-refund`, { method: 'POST' }),

  // Gate Staff
  scanTicket: (payload) => apiRequest('/gate/scan', { method: 'POST', body: payload }),
  getGateManifest: (eventId) => apiRequest(`/gate/manifest/${eventId}`),
  syncOfflineScans: (scans) => apiRequest('/gate/sync', { method: 'POST', body: { scans } }),
  getGateScans: (eventId) =>
    apiRequest(`/gate/scans${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`),
};

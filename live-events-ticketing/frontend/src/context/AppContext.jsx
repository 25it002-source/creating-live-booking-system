import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';

export const ROLES = [
  { id: 'BUYER', label: 'Buyer', defaultPath: '/' },
  { id: 'ORGANIZER', label: 'Event Organizer', defaultPath: '/organizer' },
  { id: 'VENUE_MANAGER', label: 'Venue Manager', defaultPath: '/venues' },
  { id: 'GATE_STAFF', label: 'Gate Staff', defaultPath: '/gate' },
];

export const DEMO_BUYERS = [
  { id: 'buyer-alex', name: 'Alex Rivera', email: 'alex@example.com' },
  { id: 'buyer-priya', name: 'Priya Nair', email: 'priya@example.com' },
  { id: 'buyer-jordan', name: 'Jordan Lee', email: 'jordan@example.com' },
];

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [role, setRole] = useState(() => localStorage.getItem('uc12_role') || 'BUYER');
  const [buyerId, setBuyerId] = useState(() => localStorage.getItem('uc12_buyer_id') || 'buyer-alex');
  const [toasts, setToasts] = useState([]);

  const activeBuyer = DEMO_BUYERS.find((b) => b.id === buyerId) || DEMO_BUYERS[0];

  useEffect(() => {
    localStorage.setItem('uc12_role', role);
  }, [role]);

  useEffect(() => {
    localStorage.setItem('uc12_buyer_id', buyerId);
  }, [buyerId]);

  const pushToast = useCallback((type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const notify = useMemo(
    () => ({
      success: (msg) => pushToast('success', msg),
      error: (msg) => pushToast('error', msg),
      info: (msg) => pushToast('info', msg),
    }),
    [pushToast]
  );

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <AppContext.Provider
      value={{
        role,
        setRole,
        buyerId,
        setBuyerId,
        activeBuyer,
        toasts,
        dismissToast,
        notify,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

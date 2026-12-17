import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Ticket,
  Compass,
  LayoutDashboard,
  MapPin,
  QrCode,
  UserCheck,
  Sparkles,
} from 'lucide-react';
import { ROLES, DEMO_BUYERS, useApp } from '../context/AppContext';

export function Navbar() {
  const { role, setRole, buyerId, setBuyerId, notify } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  const handleRoleSwitch = (nextRole) => {
    setRole(nextRole.id);
    navigate(nextRole.defaultPath);
    notify.info(`Switched active view to ${nextRole.label}`);
  };

  const navItems = [
    { to: '/', label: 'Discover', icon: Compass, roles: ['BUYER', 'ORGANIZER', 'VENUE_MANAGER', 'GATE_STAFF'] },
    { to: '/tickets', label: 'My Tickets', icon: Ticket, roles: ['BUYER'] },
    { to: '/organizer', label: 'Organizer Hub', icon: LayoutDashboard, roles: ['ORGANIZER'] },
    { to: '/venues', label: 'Venue Configurator', icon: MapPin, roles: ['VENUE_MANAGER', 'ORGANIZER'] },
    { to: '/gate', label: 'Gate Scanner', icon: QrCode, roles: ['GATE_STAFF', 'ORGANIZER'] },
  ].filter((item) => item.roles.includes(role));

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="leading-tight">
              <span className="font-bold text-white tracking-tight text-lg">StagePass</span>
              <span className="hidden sm:block text-[10px] uppercase tracking-widest text-indigo-400 font-semibold">
                UC-12 Ticketing
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.to === '/'
                  ? location.pathname === '/' || location.pathname.startsWith('/events/')
                  : location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active
                      ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {role === 'BUYER' && (
            <div className="hidden sm:flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              <select
                aria-label="Demo Buyer Profile"
                value={buyerId}
                onChange={(e) => {
                  setBuyerId(e.target.value);
                  const found = DEMO_BUYERS.find((b) => b.id === e.target.value);
                  if (found) notify.info(`Signed in as ${found.name} (${found.email})`);
                }}
                className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
              >
                {DEMO_BUYERS.map((b) => (
                  <option key={b.id} value={b.id} className="bg-slate-900 text-slate-100">
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1"
            role="group"
            aria-label="Quick Role Switcher"
          >
            {ROLES.map((r) => {
              const active = role === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => handleRoleSwitch(r)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mobile Nav */}
      <div className="md:hidden border-t border-slate-800/80 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                active ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </header>
  );
}

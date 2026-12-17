import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarDays, ClipboardList, LogOut, PlusCircle, Receipt, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Nuevo Pedido',
    icon: PlusCircle,
    end: true,
  },
  {
    to: '/historial',
    label: 'Historial',
    icon: ClipboardList,
    end: false,
  },
  {
    to: '/calendario',
    label: 'Calendario y Ventas',
    icon: CalendarDays,
    end: false,
  },
];

export default function Navbar() {
  const { user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
    } catch (err) {
      console.error('Error al cerrar sesión:', err);
      setSigningOut(false);
    }
  }

  return (
    <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 space-y-3">
        {/* Fila superior: marca y usuario conectado */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="block text-base sm:text-lg font-extrabold tracking-tight text-slate-900 truncate">
                Pedidos y Comprobantes
              </span>
              <span className="block text-xs text-slate-500 truncate">
                Sistema simple de entregas y ventas
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
              <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="max-w-[210px] truncate">{user?.email || 'Sesión activa'}</span>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-60"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{signingOut ? 'Saliendo...' : 'Cerrar sesión'}</span>
            </button>
          </div>
        </div>

        {/* Fila de usuario visible en celular */}
        <div className="sm:hidden flex items-center gap-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
          <UserCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Conectado: {user?.email || 'Sesión activa'}</span>
        </div>

        {/* Pestañas grandes de navegación */}
        <nav aria-label="Navegación principal" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center justify-center gap-2.5 min-h-[48px] px-4 py-2.5 rounded-xl text-sm sm:text-base font-bold transition-all ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-950'
                }`
              }
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

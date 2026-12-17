import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  DollarSign,
  PackageCheck,
  Pencil,
  ShoppingBag,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatARS, formatISOToDMY, getTodayISO } from '../utils/formatters';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function buildCalendarDays(year, monthIndex) {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Lunes = 0, ..., Domingo = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startOffset; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    cells.push({
      day,
      iso: `${year}-${mm}-${dd}`,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function getStatusPillClass(estado) {
  if (estado === 'Pendiente') {
    return 'bg-amber-100 text-amber-800 border border-amber-300';
  }
  if (estado === 'En camino') {
    return 'bg-blue-100 text-blue-800 border border-blue-300';
  }
  return 'bg-emerald-100 text-emerald-800 border border-emerald-300';
}

export default function CalendarioVentas() {
  const navigate = useNavigate();
  const todayISO = getTodayISO();

  const [todayYear, todayMonth] = todayISO.split('-').map(Number);
  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonthIndex, setViewMonthIndex] = useState(todayMonth - 1);
  const [selectedISO, setSelectedISO] = useState(todayISO);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchOrders = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const { data, error } = await supabase
        .from('pedidos')
        .select(
          `
          id,
          codigo,
          cliente,
          subtotal,
          descuento_porcentaje,
          descuento_monto,
          total,
          medio_pago,
          metodo_entrega,
          estado,
          fecha,
          observaciones,
          created_at,
          pedido_items (
            id,
            producto_id,
            nombre,
            categoria,
            cantidad,
            precio_unitario,
            subtotal
          )
        `
        )
        .order('fecha', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error cargando calendario de ventas:', err);
      setErrorMsg('No se pudieron cargar las ventas y entregas desde Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const viewMonthPrefix = `${viewYear}-${String(viewMonthIndex + 1).padStart(2, '0')}`;

  // Agrupación por día YYYY-MM-DD
  const ordersByDate = useMemo(() => {
    const map = {};
    orders.forEach((order) => {
      const key = order.fecha || '';
      if (!key) return;
      if (!map[key]) {
        map[key] = {
          all: [],
          deliveredCount: 0,
          deliveredTotal: 0,
          pendingCount: 0,
        };
      }
      map[key].all.push(order);
      if (order.estado === 'Entregado') {
        map[key].deliveredCount += 1;
        map[key].deliveredTotal += Math.round(Number(order.total) || 0);
      } else {
        map[key].pendingCount += 1;
      }
    });
    return map;
  }, [orders]);

  // Métricas de las tarjetas superiores
  const metrics = useMemo(() => {
    let ventasHoy = 0;
    let entregadosHoy = 0;
    let ventasMes = 0;
    let pedidosMes = 0;
    let pendientesTotal = 0;
    let pendientesProximas = 0;

    orders.forEach((order) => {
      const total = Math.round(Number(order.total) || 0);
      const isDelivered = order.estado === 'Entregado';

      if (order.fecha === todayISO && isDelivered) {
        ventasHoy += total;
        entregadosHoy += 1;
      }
      if (String(order.fecha || '').startsWith(viewMonthPrefix)) {
        pedidosMes += 1;
        if (isDelivered) {
          ventasMes += total;
        }
      }
      if (!isDelivered) {
        pendientesTotal += 1;
        if (order.fecha >= todayISO) {
          pendientesProximas += 1;
        }
      }
    });

    return {
      ventasHoy,
      entregadosHoy,
      ventasMes,
      pedidosMes,
      pendientesTotal,
      pendientesProximas,
    };
  }, [orders, todayISO, viewMonthPrefix]);

  const calendarCells = useMemo(
    () => buildCalendarDays(viewYear, viewMonthIndex),
    [viewYear, viewMonthIndex]
  );

  // Detalle del día seleccionado
  const selectedDayDetails = useMemo(() => {
    const dayData = ordersByDate[selectedISO] || {
      all: [],
      deliveredCount: 0,
      deliveredTotal: 0,
      pendingCount: 0,
    };
    const byPayment = {
      Efectivo: 0,
      Transferencia: 0,
      SiPago: 0,
    };
    dayData.all.forEach((o) => {
      if (
        o.estado === 'Entregado' &&
        Object.prototype.hasOwnProperty.call(byPayment, o.medio_pago)
      ) {
        byPayment[o.medio_pago] += Math.round(Number(o.total) || 0);
      }
    });
    return {
      ...dayData,
      byPayment,
    };
  }, [ordersByDate, selectedISO]);

  function handlePrevMonth() {
    if (viewMonthIndex === 0) {
      setViewYear((y) => y - 1);
      setViewMonthIndex(11);
    } else {
      setViewMonthIndex((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonthIndex === 11) {
      setViewYear((y) => y + 1);
      setViewMonthIndex(0);
    } else {
      setViewMonthIndex((m) => m + 1);
    }
  }

  function handleJumpToday() {
    setViewYear(todayYear);
    setViewMonthIndex(todayMonth - 1);
    setSelectedISO(todayISO);
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Calendario y Ventas por Día
        </h1>
        <p className="text-sm text-slate-600">
          Tocá cualquier día del calendario para ver cuánto se vendió y las entregas programadas.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Tarjetas de resumen arriba */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Ventas de hoy</span>
            <DollarSign className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 tabular-nums">
            {formatARS(metrics.ventasHoy)}
          </div>
          <div className="text-xs text-slate-500">
            {metrics.entregadosHoy} {metrics.entregadosHoy === 1 ? 'pedido entregado' : 'pedidos entregados'} hoy
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Ventas del mes</span>
            <PackageCheck className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 tabular-nums">
            {formatARS(metrics.ventasMes)}
          </div>
          <div className="text-xs text-slate-500">
            {MONTH_NAMES[viewMonthIndex]} {viewYear} (entregados)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Cantidad de pedidos</span>
            <ShoppingBag className="w-5 h-5 text-slate-700" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 tabular-nums">
            {metrics.pedidosMes}
          </div>
          <div className="text-xs text-slate-500">
            En {MONTH_NAMES[viewMonthIndex]} · {orders.length} en total
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Próximas entregas</span>
            <Clock className="w-5 h-5 text-amber-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-950 tabular-nums">
            {metrics.pendientesTotal}
          </div>
          <div className="text-xs text-slate-500">
            {metrics.pendientesProximas} desde hoy en adelante
          </div>
        </div>
      </div>

      {/* Calendario + Panel lateral/inferior */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Calendario mensual */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-slate-800" />
              <h2 className="text-lg font-extrabold text-slate-900">
                {MONTH_NAMES[viewMonthIndex]} {viewYear}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Mes anterior"
                className="p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Mes siguiente"
                className="p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Leyenda */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Entregados / Ventas del día
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              Entregas pendientes / en camino
            </span>
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Cargando calendario...</div>
          ) : (
            <div>
              <div className="grid grid-cols-7 gap-1.5 mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="text-center text-[11px] font-bold uppercase tracking-wider text-slate-500 py-1"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="min-h-[68px] sm:min-h-[82px] rounded-xl bg-slate-50/70"
                      />
                    );
                  }

                  const info = ordersByDate[cell.iso];
                  const isToday = cell.iso === todayISO;
                  const isSelected = cell.iso === selectedISO;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedISO(cell.iso)}
                      className={`min-h-[68px] sm:min-h-[82px] rounded-xl border p-1.5 sm:p-2 flex flex-col justify-between text-left transition-all ${
                        isSelected
                          ? 'border-slate-900 bg-slate-900/5 ring-2 ring-slate-900/20'
                          : isToday
                          ? 'border-blue-400 bg-blue-50/40 hover:border-blue-500'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                            isToday
                              ? 'px-1.5 py-0.5 rounded-md bg-blue-600 text-white'
                              : 'text-slate-900'
                          }`}
                        >
                          {cell.day}
                        </span>
                      </div>

                      {info ? (
                        <div className="space-y-1 w-full">
                          {info.deliveredCount > 0 && (
                            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] sm:text-[11px] font-bold truncate tabular-nums">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                              <span className="hidden sm:inline">
                                {info.deliveredCount} · {formatARS(info.deliveredTotal)}
                              </span>
                              <span className="sm:hidden">{info.deliveredCount}</span>
                            </div>
                          )}
                          {info.pendingCount > 0 && (
                            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] sm:text-[11px] font-bold truncate tabular-nums">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span className="hidden sm:inline">{info.pendingCount} pend.</span>
                              <span className="sm:hidden">{info.pendingCount}</span>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Panel de detalle del día seleccionado */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Detalle del día
              </div>
              <h3 className="text-lg font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatISOToDMY(selectedISO)}
                {selectedISO === todayISO ? ' (Hoy)' : ''}
              </h3>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase text-slate-500">Vendido ese día</div>
              <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
                {formatARS(selectedDayDetails.deliveredTotal)}
              </div>
            </div>
          </div>

          {/* Desglose por medio de pago */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Desglose por medio de pago (entregados)
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {['Efectivo', 'Transferencia', 'SiPago'].map((pm) => (
                <div key={pm} className="rounded-lg bg-white border border-slate-200 p-2">
                  <div className="text-[11px] font-semibold text-slate-500">{pm}</div>
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {formatARS(selectedDayDetails.byPayment[pm])}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Lista de pedidos / entregas del día */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pedidos y entregas ({selectedDayDetails.all.length})
            </div>

            {selectedDayDetails.all.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-8 px-4 text-center text-sm text-slate-500">
                No hay ventas ni entregas registradas para este día.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
                {selectedDayDetails.all.map((order) => {
                  const obsText = String(order.observaciones ?? '').trim();
                  return (
                    <div
                      key={order.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                              {order.codigo}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${getStatusPillClass(
                                order.estado
                              )}`}
                            >
                              {order.estado}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-slate-800 mt-0.5">
                            {order.cliente}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-sm font-extrabold text-slate-950 tabular-nums">
                            {formatARS(order.total)}
                          </div>
                          <div className="text-[11px] font-medium text-slate-500">
                            {order.medio_pago}
                          </div>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600">
                        <strong>Entrega:</strong> {order.metodo_entrega}
                      </div>

                      {obsText ? (
                        <div className="rounded-lg bg-amber-50/70 border border-amber-200 px-2.5 py-1.5 text-xs text-slate-700 break-words">
                          <strong className="text-slate-900">Obs:</strong> {obsText}
                        </div>
                      ) : null}

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => navigate('/', { state: { editOrder: order } })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar pedido</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileJson,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ComprobantePreview from '../components/ComprobantePreview';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  ESTADO_ENTREGADO,
  ESTADO_PAGADO_ENTREGAR,
  exportReceiptPNG,
  formatARS,
  formatISOToDMY,
  normalizeOrderStatus,
} from '../utils/formatters';
import { prepareImportBatch } from '../utils/importOrders';

const STATUS_FILTERS = ['Todos', ESTADO_PAGADO_ENTREGAR, ESTADO_ENTREGADO];
const PAYMENT_FILTERS = ['Todos', 'Efectivo', 'Transferencia', 'SiPago'];

function getStatusPillClass(rawEstado) {
  const estado = normalizeOrderStatus(rawEstado);
  if (estado === ESTADO_PAGADO_ENTREGAR) {
    return 'bg-sky-100 text-sky-800 border border-sky-300';
  }
  return 'bg-emerald-100 text-emerald-800 border border-emerald-300';
}

function summarizeProducts(items = []) {
  if (!Array.isArray(items) || items.length === 0) return 'Sin productos';
  return items.map((it) => `${it.cantidad}× ${it.nombre}`).join(', ');
}

function toPreviewOrder(row) {
  return {
    codigo: row.codigo,
    cliente: row.cliente,
    items: Array.isArray(row.pedido_items) ? row.pedido_items : [],
    subtotal: row.subtotal,
    descuentoPorcentaje: row.descuento_porcentaje,
    descuentoMonto: row.descuento_monto,
    total: row.total,
    medioPago: row.medio_pago,
    metodoEntrega: row.metodo_entrega,
    estado: normalizeOrderStatus(row.estado),
    fecha: row.fecha,
    observaciones: String(row.observaciones ?? ''),
  };
}

export default function Historial() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const modalReceiptRef = useRef(null);
  const fileInputRef = useRef(null);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Buscador y filtros
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [paymentFilter, setPaymentFilter] = useState('Todos');

  // Modales
  const [previewOrder, setPreviewOrder] = useState(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [markingId, setMarkingId] = useState(null);

  // Importador JSON
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importAnalysis, setImportAnalysis] = useState(null);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ current: 0, total: 0 });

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
      console.error('Error cargando historial:', err);
      setErrorMsg('No se pudo cargar el historial de pedidos desde Supabase.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      const normalizedStatus = normalizeOrderStatus(order.estado);
      if (statusFilter !== 'Todos' && normalizedStatus !== statusFilter) return false;
      if (paymentFilter !== 'Todos' && order.medio_pago !== paymentFilter) return false;
      if (!q) return true;

      const obs = String(order.observaciones ?? '').toLowerCase();
      return (
        String(order.cliente ?? '').toLowerCase().includes(q) ||
        String(order.codigo ?? '').toLowerCase().includes(q) ||
        obs.includes(q)
      );
    });
  }, [orders, search, statusFilter, paymentFilter]);

  async function handleConfirmDelete() {
    if (!deleteTarget || !supabase) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('pedidos').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      setOrders((prev) => prev.filter((o) => o.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      console.error('Error eliminando pedido:', err);
      setErrorMsg('No se pudo eliminar el pedido. Verificá tu conexión.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleMarkDelivered(order) {
    if (!supabase || !order?.id) return;
    setMarkingId(order.id);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const { error } = await supabase
        .from('pedidos')
        .update({ estado: ESTADO_ENTREGADO })
        .eq('id', order.id);
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, estado: ESTADO_ENTREGADO } : o))
      );
      setSuccessMsg(`¡Pedido ${order.codigo} marcado como Entregado!`);
    } catch (err) {
      console.error('Error al marcar como entregado:', err);
      setErrorMsg('No se pudo actualizar el estado del pedido. Intentá nuevamente.');
    } finally {
      setMarkingId(null);
    }
  }

  async function handleDownloadModalPNG() {
    if (!modalReceiptRef.current || !previewOrder) return;
    setExportingPng(true);
    try {
      await exportReceiptPNG(modalReceiptRef.current, {
        codigo: previewOrder.codigo,
        cliente: previewOrder.cliente,
      });
    } catch (err) {
      console.error('Error descargando PNG:', err);
      setErrorMsg('No se pudo descargar la imagen PNG.');
    } finally {
      setExportingPng(false);
    }
  }

  function openImportModal() {
    setImportModalOpen(true);
    setImportFileName('');
    setImportAnalysis(null);
    setImportError('');
    setImportProgress({ current: 0, total: 0 });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function closeImportModal() {
    if (importing) return;
    setImportModalOpen(false);
  }

  async function analyzeParsedBackup(parsedJson, sourceLabel) {
    if (!supabase) return;
    setImportError('');
    setImportFileName(sourceLabel);
    try {
      const [{ data: existingRows, error: codErr }, { data: prodRows, error: prodErr }] =
        await Promise.all([
          supabase.from('pedidos').select('codigo'),
          supabase.from('productos').select('id'),
        ]);

      if (codErr) throw codErr;
      if (prodErr) throw prodErr;

      const existingCodigos = (existingRows || []).map((r) => r.codigo);
      const validProdIds = new Set((prodRows || []).map((p) => Number(p.id)));
      const batch = prepareImportBatch(parsedJson, existingCodigos, validProdIds);
      setImportAnalysis(batch);
    } catch (err) {
      console.error('Error analizando archivo JSON:', err);
      setImportAnalysis(null);
      setImportError(err?.message || 'No se pudo leer el archivo JSON.');
    }
  }

  async function handleJsonFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportAnalysis(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await analyzeParsedBackup(parsed, file.name);
    } catch (err) {
      console.error('JSON inválido:', err);
      setImportError(
        'El archivo elegido no es un JSON válido. Verificá que sea respaldo_pedidos.json.'
      );
    }
  }

  async function handleImportFromSameOriginLocalStorage() {
    try {
      const raw = window.localStorage.getItem('comprobante_entrega_history_v1');
      if (!raw) {
        setImportError('No se encontraron pedidos guardados en el navegador actual.');
        return;
      }
      const parsed = JSON.parse(raw);
      await analyzeParsedBackup(parsed, 'Historial local de este navegador');
    } catch {
      setImportError('No se pudo leer el historial local de este navegador.');
    }
  }

  async function handleConfirmImport() {
    if (!supabase || !user || !importAnalysis || importAnalysis.ready.length === 0) return;

    setImporting(true);
    setImportError('');
    setSuccessMsg('');

    const toImport = importAnalysis.ready;
    setImportProgress({ current: 0, total: toImport.length });

    let importedCount = 0;
    try {
      for (let i = 0; i < toImport.length; i += 1) {
        const entry = toImport[i];
        setImportProgress({ current: i + 1, total: toImport.length });

        const { data: insertedOrder, error: orderErr } = await supabase
          .from('pedidos')
          .insert({
            codigo: entry.codigo,
            cliente: entry.cliente,
            subtotal: entry.subtotal,
            descuento_porcentaje: entry.descuento_porcentaje,
            descuento_monto: entry.descuento_monto,
            total: entry.total,
            medio_pago: entry.medio_pago,
            metodo_entrega: entry.metodo_entrega,
            estado: entry.estado,
            fecha: entry.fecha,
            observaciones: entry.observaciones,
            created_by: user.id,
          })
          .select('id')
          .single();

        if (orderErr) throw orderErr;

        if (entry.items.length > 0) {
          const itemsPayload = entry.items.map((it) => ({
            pedido_id: insertedOrder.id,
            producto_id: it.producto_id,
            nombre: it.nombre,
            categoria: it.categoria,
            cantidad: it.cantidad,
            precio_unitario: it.precio_unitario,
            subtotal: it.subtotal,
          }));

          const { error: itemsErr } = await supabase.from('pedido_items').insert(itemsPayload);
          if (itemsErr) {
            await supabase.from('pedidos').delete().eq('id', insertedOrder.id);
            throw itemsErr;
          }
        }

        importedCount += 1;
      }

      setImportModalOpen(false);
      await fetchOrders();

      const dupCount = importAnalysis.duplicates.length;
      setSuccessMsg(
        dupCount > 0
          ? `Se importaron ${importedCount} ${importedCount === 1 ? 'pedido' : 'pedidos'} correctamente (${dupCount} omitido${dupCount === 1 ? '' : 's'} por ID duplicado).`
          : `Se importaron ${importedCount} ${importedCount === 1 ? 'pedido' : 'pedidos'} correctamente.`
      );
    } catch (err) {
      console.error('Error durante la importación:', err);
      setImportError(
        importedCount > 0
          ? `Se importaron ${importedCount} pedidos antes de ocurrir un error: ${err?.message || 'Error desconocido'}`
          : err?.message || 'Ocurrió un error al guardar los pedidos en Supabase.'
      );
      if (importedCount > 0) {
        await fetchOrders();
      }
    } finally {
      setImporting(false);
    }
  }

  const localBackupCount = useMemo(() => {
    if (!importModalOpen) return 0;
    try {
      const raw = window.localStorage.getItem('comprobante_entrega_history_v1');
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }, [importModalOpen]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Cabecera y controles (se ocultan al imprimir desde el modal) */}
      <div className="no-print space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Historial de entregas
            </h1>
            <p className="text-sm text-slate-600">
              Buscá pedidos anteriores, volvé a descargar el comprobante o editá los datos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={openImportModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Importar pedidos viejos (.json)</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchOrders}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-sm font-bold text-slate-800 shadow-sm transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {successMsg && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-bold text-emerald-900"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSuccessMsg('')}
              aria-label="Ocultar aviso"
              className="text-emerald-700 hover:text-emerald-950 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
          >
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Buscador y filtros */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre de cliente, ID (#1024) o texto en observaciones..."
              className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-300 bg-white text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Filtrar por estado
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_FILTERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                      statusFilter === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Filtrar por medio de pago
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PAYMENT_FILTERS.map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setPaymentFilter(pm)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                      paymentFilter === pm
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Listado de pedidos */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
            <div className="w-8 h-8 border-4 border-slate-300 border-t-slate-900 rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-600">Cargando pedidos...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
            <p className="text-base font-bold text-slate-800">
              {orders.length === 0
                ? 'Todavía no hay pedidos guardados'
                : 'No hay pedidos que coincidan con tu búsqueda'}
            </p>
            <p className="text-sm text-slate-500">
              {orders.length === 0
                ? 'Creá el primer pedido desde la pestaña "Nuevo Pedido".'
                : 'Probá borrando algún filtro o buscando otro nombre.'}
            </p>
          </div>
        ) : (
          <>
            {/* Tabla Desktop */}
            <div className="hidden lg:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-4">ID</th>
                    <th className="py-3.5 px-4">Cliente y Observaciones</th>
                    <th className="py-3.5 px-4">Productos</th>
                    <th className="py-3.5 px-4">Total</th>
                    <th className="py-3.5 px-4">Pago</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4">Fecha</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredOrders.map((order) => {
                    const obsText = String(order.observaciones ?? '').trim();
                    const discountPct = Number(order.descuento_porcentaje) || 0;
                    const normalizedStatus = normalizeOrderStatus(order.estado);
                    const canMarkDelivered = normalizedStatus === ESTADO_PAGADO_ENTREGAR;
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 align-top font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                          {order.codigo}
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-xs">
                          <div className="font-bold text-slate-900">{order.cliente}</div>
                          {obsText ? (
                            <div className="mt-1 text-xs text-slate-600 leading-snug break-words">
                              <span className="font-bold text-slate-700">Obs:</span> {obsText}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4 align-top text-xs text-slate-600 max-w-xs">
                          {summarizeProducts(order.pedido_items)}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <div className="font-extrabold text-slate-950 tabular-nums">
                            {formatARS(order.total)}
                          </div>
                          {discountPct > 0 && (
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                              {discountPct}% OFF
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-slate-700 font-medium whitespace-nowrap">
                          {order.medio_pago}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${getStatusPillClass(
                              normalizedStatus
                            )}`}
                          >
                            {normalizedStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top text-slate-700 tabular-nums whitespace-nowrap">
                          {formatISOToDMY(order.fecha)}
                        </td>
                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canMarkDelivered && (
                              <button
                                type="button"
                                onClick={() => handleMarkDelivered(order)}
                                disabled={markingId === order.id}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-60"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {markingId === order.id ? 'Guardando...' : 'Marcar entregado'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPreviewOrder(order)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ver / Reimprimir</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate('/', { state: { editOrder: order } })}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(order)}
                              title="Eliminar pedido"
                              aria-label={`Eliminar pedido ${order.codigo}`}
                              className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tarjetas Mobile / Tablet */}
            <div className="lg:hidden space-y-3">
              {filteredOrders.map((order) => {
                const obsText = String(order.observaciones ?? '').trim();
                const discountPct = Number(order.descuento_porcentaje) || 0;
                const normalizedStatus = normalizeOrderStatus(order.estado);
                const canMarkDelivered = normalizedStatus === ESTADO_PAGADO_ENTREGAR;
                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-slate-900 tabular-nums">
                            {order.codigo}
                          </span>
                          <span className="text-xs text-slate-500 tabular-nums">
                            {formatISOToDMY(order.fecha)}
                          </span>
                        </div>
                        <div className="text-base font-bold text-slate-900 mt-0.5">
                          {order.cliente}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${getStatusPillClass(
                          normalizedStatus
                        )}`}
                      >
                        {normalizedStatus}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600">
                      <strong className="text-slate-800">Productos:</strong>{' '}
                      {summarizeProducts(order.pedido_items)}
                    </div>

                    {obsText ? (
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 break-words">
                        <strong className="text-slate-900">Obs:</strong> {obsText}
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="text-xs font-semibold text-slate-600">
                        {order.medio_pago} · {order.metodo_entrega}
                      </div>
                      <div className="flex items-center gap-2">
                        {discountPct > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                            {discountPct}% OFF
                          </span>
                        )}
                        <span className="text-lg font-extrabold text-slate-950 tabular-nums">
                          {formatARS(order.total)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {canMarkDelivered && (
                        <button
                          type="button"
                          onClick={() => handleMarkDelivered(order)}
                          disabled={markingId === order.id}
                          className="col-span-3 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {markingId === order.id ? 'Guardando...' : 'Marcar entregado'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewOrder(order)}
                        className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Ver / Reimprimir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/', { state: { editOrder: order } })}
                        className="inline-flex items-center justify-center gap-1 py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(order)}
                        className="col-span-3 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar pedido</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Modal: Ver / Reimprimir comprobante */}
      {previewOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto print:static print:bg-transparent print:p-0"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante guardado"
        >
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-4 print:border-none print:shadow-none print:my-0">
            <div className="no-print flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Comprobante {previewOrder.codigo}
                </h2>
                <p className="text-xs text-slate-500">{previewOrder.cliente}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOrder(null)}
                aria-label="Cerrar ventana"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="no-print px-5 py-3 bg-white border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadModalPNG}
                disabled={exportingPng}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{exportingPng ? 'Generando PNG...' : 'Descargar Imagen (PNG)'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-bold"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir / Guardar PDF</span>
              </button>
            </div>

            <div className="print-only-container p-4 sm:p-6 bg-slate-100 flex justify-center">
              <ComprobantePreview
                ref={modalReceiptRef}
                order={toPreviewOrder(previewOrder)}
                cardId="modal-receipt-card"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación de borrado */}
      {deleteTarget && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  ¿Eliminar pedido {deleteTarget.codigo}?
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Vas a borrar el pedido de <strong>{deleteTarget.cliente}</strong> (
                  {formatARS(deleteTarget.total)}). Esta acción no se puede deshacer.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold disabled:opacity-60"
              >
                {deleting ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Importar pedidos viejos (.json) */}
      {importModalOpen && user && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Importar pedidos viejos desde JSON"
        >
          <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-6">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <FileJson className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Importar pedidos viejos (.json)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Subí tu archivo <code>respaldo_pedidos.json</code> generado desde la versión anterior.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeImportModal}
                disabled={importing}
                aria-label="Cerrar ventana de importación"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Selector de archivo */}
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileChange}
                  disabled={importing}
                  className="hidden"
                  id="import-json-input"
                />
                <label
                  htmlFor="import-json-input"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold cursor-pointer shadow-sm transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {importFileName ? 'Elegir otro archivo .json' : 'Elegir archivo respaldo_pedidos.json'}
                  </span>
                </label>
                <p className="text-xs text-slate-500">
                  {importFileName
                    ? `Archivo seleccionado: ${importFileName}`
                    : 'Se validarán los IDs existentes para evitar pedidos duplicados.'}
                </p>

                {localBackupCount > 0 && (
                  <div className="pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={handleImportFromSameOriginLocalStorage}
                      disabled={importing}
                      className="text-xs font-bold text-indigo-700 hover:text-indigo-900 underline underline-offset-2"
                    >
                      También detectamos {localBackupCount} pedidos en este navegador · Cargar sin archivo
                    </button>
                  </div>
                )}
              </div>

              {importError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
                >
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Vista previa del lote analizado */}
              {importAnalysis && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="text-sm font-extrabold text-slate-900">
                      Se encontraron {importAnalysis.totalFound}{' '}
                      {importAnalysis.totalFound === 1 ? 'pedido' : 'pedidos'} en el respaldo:
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-bold">
                      <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                        {importAnalysis.ready.length} listos para importar
                      </span>
                      {importAnalysis.duplicates.length > 0 && (
                        <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                          {importAnalysis.duplicates.length} duplicados (se omiten):{' '}
                          {importAnalysis.duplicates.slice(0, 5).join(', ')}
                          {importAnalysis.duplicates.length > 5 ? '...' : ''}
                        </span>
                      )}
                      {importAnalysis.invalid.length > 0 && (
                        <span className="px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                          {importAnalysis.invalid.length} con formato inválido
                        </span>
                      )}
                    </div>
                  </div>

                  {importAnalysis.ready.length > 0 ? (
                    <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {importAnalysis.ready.map((item, idx) => (
                        <div
                          key={`${item.codigo}-${idx}`}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 truncate">
                              <span className="tabular-nums">{item.codigo}</span> · {item.cliente}
                            </div>
                            <div className="text-slate-500 mt-0.5 truncate">
                              {formatISOToDMY(item.fecha)} · {item.medio_pago} · {item.estado}
                              {item.observaciones ? ` · Obs: ${item.observaciones}` : ''}
                            </div>
                          </div>
                          <div className="font-extrabold text-slate-900 tabular-nums shrink-0">
                            {formatARS(item.total)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
                      Todos los pedidos de este archivo ya existen en Supabase o no son válidos para importar.
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeImportModal}
                  disabled={importing}
                  className="py-3 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importing || !importAnalysis || importAnalysis.ready.length === 0}
                  className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-sm transition-colors disabled:opacity-50"
                >
                  {importing
                    ? `Importando ${importProgress.current} de ${importProgress.total}...`
                    : `Confirmar importación${
                        importAnalysis?.ready?.length ? ` (${importAnalysis.ready.length})` : ''
                      }`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

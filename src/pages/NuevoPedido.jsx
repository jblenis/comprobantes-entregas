import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import ComprobantePreview from '../components/ComprobantePreview';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  ESTADO_ENTREGADO,
  ESTADO_PAGADO_ENTREGAR,
  computeOrderTotals,
  exportReceiptPNG,
  formatARS,
  formatISOToDMY,
  getTodayISO,
  normalizeOrderStatus,
  parseARSInput,
  sanitizeText,
  suggestNextCodigo,
} from '../utils/formatters';

const DELIVERY_PRESETS = ['Retiro en taller', 'Punto de encuentro', 'Envío a domicilio'];
const PAYMENT_METHODS = ['Efectivo', 'Transferencia', 'SiPago'];
const ORDER_STATUSES = [
  {
    value: ESTADO_PAGADO_ENTREGAR,
    hint: 'Cobrado, pendiente de retiro o entrega',
    activeCls: 'bg-sky-600 text-white border-sky-600',
  },
  {
    value: ESTADO_ENTREGADO,
    hint: 'Cobrado y entregado al cliente',
    activeCls: 'bg-emerald-600 text-white border-emerald-600',
  },
];
const DISCOUNT_OPTIONS = [
  { value: 0, label: 'Sin descuento (0%)' },
  { value: 15, label: '15% OFF' },
  { value: 20, label: '20% OFF' },
];

function createLocalItemId() {
  return `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function NuevoPedido() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const receiptRef = useRef(null);

  const [catalog, setCatalog] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [existingCodigos, setExistingCodigos] = useState([]);

  // Estado del formulario
  const [editingPedidoId, setEditingPedidoId] = useState(null);
  const [codigo, setCodigo] = useState('#1024');
  const [cliente, setCliente] = useState('');
  const [items, setItems] = useState([]);
  const [descuentoPorcentaje, setDescuentoPorcentaje] = useState(0);
  const [medioPago, setMedioPago] = useState('Efectivo');
  const [metodoEntrega, setMetodoEntrega] = useState('Retiro en taller');
  const [estado, setEstado] = useState(ESTADO_ENTREGADO);
  const [fecha, setFecha] = useState(getTodayISO());
  const [observaciones, setObservaciones] = useState('');

  // Controles de catálogo e ítem manual
  const [selectedProductId, setSelectedProductId] = useState('');
  const [catalogQty, setCatalogQty] = useState(1);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualNombre, setManualNombre] = useState('');
  const [manualCantidad, setManualCantidad] = useState(1);
  const [manualPrecio, setManualPrecio] = useState('');

  // Estados de guardado y feedback
  const [saving, setSaving] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadInitialData = useCallback(async () => {
    if (!supabase) return;
    setLoadingCatalog(true);
    try {
      const [{ data: prodData, error: prodErr }, { data: codData, error: codErr }] =
        await Promise.all([
          supabase
            .from('productos')
            .select('id, nombre, categoria, precio, stock, activo')
            .eq('activo', true)
            .order('precio', { ascending: false })
            .order('id', { ascending: true }),
          supabase.from('pedidos').select('codigo'),
        ]);

      if (prodErr) throw prodErr;
      if (codErr) throw codErr;

      const productsList = Array.isArray(prodData) ? prodData : [];
      setCatalog(productsList);
      if (productsList.length > 0) {
        setSelectedProductId(String(productsList[0].id));
      }

      const codes = Array.isArray(codData) ? codData.map((r) => r.codigo) : [];
      setExistingCodigos(codes);

      if (!location.state?.editOrder) {
        setCodigo(suggestNextCodigo(codes));
      }
    } catch (err) {
      console.error('Error cargando catálogo:', err);
      setErrorMsg(
        'No se pudo cargar el catálogo desde Supabase. Verificá que ejecutaste schema.sql.'
      );
    } finally {
      setLoadingCatalog(false);
    }
  }, [location.state]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Si venimos desde Historial/Calendario con un pedido para editar
  useEffect(() => {
    const editOrder = location.state?.editOrder;
    if (!editOrder) return;

    setEditingPedidoId(editOrder.id);
    setCodigo(editOrder.codigo || '#1024');
    setCliente(editOrder.cliente || '');
    setDescuentoPorcentaje(Number(editOrder.descuento_porcentaje) || 0);
    setMedioPago(editOrder.medio_pago || 'Efectivo');
    setMetodoEntrega(editOrder.metodo_entrega || 'Retiro en taller');
    setEstado(normalizeOrderStatus(editOrder.estado));
    setFecha(editOrder.fecha || getTodayISO());
    setObservaciones(String(editOrder.observaciones ?? ''));
    setItems(
      Array.isArray(editOrder.pedido_items)
        ? editOrder.pedido_items.map((it) => ({
            localId: it.id || createLocalItemId(),
            producto_id: it.producto_id ?? null,
            nombre: it.nombre || '',
            categoria: it.categoria || '',
            cantidad: Math.max(1, parseInt(it.cantidad, 10) || 1),
            precio_unitario: Math.max(0, Math.round(Number(it.precio_unitario) || 0)),
          }))
        : []
    );
    setErrorMsg('');
    setSuccessMsg('');
  }, [location.state]);

  const totals = useMemo(
    () => computeOrderTotals(items, descuentoPorcentaje),
    [items, descuentoPorcentaje]
  );

  const previewOrder = useMemo(
    () => ({
      codigo,
      cliente,
      items,
      subtotal: totals.subtotal,
      descuentoPorcentaje: totals.descuentoPorcentaje,
      descuentoMonto: totals.descuentoMonto,
      total: totals.total,
      medioPago,
      metodoEntrega,
      estado,
      fecha,
      observaciones,
    }),
    [codigo, cliente, items, totals, medioPago, metodoEntrega, estado, fecha, observaciones]
  );

  function addCatalogProduct(productIdStr, qtyRaw = 1) {
    const product = catalog.find((p) => String(p.id) === String(productIdStr));
    if (!product) return;

    const qty = Math.max(1, parseInt(qtyRaw, 10) || 1);
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) => it.producto_id === product.id && it.precio_unitario === product.precio
      );
      if (existingIdx >= 0) {
        return prev.map((it, idx) =>
          idx === existingIdx ? { ...it, cantidad: it.cantidad + qty } : it
        );
      }
      return [
        ...prev,
        {
          localId: createLocalItemId(),
          producto_id: product.id,
          nombre: product.nombre,
          categoria: product.categoria || '',
          cantidad: qty,
          precio_unitario: product.precio,
        },
      ];
    });
    setErrorMsg('');
    setSuccessMsg('');
  }

  function handleAddManualItem() {
    const cleanName = sanitizeText(manualNombre, 120).trim();
    const qty = Math.max(1, parseInt(manualCantidad, 10) || 1);
    const price = parseARSInput(manualPrecio);

    if (!cleanName) {
      setErrorMsg('Escribí un nombre para el producto manual.');
      return;
    }

    setItems((prev) => [
      ...prev,
      {
        localId: createLocalItemId(),
        producto_id: null,
        nombre: cleanName,
        categoria: '',
        cantidad: qty,
        precio_unitario: price,
      },
    ]);
    setManualNombre('');
    setManualCantidad(1);
    setManualPrecio('');
    setErrorMsg('');
    setSuccessMsg('');
  }

  function handleUpdateItemQty(localId, nextQty) {
    const qty = Math.max(1, parseInt(nextQty, 10) || 1);
    setItems((prev) =>
      prev.map((it) => (it.localId === localId ? { ...it, cantidad: qty } : it))
    );
  }

  function handleUpdateItemPrice(localId, rawPrice) {
    const price = parseARSInput(rawPrice);
    setItems((prev) =>
      prev.map((it) => (it.localId === localId ? { ...it, precio_unitario: price } : it))
    );
  }

  function handleRemoveItem(localId) {
    setItems((prev) => prev.filter((it) => it.localId !== localId));
  }

  function resetForNewOrder(codesOverride = existingCodigos) {
    setEditingPedidoId(null);
    setCodigo(suggestNextCodigo(codesOverride));
    setCliente('');
    setItems([]);
    setDescuentoPorcentaje(0);
    setMedioPago('Efectivo');
    setMetodoEntrega('Retiro en taller');
    setEstado(ESTADO_ENTREGADO);
    setFecha(getTodayISO());
    setObservaciones('');
    setErrorMsg('');
    setSuccessMsg('');
    if (location.state?.editOrder) {
      navigate('/', { replace: true, state: null });
    }
  }

  async function handleSaveOrder(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanCodigo = sanitizeText(codigo, 30).trim();
    const cleanCliente = sanitizeText(cliente, 120).trim();
    const cleanEntrega = sanitizeText(metodoEntrega, 120).trim();
    const cleanObs = sanitizeText(observaciones, 500).trim();

    if (!cleanCodigo) {
      setErrorMsg('Escribí un ID para el pedido (por ejemplo #1024).');
      return;
    }
    if (!cleanCliente) {
      setErrorMsg('Escribí el nombre y apellido del cliente antes de guardar.');
      return;
    }
    if (items.length === 0) {
      setErrorMsg('Agregá al menos un producto al pedido antes de guardar.');
      return;
    }
    if (!cleanEntrega) {
      setErrorMsg('Indicá el método de entrega del pedido.');
      return;
    }
    if (!supabase) {
      setErrorMsg('No hay conexión configurada con Supabase.');
      return;
    }

    setSaving(true);
    try {
      const pedidoPayload = {
        codigo: cleanCodigo,
        cliente: cleanCliente,
        subtotal: totals.subtotal,
        descuento_porcentaje: totals.descuentoPorcentaje,
        descuento_monto: totals.descuentoMonto,
        total: totals.total,
        medio_pago: medioPago,
        metodo_entrega: cleanEntrega,
        estado: normalizeOrderStatus(estado),
        fecha: fecha || getTodayISO(),
        observaciones: cleanObs,
      };

      let targetPedidoId = editingPedidoId;

      if (editingPedidoId) {
        const { error: updateErr } = await supabase
          .from('pedidos')
          .update(pedidoPayload)
          .eq('id', editingPedidoId);
        if (updateErr) throw updateErr;

        const { error: delItemsErr } = await supabase
          .from('pedido_items')
          .delete()
          .eq('pedido_id', editingPedidoId);
        if (delItemsErr) throw delItemsErr;
      } else {
        const { data: inserted, error: insertErr } = await supabase
          .from('pedidos')
          .insert({
            ...pedidoPayload,
            created_by: user?.id ?? null,
          })
          .select('id')
          .single();

        if (insertErr) throw insertErr;
        targetPedidoId = inserted.id;
      }

      const itemsPayload = items.map((it) => {
        const qty = Math.max(1, parseInt(it.cantidad, 10) || 1);
        const unit = Math.max(0, Math.round(Number(it.precio_unitario) || 0));
        return {
          pedido_id: targetPedidoId,
          producto_id: it.producto_id ?? null,
          nombre: sanitizeText(it.nombre, 140).trim() || 'Producto',
          categoria: sanitizeText(it.categoria, 80).trim(),
          cantidad: qty,
          precio_unitario: unit,
          subtotal: qty * unit,
        };
      });

      const { error: itemsErr } = await supabase.from('pedido_items').insert(itemsPayload);
      if (itemsErr) {
        if (!editingPedidoId && targetPedidoId) {
          await supabase.from('pedidos').delete().eq('id', targetPedidoId);
        }
        throw itemsErr;
      }

      setEditingPedidoId(targetPedidoId);
      setExistingCodigos((prev) =>
        prev.includes(cleanCodigo) ? prev : [...prev, cleanCodigo]
      );
      setSuccessMsg(
        `¡Pedido ${cleanCodigo} guardado en la base de datos! Ya podés descargar el comprobante o cargar otro.`
      );
    } catch (err) {
      console.error('Error guardando pedido:', err);
      setErrorMsg(err?.message || 'No se pudo guardar el pedido. Intentá nuevamente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadPNG() {
    if (!receiptRef.current) return;
    setExportingPng(true);
    setErrorMsg('');
    try {
      await exportReceiptPNG(receiptRef.current, { codigo, cliente });
    } catch (err) {
      console.error('Error exportando PNG:', err);
      setErrorMsg('No se pudo generar la imagen PNG. Intentá nuevamente.');
    } finally {
      setExportingPng(false);
    }
  }

  function handlePrintPDF() {
    window.print();
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLUMNA IZQUIERDA: FORMULARIO GUIADO */}
        <form
          onSubmit={handleSaveOrder}
          className="no-print lg:col-span-7 space-y-5"
          noValidate
        >
          {/* Banner de edición o pedido guardado */}
          {editingPedidoId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
              <span>
                Trabajando sobre el pedido <strong className="font-extrabold">{codigo}</strong>
              </span>
              <button
                type="button"
                onClick={() => resetForNewOrder()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-300 text-xs font-bold text-blue-800 hover:bg-blue-100 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Cargar otro pedido nuevo</span>
              </button>
            </div>
          )}

          {/* Mensajes de error o éxito */}
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-medium text-emerald-900"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => resetForNewOrder()}
                className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
              >
                + Cargar otro pedido
              </button>
            </div>
          )}

          {/* Paso 1: Datos básicos */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">1. Datos del cliente</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ingresá quién recibe el pedido y la fecha
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-4">
                <label
                  htmlFor="np-codigo"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  ID del pedido
                </label>
                <input
                  id="np-codigo"
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="#1024"
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                />
              </div>

              <div className="sm:col-span-8">
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="np-fecha" className="block text-sm font-semibold text-slate-800">
                    Fecha del pedido / entrega
                  </label>
                  <span className="text-xs font-bold text-slate-600 tabular-nums">
                    {formatISOToDMY(fecha)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="np-fecha"
                    type="date"
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value || getTodayISO())}
                    className="flex-1 px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-base font-medium text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setFecha(getTodayISO())}
                    className="px-4 py-3 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-sm font-bold text-slate-800 transition-colors"
                  >
                    Hoy
                  </button>
                </div>
              </div>

              <div className="sm:col-span-12">
                <label
                  htmlFor="np-cliente"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Cliente (nombre y apellido) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="np-cliente"
                  type="text"
                  required
                  value={cliente}
                  onChange={(e) => setCliente(e.target.value)}
                  placeholder="Ej: Sofía Martínez"
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Paso 2: Productos */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">2. Productos del pedido</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Elegí del catálogo o agregá un producto manual
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs sm:text-sm font-bold transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{showManualForm ? 'Ocultar manual' : 'Ítem manual'}</span>
              </button>
            </div>

            {/* Selector visual + botón grande Agregar producto */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6">
                <label
                  htmlFor="np-catalog-select"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Catálogo de productos
                </label>
                <select
                  id="np-catalog-select"
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  disabled={loadingCatalog || catalog.length === 0}
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-sm sm:text-base font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                >
                  {loadingCatalog && <option>Cargando productos...</option>}
                  {!loadingCatalog && catalog.length === 0 && (
                    <option>Sin productos en catálogo</option>
                  )}
                  {catalog.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.nombre} — {formatARS(p.precio)} (Stock: {p.stock})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="np-catalog-qty"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Cantidad
                </label>
                <input
                  id="np-catalog-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={catalogQty}
                  onChange={(e) => setCatalogQty(e.target.value)}
                  className="w-full px-3 py-3 rounded-xl border border-slate-300 bg-white text-base font-bold text-center text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                />
              </div>

              <div className="sm:col-span-4">
                <button
                  type="button"
                  onClick={() => {
                    addCatalogProduct(selectedProductId, catalogQty);
                    setCatalogQty(1);
                  }}
                  disabled={loadingCatalog || catalog.length === 0}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm sm:text-base font-bold shadow-sm transition-colors disabled:opacity-50"
                >
                  <PackagePlus className="w-5 h-5" />
                  <span>Agregar producto</span>
                </button>
              </div>
            </div>

            {/* Botones rápidos del catálogo */}
            {catalog.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {catalog.map((p) => {
                  const inCart = items
                    .filter((it) => it.producto_id === p.id)
                    .reduce((acc, it) => acc + it.cantidad, 0);
                  const overStock = inCart > p.stock;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addCatalogProduct(p.id, 1)}
                      className={`text-left p-3 rounded-xl border transition-all ${
                        overStock
                          ? 'border-amber-300 bg-amber-50'
                          : 'border-slate-200 bg-slate-50 hover:bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span className="text-slate-500 uppercase">{p.categoria}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            overStock
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          Stock: {p.stock}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-1">{p.nombre}</div>
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/70">
                        <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {formatARS(p.precio)}
                        </span>
                        <span className="text-xs font-bold text-emerald-700">+ Sumar 1</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Formulario manual */}
            {showManualForm && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="text-sm font-bold text-indigo-950">Agregar producto manual</div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="np-manual-nombre"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Descripción
                    </label>
                    <input
                      id="np-manual-nombre"
                      type="text"
                      value={manualNombre}
                      onChange={(e) => setManualNombre(e.target.value)}
                      placeholder="Ej: Pilas recargables / Envío"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="np-manual-cant"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Cant.
                    </label>
                    <input
                      id="np-manual-cant"
                      type="number"
                      min="1"
                      value={manualCantidad}
                      onChange={(e) => setManualCantidad(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-center tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="np-manual-precio"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Precio unit. (ARS)
                    </label>
                    <input
                      id="np-manual-precio"
                      type="text"
                      inputMode="numeric"
                      value={manualPrecio}
                      onChange={(e) => setManualPrecio(e.target.value)}
                      placeholder="15000"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleAddManualItem}
                      className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold transition-colors"
                    >
                      Sumar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Lista de ítems agregados */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>Ítems en este pedido ({items.length})</span>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setItems([])}
                    className="text-rose-600 hover:text-rose-800 normal-case font-semibold"
                  >
                    Quitar todos
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-6 px-4 text-center text-sm text-slate-500">
                  Todavía no agregaste productos. Elegí uno arriba y tocá{' '}
                  <strong>Agregar producto</strong>.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map((item) => {
                    const lineSubtotal = item.cantidad * item.precio_unitario;
                    return (
                      <div
                        key={item.localId}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-slate-900">
                              {item.nombre}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                              {item.categoria || 'Manual'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-600">
                            <span>Precio unitario: $</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Precio unitario de ${item.nombre}`}
                              value={item.precio_unitario}
                              onChange={(e) => handleUpdateItemPrice(item.localId, e.target.value)}
                              className="w-28 px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 text-sm font-bold text-slate-900 tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <div className="inline-flex items-center rounded-xl border border-slate-300 bg-slate-50">
                            <button
                              type="button"
                              aria-label="Restar 1"
                              onClick={() =>
                                handleUpdateItemQty(item.localId, Math.max(1, item.cantidad - 1))
                              }
                              className="w-9 h-9 font-extrabold text-lg text-slate-700 hover:bg-slate-200 rounded-l-xl"
                            >
                              −
                            </button>
                            <span className="w-10 text-center text-sm font-extrabold text-slate-900 tabular-nums">
                              {item.cantidad}
                            </span>
                            <button
                              type="button"
                              aria-label="Sumar 1"
                              onClick={() => handleUpdateItemQty(item.localId, item.cantidad + 1)}
                              className="w-9 h-9 font-extrabold text-lg text-slate-700 hover:bg-slate-200 rounded-r-xl"
                            >
                              +
                            </button>
                          </div>

                          <div className="min-w-[88px] text-right font-extrabold text-base text-slate-950 tabular-nums">
                            {formatARS(lineSubtotal)}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.localId)}
                            title="Quitar producto"
                            aria-label={`Quitar ${item.nombre}`}
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Paso 3: Descuentos, Pago, Entrega, Estado y Observaciones */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-extrabold text-slate-900">
                3. Descuento, pago y entrega
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aplicá descuentos rápidos en 1 clic y definí cómo se paga y entrega
              </p>
            </div>

            {/* Descuentos rápidos en 1 clic */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <span className="block text-sm font-bold text-slate-800">
                Descuento rápido en 1 clic
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DISCOUNT_OPTIONS.map((opt) => {
                  const active = descuentoPorcentaje === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDescuentoPorcentaje(opt.value)}
                      className={`py-2.5 px-4 rounded-full text-sm font-bold border transition-all ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Resumen de totales */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  {totals.descuentoMonto > 0 ? (
                    <>
                      <div className="text-sm text-slate-500">
                        Subtotal original:{' '}
                        <span className="line-through font-semibold tabular-nums">
                          {formatARS(totals.subtotal)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-emerald-700 tabular-nums">
                        Ahorro ({totals.descuentoPorcentaje}% OFF): -{formatARS(totals.descuentoMonto)}
                      </div>
                    </>
                  ) : (
                    <div className="text-sm font-medium text-slate-600">
                      Subtotal: <span className="font-bold tabular-nums">{formatARS(totals.subtotal)}</span>
                    </div>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Total final
                  </div>
                  <div className="text-2xl font-extrabold text-slate-950 tabular-nums">
                    {formatARS(totals.total)}
                  </div>
                </div>
              </div>
            </div>

            {/* Medio de pago */}
            <div>
              <span className="block text-sm font-semibold text-slate-800 mb-2">Medio de pago</span>
              <div className="grid grid-cols-3 gap-2.5">
                {PAYMENT_METHODS.map((pm) => {
                  const active = medioPago === pm;
                  return (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setMedioPago(pm)}
                      className={`py-3 px-3 rounded-xl border text-sm sm:text-base font-bold transition-all ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {pm}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Entrega */}
            <div className="space-y-2.5">
              <label htmlFor="np-entrega-texto" className="block text-sm font-semibold text-slate-800">
                Entrega
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {DELIVERY_PRESETS.map((preset) => {
                  const active = metodoEntrega === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMetodoEntrega(preset)}
                      className={`py-2.5 px-3 rounded-xl border text-sm font-bold transition-all ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                id="np-entrega-texto"
                type="text"
                value={metodoEntrega}
                onChange={(e) => setMetodoEntrega(e.target.value)}
                placeholder="Podés escribir otra opción o dirección..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
              />
            </div>

            {/* Estado */}
            <div>
              <span className="block text-sm font-semibold text-slate-800 mb-2">
                Estado del pedido
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ORDER_STATUSES.map((st) => {
                  const active = estado === st.value;
                  return (
                    <button
                      key={st.value}
                      type="button"
                      onClick={() => setEstado(st.value)}
                      className={`py-3 px-4 rounded-xl border text-left transition-all ${
                        active
                          ? `${st.activeCls} shadow-sm`
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm sm:text-base font-bold">{st.value}</div>
                      <div
                        className={`text-xs mt-0.5 ${
                          active ? 'text-white/90' : 'text-slate-500'
                        }`}
                      >
                        {st.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Observaciones */}
            <div>
              <label
                htmlFor="np-observaciones"
                className="block text-sm font-semibold text-slate-800 mb-1.5"
              >
                Observaciones <span className="text-slate-400 font-normal">(opcional)</span>
              </label>
              <textarea
                id="np-observaciones"
                rows={2}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej: Pasa a buscar mañana a las 17 hs"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
              />
            </div>

            {/* Botón principal Guardar Pedido */}
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2.5 py-4 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white text-base sm:text-lg font-extrabold shadow-md transition-colors disabled:opacity-60"
            >
              <Save className="w-5 h-5" />
              <span>
                {saving
                  ? 'Guardando pedido...'
                  : editingPedidoId
                  ? 'Guardar Cambios del Pedido'
                  : 'Guardar Pedido'}
              </span>
            </button>
          </div>
        </form>

        {/* COLUMNA DERECHA: VISTA PREVIA Y EXPORTACIÓN */}
        <section
          className="lg:col-span-5 lg:sticky lg:top-6 space-y-4"
          aria-label="Vista previa del comprobante"
        >
          <div className="no-print bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Compartir o guardar comprobante
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPNG}
                disabled={exportingPng}
                className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-60"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{exportingPng ? 'Generando PNG...' : 'Descargar Imagen (PNG)'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPDF}
                className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold shadow-sm transition-colors"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>Imprimir / Guardar PDF</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">
              La imagen se descarga en alta resolución (3x) para que no salga borrosa en WhatsApp.
            </p>
          </div>

          <div className="print-only-container bg-slate-200/70 border border-slate-200 rounded-2xl p-3 sm:p-5 flex justify-center">
            <div className="w-full max-w-[480px] rounded-xl shadow-lg shadow-slate-900/5">
              <ComprobantePreview ref={receiptRef} order={previewOrder} cardId="receipt-card" />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

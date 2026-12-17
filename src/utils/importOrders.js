import { getTodayISO, parseARSInput, sanitizeText } from './formatters.js';

const VALID_PAYMENTS = ['Efectivo', 'Transferencia', 'SiPago'];
const VALID_STATUSES = ['Pendiente', 'En camino', 'Entregado'];

/**
 * Normaliza fechas YYYY-MM-DD o DD/MM/AAAA a formato ISO YYYY-MM-DD.
 */
export function normalizeImportDate(rawDate) {
  const str = String(rawDate ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  const dmyMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${yyyy}-${mm}-${dd}`;
  }
  return getTodayISO();
}

function normalizePaymentMethod(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  const found = VALID_PAYMENTS.find((pm) => pm.toLowerCase() === val);
  return found || 'Efectivo';
}

function normalizeStatus(raw) {
  const val = String(raw ?? '').trim().toLowerCase();
  const found = VALID_STATUSES.find((st) => st.toLowerCase() === val);
  return found || 'Entregado';
}

/**
 * Convierte un registro exportado desde el index.html anterior (o JSON equivalente)
 * al esquema relacional de Supabase (pedidos + pedido_items).
 */
export function normalizeImportedOrder(raw, index, validProductIds = new Set()) {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'Registro con formato inválido.' };
  }

  const rawCodigo = raw.codigo ?? raw.id ?? raw.ID ?? '';
  const codigo = sanitizeText(rawCodigo, 30).trim() || `#MIG-${index + 1}`;

  const rawCliente = raw.cliente ?? raw.Cliente ?? '';
  const cliente = sanitizeText(rawCliente, 120).trim() || 'Cliente sin especificar';

  const rawItems = Array.isArray(raw.items ?? raw.Items) ? raw.items ?? raw.Items : [];
  const items = rawItems
    .filter((it) => it && typeof it === 'object')
    .map((it) => {
      const cantidad = Math.max(1, parseInt(it.cantidad ?? it.qty ?? it.Cantidad, 10) || 1);
      const precioUnitario = parseARSInput(
        it.precio_unitario ?? it.price ?? it.precio ?? it.Precio ?? 0
      );
      const rawProdId = it.producto_id ?? it.catalogId ?? null;
      const numericProdId = rawProdId !== null && rawProdId !== '' ? Number(rawProdId) : null;
      const producto_id =
        Number.isFinite(numericProdId) && validProductIds.has(numericProdId)
          ? numericProdId
          : null;

      return {
        producto_id,
        nombre:
          sanitizeText(it.nombre ?? it.name ?? it.Nombre ?? '', 140).trim() || 'Producto',
        categoria: sanitizeText(it.categoria ?? it.category ?? it.Categoria ?? '', 80).trim(),
        cantidad,
        precio_unitario: precioUnitario,
        subtotal: cantidad * precioUnitario,
      };
    });

  const itemsSubtotal = items.reduce((sum, it) => sum + it.subtotal, 0);
  const rawTotal = raw.total ?? raw.Total;
  const parsedTotal =
    rawTotal !== undefined && rawTotal !== null && rawTotal !== ''
      ? parseARSInput(rawTotal)
      : itemsSubtotal;

  let descuentoPorcentaje = 0;
  if (raw.descuento_porcentaje !== undefined) {
    descuentoPorcentaje = Math.min(100, Math.max(0, Math.round(Number(raw.descuento_porcentaje) || 0)));
  } else if (raw.discountMode === 'percent' && Number(raw.discountValue) > 0) {
    descuentoPorcentaje = Math.min(100, Math.round(Number(raw.discountValue) || 0));
  }

  const subtotal = items.length > 0 ? itemsSubtotal : parsedTotal;
  const total = Math.max(0, parsedTotal);
  const descuentoMonto =
    raw.descuento_monto !== undefined
      ? Math.max(0, Math.round(Number(raw.descuento_monto) || 0))
      : Math.max(0, subtotal - total);

  const medio_pago = normalizePaymentMethod(
    raw.medio_pago ?? raw.paymentMethod ?? raw['Medio de pago']
  );
  const metodo_entrega =
    sanitizeText(
      raw.metodo_entrega ?? raw.deliveryMethod ?? raw['Entrega'] ?? raw.entrega ?? '',
      120
    ).trim() || 'Envío a domicilio';
  const estado = normalizeStatus(raw.estado ?? raw.status ?? raw.Estado);
  const fecha = normalizeImportDate(raw.fecha ?? raw.date ?? raw.Fecha);
  const observaciones = sanitizeText(
    raw.observaciones ?? raw.Observaciones ?? raw.notes ?? '',
    500
  ).trim();

  return {
    valid: true,
    order: {
      codigo,
      cliente,
      subtotal,
      descuento_porcentaje: descuentoPorcentaje,
      descuento_monto: descuentoMonto,
      total,
      medio_pago,
      metodo_entrega,
      estado,
      fecha,
      observaciones,
      items,
    },
  };
}

/**
 * Analiza un JSON crudo (array o { pedidos: [...] }) y separa registros listos vs duplicados/inválidos.
 */
export function prepareImportBatch(parsedJson, existingCodigos = [], validProductIds = new Set()) {
  const list = Array.isArray(parsedJson)
    ? parsedJson
    : Array.isArray(parsedJson?.pedidos)
    ? parsedJson.pedidos
    : null;

  if (!list) {
    throw new Error(
      'El archivo JSON debe contener una lista de pedidos (array o propiedad "pedidos").'
    );
  }

  const seenCodigos = new Set(
    existingCodigos.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean)
  );

  const ready = [];
  const duplicates = [];
  const invalid = [];

  list.forEach((raw, idx) => {
    const result = normalizeImportedOrder(raw, idx, validProductIds);
    if (!result.valid) {
      invalid.push({ index: idx, reason: result.reason });
      return;
    }

    const normKey = result.order.codigo.trim().toLowerCase();
    if (seenCodigos.has(normKey)) {
      duplicates.push(result.order.codigo);
      return;
    }

    seenCodigos.add(normKey);
    ready.push(result.order);
  });

  return {
    totalFound: list.length,
    ready,
    duplicates,
    invalid,
  };
}

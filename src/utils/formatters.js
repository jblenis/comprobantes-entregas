import html2canvas from 'html2canvas';

export const ESTADO_PAGADO_ENTREGAR = 'Pagado (A entregar)';
export const ESTADO_ENTREGADO = 'Entregado';
export const ORDER_STATUS_LIST = [ESTADO_PAGADO_ENTREGAR, ESTADO_ENTREGADO];

/**
 * Normaliza cualquier estado (incluidos registros viejos como "Pendiente" o "En camino")
 * a uno de los 2 estados válidos: "Pagado (A entregar)" o "Entregado".
 */
export function normalizeOrderStatus(rawStatus) {
  const val = String(rawStatus ?? '').trim().toLowerCase();
  if (val === 'entregado') {
    return ESTADO_ENTREGADO;
  }
  return ESTADO_PAGADO_ENTREGAR;
}

/**
 * Formatea un monto entero en Pesos Argentinos (ARS), ej: $121.900
 */
export function formatARS(value) {
  const num = Math.round(Number(value) || 0);
  const sign = num < 0 ? '-' : '';
  const absStr = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${absStr}`;
}

/**
 * Interpreta entradas de precio escritas en formato argentino ("121.900", "$88.900", "79900")
 */
export function parseARSInput(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  }
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const parsed = parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed);
}

/**
 * Limpia texto ingresado por el usuario eliminando caracteres de control y acotando longitud.
 */
export function sanitizeText(value, maxLength = 300) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, maxLength);
}

/**
 * Devuelve la fecha local actual en formato YYYY-MM-DD (sin desfase UTC).
 */
export function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Convierte YYYY-MM-DD a DD/MM/AAAA sin errores de zona horaria.
 */
export function formatISOToDMY(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return '--/--/----';
  const [y, m, d] = String(iso).split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Calcula subtotal, monto de descuento y total final de un pedido.
 */
export function computeOrderTotals(items, descuentoPorcentaje = 0) {
  const safeItems = Array.isArray(items) ? items : [];
  const subtotal = safeItems.reduce((acc, item) => {
    const qty = Math.max(1, parseInt(item.cantidad, 10) || 1);
    const price = Math.max(0, Math.round(Number(item.precio_unitario) || 0));
    return acc + qty * price;
  }, 0);

  const pct = Math.min(100, Math.max(0, Math.round(Number(descuentoPorcentaje) || 0)));
  const descuentoMonto = pct > 0 && subtotal > 0 ? Math.round((subtotal * pct) / 100) : 0;
  const total = Math.max(0, subtotal - descuentoMonto);

  return {
    subtotal,
    descuentoPorcentaje: pct,
    descuentoMonto,
    total,
  };
}

/**
 * Sugiere el siguiente código correlativo (#1024, #1025, ...) a partir de códigos existentes.
 */
export function suggestNextCodigo(existingCodigos = []) {
  let maxNum = 1023;
  existingCodigos.forEach((raw) => {
    const match = String(raw || '').match(/(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  });
  return `#${maxNum + 1}`;
}

export function slugifyFilename(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

/**
 * Exporta un nodo DOM del comprobante como PNG en alta resolución (scale: 3).
 */
export async function exportReceiptPNG(cardElement, { codigo = 'pedido', cliente = '' } = {}) {
  if (!cardElement) {
    throw new Error('No se encontró el comprobante para exportar.');
  }

  if (document.fonts && document.fonts.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }

  const canvas = await html2canvas(cardElement, {
    scale: 3,
    useCORS: true,
    allowTaint: false,
    backgroundColor: '#ffffff',
    logging: false,
    onclone: (clonedDoc) => {
      const clonedCard = clonedDoc.getElementById(cardElement.id);
      if (clonedCard) {
        clonedCard.style.width = '480px';
        clonedCard.style.maxWidth = '480px';
        clonedCard.style.margin = '0';
        clonedCard.style.boxShadow = 'none';
        clonedCard.style.borderRadius = '12px';
      }
    },
  });

  const idSlug = slugifyFilename(codigo) || 'pedido';
  const clientSlug = slugifyFilename(cliente);
  const filename = clientSlug
    ? `comprobante-${idSlug}-${clientSlug}.png`
    : `comprobante-${idSlug}.png`;

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = filename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  link.remove();

  return { width: canvas.width, height: canvas.height, filename };
}

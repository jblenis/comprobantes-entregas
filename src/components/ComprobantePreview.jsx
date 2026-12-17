import { forwardRef } from 'react';
import { formatARS, formatISOToDMY } from '../utils/formatters';

function getStatusBadgeProps(estado) {
  if (estado === 'Pendiente') {
    return {
      className: 'rc-badge rc-badge-pendiente',
      label: 'PENDIENTE',
      icon: (
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      ),
    };
  }
  if (estado === 'En camino') {
    return {
      className: 'rc-badge rc-badge-en-camino',
      label: 'EN CAMINO',
      icon: (
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="1" y="3" width="15" height="13" />
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
          <circle cx="5.5" cy="18.5" r="2.5" />
          <circle cx="18.5" cy="18.5" r="2.5" />
        </svg>
      ),
    };
  }
  return {
    className: 'rc-badge rc-badge-entregado',
    label: 'ENTREGADO',
    icon: (
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
    ),
  };
}

const ComprobantePreview = forwardRef(function ComprobantePreview(
  { order, cardId = 'receipt-card' },
  ref
) {
  const codigo = String(order?.codigo ?? '').trim() || '#---';
  const cliente = String(order?.cliente ?? '').trim();
  const fechaDMY = formatISOToDMY(order?.fecha);
  const medioPago = order?.medioPago || 'Efectivo';
  const metodoEntrega = String(order?.metodoEntrega ?? '').trim();
  const estado = order?.estado || 'Entregado';
  const observaciones = String(order?.observaciones ?? '').trim();
  const items = Array.isArray(order?.items) ? order.items : [];
  const subtotal = Math.max(0, Math.round(Number(order?.subtotal) || 0));
  const descuentoPorcentaje = Math.max(0, Math.round(Number(order?.descuentoPorcentaje) || 0));
  const descuentoMonto = Math.max(0, Math.round(Number(order?.descuentoMonto) || 0));
  const total = Math.max(0, Math.round(Number(order?.total) || 0));

  const badge = getStatusBadgeProps(estado);

  return (
    <article ref={ref} id={cardId} className="receipt-card-box" aria-label="Vista previa del comprobante">
      {/* Franja superior nítida */}
      <div style={{ height: '5px', backgroundColor: '#0f172a', width: '100%' }} />

      <div style={{ padding: '24px 24px 20px 24px', backgroundColor: '#ffffff' }}>
        {/* Cabecera: Título + ID + Badge de estado */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0, paddingRight: '12px' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#64748b',
              }}
            >
              Comprobante de Entrega
            </div>
            <div
              className="tabular-nums"
              style={{
                fontSize: '26px',
                fontWeight: 800,
                lineHeight: 1.15,
                letterSpacing: '-0.02em',
                color: '#020617',
                marginTop: '4px',
              }}
            >
              {codigo}
            </div>
          </div>

          <div style={{ flexShrink: 0, paddingTop: '2px' }}>
            <span className={badge.className}>
              <span style={{ display: 'inline-flex', alignItems: 'center', marginRight: '6px' }}>
                {badge.icon}
              </span>
              <span>{badge.label}</span>
            </span>
          </div>
        </div>

        {/* Separador */}
        <div style={{ height: '1px', backgroundColor: '#e2e8f0', margin: '18px 0 14px 0' }} />

        {/* Metadatos en tabla 2x2 (100% compatible con html2canvas e impresión) */}
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <tbody>
            <tr>
              <td style={{ width: '50%', verticalAlign: 'top', padding: '0 10px 12px 0' }}>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#64748b',
                  }}
                >
                  Cliente
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: cliente ? '#0f172a' : '#94a3b8',
                    marginTop: '3px',
                    wordBreak: 'break-word',
                  }}
                >
                  {cliente || 'Sin especificar'}
                </div>
              </td>
              <td style={{ width: '50%', verticalAlign: 'top', padding: '0 0 12px 10px' }}>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#64748b',
                  }}
                >
                  Fecha
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0f172a',
                    marginTop: '3px',
                  }}
                >
                  {fechaDMY}
                </div>
              </td>
            </tr>
            <tr>
              <td style={{ width: '50%', verticalAlign: 'top', padding: '0 10px 0 0' }}>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#64748b',
                  }}
                >
                  Medio de pago
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#0f172a',
                    marginTop: '3px',
                  }}
                >
                  {medioPago}
                </div>
              </td>
              <td style={{ width: '50%', verticalAlign: 'top', padding: '0 0 0 10px' }}>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: '#64748b',
                  }}
                >
                  Entrega
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: metodoEntrega ? '#0f172a' : '#94a3b8',
                    marginTop: '3px',
                    wordBreak: 'break-word',
                  }}
                >
                  {metodoEntrega || 'Sin especificar'}
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Observaciones (solo visible si tiene texto) */}
        {observaciones && (
          <div
            style={{
              marginTop: '14px',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                color: '#64748b',
              }}
            >
              Observaciones
            </div>
            <div
              style={{
                fontSize: '13px',
                fontWeight: 500,
                color: '#1e293b',
                lineHeight: 1.45,
                marginTop: '3px',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {observaciones}
            </div>
          </div>
        )}

        {/* Separador punteado */}
        <div style={{ borderTop: '1.5px dashed #cbd5e1', margin: '18px 0 14px 0' }} />

        {/* Tabla de ítems */}
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead>
            <tr style={{ borderBottom: '1.5px solid #e2e8f0' }}>
              <th
                style={{
                  width: '42px',
                  textAlign: 'left',
                  padding: '0 4px 8px 0',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#64748b',
                }}
              >
                Cant.
              </th>
              <th
                style={{
                  textAlign: 'left',
                  padding: '0 6px 8px 0',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#64748b',
                }}
              >
                Producto
              </th>
              <th
                style={{
                  width: '82px',
                  textAlign: 'right',
                  padding: '0 6px 8px 0',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#64748b',
                }}
              >
                Unit.
              </th>
              <th
                style={{
                  width: '90px',
                  textAlign: 'right',
                  padding: '0 0 8px 0',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#64748b',
                }}
              >
                Subtotal
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={4}
                  style={{
                    padding: '18px 0',
                    textAlign: 'center',
                    fontSize: '13px',
                    color: '#94a3b8',
                  }}
                >
                  Agregá productos desde el formulario para ver el detalle
                </td>
              </tr>
            ) : (
              items.map((item, idx) => {
                const qty = Math.max(1, parseInt(item.cantidad, 10) || 1);
                const price = Math.max(0, Math.round(Number(item.precio_unitario) || 0));
                const lineSubtotal = qty * price;
                const isLast = idx === items.length - 1;
                return (
                  <tr
                    key={item.id || item.localId || `${item.nombre}-${idx}`}
                    style={{ borderBottom: isLast ? 'none' : '1px solid #f1f5f9' }}
                  >
                    <td
                      className="tabular-nums"
                      style={{
                        padding: '10px 4px 10px 0',
                        verticalAlign: 'top',
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#0f172a',
                      }}
                    >
                      {qty}
                    </td>
                    <td style={{ padding: '10px 6px 10px 0', verticalAlign: 'top' }}>
                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: 600,
                          color: '#0f172a',
                          lineHeight: 1.3,
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.nombre}
                      </div>
                      {item.categoria ? (
                        <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                          {item.categoria}
                        </div>
                      ) : null}
                    </td>
                    <td
                      className="tabular-nums"
                      style={{
                        padding: '10px 6px 10px 0',
                        verticalAlign: 'top',
                        textAlign: 'right',
                        fontSize: '13px',
                        color: '#475569',
                      }}
                    >
                      {formatARS(price)}
                    </td>
                    <td
                      className="tabular-nums"
                      style={{
                        padding: '10px 0',
                        verticalAlign: 'top',
                        textAlign: 'right',
                        fontSize: '13px',
                        fontWeight: 700,
                        color: '#0f172a',
                      }}
                    >
                      {formatARS(lineSubtotal)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Desglose de subtotal y descuento si corresponde */}
        {descuentoMonto > 0 && (
          <div
            style={{
              marginTop: '12px',
              paddingTop: '10px',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '13px',
                color: '#64748b',
                marginBottom: '4px',
              }}
            >
              <span>Subtotal</span>
              <span
                className="tabular-nums"
                style={{ fontWeight: 600, textDecoration: 'line-through' }}
              >
                {formatARS(subtotal)}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '13px',
                color: '#15803d',
              }}
            >
              <span style={{ fontWeight: 600 }}>Descuento ({descuentoPorcentaje}% OFF)</span>
              <span className="tabular-nums" style={{ fontWeight: 700 }}>
                -{formatARS(descuentoMonto)}
              </span>
            </div>
          </div>
        )}

        {/* Total destacado */}
        <div
          style={{
            marginTop: '14px',
            backgroundColor: '#f8fafc',
            border: '1.5px solid #cbd5e1',
            borderRadius: '10px',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ paddingRight: '12px' }}>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#475569',
              }}
            >
              Total
            </div>
            <div style={{ fontSize: '11px', fontWeight: 500, color: '#64748b', marginTop: '1px' }}>
              Pesos Argentinos (ARS)
            </div>
          </div>
          <div
            className="tabular-nums"
            style={{
              fontSize: '26px',
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: '#020617',
            }}
          >
            {formatARS(total)}
          </div>
        </div>

        {/* Pie */}
        <div
          style={{
            marginTop: '18px',
            paddingTop: '12px',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '11px',
            color: '#64748b',
          }}
        >
          <span style={{ fontWeight: 600, color: '#475569', paddingRight: '8px' }}>
            ¡Gracias por su compra!
          </span>
          <span className="tabular-nums">Emitido {fechaDMY}</span>
        </div>
      </div>
    </article>
  );
});

export default ComprobantePreview;

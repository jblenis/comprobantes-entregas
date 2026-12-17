# Gestión de Pedidos, Comprobantes y Entregas

Aplicación web con **React, Vite, Tailwind CSS y Supabase (Auth + PostgreSQL)** lista para desplegar en **Vercel**, diseñada para usuarios no técnicos.

---

## Paso 1: Crear la base de datos en Supabase (`supabase/schema.sql`)

1. Ingresá a [Supabase](https://supabase.com/) y abrí tu proyecto (o creá uno nuevo).
2. En el menú izquierdo, andá a **SQL Editor** -> **New query**.
3. Copiá todo el contenido de [`supabase/schema.sql`](./supabase/schema.sql), pegalo en el editor y hacé clic en **Run**.
   - Esto crea las tablas `productos`, `pedidos` y `pedido_items`.
   - Activa **Row Level Security (RLS)** en todas las tablas para que solo usuarios autenticados puedan leer o modificar datos.
   - Precarga el catálogo inicial (`Auto robótico Bluetooth`, `Auto robótico infrarrojo` y `TPR – Tu Primer Robot`).

---

## Paso 2: Crear usuarios desde el panel de Auth de Supabase

1. En tu proyecto de Supabase, andá a **Authentication** -> **Users**.
2. Hacé clic en **Add user** -> **Create new user**.
3. Escribí el **Email** y la **Password** de la persona que va a usar la app y marcá la casilla **Auto Confirm User** (para que pueda ingresar de inmediato sin confirmar por correo).
4. Repetí el proceso si necesitás crear cuentas adicionales.

---

## Paso 3: Obtener credenciales y probar en local (opcional)

1. En Supabase, andá a **Project Settings** -> **API** (o **Data API**).
2. Copiá:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **anon public key** (`VITE_SUPABASE_ANON_KEY`)
3. En tu computadora, copiá `.env.example` a `.env` y pegá esos dos valores:
   ```bash
   cp .env.example .env
   ```
4. Instalá dependencias y corré la app:
   ```bash
   npm install
   npm run dev
   ```

---

## Paso 4: Cargar variables de entorno en Vercel y desplegar

1. Subí el repositorio a GitHub, GitLab o Bitbucket (verificando que `.env` **no** se suba; ya está en `.gitignore`).
2. Entrá a [Vercel](https://vercel.com/), hacé clic en **Add New... -> Project** e importá el repositorio.
3. En **Framework Preset**, dejá **Vite**.
4. Desplegá la sección **Environment Variables** y cargá exactamente estas dos variables:
   - `VITE_SUPABASE_URL` = tu Project URL de Supabase
   - `VITE_SUPABASE_ANON_KEY` = tu clave `anon public` de Supabase
5. Hacé clic en **Deploy**.
   - El archivo [`vercel.json`](./vercel.json) ya incluye las reglas de reescritura para que las rutas `/`, `/historial`, `/calendario` y `/login` funcionen al recargar la página.

---

## Paso 5: Migrar pedidos guardados del `index.html` anterior

Si ya tenías pedidos cargados en la versión local anterior (`localStorage`):

1. Abrí el `index.html` anterior en el mismo navegador donde guardaste tus pedidos (o una pestaña en el mismo origen `file://` / `localhost` donde lo usabas).
2. Presioná **F12** (o clic derecho -> **Inspeccionar**) y entrá en la pestaña **Consola** (*Console*).
   - *Nota:* Si el navegador bloquea el pegado por seguridad, escribí `permitir pegado` (o `allow pasting`) y presioná **Enter**.
3. Pegá este bloque y presioná **Enter** para descargar automáticamente `respaldo_pedidos.json`:
   ```js
   (() => {
     const raw = localStorage.getItem('comprobante_entrega_history_v1');
     if (!raw) { alert('No se encontraron pedidos guardados en este navegador.'); return; }
     const lista = JSON.parse(raw);
     const respaldo = (Array.isArray(lista) ? lista : []).map((p) => ({
       ID: p.id || '#---',
       Cliente: p.cliente || '',
       Items: Array.isArray(p.items) ? p.items : [],
       Total: p.total ?? 0,
       'Medio de pago': p.paymentMethod || 'Efectivo',
       Entrega: p.deliveryMethod || 'Envío a domicilio',
       Estado: p.status || 'Entregado',
       Fecha: p.date || '',
       Observaciones: p.observaciones ?? p.notes ?? '',
       descuento_porcentaje: p.discountMode === 'percent' ? Math.round(Number(p.discountValue) || 0) : 0,
     }));
     const blob = new Blob([JSON.stringify(respaldo, null, 2)], { type: 'application/json' });
     const a = document.createElement('a');
     a.href = URL.createObjectURL(blob);
     a.download = 'respaldo_pedidos.json';
     a.click();
     URL.revokeObjectURL(a.href);
   })();
   ```
4. En la nueva aplicación (con tu sesión iniciada), entrá a la pestaña **Historial**, hacé clic en **Importar pedidos viejos (.json)**, seleccioná `respaldo_pedidos.json` y confirmá la importación.
   - Los pedidos con un `ID` que ya exista en Supabase se omiten automáticamente para evitar duplicados.


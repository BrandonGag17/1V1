# 1V1 — Tienda de cartas Topps

Aplicación React + Vite conectada a Supabase para publicar cartas, comprar con pedido pendiente de pago y ofertar en subastas con validación atómica en PostgreSQL.

## Requisitos

- Node.js 20.19+ o 22.12+.
- Un proyecto Supabase.
- (Opcional) Supabase CLI para desplegar Edge Functions.

## Instalación y ejecución

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

Completá `.env.local` con la URL raíz del proyecto Supabase (`https://<project-ref>.supabase.co`) y su clave pública anon/publishable. El frontend normaliza también una URL que termine en `/rest/v1/`. Vite no lee `.env.example` automáticamente. El frontend nunca debe recibir `service_role`, claves de Mercado Pago ni secretos de webhooks.

Comandos adicionales:

```bash
npm run lint
npm run build
```

## Base de datos Supabase

El proyecto ya tenía tablas `usuarios`, `productos`, `pedidos`, `detalles_pedido`, `pagos`, `subastas`, `ofertas`, `ganadores_subasta`, `envios` y `notificaciones`. La migración no las recrea ni elimina datos. Agrega columnas de estado/reserva y administrador, corrige el estado `pendiente_pago`, añade funciones RPC, índices lógicos, políticas RLS y sincronización de disponibilidad.

Aplicá todas las migraciones de `supabase/migrations/` en orden desde **Supabase → SQL Editor** (o vinculá el proyecto y ejecutá `supabase db push`). No ejecutes el SQL como usuario anon/authenticated. Revisá los errores de migración antes de usar la aplicación. La migración `202612230001_operacion_checkout_y_medios_manual.sql` crea los buckets de imágenes/comprobantes y el flujo de entrega para subastas.

La migración conserva `productos.precio` como precio de compra directa y no lo modifica al ofertar. `cantidad_reservada` mantiene las unidades en pedidos pendientes; `cantidad_stock` sólo baja al confirmar un pago. Si se cancela un pedido impago, el panel libera la reserva.

### Administrador

1. Registrá una cuenta desde la tienda y confirmá el correo si Supabase Auth lo requiere.
2. Desde el SQL Editor de Supabase, asigná el permiso a esa cuenta usando su UUID de Auth:

   ```sql
   UPDATE public.usuarios SET es_admin = TRUE
   WHERE id = 'UUID_DE_LA_CUENTA';
   ```

El rol no se acepta desde el navegador. La columna `es_admin` no tiene permiso de modificación para usuarios normales y las funciones de gestión verifican el perfil en PostgreSQL.

Después de iniciar sesión con esa cuenta, el botón **Admin** abre el panel. En **Productos** podés crear una carta en venta directa o elegir **Subasta** para definir precio inicial, incremento, reserva y fechas. El botón **Editar** usa el mismo formulario y permite convertir una carta directa en subasta. Los borradores del formulario quedan guardados en `sessionStorage` mientras no se confirme el producto.

## Autenticación

En **Authentication → URL Configuration**, configurá el `Site URL` y los redirect URLs de desarrollo/producción. En **Authentication → Providers**, habilitá correo y contraseña. Para que el alta envíe un código de 6 dígitos en vez de un enlace, configurá tanto **Authentication → Email Templates → Confirm signup** como **Magic Link** con `{{ .Token }}` en el cuerpo del correo (el contenido puede ser personalizado), y dejá de usar `{{ .ConfirmationURL }}` en ambas plantillas. El trigger de la migración crea el perfil `usuarios` al registrar una cuenta. El registro del usuario solicita nombre y apellido; teléfono y fecha de nacimiento se completan en Mi cuenta antes de confirmar una compra.

## Funcionalidades listas

- Catálogo, búsqueda, orden por precio, detalle de carta, disponibilidad, carrito persistido en el navegador y datos de entrega.
- Géneros de cartas administrables: la creación exige género, se reutiliza el género existente o se crea uno nuevo, y la tienda filtra cartas directas y subastadas por género.
- Consultas de catálogo desde Supabase, sin productos inventados; los estados vacíos indican cuando aún no hay cartas.
- Alta e inicio/cierre de sesión, recuperación de contraseña, edición de perfil e historial de pedidos/ofertas/notificaciones.
- Creación de pedidos desde RPC transaccional que calcula precios desde PostgreSQL, bloquea productos y reserva stock. Los pedidos no se consideran pagos hasta una confirmación verificada.
- Ofertas atómicas en PostgreSQL, validación de mínimo/horarios/vendedor y notificación a quien fue superado.
- Subastas administrables por cuentas autorizadas, estado de disponibilidad sincronizado en servidor, vista en vivo y refresco con Supabase Realtime.
- Panel privado inicial para publicar/editar/desactivar productos, crear/cancelar subastas, revisar ofertas, pedidos y usuarios. La verificación manual de transferencias y los cambios de estado de pedido se realizan en el backend.
- Edge Functions para crear Checkout Pro, validar firma y estado de webhooks de Mercado Pago, y finalizar subastas vencidas con ganador, pedido y notificaciones.
- Migración activa RLS y no expone secretos al cliente.

No hay productos precargados. El panel requiere asignar primero una cuenta administradora y luego publicar las cartas reales.

## Imágenes, envíos y transferencias

El formulario inicial almacena una URL de imagen en `productos.imagenes`; no se configuró todavía un bucket de Storage. El costo de envío queda en cero y se coordina manualmente. La tabla de envíos existente conserva su estructura, pero la interfaz de seguimiento/actualización de envíos aún requiere una etapa adicional. Los datos bancarios no se incluyen en el código: acordalos y comunicalos desde la operación del emprendimiento antes de habilitar transferencias.

## Mercado Pago Checkout Pro

Desplegá las funciones y guardá sus secretos en el backend de Supabase:

```bash
supabase functions deploy crear-preferencia-mercadopago
supabase functions deploy webhook-mercado-pago --no-verify-jwt
supabase secrets set MERCADOPAGO_ACCESS_TOKEN=... MERCADOPAGO_WEBHOOK_SECRET=... SITE_URL=https://tu-dominio.example
```

La función de preferencia requiere sesión, datos completos de entrega y crea los ítems a partir del pedido almacenado en la base. Configurá `APP_URL` (HTTPS pública) o `SITE_URL`; `auto_return` sólo se activa para una URL pública HTTPS. El webhook usa `--no-verify-jwt` porque Mercado Pago no envía el JWT de Supabase; valida su propia firma `x-signature`, consulta el pago directamente a Mercado Pago y sólo confirma el pedido si coinciden estado e importe. Volver a la página de éxito no confirma pagos. Nunca se almacenan datos de tarjetas.

Configurá la URL del webhook en Mercado Pago como:

`https://<project-ref>.supabase.co/functions/v1/webhook-mercado-pago`

La Edge Function usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno administrado de Supabase. Si tu instalación no los expone automáticamente, configurá esas variables como secretos del proyecto. Hasta ingresar credenciales válidas, Checkout Pro no estará disponible y no se marcarán pagos como exitosos.

## Finalización programada de subastas

La función PostgreSQL `finalizar_subastas_vencidas()` adjudica la oferta válida más alta, evalúa la reserva, crea el pedido pendiente de pago y notifica a los participantes. El workflow `.github/workflows/finalizar-subastas.yml` ejecuta la función cada minuto y abre/actualiza una incidencia si falla.

Configurá estos secretos en GitHub Actions:

- `SUPABASE_CRON_SECRET`: debe ser idéntico al secreto `CRON_SECRET` de Supabase.

Configurá `CRON_SECRET` en Supabase:

```bash
supabase functions deploy finalizar-subastas
supabase secrets set CRON_SECRET=un-secreto-aleatorio-largo
```

También se puede configurar un cron externo para hacer `POST` cada minuto a:

`https://<project-ref>.supabase.co/functions/v1/finalizar-subastas`

Enviá el encabezado `x-cron-secret` con el mismo valor de `CRON_SECRET`. La hora de PostgreSQL controla las ofertas y las fechas; el contador de interfaz compensa con la hora entregada por el servidor. Cada ejecución queda registrada en `ejecuciones_operativas`; configurá una alerta externa si no hay una ejecución exitosa reciente.

## Pendiente para una versión completa

La confirmación de pagos y los correos de subastas requieren configurar SMTP y las credenciales productivas de Mercado Pago. Los pedidos impagos vencen a las 72 horas al ejecutar el cron; los pagos de Mercado Pago que lleguen tarde se reconcilian y, si ya no hay stock, se notifican para revisión manual. Faltan la gestión visual completa de envíos, carga de imágenes en Storage, edición de subastas ya publicadas, seguimiento detallado de pagos/ganadores y ajustes de compra específicos del negocio.

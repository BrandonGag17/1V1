# Auditoría técnica y funcional — 1de1

Fecha: 23 de diciembre de 2026  
Alcance: revisión estática de frontend React/Vite, migraciones y Edge Functions de Supabase, configuración del repositorio y flujos de compra, pago, inventario y subastas. No se aplicaron cambios a la aplicación.

> Actualización de implementación: los hallazgos P0 y P1 fueron abordados en código el 23 de diciembre de 2026. Falta aplicar la nueva migración y desplegar las Edge Functions para activarlos en Supabase.

## Resumen ejecutivo

La base del proyecto es buena: el catálogo no usa datos ficticios, los importes se calculan en PostgreSQL, las reservas de stock y las ofertas usan bloqueos transaccionales, el pago de Mercado Pago se verifica del lado del servidor y RLS protege gran parte de la información privada. El build y el linter también terminan correctamente.

Antes de operar la tienda con clientes, conviene resolver los dos bloqueos de venta: completar datos de entrega para ganadores de subastas y hacer confiable el retorno de Mercado Pago. También faltan elementos mínimos de operación comercial (instrucciones y comprobantes para transferencia, envíos, imágenes administrables, términos y soporte) y una cobertura automatizada de los flujos de mayor riesgo.

| Prioridad | Cantidad | Significado |
| --- | ---: | --- |
| P0 | 2 | Puede romper una venta, la entrega o la conciliación del pago. Resolver antes de producción. |
| P1 | 7 | Impacto relevante en conversión, operación, seguridad o escalabilidad. Resolver en la siguiente iteración. |
| P2 | 8 | Mejora recomendada de experiencia, calidad y crecimiento. |

## Validaciones realizadas

- `npm.cmd run lint`: correcto, sin errores.
- `npm.cmd run build`: correcto. Vite advierte que el bundle inicial JavaScript es de 501,54 kB minificado (141,18 kB gzip), por encima del umbral de 500 kB.
- No hay comandos, dependencias ni archivos de pruebas unitarias, de integración o end-to-end en el repositorio.
- La auditoría es estática: no incluye una prueba con un proyecto Supabase/Mercado Pago real, SMTP ni un navegador con datos de producción.

## Hallazgos P0 — resolver antes de vender

### P0-1. Una subasta ganada crea un pedido sin dirección de entrega y el cliente no puede completarla

**Impacto:** una venta ganada puede cobrarse sin que el negocio tenga una dirección válida para enviarla. El correo incluso contempla que la dirección quede “A completar”, pero no hay flujo para completar esos campos después de la adjudicación.

**Evidencia:** `finalizar_subastas_vencidas()` inserta el pedido de subasta sólo con `nombre_receptor` y `telefono_receptor` en `supabase/migrations/202612100001_1v1_storefront.sql`. La pantalla de cuenta muestra pedidos y permite iniciar el pago, pero no editar sus datos de entrega (`src/pages/Cuenta.jsx`). El formulario de dirección existe sólo en el carrito de compra directa (`src/pages/Carrito.jsx`).

**Acción propuesta:** al cerrar la subasta, enviar al ganador a un estado “completá la entrega antes de pagar”, con dirección, localidad, CP y método de entrega; validarlo en backend antes de crear la preferencia de Mercado Pago. Alternativamente, pedir la dirección durante el registro y obligar a revisarla antes de ofertar, aunque el primer enfoque es más claro para el comprador.

### P0-2. El retorno de Mercado Pago no identifica el pedido que se intentó pagar

**Impacto:** si una persona tiene más de un pedido pendiente de Mercado Pago, al volver de Checkout la aplicación toma el primer pedido pendiente que recibe, no necesariamente el que acaba de pagar. Puede mostrar un estado incorrecto, reconciliar el pedido equivocado o volver a abrir otro checkout.

**Evidencia:** en `src/App.jsx`, el retorno `?pago=pendiente` busca con `pedidos.find(...)` el primer pedido pendiente. La URL de retorno creada en `supabase/functions/crear-preferencia-mercadopago/index.ts` sólo añade `pago=pendiente`; no contiene un identificador interno firmado del pedido.

**Acción propuesta:** incluir el ID interno de pedido en las `back_urls` (por ejemplo `?pago=pendiente&pedido=<id>`), validar siempre en la Edge Function que ese pedido pertenece al usuario autenticado y reconciliar exclusivamente ese ID. Mostrar un estado de “estamos verificando tu pago” hasta obtener el resultado. El webhook debe seguir siendo la fuente de confirmación final.

## Hallazgos P1 — alta prioridad

### P1-1. Transferencia y efectivo aparecen como medios de pago sin instrucciones ni circuito operativo

**Impacto:** se puede crear un pedido por transferencia o efectivo, pero el usuario no recibe datos bancarios, plazo, referencia, carga de comprobante ni una forma visible de consultar qué debe hacer. Esto genera pedidos abandonados y trabajo manual.

**Evidencia:** `src/pages/Carrito.jsx` permite `transferencia` y `efectivo`; el README indica explícitamente que los datos bancarios no están incluidos y que el envío se coordina manualmente.

**Acción propuesta:** si se ofrecen, implementar una pantalla posterior al pedido con instrucciones versionadas, importe, alias/CBU, referencia única, fecha límite y carga de comprobante; agregar al panel una cola de verificación. Si no se van a operar todavía, ocultarlos y dejar sólo Mercado Pago.

### P1-2. El carrito de visitante no se fusiona al iniciar sesión

**Impacto:** una persona que arma un carrito sin iniciar sesión puede ver cómo se reemplaza por su carrito remoto al autenticarse. El carrito previo queda en `localStorage`, pero no se combina ni se informa qué ocurrió.

**Evidencia:** `src/App.jsx` carga el carrito del servidor en el efecto que depende de `usuario` y hace `setCarrito(datos)`. No existe una fusión con el carrito local previo al primer guardado remoto.

**Acción propuesta:** al iniciar sesión, normalizar y fusionar ambos carritos por producto, respetar el stock del servidor y pedir confirmación si se descartó una unidad. Luego persistir un único resultado y limpiar el carrito anónimo sólo tras una sincronización exitosa.

### P1-3. Las imágenes de producto dependen de URLs externas sin carga administrada ni validación

**Impacto:** una imagen puede romperse, cambiar sin control, dejar de existir o usarse para seguimiento externo. El panel no permite subir ni ordenar varias imágenes.

**Evidencia:** el panel solicita sólo “URL de imagen” (`src/pages/Admin.jsx`) y persiste una URL en `productos.imagenes`. El README reconoce que no hay bucket de Storage configurado.

**Acción propuesta:** usar Supabase Storage privado/público según necesidad, carga con límites de tipo y tamaño, compresión/miniaturas, borrado seguro de archivos no usados y varias imágenes con orden y texto alternativo.

### P1-4. Los listados cargan todo el catálogo y hacen una consulta extra por cada subasta

**Impacto:** al crecer el inventario, las páginas se vuelven lentas y aumentan las lecturas/costo de Supabase. La carga del catálogo ejecuta una RPC de conteo por cada subasta (patrón N+1), además de descargar productos, cartas, géneros y subastas completos.

**Evidencia:** `obtenerCatalogo()` en `src/services/tienda.js` hace cuatro consultas iniciales y luego `Promise.all` de `contar_ofertas_subasta` para cada resultado.

**Acción propuesta:** crear una vista/RPC única que devuelva subastas con conteo agregado, paginar en servidor, filtrar y ordenar con índices, y solicitar sólo las columnas que renderiza cada vista. Para administración, paginar pedidos, usuarios y ofertas por separado.

### P1-5. El catálogo inicial supera el límite recomendado de tamaño de bundle

**Impacto:** en redes móviles lentas aumenta el tiempo hasta poder interactuar, especialmente porque toda la administración se descarga aunque una persona visitante nunca la use.

**Evidencia:** el build reporta `index-*.js` de 501,54 kB minificado y Vite recomienda usar `dynamic import()`/code splitting. `src/App.jsx` importa todas las páginas de forma estática, incluido `Admin`.

**Acción propuesta:** dividir por ruta/sección con `React.lazy` y `Suspense`, cargar Admin y Cuenta bajo demanda, revisar dependencias y medir con Lighthouse en móvil real.

### P1-6. La operación depende de un cron externo sin monitoreo explícito

**Impacto:** las subastas vencidas y los pedidos impagos se procesan sólo cuando se invoca la Edge Function. Si el cron falla o se desconfigura, las subastas quedan abiertas visualmente y el stock reservado no se libera a tiempo.

**Evidencia:** el README solicita configurar un cron externo que haga POST cada minuto; `finalizar_subastas_vencidas()` también ejecuta `cancelar_pedidos_vencidos()`. No hay configuración de programación, alerta o chequeo de salud versionado dentro del proyecto.

**Acción propuesta:** usar un programador gestionado (por ejemplo, Supabase Cron/pg_cron o un proveedor con reintentos), registrar cada ejecución, alertar por fallos/retrasos y exponer un indicador administrativo de última ejecución exitosa. Probar la idempotencia con ejecuciones duplicadas.

### P1-7. Faltan pruebas automatizadas para los flujos que protegen dinero y stock

**Impacto:** cambios futuros pueden volver a permitir sobreventa, confirmar pagos incorrectamente, romper RLS o adjudicar mal una subasta sin que CI lo detecte.

**Evidencia:** `package.json` sólo define `dev`, `build`, `lint` y `preview`; no hay test runner ni pruebas en el árbol de fuentes.

**Acción propuesta:** incorporar pruebas de SQL/RPC con una base Supabase efímera y pruebas end-to-end (Playwright). Casos mínimos: dos compras simultáneas del último stock, oferta concurrente, vencimiento/cancelación, webhook duplicado/firma inválida, pago tardío, carrito invitado→cuenta y autorización de admin.

## Hallazgos P2 — mejoras recomendadas

### P2-1. El newsletter es una demostración, no una funcionalidad

**Impacto:** comunica una promesa comercial que no se cumple y no capta leads.

**Evidencia:** `src/components/Newsletter.jsx` muestra literalmente que la suscripción no se envía ni se guarda.

**Acción propuesta:** integrar un proveedor de email o tabla propia con doble opt-in, consentimiento, baja y protección anti-spam. Hasta entonces, ocultar el formulario o marcarlo como “próximamente” antes del envío.

### P2-2. Faltan funciones esenciales de envío y posventa

**Impacto:** el negocio no puede gestionar de manera visible el ciclo posterior al cobro.

**Evidencia:** el esquema contempla `envios`, pero la interfaz no permite crear/actualizar seguimiento y el README señala que esta etapa sigue pendiente.

**Acción propuesta:** definir métodos y zonas de envío, costo y plazo antes de pagar; permitir al admin cargar transportista, código de seguimiento y estado; notificar al cliente; incluir retiro en persona sólo si existe una política clara.

### P2-3. Faltan favoritos, alertas de stock/precio y lista de seguimiento de subastas

**Impacto:** se pierde recurrencia y conversión en un catálogo de coleccionables donde las personas suelen volver por una carta concreta.

**Acción propuesta:** agregar favoritos por usuario, avisos de nueva carta por género/jugador, recordatorio previo al cierre de una subasta y aviso de reposición. Incluir preferencias y consentimiento de notificaciones.

### P2-4. No hay una política explícita de subastas

**Impacto:** disputas sobre incremento, extensión en los últimos minutos, reserva, cancelación, pagos vencidos y ofertas anuladas se resolverán manualmente y de forma inconsistente.

**Evidencia:** existen reglas técnicas de oferta y reserva en SQL, pero no se muestran al ofertar ni hay enlaces a términos en el footer.

**Acción propuesta:** publicar reglas visibles junto al formulario de oferta. Decidir e implementar, si aplica, extensión anti-sniping, tratamiento de empate, quién puede cancelar y qué ocurre si el ganador no paga.

### P2-5. SEO, enlaces compartibles y analítica son limitados

**Impacto:** cada producto/subasta no tiene URL propia ni metadatos específicos; compartir una carta lleva a la portada. Es difícil medir embudos y campañas.

**Evidencia:** la navegación se conserva en `localStorage` dentro de `src/App.jsx`, sin router ni rutas por producto; `index.html` contiene sólo metadatos globales.

**Acción propuesta:** incorporar rutas estables (`/producto/:slug`, `/subasta/:id`), fallback del hosting para SPA o SSR/prerender, canonical, Open Graph/Twitter cards, sitemap, robots y analítica con eventos de búsqueda, carrito, checkout y puja.

### P2-6. Faltan controles de privacidad y requisitos comerciales visibles

**Impacto:** se piden teléfono, fecha de nacimiento y dirección sin una política de privacidad, términos, cambios/devoluciones ni información de contacto/identificación comercial completa.

**Evidencia:** el footer sólo muestra navegación y un mail; el formulario de perfil solicita esos datos en `src/pages/Cuenta.jsx`.

**Acción propuesta:** revisar obligaciones aplicables con asesoría local e incorporar páginas de privacidad, términos de compra/subasta, envíos, devoluciones, contacto y consentimiento. Minimizar datos: justificar o eliminar fecha de nacimiento si no es estrictamente necesaria.

### P2-7. Estados de stock y detalle pueden ser confusos

**Impacto:** una carta con stock físico pero totalmente reservado puede mostrar el botón “Agregar al carrito” habilitado; al pulsarlo aparece un error. También el detalle guardado en `localStorage` puede quedar obsoleto si el producto desapareció del catálogo.

**Evidencia:** `src/pages/Detalle.jsx` deshabilita con `cantidad_stock`, no con `stockDisponible`; `src/App.jsx` persiste el detalle completo y, si no lo vuelve a encontrar, mantiene el dato anterior.

**Acción propuesta:** usar disponibilidad efectiva en todos los botones, mostrar “reservado/sin stock” antes del clic y, al no encontrar el ID refrescado, cerrar el detalle con un mensaje claro.

### P2-8. Accesibilidad y resiliencia de interfaz a completar

**Impacto:** algunos recorridos pueden ser difíciles con teclado, lector de pantalla o conexiones inestables.

**Observaciones:** el proyecto usa varias etiquetas y ARIA correctamente, pero no se observan foco atrapado/restaurado en el modal de autenticación, páginas de error/reintento por sección, ni pruebas de teclado/contraste. Las fuentes dependen de Google Fonts sin fallback de carga local.

**Acción propuesta:** auditar con Lighthouse/axe y teclado; gestionar foco y Escape en el modal, añadir estados de error con “reintentar”, respetar `prefers-reduced-motion`, optimizar fuentes y probar 320 px/móvil real.

## Aspectos sólidos a conservar

- Las operaciones sensibles de carrito, pedido, oferta, cancelación y stock se validan en funciones PostgreSQL, no en el precio enviado por el navegador.
- Las ofertas y productos se bloquean con `FOR UPDATE` en las rutas críticas, reduciendo carreras de stock/pujas.
- Mercado Pago se confirma consultando el pago desde backend y validando firma del webhook; volver desde el navegador no marca por sí solo un pedido como pagado.
- RLS separa pedidos, pagos, notificaciones y ofertas de cada usuario; las acciones administrativas verifican `es_administrador()` en el servidor.
- Las subastas usan hora de servidor y actualizaciones en tiempo real, con aviso visible cuando Realtime falla.
- El correo escapa contenido dinámico antes de insertarlo en HTML, una buena defensa contra inyección en plantillas de email.

## Plan recomendado

1. Corregir P0-1 y P0-2; probar una compra directa y una subasta completa hasta la entrega.
2. Definir cuáles medios de pago y envíos estarán disponibles en el lanzamiento; ocultar los que no tengan operación real.
3. Implementar cron observable, Storage y pruebas de dinero/stock/permisos.
4. Añadir seguimiento de envíos, información legal, soporte y reglas de subastas.
5. Optimizar catálogo/bundle y luego sumar favoritos, alertas, SEO y analítica.

## Checklist de salida a producción

- [ ] Dominio propio, HTTPS, URLs de Auth y `SITE_URL` configurados.
- [ ] Secretos de Mercado Pago, webhook y SMTP almacenados sólo en Supabase; nunca en el frontend.
- [ ] Webhook de Mercado Pago probado con firma válida, inválida, duplicado y pago tardío.
- [ ] Cron probado, monitoreado y con alerta de ejecución fallida.
- [ ] Dirección de entrega obligatoria antes de cobrar toda compra, incluidas subastas.
- [ ] Proceso real para transferencia/efectivo o métodos ocultos.
- [ ] Política de privacidad, términos, subastas, envíos y devoluciones publicados.
- [ ] Backup, migraciones y restauración probados en un entorno de prueba.
- [ ] Pruebas de compra concurrente, permisos y stock ejecutadas en CI.
- [ ] Medición móvil con Lighthouse y prueba manual con lector de pantalla/teclado.

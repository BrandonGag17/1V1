import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)

async function leer(ruta) {
  return readFile(new URL(ruta, root), 'utf8')
}

test('P0-1 exige entrega completa antes de crear Checkout', async () => {
  const migracion = await leer('supabase/migrations/202612230001_operacion_checkout_y_medios_manual.sql')
  const funcion = await leer('supabase/functions/crear-preferencia-mercadopago/index.ts')

  assert.match(migracion, /guardar_entrega_pedido/)
  assert.match(migracion, /pedido_listo_para_cobro/)
  assert.match(migracion, /entrega_confirmada_at/)
  assert.match(funcion, /pedido_listo_para_cobro/)
  assert.match(funcion, /Completá los datos de entrega antes de pagar/)
})

test('P0-2 retorna y reconcilia el pedido específico', async () => {
  const preferencia = await leer('supabase/functions/crear-preferencia-mercadopago/index.ts')
  const reconciliacion = await leer('supabase/functions/reconciliar-pago-mercadopago/index.ts')
  const frontend = await leer('src/App.jsx')

  assert.match(preferencia, /pedido=\$\{pedido\.id\}/)
  assert.match(reconciliacion, /\.eq\('id', cuerpo\.pedido_id\)/)
  assert.match(reconciliacion, /\.eq\('usuario_id', sesion\.user\.id\)/)
  assert.match(frontend, /parametros\.get\('pedido'\)/)
  assert.doesNotMatch(frontend, /pedidos\.find/)
})

test('P1-1 mantiene sólo transferencia operativa y comprobante', async () => {
  const migracion = await leer('supabase/migrations/202612230001_operacion_checkout_y_medios_manual.sql')
  const carrito = await leer('src/pages/Carrito.jsx')
  const cuenta = await leer('src/pages/Cuenta.jsx')

  assert.match(migracion, /registrar_comprobante_pago/)
  assert.match(migracion, /comprobantes-pago/)
  assert.match(carrito, /VITE_TRANSFER_INSTRUCCIONES/)
  assert.match(cuenta, /Adjuntar comprobante/)
})

test('P1-2 fusiona carrito local con remoto antes de sincronizar', async () => {
  const frontend = await leer('src/App.jsx')
  assert.match(frontend, /JSON\.parse\(localStorage\.getItem\('1v1-carrito'/)
  assert.match(frontend, /const porId = new Map/)
  assert.match(frontend, /localStorage\.removeItem\('1v1-carrito'\)/)
})

test('P1-3 usa Storage administrado para imágenes y comprobantes', async () => {
  const migracion = await leer('supabase/migrations/202612230001_operacion_checkout_y_medios_manual.sql')
  const servicio = await leer('src/services/tienda.js')

  assert.match(migracion, /producto-imagenes/)
  assert.match(migracion, /comprobantes-pago/)
  assert.match(servicio, /storage\.from\('producto-imagenes'\)/)
  assert.match(servicio, /storage\.from\('comprobantes-pago'\)/)
})

test('P1-4 evita el patrón N+1 de ofertas', async () => {
  const migracion = await leer('supabase/migrations/202612230001_operacion_checkout_y_medios_manual.sql')
  const servicio = await leer('src/services/tienda.js')

  assert.match(migracion, /contar_ofertas_subastas_publicas/)
  assert.match(servicio, /contar_ofertas_subastas_publicas/)
  assert.doesNotMatch(servicio, /rpc\('contar_ofertas_subasta'/)
})

test('P1-5 carga páginas bajo demanda', async () => {
  const frontend = await leer('src/App.jsx')
  assert.match(frontend, /lazy\(\(\) => import/)
  assert.match(frontend, /<Suspense/)
})

test('P1-6 registra ejecuciones operativas y falla de forma visible', async () => {
  const migracion = await leer('supabase/migrations/202612230001_operacion_checkout_y_medios_manual.sql')
  const funcion = await leer('supabase/functions/finalizar-subastas/index.ts')
  const workflow = await leer('.github/workflows/finalizar-subastas.yml')

  assert.match(migracion, /ejecuciones_operativas/)
  assert.match(funcion, /ejecuciones_operativas/)
  assert.match(funcion, /estado: 'error'/)
  assert.match(workflow, /cron: '\* \* \* \* \*'/)
  assert.match(workflow, /actions\/github-script/)
})

test('P1-7 protege importes y estados de pago', async () => {
  const migracion = await leer('supabase/migrations/202612100001_1v1_storefront.sql')
  const webhook = await leer('supabase/functions/webhook-mercado-pago/index.ts')

  assert.match(migracion, /v_pago\.importe <> p_importe/)
  assert.match(migracion, /v_pedido\.total <> p_importe/)
  assert.match(webhook, /validarFirma/)
  assert.match(webhook, /pagoMercadoPago\.status !== 'approved'/)
  assert.match(webhook, /pagoMercadoPago\.transaction_amount/)
})

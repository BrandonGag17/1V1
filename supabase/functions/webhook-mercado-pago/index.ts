import { createClient } from 'npm:@supabase/supabase-js@2'
import { enviarCorreoPagoConfirmado } from '../_shared/email.ts'

const cabeceras = { 'Content-Type': 'application/json' }

Deno.serve(async (request) => {
  if (request.method !== 'POST') return responder({ error: 'Método no permitido.' }, 405)

  const secret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET')
  const accessToken = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!secret || !accessToken || !supabaseUrl || !serviceRoleKey) {
    return responder({ error: 'Webhook sin configurar.' }, 503)
  }

  let cuerpo: { data?: { id?: string | number }; type?: string }
  try {
    cuerpo = await request.json()
  } catch {
    return responder({ error: 'Notificación inválida.' }, 400)
  }

  if (cuerpo.type && cuerpo.type !== 'payment') return responder({ received: true }, 200)
  const paymentId = String(cuerpo.data?.id ?? new URL(request.url).searchParams.get('data.id') ?? '')
  const firma = request.headers.get('x-signature') ?? ''
  const requestId = request.headers.get('x-request-id') ?? ''
  if (!paymentId || !await validarFirma(firma, requestId, paymentId, secret)) {
    return responder({ error: 'Firma inválida.' }, 401)
  }

  const respuestaPago = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const pagoMercadoPago = await respuestaPago.json()
  if (!respuestaPago.ok) return responder({ error: 'No se pudo verificar el pago.' }, 502)
  if (pagoMercadoPago.status !== 'approved') return responder({ received: true }, 200)

  const cliente = createClient(supabaseUrl, serviceRoleKey)
  const { data: pedido, error: errorPedido } = await cliente
    .from('pedidos')
    .select('id, numero_pedido, total')
    .eq('numero_pedido', pagoMercadoPago.external_reference)
    .maybeSingle()
  if (errorPedido) return responder({ error: 'No se pudo verificar el pedido.' }, 500)
  if (!pedido
    || pagoMercadoPago.currency_id !== 'ARS'
    || Number(pedido.total) !== Number(pagoMercadoPago.transaction_amount)) {
    return responder({ error: 'El pago no coincide con el pedido.' }, 409)
  }

  const { error: errorRegistro } = await cliente.rpc('registrar_pago_validado', {
    p_pedido_id: pedido.id,
    p_identificador_externo: String(pagoMercadoPago.id),
    p_importe: Number(pagoMercadoPago.transaction_amount),
  })
  if (errorRegistro && !errorRegistro.message.includes('no está pendiente de pago')) {
    console.error('No se pudo registrar el pago confirmado:', errorRegistro.message)
    return responder({ error: 'No se pudo registrar el pago.' }, 500)
  }
  try {
    await enviarCorreoPagoConfirmado(cliente, pedido.id)
  } catch (error) {
    console.error('El pago fue confirmado, pero el correo falló:', error)
    return responder({ error: 'El pago fue confirmado, pero el correo falló.' }, 500)
  }
  return responder({ received: true }, 200)
})

async function validarFirma(firma: string, requestId: string, paymentId: string, secret: string) {
  const partes = Object.fromEntries(firma.split(',').map((parte) => {
    const [clave, valor] = parte.trim().split('=')
    return [clave, valor]
  }))
  const timestamp = partes.ts
  const firmaRecibida = partes.v1
  if (!timestamp || !firmaRecibida || !requestId) return false

  const manifiesto = `id:${paymentId.toLowerCase()};request-id:${requestId};ts:${timestamp};`
  const clave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const firmaCalculada = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(manifiesto))
  const esperado = Array.from(new Uint8Array(firmaCalculada), (byte) => byte.toString(16).padStart(2, '0')).join('')
  if (esperado.length !== firmaRecibida.length) return false
  let diferencia = 0
  for (let indice = 0; indice < esperado.length; indice += 1) {
    diferencia |= esperado.charCodeAt(indice) ^ firmaRecibida.charCodeAt(indice)
  }
  return diferencia === 0
}

function responder(cuerpo: unknown, estado: number) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras })
}

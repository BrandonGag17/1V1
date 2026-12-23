import { createClient } from 'npm:@supabase/supabase-js@2'

const cabeceras = {
  'Access-Control-Allow-Origin': Deno.env.get('SITE_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cabeceras })
  if (request.method !== 'POST') return responder({ error: 'Método no permitido.' }, 405)

  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  const accessToken = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const siteUrl = Deno.env.get('APP_URL') ?? Deno.env.get('SITE_URL')
  if (!token || !accessToken || !supabaseUrl || !serviceRoleKey || !siteUrl) {
    return responder({ error: 'Falta configurar la sesión o las credenciales de Mercado Pago.' }, 503)
  }

  const cliente = createClient(supabaseUrl, serviceRoleKey)
  const { data: sesion, error: errorSesion } = await cliente.auth.getUser(token)
  if (errorSesion || !sesion.user) return responder({ error: 'La sesión no es válida.' }, 401)

  let cuerpo: { pedido_id?: number }
  try {
    cuerpo = await request.json()
  } catch {
    return responder({ error: 'El cuerpo de la solicitud no es válido.' }, 400)
  }
  if (!Number.isSafeInteger(cuerpo.pedido_id)) return responder({ error: 'Falta el identificador del pedido.' }, 400)

  const { data: pedido, error: errorPedido } = await cliente
    .from('pedidos')
    .select('id, numero_pedido, total, usuario_id, estado, detalles_pedido(nombre_producto, cantidad, precio_unitario), pagos(id, medio_pago, estado)')
    .eq('id', cuerpo.pedido_id)
    .eq('usuario_id', sesion.user.id)
    .maybeSingle()
  if (errorPedido) return responder({ error: 'No se pudo consultar el pedido.' }, 500)
  if (!pedido || pedido.estado !== 'pendiente_pago') return responder({ error: 'El pedido no está pendiente de pago.' }, 404)

  const { data: entregaLista, error: errorEntrega } = await cliente.rpc('pedido_listo_para_cobro', {
    p_pedido_id: pedido.id,
  })
  if (errorEntrega) return responder({ error: 'No se pudo validar la entrega del pedido.' }, 500)
  if (!entregaLista) return responder({ error: 'Completá los datos de entrega antes de pagar.' }, 409)

  const pago = pedido.pagos?.find((item) => item.medio_pago === 'mercado_pago' && item.estado === 'pendiente')
  if (!pago) return responder({ error: 'El pedido no tiene un pago de Mercado Pago pendiente.' }, 409)

  const webhookUrl = Deno.env.get('MERCADOPAGO_WEBHOOK_URL')
    ?? `${supabaseUrl}/functions/v1/webhook-mercado-pago`
  // Checkout Pro rechaza auto_return con http://localhost; sólo se habilita en APP_URL pública HTTPS.
  const puedeRetornarAutomaticamente = Boolean(
    siteUrl
    && /^https:\/\//i.test(siteUrl)
    && !/^https:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::|\/|$)/i.test(siteUrl)
  )
  const solicitud = {
    external_reference: pedido.numero_pedido,
    notification_url: webhookUrl,
    items: pedido.detalles_pedido.map((detalle) => ({
      title: detalle.nombre_producto,
      quantity: detalle.cantidad,
      unit_price: Number(detalle.precio_unitario),
      currency_id: 'ARS',
    })),
    back_urls: {
      success: `${siteUrl}/?pago=pendiente&pedido=${pedido.id}`,
      failure: `${siteUrl}/?pago=pendiente&pedido=${pedido.id}`,
      pending: `${siteUrl}/?pago=pendiente&pedido=${pedido.id}`,
    },
    ...(puedeRetornarAutomaticamente ? { auto_return: 'approved' } : {}),
  }

  const respuesta = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `1v1-order-${pedido.id}`,
    },
    body: JSON.stringify(solicitud),
  })
  const preferencia = await respuesta.json()
  if (!respuesta.ok || !preferencia.init_point || !preferencia.id) {
    console.error('Mercado Pago no creó la preferencia:', respuesta.status)
    return responder({ error: 'Mercado Pago no pudo crear el checkout.' }, 502)
  }

  const { error: errorPago } = await cliente.from('pagos')
    .update({ identificador_externo: preferencia.id })
    .eq('id', pago.id)
    .eq('estado', 'pendiente')
  if (errorPago) return responder({ error: 'No se pudo guardar la referencia del checkout.' }, 500)

  return responder({ checkout_url: preferencia.init_point }, 200)
})

function responder(cuerpo: unknown, estado: number) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras })
}

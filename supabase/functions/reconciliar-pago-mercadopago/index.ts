import { createClient } from 'npm:@supabase/supabase-js@2'
import { enviarCorreoPagoConfirmado } from '../_shared/email.ts'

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
  if (!token || !accessToken || !supabaseUrl || !serviceRoleKey) {
    return responder({ error: 'Falta configurar la sesión o las credenciales.' }, 503)
  }

  let cuerpo: { pedido_id?: number }
  try {
    cuerpo = await request.json()
  } catch {
    return responder({ error: 'El cuerpo de la solicitud no es válido.' }, 400)
  }
  if (!Number.isSafeInteger(cuerpo.pedido_id)) {
    return responder({ error: 'Falta el identificador del pedido.' }, 400)
  }

  const cliente = createClient(supabaseUrl, serviceRoleKey)
  const { data: sesion, error: errorSesion } = await cliente.auth.getUser(token)
  if (errorSesion || !sesion.user) return responder({ error: 'La sesión no es válida.' }, 401)

  const { data: pedido, error: errorPedido } = await cliente
    .from('pedidos')
    .select('id, numero_pedido, total, usuario_id, estado, pagos(id, medio_pago, estado, importe)')
    .eq('id', cuerpo.pedido_id)
    .eq('usuario_id', sesion.user.id)
    .maybeSingle()
  if (errorPedido) return responder({ error: 'No se pudo consultar el pedido.' }, 500)
  if (!pedido) return responder({ error: 'El pedido no existe.' }, 404)

  const pago = pedido.pagos?.find((item) =>
    item.medio_pago === 'mercado_pago' && item.estado === 'pendiente'
  )
  if (!pago) {
    if (pedido.estado === 'confirmado') {
      try {
        await enviarCorreoPagoConfirmado(cliente, pedido.id)
      } catch (error) {
        console.error('El pago está confirmado, pero el correo falló:', error)
      }
    }
    return responder({ estado: pedido.estado === 'confirmado' ? 'aprobado' : 'pendiente' }, 200)
  }

  const respuestaBusqueda = await fetch(
    `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(pedido.numero_pedido)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  const busqueda = await respuestaBusqueda.json()
  if (!respuestaBusqueda.ok) {
    return responder({ error: 'No se pudo consultar Mercado Pago.' }, 502)
  }

  const pagoAprobado = (busqueda.results ?? []).find((item: {
    status?: string
    currency_id?: string
    transaction_amount?: number
  }) =>
    item.status === 'approved'
    && item.currency_id === 'ARS'
    && Number(item.transaction_amount) === Number(pedido.total)
  )
  if (!pagoAprobado) return responder({ estado: 'pendiente' }, 200)

  const { error: errorRegistro } = await cliente.rpc('registrar_pago_validado', {
    p_pedido_id: pedido.id,
    p_identificador_externo: String(pagoAprobado.id),
    p_importe: Number(pagoAprobado.transaction_amount),
  })
  if (errorRegistro) {
    console.error('No se pudo registrar el pago reconciliado:', errorRegistro.message)
    return responder({ error: 'No se pudo registrar el pago.' }, 500)
  }

  try {
    await enviarCorreoPagoConfirmado(cliente, pedido.id)
  } catch (error) {
    console.error('El pago fue confirmado, pero el correo falló:', error)
  }

  return responder({ estado: 'aprobado' }, 200)
})

function responder(cuerpo: unknown, estado: number) {
  return new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras })
}

import { createClient } from 'npm:@supabase/supabase-js@2'
import { enviarCorreosSubastaFinalizada } from '../_shared/email.ts'

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Método no permitido.', { status: 405 })
  const secretoCron = Deno.env.get('CRON_SECRET')
  if (!secretoCron || request.headers.get('x-cron-secret') !== secretoCron) {
    return new Response('No autorizado.', { status: 401 })
  }

  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) return new Response('Función sin configurar.', { status: 503 })

  const cliente = createClient(url, serviceRoleKey)
  const { data: ejecucion, error: errorInicio } = await cliente
    .from('ejecuciones_operativas')
    .insert({ tarea: 'finalizar-subastas', estado: 'ejecutando' })
    .select('id')
    .single()
  if (errorInicio) console.error('No se pudo registrar la ejecución:', errorInicio.message)
  const { data, error } = await cliente.rpc('finalizar_subastas_vencidas')
  if (error) {
    if (ejecucion?.id) await cliente.from('ejecuciones_operativas').update({ estado: 'error', finalizada_at: new Date().toISOString(), detalle: error.message }).eq('id', ejecucion.id)
    console.error('Error al finalizar subastas:', error.message)
    return new Response('No se pudieron finalizar las subastas vencidas.', { status: 500 })
  }

  const { data: pendientes, error: errorPendientes } = await cliente
    .from('ganadores_subasta')
    .select('subasta_id')
    .or('correo_ganador_enviado_at.is.null,correo_vendedor_enviado_at.is.null')
  if (errorPendientes) {
    console.error('No se pudieron consultar los correos pendientes:', errorPendientes.message)
    return new Response('Las subastas finalizaron, pero no se pudieron consultar los correos.', { status: 500 })
  }

  const errores: string[] = []
  for (const pendiente of pendientes ?? []) {
    try {
      await enviarCorreosSubastaFinalizada(cliente, pendiente.subasta_id)
    } catch (emailError) {
      errores.push(emailError instanceof Error ? emailError.message : String(emailError))
    }
  }
  if (errores.length) {
    if (ejecucion?.id) await cliente.from('ejecuciones_operativas').update({ estado: 'error', finalizada_at: new Date().toISOString(), detalle: errores.join(' | '), procesados: data ?? 0 }).eq('id', ejecucion.id)
    console.error('Errores al enviar correos de subastas:', errores.join(' | '))
    return new Response('Las subastas finalizaron, pero algunos correos fallaron.', { status: 500 })
  }
  if (ejecucion?.id) await cliente.from('ejecuciones_operativas').update({ estado: 'ok', finalizada_at: new Date().toISOString(), procesados: data ?? 0 }).eq('id', ejecucion.id)
  return Response.json({ finalizadas: data })
})

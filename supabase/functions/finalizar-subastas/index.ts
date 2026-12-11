import { createClient } from 'npm:@supabase/supabase-js@2'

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
  const { data, error } = await cliente.rpc('finalizar_subastas_vencidas')
  if (error) {
    console.error('Error al finalizar subastas:', error.message)
    return new Response('No se pudieron finalizar las subastas vencidas.', { status: 500 })
  }
  return Response.json({ finalizadas: data })
})

import {
  supabase,
  supabaseAnonKeyPublica,
  supabaseUrlPublica,
} from './supabase'

function exigirSupabase() {
  if (!supabase) {
    throw new Error('Configurá VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para conectar la tienda.')
  }
  return supabase
}

export async function obtenerCatalogo() {
  const cliente = exigirSupabase()
  const [productos, cartas, generos, subastas, hora, conteos] = await Promise.all([
    cliente.from('productos').select('*, genero:generos(*)').eq('disponible', true).eq('en_venta', true).eq('subastada', false).order('fecha_creacion', { ascending: false }),
    cliente.from('productos').select('*, genero:generos(*)').eq('disponible', true).or('en_venta.eq.true,subastada.eq.true').order('fecha_creacion', { ascending: false }),
    cliente.from('generos').select('*').order('nombre'),
    cliente.from('subastas').select('*, producto:productos(*, genero:generos(*))').order('fecha_finalizacion'),
    cliente.rpc('hora_servidor'),
    cliente.rpc('contar_ofertas_subastas_publicas'),
  ])
  if (productos.error) throw productos.error
  if (cartas.error) throw cartas.error
  if (generos.error) throw generos.error
  if (subastas.error) throw subastas.error
  if (hora.error) throw hora.error
  if (conteos.error) throw conteos.error
  const conteosPorSubasta = new Map((conteos.data ?? []).map((conteo) => [conteo.subasta_id, conteo.cantidad_ofertas]))
  const subastasConConteo = (subastas.data ?? []).map((subasta) => ({ ...subasta, cantidad_ofertas: conteosPorSubasta.get(subasta.id) ?? 0 }))
  return {
    productos: productos.data ?? [],
    cartas: cartas.data ?? [],
    generos: generos.data ?? [],
    subastas: subastasConConteo,
    diferenciaServidor: new Date(hora.data).getTime() - Date.now(),
  }
}

export async function obtenerPerfil(usuarioId) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.from('usuarios').select('*').eq('id', usuarioId).maybeSingle()
  if (error) throw error
  return data
}

export async function guardarPerfil(usuarioId, perfil) {
  const cliente = exigirSupabase()
  const { data: sesion, error: errorSesion } = await cliente.auth.getUser()
  if (errorSesion) throw errorSesion
  const correoNuevo = perfil.correo?.trim()
  const correoCambio = correoNuevo && correoNuevo.toLowerCase() !== sesion.user.email?.toLowerCase()
  if (correoCambio) {
    const { error: errorCorreo } = await cliente.auth.updateUser({ email: correoNuevo })
    if (errorCorreo) throw errorCorreo
  }
  const { error } = await cliente.from('usuarios').update({
    nombre: perfil.nombre,
    apellido: perfil.apellido,
    telefono: perfil.telefono,
    fecha_nacimiento: perfil.fecha_nacimiento || null,
  }).eq('id', usuarioId)
  if (error) throw error
  return { correoCambio }
}

export async function crearOferta(subastaId, importe) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.rpc('realizar_oferta', {
    p_subasta_id: subastaId,
    p_importe: importe,
  })
  if (error) throw error
  return data
}

export async function crearPedido(lineas, datosEntrega, medioPago) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.rpc('crear_pedido', {
    p_lineas: lineas.map(({ id, cantidad }) => ({ producto_id: id, cantidad })),
    p_datos_entrega: datosEntrega,
    p_medio_pago: medioPago,
  })
  if (error) throw error
  return data
}

export async function obtenerPedidos(usuarioId) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.from('pedidos')
    .select('*, detalles_pedido(*), pagos(*)')
    .eq('usuario_id', usuarioId)
    .order('fecha_creacion', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function guardarEntregaPedido(pedidoId, datos) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('guardar_entrega_pedido', {
    p_pedido_id: pedidoId,
    p_datos: datos,
  })
  if (error) throw error
}

export async function subirComprobantePago(usuarioId, pedidoId, archivo) {
  const cliente = exigirSupabase()
  if (!archivo) throw new Error('Seleccioná un comprobante.')
  if (archivo.size > 5 * 1024 * 1024) throw new Error('El comprobante no puede superar 5 MB.')
  const permitidos = ['image/jpeg', 'image/png', 'application/pdf']
  if (!permitidos.includes(archivo.type)) throw new Error('Usá un JPG, PNG o PDF.')
  const extension = archivo.name.split('.').pop()?.toLowerCase() || 'bin'
  const ruta = `${usuarioId}/${pedidoId}/${crypto.randomUUID()}.${extension}`
  const { error: errorSubida } = await cliente.storage.from('comprobantes-pago').upload(ruta, archivo, {
    contentType: archivo.type,
    upsert: false,
  })
  if (errorSubida) throw errorSubida
  const { error } = await cliente.rpc('registrar_comprobante_pago', {
    p_pedido_id: pedidoId,
    p_comprobante_url: ruta,
  })
  if (error) throw error
}

export async function subirImagenProducto(archivo) {
  const cliente = exigirSupabase()
  if (!archivo) return ''
  if (archivo.size > 5 * 1024 * 1024) throw new Error('La imagen no puede superar 5 MB.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) throw new Error('Usá una imagen JPG, PNG o WebP.')
  const extension = archivo.name.split('.').pop()?.toLowerCase() || 'webp'
  const ruta = `catalogo/${crypto.randomUUID()}.${extension}`
  const { error } = await cliente.storage.from('producto-imagenes').upload(ruta, archivo, {
    contentType: archivo.type,
    upsert: false,
  })
  if (error) throw error
  return cliente.storage.from('producto-imagenes').getPublicUrl(ruta).data.publicUrl
}

export async function obtenerOfertasUsuario(usuarioId) {
  const cliente = exigirSupabase()
  const { data: ofertas, error } = await cliente.from('ofertas')
    .select('*')
    .eq('usuario_id', usuarioId)
    .order('fecha_oferta', { ascending: false })
  if (error) throw error
  const ids = [...new Set((ofertas ?? []).map((oferta) => oferta.subasta_id))]
  if (!ids.length) return []
  const { data: subastas, error: errorSubastas } = await cliente.from('subastas')
    .select('id, estado, oferta_actual, fecha_finalizacion, producto:productos(nombre, imagenes)')
    .in('id', ids)
  if (errorSubastas) throw errorSubastas
  const subastasPorId = new Map((subastas ?? []).map((subasta) => [subasta.id, subasta]))
  return (ofertas ?? []).map((oferta) => ({
    ...oferta,
    subasta: subastasPorId.get(oferta.subasta_id) ?? null,
  }))
}

export async function obtenerCarritoUsuario(usuarioId) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.from('carritos')
    .select('cantidad, producto:productos(*)')
    .eq('usuario_id', usuarioId)
    .order('fecha_actualizacion', { ascending: false })
  if (error) throw error
  return (data ?? []).flatMap((fila) => {
    if (!fila.producto) return []
    const stock = Math.max(0, Number(fila.producto.cantidad_stock || 0) - Number(fila.producto.cantidad_reservada || 0))
    return [{
      ...fila.producto,
      cantidad: Math.min(Number(fila.cantidad), stock),
      stock,
    }]
  }).filter((producto) => producto.cantidad > 0)
}

export async function sincronizarCarritoUsuario(usuarioId, carrito) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('sincronizar_carrito_usuario', {
    p_items: carrito.map(({ id, cantidad }) => ({
      producto_id: id,
      cantidad,
    })),
  })
  if (error) throw error
  return usuarioId
}

export async function obtenerNotificaciones(usuarioId) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.from('notificaciones')
    .select('*')
    .eq('usuario_id', usuarioId)
    .order('fecha_creacion', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function marcarNotificacionLeida(id) {
  const cliente = exigirSupabase()
  const { error } = await cliente.from('notificaciones').update({ leida: true }).eq('id', id)
  if (error) throw error
}

export async function crearProducto(producto) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.rpc('crear_producto_admin', {
    p_nombre: producto.nombre,
    p_descripcion: producto.descripcion || null,
    p_jugador: producto.jugador || null,
    p_equipo: producto.equipo || null,
    p_coleccion: producto.coleccion || null,
    p_temporada: producto.temporada || null,
    p_rareza: producto.rareza || null,
    p_estado_conservacion: producto.estado_conservacion || null,
    p_precio: Number(producto.precio),
    p_cantidad_stock: Number(producto.cantidad_stock),
    p_imagenes: producto.imagen ? [producto.imagen] : [],
    p_modo_subasta: producto.modo_subasta === true,
    p_precio_inicial: producto.modo_subasta ? Number(producto.precio_inicial) : null,
    p_incremento_minimo: producto.modo_subasta ? Number(producto.incremento_minimo) : null,
    p_precio_reserva: producto.modo_subasta && producto.precio_reserva ? Number(producto.precio_reserva) : null,
    p_fecha_inicio: producto.modo_subasta ? new Date(producto.fecha_inicio).toISOString() : null,
    p_fecha_finalizacion: producto.modo_subasta ? new Date(producto.fecha_finalizacion).toISOString() : null,
    p_genero: producto.genero,
  })
  if (error) throw error
  return data
}

export async function actualizarProducto(id, producto) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('actualizar_producto_admin_completo', {
    p_producto_id: id,
    p_nombre: producto.nombre,
    p_descripcion: producto.descripcion || null,
    p_jugador: producto.jugador || null,
    p_equipo: producto.equipo || null,
    p_coleccion: producto.coleccion || null,
    p_temporada: producto.temporada || null,
    p_rareza: producto.rareza || null,
    p_estado_conservacion: producto.estado_conservacion || null,
    p_precio: Number(producto.precio),
    p_cantidad_stock: Number(producto.cantidad_stock),
    p_imagenes: producto.imagen ? [producto.imagen] : [],
    p_modo_subasta: producto.modo_subasta === true,
    p_precio_inicial: producto.modo_subasta ? Number(producto.precio_inicial) : null,
    p_incremento_minimo: producto.modo_subasta ? Number(producto.incremento_minimo) : null,
    p_precio_reserva: producto.modo_subasta && producto.precio_reserva ? Number(producto.precio_reserva) : null,
    p_fecha_inicio: producto.modo_subasta ? new Date(producto.fecha_inicio).toISOString() : null,
    p_fecha_finalizacion: producto.modo_subasta ? new Date(producto.fecha_finalizacion).toISOString() : null,
    p_genero: producto.genero,
  })
  if (error) throw error
}

export async function actualizarGeneroProducto(id, genero) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('actualizar_genero_producto_admin', {
    p_producto_id: id,
    p_genero: genero,
  })
  if (error) throw error
}

export async function desactivarProducto(id) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('desactivar_producto_admin', { p_producto_id: id })
  if (error) throw error
}

export async function crearSubasta(datos) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.rpc('crear_subasta', {
    p_producto_id: Number(datos.producto_id),
    p_precio_inicial: Number(datos.precio_inicial),
    p_incremento_minimo: Number(datos.incremento_minimo),
    p_precio_reserva: datos.precio_reserva ? Number(datos.precio_reserva) : null,
    p_fecha_inicio: new Date(datos.fecha_inicio).toISOString(),
    p_fecha_finalizacion: new Date(datos.fecha_finalizacion).toISOString(),
  })
  if (error) throw error
  return data
}

export async function cancelarSubasta(id) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('cancelar_subasta', { p_subasta_id: id })
  if (error) throw error
}

export async function obtenerDatosAdmin() {
  const cliente = exigirSupabase()
  const [productos, generos, pedidos, usuarios, subastas, ofertas] = await Promise.all([
    cliente.from('productos').select('*, genero:generos(*)').order('fecha_creacion', { ascending: false }),
    cliente.from('generos').select('*').order('nombre'),
    cliente.from('pedidos').select('*, detalles_pedido(*), pagos(*)').order('fecha_creacion', { ascending: false }),
    cliente.from('usuarios').select('id, nombre, apellido, correo, fecha_registro').order('fecha_registro', { ascending: false }),
    cliente.from('subastas').select('*, producto:productos(nombre)').order('fecha_finalizacion', { ascending: false }),
    cliente.from('ofertas').select('*').order('fecha_oferta', { ascending: false }),
  ])
  if (productos.error) throw productos.error
  if (generos.error) throw generos.error
  if (pedidos.error) throw pedidos.error
  if (usuarios.error) throw usuarios.error
  if (subastas.error) throw subastas.error
  if (ofertas.error) throw ofertas.error
  return {
    productos: productos.data ?? [],
    generos: generos.data ?? [],
    pedidos: pedidos.data ?? [],
    usuarios: usuarios.data ?? [],
    subastas: subastas.data ?? [],
    ofertas: ofertas.data ?? [],
  }
}

export async function actualizarEstadoPedido(id, estado) {
  const cliente = exigirSupabase()
  const { error } = await cliente.rpc('administrar_pedido', {
    p_pedido_id: id,
    p_estado: estado,
  })
  if (error) throw error
}

export async function iniciarPagoPedido(pedidoId) {
  const cliente = exigirSupabase()
  const { data: sesionActual, error: errorSesion } = await cliente.auth.getSession()
  if (errorSesion) throw errorSesion
  if (!sesionActual.session) throw new Error('Tu sesión expiró. Cerrá sesión y volvé a iniciar.')

  let token = sesionActual.session.access_token
  const expiraEn = (sesionActual.session.expires_at ?? 0) * 1000
  if (expiraEn <= Date.now() + 60_000) {
    const { data: sesionRefrescada, error: errorRefresco } = await cliente.auth.refreshSession()
    if (errorRefresco) throw errorRefresco
    token = sesionRefrescada.session?.access_token ?? token
  }
  const respuesta = await fetch(`${supabaseUrlPublica}/functions/v1/crear-preferencia-mercadopago`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supabaseAnonKeyPublica,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ pedido_id: pedidoId }),
  })
  let cuerpo
  try {
    cuerpo = await respuesta.json()
  } catch {
    cuerpo = null
  }
  if (!respuesta.ok) {
    const detalle = cuerpo?.error || cuerpo?.message || `HTTP ${respuesta.status}`
    throw new Error(`Mercado Pago no pudo iniciar el checkout. ${detalle}`)
  }
  if (!cuerpo?.checkout_url) throw new Error('Mercado Pago no devolvió una URL de checkout.')
  window.location.assign(cuerpo.checkout_url)
}

export async function reconciliarPagoPedido(pedidoId) {
  const cliente = exigirSupabase()
  const { data, error } = await cliente.functions.invoke('reconciliar-pago-mercadopago', {
    body: { pedido_id: pedidoId },
  })
  if (error) throw error
  return data
}

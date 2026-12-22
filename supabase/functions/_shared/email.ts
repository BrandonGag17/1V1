import nodemailer from 'npm:nodemailer@6.9.16'

type ClienteSupabase = {
  from: (tabla: string) => any
}

export async function enviarCorreoPagoConfirmado(
  cliente: ClienteSupabase,
  pedidoId: number,
) {
  const smtpUser = Deno.env.get('SMTP_USER')
  const smtpPass = Deno.env.get('SMTP_PASS')
  const sellerEmail = Deno.env.get('SELLER_EMAIL')
  if (!smtpUser || !smtpPass || !sellerEmail) {
    throw new Error('Falta configurar SMTP_USER, SMTP_PASS y SELLER_EMAIL.')
  }

  const { data: pago, error: errorPago } = await cliente.from('pagos')
    .select('id, correo_confirmacion_enviado_at')
    .eq('pedido_id', pedidoId)
    .eq('medio_pago', 'mercado_pago')
    .maybeSingle()
  if (errorPago) throw errorPago
  if (!pago) throw new Error('No se encontró el pago de Mercado Pago.')
  if (pago.correo_confirmacion_enviado_at) return { alreadySent: true }

  const { data: pedido, error: errorPedido } = await cliente.from('pedidos')
    .select(`
      id,
      numero_pedido,
      total,
      usuario_id,
      nombre_receptor,
      telefono_receptor,
      direccion_envio,
      localidad,
      codigo_postal,
      fecha_creacion,
      detalles_pedido(nombre_producto, cantidad, precio_unitario, subtotal)
    `)
    .eq('id', pedidoId)
    .maybeSingle()
  if (errorPedido) throw errorPedido
  if (!pedido) throw new Error('No se encontró el pedido confirmado.')

  const { data: comprador, error: errorComprador } = await cliente.from('usuarios')
    .select('nombre, apellido, correo')
    .eq('id', pedido.usuario_id)
    .maybeSingle()
  if (errorComprador) throw errorComprador
  if (!comprador?.correo) throw new Error('El comprador no tiene correo registrado.')

  const claim = await cliente.from('pagos')
    .update({
      correo_confirmacion_enviado_at: new Date().toISOString(),
      correo_confirmacion_error: null,
    })
    .eq('id', pago.id)
    .is('correo_confirmacion_enviado_at', null)
    .select('id')
    .maybeSingle()
  if (claim.error) throw claim.error
  if (!claim.data) return { alreadySent: true }

  const smtpHost = Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com'
  const smtpPort = Number(Deno.env.get('SMTP_PORT') ?? '587')
  const smtpSecure = (Deno.env.get('SMTP_SECURE') ?? 'false').toLowerCase() === 'true'
  const smtpFrom = Deno.env.get('SMTP_FROM') ?? smtpUser
  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: { user: smtpUser, pass: smtpPass },
  })

  const fecha = new Date(pedido.fecha_creacion).toLocaleString('es-AR')
  const total = Number(pedido.total).toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
  })
  const detalles = pedido.detalles_pedido ?? []
  const filas = detalles.map((detalle) => `
    <tr>
      <td>${escapar(detalle.nombre_producto)}</td>
      <td>${detalle.cantidad}</td>
      <td>${Number(detalle.precio_unitario).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</td>
      <td>${Number(detalle.subtotal).toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</td>
    </tr>
  `).join('')

  const contenido = `
    <h2>Pago confirmado - Pedido ${escapar(pedido.numero_pedido)}</h2>
    <p>Fecha: ${escapar(fecha)}</p>
    <p>Total: <strong>${escapar(total)}</strong></p>
    <table border="1" cellpadding="6" cellspacing="0">
      <thead><tr><th>Producto</th><th>Cantidad</th><th>Precio</th><th>Subtotal</th></tr></thead>
      <tbody>${filas}</tbody>
    </table>
    <h3>Datos de entrega</h3>
    <p>${escapar(pedido.nombre_receptor)}<br>
    ${escapar(pedido.telefono_receptor)}<br>
    ${escapar(pedido.direccion_envio)}<br>
    ${escapar(pedido.localidad)} - CP ${escapar(pedido.codigo_postal)}</p>
  `

  try {
    await transporter.sendMail({
      from: `1de1 <${smtpFrom}>`,
      to: comprador.correo,
      subject: `Pago confirmado - Pedido ${pedido.numero_pedido}`,
      html: `<p>Hola ${escapar(comprador.nombre)} ${escapar(comprador.apellido)},</p>${contenido}`,
      text: `Pago confirmado. Pedido ${pedido.numero_pedido}. Total ${total}.`,
    })

    await transporter.sendMail({
      from: `1de1 <${smtpFrom}>`,
      to: sellerEmail,
      subject: `Nueva venta - Pedido ${pedido.numero_pedido}`,
      html: `
        <p>Se confirmó una nueva compra.</p>
        <p>Comprador: ${escapar(comprador.nombre)} ${escapar(comprador.apellido)} (${escapar(comprador.correo)})</p>
        ${contenido}
      `,
      text: `Nueva venta. Pedido ${pedido.numero_pedido}. Comprador ${comprador.correo}. Total ${total}.`,
    })
  } catch (error) {
    await cliente.from('pagos')
      .update({
        correo_confirmacion_enviado_at: null,
        correo_confirmacion_error: error instanceof Error ? error.message : String(error),
      })
      .eq('id', pago.id)
    throw error
  }

  return { alreadySent: false }
}

function escapar(valor: unknown) {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

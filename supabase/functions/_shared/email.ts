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
      tipo,
      subtotal,
      costo_envio,
      total,
      usuario_id,
      nombre_receptor,
      telefono_receptor,
      direccion_envio,
      localidad,
      codigo_postal,
      fecha_creacion,
      detalles_pedido(nombre_producto, cantidad, precio_unitario, subtotal),
      pagos(medio_pago, estado, importe)
    `)
    .eq('id', pedidoId)
    .maybeSingle()
  if (errorPedido) throw errorPedido
  if (!pedido) throw new Error('No se encontró el pedido confirmado.')

  const { data: comprador, error: errorComprador } = await cliente.from('usuarios')
    .select('nombre, apellido, correo, telefono')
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
  const subtotal = formatearPesos(pedido.subtotal ?? pedido.total)
  const costoEnvio = formatearPesos(pedido.costo_envio ?? 0)
  const total = formatearPesos(pedido.total)
  const detalles = pedido.detalles_pedido ?? []
  const medioPago = pedido.pagos?.find((item: { medio_pago?: string }) =>
    item.medio_pago === 'mercado_pago'
  )?.medio_pago ?? 'Mercado Pago'
  const medioPagoEtiqueta = medioPago === 'mercado_pago' ? 'Mercado Pago' : medioPago
  const tipoCompra = pedido.tipo === 'subasta' ? 'Subasta ganada' : 'Compra directa'
  const siteUrl = Deno.env.get('SITE_URL') ?? 'https://1de1.vercel.app'
  const logoUrl = new URL('/logo.png', siteUrl).toString()
  const contenidoComprador = plantillaCompra({
    logoUrl,
    titulo: 'Pago confirmado',
    subtitulo: tipoCompra,
    saludo: `Hola ${[comprador.nombre, comprador.apellido].filter(Boolean).join(' ')},`,
    mensaje: 'Tu pago fue confirmado correctamente.',
    pedidoNumero: pedido.numero_pedido,
    fecha,
    comprador,
    pedido,
    detalles,
    subtotal,
    costoEnvio,
    total,
    medioPago: medioPagoEtiqueta,
  })
  const contenidoVendedor = plantillaCompra({
    logoUrl,
    titulo: 'Nueva venta',
    subtitulo: tipoCompra,
    saludo: 'Hola,',
    mensaje: 'Se confirmó una nueva compra en 1de1.',
    pedidoNumero: pedido.numero_pedido,
    fecha,
    comprador,
    pedido,
    detalles,
    subtotal,
    costoEnvio,
    total,
    medioPago: medioPagoEtiqueta,
  })

  try {
    await transporter.sendMail({
      from: `1de1 <${smtpFrom}>`,
      to: comprador.correo,
      subject: `Pago confirmado - Pedido ${pedido.numero_pedido}`,
      html: contenidoComprador,
      text: `Pago confirmado. Pedido ${pedido.numero_pedido}. Total ${total}.`,
    })

    await transporter.sendMail({
      from: `1de1 <${smtpFrom}>`,
      to: sellerEmail,
      subject: `Nueva venta - Pedido ${pedido.numero_pedido}`,
      html: contenidoVendedor,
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

export async function enviarCorreosSubastaFinalizada(
  cliente: ClienteSupabase,
  subastaId: number,
) {
  const smtpUser = Deno.env.get('SMTP_USER')
  const smtpPass = Deno.env.get('SMTP_PASS')
  const sellerEmail = Deno.env.get('SELLER_EMAIL')
  const siteUrl = Deno.env.get('SITE_URL')
  if (!smtpUser || !smtpPass || !sellerEmail || !siteUrl) {
    throw new Error('Falta configurar SMTP_USER, SMTP_PASS, SELLER_EMAIL y SITE_URL.')
  }

  const { data: ganador, error: errorGanador } = await cliente.from('ganadores_subasta')
    .select(`
      subasta_id,
      usuario_id,
      pedido_id,
      importe_final,
      correo_ganador_enviado_at,
      correo_vendedor_enviado_at
    `)
    .eq('subasta_id', subastaId)
    .maybeSingle()
  if (errorGanador) throw errorGanador
  if (!ganador?.pedido_id) throw new Error('La subasta no tiene un ganador con pedido.')

  const { data: subasta, error: errorSubasta } = await cliente.from('subastas')
    .select('id, fecha_finalizacion, producto:productos(nombre)')
    .eq('id', subastaId)
    .maybeSingle()
  if (errorSubasta) throw errorSubasta
  if (!subasta) throw new Error('No se encontró la subasta finalizada.')

  const { data: comprador, error: errorComprador } = await cliente.from('usuarios')
    .select('nombre, apellido, correo, telefono')
    .eq('id', ganador.usuario_id)
    .maybeSingle()
  if (errorComprador) throw errorComprador
  if (!comprador?.correo) throw new Error('El ganador no tiene correo registrado.')

  const { data: pedido, error: errorPedido } = await cliente.from('pedidos')
    .select(`
      id,
      numero_pedido,
      total,
      nombre_receptor,
      telefono_receptor,
      direccion_envio,
      localidad,
      codigo_postal,
      fecha_creacion
    `)
    .eq('id', ganador.pedido_id)
    .maybeSingle()
  if (errorPedido) throw errorPedido
  if (!pedido) throw new Error('No se encontró el pedido del ganador.')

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

  const producto = subasta.producto?.nombre ?? 'Carta de la subasta'
  const fecha = new Date(subasta.fecha_finalizacion).toLocaleString('es-AR')
  const importe = Number(ganador.importe_final).toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
  })
  const enlacePedidos = new URL('/?cuenta=pedidos', siteUrl).toString()
  const datosGanador = `
    <p><strong>Ganador:</strong> ${escapar(comprador.nombre)} ${escapar(comprador.apellido)}</p>
    <p><strong>Email:</strong> ${escapar(comprador.correo)}</p>
    <p><strong>Teléfono:</strong> ${escapar(comprador.telefono || pedido.telefono_receptor)}</p>
    <p><strong>Producto:</strong> ${escapar(producto)}</p>
    <p><strong>Oferta ganadora:</strong> ${escapar(importe)}</p>
    <p><strong>Pedido:</strong> ${escapar(pedido.numero_pedido)}</p>
    <p><strong>Finalizó:</strong> ${escapar(fecha)}</p>
  `

  if (!ganador.correo_ganador_enviado_at) {
    const claim = await cliente.from('ganadores_subasta')
      .update({
        correo_ganador_enviado_at: new Date().toISOString(),
        correo_ganador_error: null,
      })
      .eq('subasta_id', subastaId)
      .is('correo_ganador_enviado_at', null)
      .select('subasta_id')
      .maybeSingle()
    if (claim.error) throw claim.error
    if (claim.data) {
      try {
        await transporter.sendMail({
          from: `1de1 <${smtpFrom}>`,
          to: comprador.correo,
          subject: `Ganaste la subasta - ${producto}`,
          html: `
            <p>Hola ${escapar(comprador.nombre)}, ganaste la subasta de <strong>${escapar(producto)}</strong>.</p>
            ${datosGanador}
            <p>Tu pedido ya fue creado. Continuá el pago desde <a href="${enlacePedidos}">Mis pedidos</a>.</p>
          `,
          text: `Ganaste la subasta de ${producto}. Oferta: ${importe}. Continuá el pago desde ${enlacePedidos}`,
        })
      } catch (error) {
        await cliente.from('ganadores_subasta')
          .update({
            correo_ganador_enviado_at: null,
            correo_ganador_error: error instanceof Error ? error.message : String(error),
          })
          .eq('subasta_id', subastaId)
        throw error
      }
    }
  }

  if (!ganador.correo_vendedor_enviado_at) {
    const claim = await cliente.from('ganadores_subasta')
      .update({
        correo_vendedor_enviado_at: new Date().toISOString(),
        correo_vendedor_error: null,
      })
      .eq('subasta_id', subastaId)
      .is('correo_vendedor_enviado_at', null)
      .select('subasta_id')
      .maybeSingle()
    if (claim.error) throw claim.error
    if (claim.data) {
      try {
        await transporter.sendMail({
          from: `1de1 <${smtpFrom}>`,
          to: sellerEmail,
          subject: `Subasta finalizada - Ganador ${comprador.nombre} ${comprador.apellido}`,
          html: `
            <p>La subasta finalizó y tiene ganador.</p>
            ${datosGanador}
            <p><strong>Datos de entrega registrados:</strong><br>
            ${escapar(pedido.nombre_receptor)}<br>
            ${escapar(pedido.telefono_receptor)}<br>
            ${escapar(pedido.direccion_envio || 'A completar')}<br>
            ${escapar(pedido.localidad || 'A completar')} - CP ${escapar(pedido.codigo_postal || 'A completar')}</p>
          `,
          text: `Subasta finalizada. Ganador ${comprador.nombre} ${comprador.apellido}. Email ${comprador.correo}. Teléfono ${comprador.telefono || pedido.telefono_receptor}. Oferta ${importe}.`,
        })
      } catch (error) {
        await cliente.from('ganadores_subasta')
          .update({
            correo_vendedor_enviado_at: null,
            correo_vendedor_error: error instanceof Error ? error.message : String(error),
          })
          .eq('subasta_id', subastaId)
        throw error
      }
    }
  }

  return { sent: true }
}

function escapar(valor: unknown) {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function formatearPesos(valor: unknown) {
  return Number(valor || 0).toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
  })
}

type DatosPlantillaCompra = {
  logoUrl: string
  titulo: string
  subtitulo: string
  saludo: string
  mensaje: string
  pedidoNumero: string
  fecha: string
  comprador: {
    nombre?: string
    apellido?: string
    correo?: string
    telefono?: string
  }
  pedido: {
    nombre_receptor?: string
    telefono_receptor?: string
    direccion_envio?: string
    localidad?: string
    codigo_postal?: string
  }
  detalles: Array<{
    nombre_producto?: string
    cantidad?: number
    precio_unitario?: number
    subtotal?: number
  }>
  subtotal: string
  costoEnvio: string
  total: string
  medioPago: string
}

function plantillaCompra(datos: DatosPlantillaCompra) {
  const filas = datos.detalles.map((detalle) => `
    <tr>
      <td>${escapar(detalle.nombre_producto)}</td>
      <td align="center">${escapar(detalle.cantidad)}</td>
      <td align="right">${formatearPesos(detalle.precio_unitario)}</td>
      <td align="right">${formatearPesos(detalle.subtotal)}</td>
    </tr>
  `).join('')

  const nombreComprador = `${datos.comprador.nombre ?? ''} ${datos.comprador.apellido ?? ''}`.trim()
  const direccion = [
    datos.pedido.direccion_envio,
    datos.pedido.localidad,
    datos.pedido.codigo_postal ? `CP ${datos.pedido.codigo_postal}` : '',
  ].filter(Boolean).map((valor) => escapar(valor)).join('<br>')

  return `
<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#090909;color:#f5f2eb;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;margin:0 auto;background:#111;background:#111111;border:1px solid #2a2a2a;">
      <tr>
        <td align="center" style="padding:28px 24px 18px;border-bottom:1px solid #333;">
          <img src="${escapar(datos.logoUrl)}" alt="1de1" width="150" style="display:block;width:150px;height:auto;">
        </td>
      </tr>
      <tr>
        <td style="padding:28px 28px 12px;">
          <p style="margin:0 0 8px;color:#c5a25d;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;">${escapar(datos.subtitulo)}</p>
          <h1 style="margin:0;color:#fff;font-size:30px;line-height:1.2;">${escapar(datos.titulo)}</h1>
          <p style="margin:14px 0 0;color:#d0cec8;font-size:15px;line-height:1.6;">${escapar(datos.saludo)} ${escapar(datos.mensaje)}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:12px 28px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="10" border="0" style="background:#181818;border:1px solid #333;">
            <tr><td style="color:#aaa;font-size:13px;">Pedido</td><td align="right" style="color:#fff;font-weight:bold;">${escapar(datos.pedidoNumero)}</td></tr>
            <tr><td style="color:#aaa;font-size:13px;">Fecha</td><td align="right" style="color:#fff;">${escapar(datos.fecha)}</td></tr>
            <tr><td style="color:#aaa;font-size:13px;">Estado</td><td align="right" style="color:#c5a25d;font-weight:bold;">Pago aprobado</td></tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:12px 28px;">
          <h2 style="margin:0 0 10px;color:#fff;font-size:18px;">Detalle de la compra</h2>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="10" border="0" style="border-collapse:collapse;border:1px solid #333;">
            <tr style="background:#c5a25d;color:#090909;">
              <th align="left">Producto</th><th align="center">Cant.</th><th align="right">Precio</th><th align="right">Subtotal</th>
            </tr>
            ${filas}
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:8px 28px 18px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="8" border="0" style="border-top:1px solid #333;">
            <tr><td style="color:#bbb;">Subtotal productos</td><td align="right" style="color:#fff;">${escapar(datos.subtotal)}</td></tr>
            <tr><td style="color:#bbb;">Envío</td><td align="right" style="color:#fff;">${escapar(datos.costoEnvio)}</td></tr>
            <tr><td style="color:#bbb;">Recargo medio de pago</td><td align="right" style="color:#fff;">$0,00</td></tr>
            <tr><td style="color:#fff;font-size:18px;font-weight:bold;">Total</td><td align="right" style="color:#c5a25d;font-size:20px;font-weight:bold;">${escapar(datos.total)}</td></tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:12px 28px 28px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td width="50%" valign="top" style="padding-right:12px;">
                <h3 style="margin:0 0 8px;color:#fff;font-size:16px;">Datos de entrega</h3>
                <p style="margin:0;color:#cfcfcf;font-size:14px;line-height:1.7;">
                  ${escapar(datos.pedido.nombre_receptor)}<br>
                  ${direccion}<br>
                  Tel.: ${escapar(datos.pedido.telefono_receptor)}
                </p>
              </td>
              <td width="50%" valign="top" style="padding-left:12px;">
                <h3 style="margin:0 0 8px;color:#fff;font-size:16px;">Datos del comprador</h3>
                <p style="margin:0;color:#cfcfcf;font-size:14px;line-height:1.7;">
                  ${escapar(nombreComprador)}<br>
                  ${escapar(datos.comprador.correo)}<br>
                  Tel.: ${escapar(datos.comprador.telefono || datos.pedido.telefono_receptor)}
                </p>
                <p style="margin:12px 0 0;color:#cfcfcf;font-size:14px;"><strong style="color:#fff;">Pago:</strong> ${escapar(datos.medioPago)}</p>
                <p style="margin:6px 0 0;color:#cfcfcf;font-size:14px;"><strong style="color:#fff;">Entrega:</strong> A coordinar</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:18px 28px;background:#080808;border-top:1px solid #333;color:#777;font-size:12px;">
          1de1 · El coleccionismo, a otro nivel.
        </td>
      </tr>
    </table>
  </body>
</html>
  `
}

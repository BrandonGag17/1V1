import { Vacio } from '../components/Common'
import { moneda } from '../utils/tienda'
import './Cuenta.css'

function EntregaPendiente({ pedido, cargando, onGuardar }) {
  return <form className="formulario-entrega" onSubmit={(event) => { event.preventDefault(); onGuardar(pedido.id, event.currentTarget) }}>
    <h3>Completá la entrega antes de pagar</h3>
    <input name="nombre_receptor" placeholder="Nombre del destinatario" defaultValue={pedido.nombre_receptor || ''} required />
    <input name="telefono_receptor" placeholder="Teléfono" defaultValue={pedido.telefono_receptor || ''} required />
    <input name="direccion_envio" placeholder="Dirección" required />
    <div className="campos-dobles"><input name="localidad" placeholder="Ciudad" required /><input name="codigo_postal" placeholder="Código postal" required /></div>
    <input name="metodo_envio" placeholder="Método de entrega (opcional)" />
    <button className="boton-secundario boton-chico" disabled={cargando}>Guardar entrega</button>
  </form>
}

function Pedido({ pedido, cargando, onPagar, onGuardarEntrega, onComprobante }) {
  const mercadoPago = pedido.pagos?.some((pago) => pago.medio_pago === 'mercado_pago' && pago.estado === 'pendiente')
  const transferencia = pedido.pagos?.find((pago) => pago.medio_pago === 'transferencia' && pago.estado === 'pendiente')
  const entregaLista = Boolean(pedido.direccion_envio && pedido.localidad && pedido.codigo_postal)
  return <article className="fila-cuenta pedido-expandido"><div><strong>{pedido.numero_pedido}</strong><span>{new Date(pedido.fecha_creacion).toLocaleDateString('es-AR')} · {pedido.detalles_pedido?.map((detalle) => detalle.nombre_producto).join(', ')}</span></div><span className="estado-pedido">{pedido.estado}</span><strong>{moneda.format(Number(pedido.total))}</strong>
    {pedido.estado === 'pendiente_pago' && !entregaLista && <EntregaPendiente pedido={pedido} cargando={cargando} onGuardar={onGuardarEntrega} />}
    {pedido.estado === 'pendiente_pago' && entregaLista && mercadoPago && <button data-mp-checkout-cta="checkout-pro" data-mp-preference-route="/functions/v1/crear-preferencia-mercadopago" data-mp-checkout-flow="fetch createPreference init_point location.assign" className="boton-secundario boton-chico" onClick={() => onPagar(pedido.id)}>Pagar con Mercado Pago</button>}
    {pedido.estado === 'pendiente_pago' && transferencia && <div className="instrucciones-transferencia"><span>Referencia para tu transferencia: <strong>{pedido.referencia_pago || pedido.numero_pedido}</strong>. Enviá el comprobante para verificar el pago.</span><label className="boton-secundario boton-chico">Adjuntar comprobante<input type="file" hidden accept="image/jpeg,image/png,application/pdf" disabled={cargando} onChange={(event) => { const archivo = event.target.files?.[0]; if (archivo) onComprobante(pedido.id, archivo) }} /></label>{transferencia.comprobante_subido_at && <small>Comprobante recibido. Pendiente de verificación.</small>}</div>}
    {pedido.estado === 'confirmado' && pedido.pagos?.some((pago) => pago.medio_pago === 'mercado_pago' && pago.estado === 'aprobado') && <button className="boton-secundario boton-chico" onClick={() => onPagar(pedido.id)}>Reenviar confirmación</button>}
  </article>
}

export default function Cuenta({ usuario, perfil, esAdmin, datos, pestana, setPestana, onPerfil, onGuardar, onAuth, onSalir, onPagar, onGuardarEntrega, onComprobante, cargando, onLeer, onAdmin }) {
  if (!usuario) return <section className="pagina-vacia"><span className="sobrelinea">TU COLECCIÓN, TU HISTORIA</span><h1>Mi cuenta</h1><p>Iniciá sesión para ver tus pedidos, ofertas y notificaciones.</p><button className="boton-principal" onClick={() => onAuth('iniciar')}>Iniciar sesión</button><button className="boton-texto" onClick={() => onAuth('registro')}>Crear una cuenta →</button></section>
  const pestanas = [['datos', 'Mis datos'], ['pedidos', 'Pedidos'], ['ofertas', 'Mis ofertas'], ['notificaciones', `Notificaciones${datos.notificaciones.some((item) => !item.leida) ? ' ·' : ''}`]]
  return <section className="pagina-listado cuenta-pagina">
    <div className="titulo-pagina"><span className="sobrelinea">ESPACIO PERSONAL</span><h1>Hola{perfil?.nombre ? `, ${perfil.nombre}` : ''}.</h1><p>Gestioná tus datos y seguí tu actividad en 1de1.</p></div>
    <div className="cuenta-acciones">{esAdmin && <button className="boton-secundario" onClick={onAdmin}>Panel de administración</button>}<button className="boton-texto" onClick={onSalir}>Cerrar sesión</button></div>
    <div className="pestanas">{pestanas.map(([id, nombre]) => <button key={id} className={pestana === id ? 'pestana-activa' : ''} onClick={() => setPestana(id)}>{nombre}</button>)}</div>
    {pestana === 'datos' && <form className="formulario-cuenta" onSubmit={onGuardar}><label>Nombre<input required value={perfil?.nombre || ''} onChange={(e) => onPerfil('nombre', e.target.value)} /></label><label>Apellido<input required value={perfil?.apellido || ''} onChange={(e) => onPerfil('apellido', e.target.value)} /></label><label>Correo electrónico<input type="email" required value={perfil?.correo || usuario.email || ''} onChange={(e) => onPerfil('correo', e.target.value)} /></label><label>Teléfono<input required value={perfil?.telefono || ''} onChange={(e) => onPerfil('telefono', e.target.value)} /></label><label>Fecha de nacimiento<input type="date" required value={perfil?.fecha_nacimiento || ''} onChange={(e) => onPerfil('fecha_nacimiento', e.target.value)} /></label><button className="boton-principal">Guardar mis datos</button></form>}
    {pestana === 'pedidos' && <div className="lista-cuenta">{datos.pedidos.length ? datos.pedidos.map((pedido) => <Pedido key={pedido.id} pedido={pedido} cargando={cargando} onPagar={onPagar} onGuardarEntrega={onGuardarEntrega} onComprobante={onComprobante} />) : <Vacio titulo="Todavía no tenés pedidos" texto="Tus compras aparecerán acá." />}</div>}
    {pestana === 'ofertas' && <div className="lista-cuenta">{datos.ofertas.length ? datos.ofertas.map((oferta) => <article className="fila-cuenta" key={oferta.id}><div><strong>{oferta.subasta?.producto?.nombre || 'Subasta'}</strong><span>{new Date(oferta.fecha_oferta).toLocaleString('es-AR')} · {oferta.subasta?.estado || 'Sin datos'}</span></div><strong>{moneda.format(Number(oferta.importe_ofertado))}</strong></article>) : <Vacio titulo="Todavía no ofertaste" texto="Tus ofertas aparecerán acá." />}</div>}
    {pestana === 'notificaciones' && <div className="lista-cuenta">{datos.notificaciones.length ? datos.notificaciones.map((item) => <article className="fila-cuenta" key={item.id}><div><strong>{item.titulo}</strong><span>{item.mensaje}</span></div>{!item.leida && <button className="boton-secundario boton-chico" onClick={() => onLeer(item.id)}>Marcar leída</button>}</article>) : <Vacio titulo="No hay notificaciones" texto="Te avisaremos sobre tus pedidos y subastas." />}</div>}
  </section>
}

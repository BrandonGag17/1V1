import { ImagenCarta } from '../components/Common'
import { moneda } from '../utils/tienda'
import './Carrito.css'

export default function Carrito({ carrito, subtotal, cargando, onExplorar, onCantidad, onEliminar, onComprar, usuario, onAuth }) {
  if (!carrito.length) return <section className="pagina-vacia"><span className="icono-vacio">＋</span><h1>Tu carrito está vacío</h1><p>Cuando encuentres esa carta especial, la vas a ver acá.</p><button className="boton-principal" onClick={onExplorar}>Seguir explorando</button></section>
  return (
    <section className="pagina-listado">
      <div className="titulo-pagina"><span className="sobrelinea">YA CASI ES TUYA</span><h1>Tu carrito</h1><p>Revisá tu pedido antes de continuar.</p></div>
      <div className="carrito-layout"><div className="lineas-carrito">{carrito.map((item) => <article className="linea-carrito" key={item.id}><ImagenCarta producto={item} /><div className="linea-info"><strong>{item.nombre}</strong><span>{moneda.format(item.precio)} c/u</span><div className="control-cantidad"><button onClick={() => onCantidad(item.id, item.cantidad - 1)} aria-label="Quitar una unidad">−</button><span>{item.cantidad}</span><button onClick={() => onCantidad(item.id, item.cantidad + 1)} aria-label="Agregar una unidad">＋</button></div></div><strong>{moneda.format(item.precio * item.cantidad)}</strong><button className="boton-eliminar" onClick={() => onEliminar(item.id)}>Quitar</button></article>)}</div>
        <aside className="resumen-compra"><h2>Resumen</h2><div><span>Subtotal</span><span>{moneda.format(subtotal)}</span></div><div><span>Envío</span><span>A coordinar</span></div><div className="total-resumen"><strong>Total estimado</strong><strong>{moneda.format(subtotal)}</strong></div>
          {usuario
            ? <form onSubmit={(event) => { event.preventDefault(); onComprar(event.currentTarget) }} className="formulario-entrega">
              <h3>Datos de entrega</h3><input name="nombre_receptor" placeholder="Nombre del destinatario" required /><input name="telefono_receptor" placeholder="Teléfono" required /><input name="direccion_envio" placeholder="Dirección" required /><div className="campos-dobles"><input name="localidad" placeholder="Ciudad" required /><input name="codigo_postal" placeholder="Código postal" required /></div>
              <label>Medio de pago<select name="medio_pago"><option value="transferencia">Transferencia bancaria (pendiente de verificación)</option><option value="mercado_pago">Mercado Pago (requiere configuración)</option><option value="efectivo">Efectivo (a coordinar)</option></select></label>
              <button className="boton-principal" disabled={cargando}>{cargando ? 'Procesando...' : 'Confirmar pedido'}</button><small>El precio y el stock se validan en la base de datos.</small>
            </form>
            : <button className="boton-principal" onClick={onAuth}>Iniciá sesión para comprar</button>}
        </aside>
      </div>
    </section>
  )
}

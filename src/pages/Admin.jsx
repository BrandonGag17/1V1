import { useEffect, useState } from 'react'
import { ImagenCarta, Vacio } from '../components/Common'
import { moneda, stockDisponible } from '../utils/tienda'
import './Admin.css'

const DRAFT_KEY = '1v1-admin-product-draft'

function fechaLocal(fecha) {
  const copia = new Date(fecha)
  copia.setMinutes(copia.getMinutes() - copia.getTimezoneOffset())
  return copia.toISOString().slice(0, 16)
}

function borradorInicial() {
  const ahora = new Date()
  return {
    productoEditarId: null,
    modo: 'venta',
    nombre: '',
    descripcion: '',
    jugador: '',
    equipo: '',
    coleccion: '',
    temporada: '',
    rareza: '',
    estado_conservacion: '',
    genero: '',
    imagen: '',
    precio: '',
    cantidad_stock: '1',
    precio_inicial: '',
    incremento_minimo: '1000',
    precio_reserva: '',
    fecha_inicio: fechaLocal(new Date(ahora.getTime() + 30 * 60000)),
    fecha_finalizacion: fechaLocal(new Date(ahora.getTime() + 7 * 86400000)),
  }
}

function leerBorrador() {
  try {
    const guardado = sessionStorage.getItem(DRAFT_KEY)
    return guardado ? { ...borradorInicial(), ...JSON.parse(guardado) } : borradorInicial()
  } catch {
    return borradorInicial()
  }
}

export default function Admin({ datos, pestana, setPestana, productos, onCrearProducto, onActualizarProducto, onGeneroProducto, onDesactivarProducto, onCrearSubasta, onCancelarSubasta, onEstadoPedido, cargando }) {
  const [borrador, setBorrador] = useState(leerBorrador)
  const opcionesEstado = ['confirmado', 'preparando', 'enviado', 'entregado', 'cancelado']
  const productoEditar = datos.productos.find((producto) => producto.id === borrador.productoEditarId)
  const esEdicion = Boolean(productoEditar)

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(borrador))
  }, [borrador])

  function actualizarCampo(campo, valor) {
    setBorrador((actual) => ({ ...actual, [campo]: valor }))
  }

  function editarProducto(producto) {
    setBorrador({
      ...borradorInicial(),
      productoEditarId: producto.id,
      modo: producto.subastada ? 'subasta' : 'venta',
      nombre: producto.nombre || '',
      descripcion: producto.descripcion || '',
      jugador: producto.jugador || '',
      equipo: producto.equipo || '',
      coleccion: producto.coleccion || '',
      temporada: producto.temporada || '',
      rareza: producto.rareza || '',
      estado_conservacion: producto.estado_conservacion || '',
      genero: producto.genero?.nombre || '',
      imagen: producto.imagenes?.[0] || '',
      precio: String(producto.precio || ''),
      cantidad_stock: String(producto.cantidad_stock || 1),
      precio_inicial: String(producto.precio || ''),
    })
  }

  function nuevaCarta() {
    setBorrador(borradorInicial())
    sessionStorage.removeItem(DRAFT_KEY)
  }

  async function guardarProducto(event) {
    event.preventDefault()
    const valores = {
      ...borrador,
      modo_subasta: borrador.modo === 'subasta',
      precio: Number(borrador.precio),
      cantidad_stock: Number(borrador.cantidad_stock),
      precio_inicial: borrador.modo === 'subasta' ? Number(borrador.precio_inicial) : null,
      incremento_minimo: borrador.modo === 'subasta' ? Number(borrador.incremento_minimo) : null,
      precio_reserva: borrador.modo === 'subasta' && borrador.precio_reserva ? Number(borrador.precio_reserva) : null,
    }
    const guardado = esEdicion
      ? await onActualizarProducto(borrador.productoEditarId, valores)
      : await onCrearProducto(valores)
    if (guardado) {
      setBorrador(borradorInicial())
      sessionStorage.removeItem(DRAFT_KEY)
    }
  }

  return (
    <section className="pagina-listado admin-pagina">
      <div className="titulo-pagina"><span className="sobrelinea">GESTIÓN 1de1</span><h1>Administración</h1><p>Los permisos se validan con el perfil autorizado en Supabase.</p></div>
      <div className="pestanas">{[['productos', 'Productos'], ['subastas', 'Publicar subasta'], ['pedidos', 'Pedidos'], ['usuarios', 'Usuarios']].map(([id, nombre]) => <button key={id} className={pestana === id ? 'pestana-activa' : ''} onClick={() => setPestana(id)}>{nombre}</button>)}</div>
      {pestana === 'productos' && <div className="admin-grid">
        <form className="formulario-admin" onSubmit={guardarProducto}>
          <div className="cabecera-formulario-admin">
            <h2>{esEdicion ? 'Editar carta' : 'Publicar carta'}</h2>
            {esEdicion && <button className="boton-secundario boton-chico" type="button" onClick={nuevaCarta}>Nueva carta</button>}
          </div>
          <label>Modo de publicación<select value={borrador.modo} onChange={(event) => actualizarCampo('modo', event.target.value)}><option value="venta">Venta directa</option><option value="subasta">Subasta</option></select></label>
          <label>Nombre<input value={borrador.nombre} onChange={(event) => actualizarCampo('nombre', event.target.value)} required /></label>
          <label>Descripción<textarea rows="3" value={borrador.descripcion} onChange={(event) => actualizarCampo('descripcion', event.target.value)} /></label>
          <div className="campos-dobles"><label>Jugador<input value={borrador.jugador} onChange={(event) => actualizarCampo('jugador', event.target.value)} /></label><label>Equipo<input value={borrador.equipo} onChange={(event) => actualizarCampo('equipo', event.target.value)} /></label></div>
          <div className="campos-dobles"><label>Colección<input value={borrador.coleccion} onChange={(event) => actualizarCampo('coleccion', event.target.value)} /></label><label>Temporada<input value={borrador.temporada} onChange={(event) => actualizarCampo('temporada', event.target.value)} /></label></div>
          <div className="campos-dobles"><label>Rareza<input value={borrador.rareza} onChange={(event) => actualizarCampo('rareza', event.target.value)} /></label><label>Conservación<input value={borrador.estado_conservacion} onChange={(event) => actualizarCampo('estado_conservacion', event.target.value)} /></label></div>
          <label>Género<input list="generos-cartas" value={borrador.genero} onChange={(event) => actualizarCampo('genero', event.target.value)} placeholder="Ej.: Basketball, Fútbol, Marvel" required /><datalist id="generos-cartas">{datos.generos.map((genero) => <option key={genero.id} value={genero.nombre} />)}</datalist></label>
          <label>URL de imagen<input type="url" value={borrador.imagen} onChange={(event) => actualizarCampo('imagen', event.target.value)} /></label>
          <div className="campos-dobles"><label>Precio ARS<input type="number" min="1" step="1" value={borrador.precio} onChange={(event) => actualizarCampo('precio', event.target.value)} required /></label><label>Stock<input type="number" min="1" step="1" value={borrador.cantidad_stock} onChange={(event) => actualizarCampo('cantidad_stock', event.target.value)} required /></label></div>
          {borrador.modo === 'subasta' && <>
            <div className="campos-dobles"><label>Precio inicial mínimo<input type="number" min="1" step="1" value={borrador.precio_inicial} onChange={(event) => actualizarCampo('precio_inicial', event.target.value)} required /></label><label>Incremento mínimo<input type="number" min="1" step="1" value={borrador.incremento_minimo} onChange={(event) => actualizarCampo('incremento_minimo', event.target.value)} required /></label></div>
            <label>Precio de reserva (opcional)<input type="number" min="1" step="1" value={borrador.precio_reserva} onChange={(event) => actualizarCampo('precio_reserva', event.target.value)} /></label>
            <div className="campos-dobles"><label>Inicio<input type="datetime-local" value={borrador.fecha_inicio} onChange={(event) => actualizarCampo('fecha_inicio', event.target.value)} required /></label><label>Finalización<input type="datetime-local" value={borrador.fecha_finalizacion} onChange={(event) => actualizarCampo('fecha_finalizacion', event.target.value)} required /></label></div>
          </>}
          <button className="boton-principal" disabled={cargando}>{esEdicion ? 'Guardar cambios' : borrador.modo === 'subasta' ? 'Crear producto en subasta' : 'Crear producto'}</button>
          {esEdicion && <button className="boton-texto" type="button" onClick={nuevaCarta}>Cancelar edición</button>}
        </form>
        <div className="admin-listado"><h2>Cartas registradas ({datos.productos.length})</h2>{datos.productos.map((p) => <div className="fila-admin fila-producto-admin" key={p.id}><ImagenCarta producto={p} /><div><strong>{p.nombre}</strong><span>{p.en_venta ? 'Venta directa' : p.subastada ? 'En subasta' : p.disponible ? 'No disponible' : 'Desactivada'} · {stockDisponible(p)} disponibles</span><label className="genero-admin">Género<input key={`${p.id}-${p.genero?.nombre || ''}`} list="generos-cartas" defaultValue={p.genero?.nombre || ''} onBlur={(event) => { const genero = event.target.value.trim(); if (genero && genero !== p.genero?.nombre) onGeneroProducto(p.id, genero) }} required /></label></div><strong>{moneda.format(Number(p.precio))}</strong><button className="boton-secundario boton-chico" disabled={p.subastada} title={p.subastada ? 'Cancelá la subasta antes de editar la carta.' : 'Editar carta'} onClick={() => editarProducto(p)}>Editar</button>{p.disponible && <button className="boton-texto boton-desactivar" onClick={() => { if (window.confirm(`¿Desactivar "${p.nombre}"?`)) onDesactivarProducto(p.id) }}>Desactivar</button>}</div>)}</div>
      </div>}
      {pestana === 'subastas' && <div className="admin-grid">
        <form className="formulario-admin formulario-subasta" onSubmit={onCrearSubasta}>
          <h2>Programar una subasta</h2>
          <label>Carta disponible<select name="producto_id" required defaultValue=""><option value="" disabled>Elegí una carta</option>{productos.filter((p) => p.en_venta && !p.subastada && p.disponible).map((p) => <option key={p.id} value={p.id}>{p.nombre} · {moneda.format(Number(p.precio))}</option>)}</select></label>
          <div className="campos-dobles"><label>Precio inicial (ARS)<input name="precio_inicial" type="number" min="1" step="1" required /></label><label>Incremento mínimo<input name="incremento_minimo" type="number" min="1" step="1" defaultValue="1000" required /></label></div>
          <label>Precio de reserva (opcional)<input name="precio_reserva" type="number" min="1" step="1" /></label>
          <div className="campos-dobles"><label>Inicio<input name="fecha_inicio" type="datetime-local" required /></label><label>Finalización<input name="fecha_finalizacion" type="datetime-local" required /></label></div>
          <button className="boton-principal" disabled={cargando || !productos.some((p) => p.en_venta && !p.subastada && p.disponible)}>Programar subasta</button>
        </form>
        <div className="admin-listado">
          <h2>Subastas ({datos.subastas.length})</h2>
          {datos.subastas.length ? datos.subastas.map((subasta) => {
            const ofertas = datos.ofertas.filter((oferta) => oferta.subasta_id === subasta.id)
            return <article className="fila-admin fila-subasta-admin" key={subasta.id}>
              <div><strong>{subasta.producto?.nombre || `Carta #${subasta.producto_id}`}</strong><span>{subasta.estado.replace('_', ' ')} · {ofertas.length} ofertas · cierra {new Date(subasta.fecha_finalizacion).toLocaleString('es-AR')}</span></div>
              <strong>{moneda.format(Number(subasta.oferta_actual))}</strong>
              {['activa', 'programada'].includes(subasta.estado) && <button className="boton-secundario boton-chico" onClick={() => { if (window.confirm('¿Cancelar esta subasta? Las ofertas se anularán y se avisará a los participantes.')) onCancelarSubasta(subasta.id) }}>Cancelar</button>}
              <details className="ofertas-admin"><summary>Ver ofertas</summary>{ofertas.length ? ofertas.map((oferta) => <div key={oferta.id}><span>{new Date(oferta.fecha_oferta).toLocaleString('es-AR')} · usuario {oferta.usuario_id}</span><strong>{moneda.format(Number(oferta.importe_ofertado))} ({oferta.estado})</strong></div>) : <span>Sin ofertas registradas.</span>}</details>
            </article>
          }) : <Vacio titulo="Todavía no hay subastas" texto="Las subastas que publiques van a aparecer acá." />}
        </div>
      </div>}
      {pestana === 'pedidos' && <div className="admin-listado"><h2>Pedidos ({datos.pedidos.length})</h2>{datos.pedidos.length ? datos.pedidos.map((p) => <article className="fila-admin fila-pedido" key={p.id}><div><strong>{p.numero_pedido}</strong><span>{p.nombre_receptor} · {p.detalles_pedido?.map((d) => `${d.cantidad} × ${d.nombre_producto}`).join(', ')}</span></div><strong>{moneda.format(Number(p.total))}</strong><select value={p.estado} onChange={(e) => onEstadoPedido(p.id, e.target.value)}><option value={p.estado}>{p.estado.replace('_', ' ')}</option>{opcionesEstado.filter((estado) => estado !== p.estado).map((estado) => <option key={estado} value={estado}>{estado.replace('_', ' ')}</option>)}</select></article>) : <Vacio titulo="No hay pedidos" texto="Los pedidos aparecerán cuando un cliente compre." />}</div>}
      {pestana === 'usuarios' && <div className="admin-listado"><h2>Usuarios registrados ({datos.usuarios.length})</h2>{datos.usuarios.map((u) => <div className="fila-admin" key={u.id}><div><strong>{[u.nombre, u.apellido].filter(Boolean).join(' ') || 'Usuario'}</strong><span>{u.correo || u.id}</span></div><span>{u.fecha_registro ? new Date(u.fecha_registro).toLocaleDateString('es-AR') : ''}</span></div>)}</div>}
    </section>
  )
}

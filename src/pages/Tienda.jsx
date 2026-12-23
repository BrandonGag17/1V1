import { Cargando, TarjetaProducto, TarjetaSubasta, Vacio } from '../components/Common'
import './Tienda.css'

export default function Tienda({
  productos,
  generos,
  generoSeleccionado,
  setGeneroSeleccionado,
  subastas,
  diferenciaServidor,
  cargando,
  busqueda,
  setBusqueda,
  orden,
  setOrden,
  onProducto,
  onSubasta,
  carrito,
  onAlternar,
}) {
  const subastasPorProducto = new Map(subastas.map((subasta) => [subasta.producto_id, subasta]))
  return (
    <section className="pagina-listado">
      <div className="titulo-pagina"><span className="sobrelinea">EL CATÁLOGO</span><h1>La tienda</h1><p>Cartas seleccionadas para sumar a tu colección.</p></div>
      <div className="generos-filtro" aria-label="Filtrar cartas por género">
        <button className={generoSeleccionado === 'Todas' ? 'genero-activo' : ''} onClick={() => setGeneroSeleccionado('Todas')}>Todas</button>
        {generos.map((genero) => <button key={genero.id} className={generoSeleccionado === genero.nombre ? 'genero-activo' : ''} onClick={() => setGeneroSeleccionado(genero.nombre)}>{genero.nombre}</button>)}
      </div>
      <div className="filtros"><label className="buscador"><span>⌕</span><input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Buscar jugador, equipo o colección..." /></label><label className="ordenar">Ordenar por <select value={orden} onChange={(event) => setOrden(event.target.value)}><option value="recientes">Más recientes</option><option value="menor">Menor precio</option><option value="mayor">Mayor precio</option></select></label></div>
      {cargando ? <Cargando /> : productos.length
        ? <div className="rejilla-productos">{productos.map((producto) => {
          const subasta = subastasPorProducto.get(producto.id)
          return subasta
            ? <TarjetaSubasta key={`subasta-${subasta.id}`} subasta={subasta} diferenciaServidor={diferenciaServidor} etiquetaTienda alAbrir={() => onSubasta(subasta)} />
            : <TarjetaProducto key={`producto-${producto.id}`} producto={producto} alAbrir={() => onProducto(producto)} enCarrito={carrito.some((item) => item.id === producto.id)} alAlternar={() => onAlternar(producto)} />
        })}</div>
        : <Vacio titulo="No encontramos cartas" texto="Probá con otra búsqueda o volvé más tarde." />}
    </section>
  )
}

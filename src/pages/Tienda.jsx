import { Cargando, TarjetaProducto, Vacio } from '../components/Common'
import './Tienda.css'

export default function Tienda({ productos, cargando, busqueda, setBusqueda, orden, setOrden, onProducto, carrito, onAlternar }) {
  return (
    <section className="pagina-listado">
      <div className="titulo-pagina"><span className="sobrelinea">EL CATÁLOGO</span><h1>La tienda</h1><p>Cartas seleccionadas para sumar a tu colección.</p></div>
      <div className="filtros"><label className="buscador"><span>⌕</span><input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Buscar jugador, equipo o colección..." /></label><label className="ordenar">Ordenar por <select value={orden} onChange={(event) => setOrden(event.target.value)}><option value="recientes">Más recientes</option><option value="menor">Menor precio</option><option value="mayor">Mayor precio</option></select></label></div>
      {cargando ? <Cargando /> : productos.length
        ? <div className="rejilla-productos">{productos.map((producto) => <TarjetaProducto key={producto.id} producto={producto} alAbrir={() => onProducto(producto)} enCarrito={carrito.some((item) => item.id === producto.id)} alAlternar={() => onAlternar(producto)} />)}</div>
        : <Vacio titulo="No encontramos cartas" texto="Probá con otra búsqueda o volvé más tarde." />}
    </section>
  )
}

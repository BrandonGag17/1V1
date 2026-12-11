import './Header.css'
import logo from '../../logo.png'

const secciones = [
  ['inicio', 'Inicio'],
  ['tienda', 'Tienda'],
  ['subastas', 'Subastas'],
]

export default function Header({ seccion, detalle, usuario, perfil, esAdmin, cantidadCarrito, menuMovil, setMenuMovil, onSeccion, onDetalle }) {
  function navegar(id) {
    onSeccion(id)
    onDetalle(null)
    setMenuMovil(false)
  }
  return (
    <header className="encabezado">
      <button className="marca boton-limpio" onClick={() => navegar('inicio')} aria-label="1V1 - inicio">
        <img className="marca-logo" src={logo} alt="1V1 Cards" />
      </button>
      <nav className={`navegacion ${menuMovil ? 'navegacion-abierta' : ''}`} aria-label="Navegación principal">
        {secciones.map(([id, nombre]) => (
          <button key={id} className={seccion === id && !detalle ? 'nav-activo' : ''} onClick={() => navegar(id)}>{nombre}</button>
        ))}
        <button className="nav-cuenta-movil" onClick={() => navegar('cuenta')}>Mi cuenta</button>
        {esAdmin && <button className="nav-cuenta-movil" onClick={() => navegar('admin')}>Administración</button>}
      </nav>
      <div className="acciones-header">
        <button className="boton-cuenta" onClick={() => navegar('cuenta')}>{usuario ? (perfil?.nombre || 'Mi cuenta') : 'Mi cuenta'}</button>
        <button className="boton-carrito" onClick={() => navegar('carrito')}>
          Carrito <span className="contador-carrito">{cantidadCarrito}</span>
        </button>
        {esAdmin && <button className="boton-admin" onClick={() => navegar('admin')}>Admin</button>}
      </div>
      <button className="hamburguesa" onClick={() => setMenuMovil((abierto) => !abierto)} aria-label={menuMovil ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuMovil}>☰</button>
    </header>
  )
}

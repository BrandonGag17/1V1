import './Header.css'
import logo from '../../logo.png'

const secciones = [
  ['inicio', 'Inicio'],
  ['tienda', 'Tienda'],
  ['subastas', 'Subastas'],
]

export default function Header({ seccion, detalle, usuario, perfil, esAdmin, cantidadCarrito, menuMovil, setMenuMovil, onSeccion, onDetalle, generos, generoSeleccionado, onGenero }) {
  function navegar(id) {
    onSeccion(id)
    onDetalle(null)
    setMenuMovil(false)
  }
  function seleccionarGenero(nombre) {
    onGenero(nombre)
    onDetalle(null)
    setMenuMovil(false)
  }
  return (
    <header className="encabezado">
      <div className="barra-marca">
        <span>1de1 · EL COLECCIONISMO, A OTRO NIVEL.</span>
      </div>
      <div className="barra-navegacion">
        <nav className={`navegacion ${menuMovil ? 'navegacion-abierta' : ''}`} aria-label="Navegación principal">
          {secciones.map(([id, nombre]) => (
            <button key={id} className={seccion === id && !detalle ? 'nav-activo' : ''} onClick={() => navegar(id)}>{nombre}</button>
          ))}
          <button className="nav-cuenta-movil" onClick={() => navegar('cuenta')}>Mi cuenta</button>
          {esAdmin && <button className="nav-cuenta-movil" onClick={() => navegar('admin')}>Administración</button>}
        </nav>
        <button className="marca boton-limpio" onClick={() => navegar('inicio')} aria-label="1de1 - inicio">
          <img className="marca-logo" src={logo} alt="1de1" />
        </button>
        <div className="acciones-header">
          <button className="boton-cuenta" onClick={() => navegar('cuenta')}>{usuario ? (perfil?.nombre || 'Mi cuenta') : 'Mi cuenta'}</button>
          <button className="boton-carrito" onClick={() => navegar('carrito')} aria-label={`Mi Carrito con ${cantidadCarrito} artículos`}>
            <span>Mi Carrito</span>
            <span className="contador-carrito">{cantidadCarrito}</span>
          </button>
          {esAdmin && <button className="boton-admin" onClick={() => navegar('admin')}>Admin</button>}
        </div>
        <button className="hamburguesa" onClick={() => setMenuMovil((abierto) => !abierto)} aria-label={menuMovil ? 'Cerrar menú' : 'Abrir menú'} aria-expanded={menuMovil}>
          <span />
          <span />
        </button>
      </div>
      {generos.length > 0 && <nav className="barra-generos" aria-label="Géneros de cartas">
        {generos.map((genero) => <button key={genero.id} className={generoSeleccionado === genero.nombre ? 'genero-header-activo' : ''} onClick={() => seleccionarGenero(genero.nombre)}>{genero.nombre}</button>)}
      </nav>}
    </header>
  )
}

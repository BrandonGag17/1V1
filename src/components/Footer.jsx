import './Footer.css'

export default function Footer({ onSeccion }) {
  return (
    <footer className="footer-1v1">
      <div className="footer-marca">
        <span>1de1</span>
        <strong>COLECCIONABLES</strong>
        <p>Cartas Topps seleccionadas para coleccionistas que buscan piezas con historia.</p>
      </div>
      <div className="footer-columna">
        <h2>Explorar</h2>
        <button onClick={() => onSeccion('inicio')}>Inicio</button>
        <button onClick={() => onSeccion('tienda')}>Tienda</button>
        <button onClick={() => onSeccion('subastas')}>Subastas</button>
      </div>
      <div className="footer-columna">
        <h2>Ayuda</h2>
        <button onClick={() => onSeccion('cuenta')}>Mi cuenta</button>
        <button onClick={() => onSeccion('tienda')}>Buscar cartas</button>
        <button onClick={() => onSeccion('carrito')}>Mi Carrito</button>
      </div>
      <div className="footer-columna">
        <h2>Contacto</h2>
        <a href="mailto:contacto@1de1.com">contacto@1de1.com</a>
        <span>Consultas sobre colecciones y subastas.</span>
      </div>
      <div className="footer-cierre">
        <span>© 2026 1de1</span>
        <span>Diseño editorial · Coleccionismo deportivo</span>
      </div>
    </footer>
  )
}

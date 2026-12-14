import Newsletter from '../components/Newsletter'
import { Cargando, TarjetaProducto, TarjetaSubasta, Vacio } from '../components/Common'
import './Inicio.css'

function CartaHero({ producto }) {
  const imagen = producto?.imagenes?.[0]
  const esDemostracion = /prueba|demo/i.test(`${producto?.nombre || ''} ${producto?.descripcion || ''}`)

  return (
    <div className={`hero-carta ${imagen ? '' : 'hero-carta-demo'}`}>
      {imagen
        ? <img src={imagen} alt={producto?.nombre || 'Carta coleccionable'} />
        : <div className="hero-carta-fallback"><span>1de1</span><strong>COLECCIONABLES</strong><small>COLECCIÓN EDITORIAL</small></div>}
      <div className="hero-carta-pie">
        <span>{producto?.jugador || producto?.nombre || 'CARTA DESTACADA'}</span>
        <strong>{esDemostracion ? 'DEMOSTRACIÓN' : producto?.rareza || 'COLECCIÓN 1de1'}</strong>
      </div>
    </div>
  )
}

function AccesoFotografico({ imagen, etiqueta, onClick }) {
  return (
    <button className="acceso-fotografico" onClick={onClick}>
      {imagen && <img src={imagen} alt="" />}
      <span>{etiqueta}</span>
      <b>↗</b>
    </button>
  )
}

export default function Inicio({
  catalogo,
  productos,
  cargando,
  diferenciaServidor,
  busqueda,
  setBusqueda,
  orden,
  setOrden,
  onSeccion,
  onProducto,
  onSubasta,
  onAgregar,
}) {
  const subastasVisibles = catalogo.subastas.filter((subasta) => ['programada', 'activa'].includes(subasta.estado))
  const productoDestacado = productos[0] || catalogo.productos[0]
  const subastaDestacada = subastasVisibles[0]
  const productoSubasta = subastaDestacada?.producto

  return (
    <>
      <section className="hero-portada">
        <div className="hero-texto">
          <span className="sobrelinea"><i /> 1de1</span>
          <h1>EL COLECCIONISMO,<br /><em>A OTRO NIVEL.</em></h1>
          <p>Encontrá cartas únicas. Conseguí tus favoritas. Competí por piezas exclusivas.</p>
          <div className="hero-acciones">
            <button className="boton-principal" onClick={() => onSeccion('tienda')}>Explorar colección <span>↗</span></button>
            <button className="boton-texto" onClick={() => onSeccion('subastas')}>Ver subastas <span>→</span></button>
          </div>
          <div className="hero-notas">
            <span>Selección curada</span>
            <span>Ediciones especiales</span>
          </div>
        </div>
        <div className="hero-arte" aria-label="Carta coleccionable destacada">
          <div className="orbita orbita-grande" />
          <div className="orbita orbita-chica" />
          <CartaHero producto={productoDestacado} />
          <span className="hero-serial">EDICIÓN 01 / 25</span>
        </div>
      </section>

      <section className="banda-accesos">
        <div className="banda-frase">
          <span>UNA CARTA.</span>
          <strong>UNA HISTORIA.</strong>
          <small>UNA NUEVA OPORTUNIDAD.</small>
        </div>
        <AccesoFotografico imagen={productoDestacado?.imagenes?.[0]} etiqueta="Comprar cartas" onClick={() => onSeccion('tienda')} />
        <AccesoFotografico imagen={productoSubasta?.imagenes?.[0]} etiqueta="Entrar a subastas" onClick={() => onSeccion('subastas')} />
      </section>

      <section className="seccion-contenido" aria-labelledby="coleccion-titulo">
        <div className="cabecera-seccion">
          <div>
            <span className="sobrelinea"><i /> COLECCIÓN DESTACADA</span>
            <h2 id="coleccion-titulo">Piezas para tu colección</h2>
          </div>
          <button className="enlace-flecha" onClick={() => onSeccion('tienda')}>Ver toda la colección <span>↗</span></button>
        </div>
        <div className="filtros-inicio">
          <label>
            <span>Buscar</span>
            <input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Jugador, equipo o colección" />
          </label>
          <label>
            <span>Ordenar por</span>
            <select value={orden} onChange={(event) => setOrden(event.target.value)}>
              <option value="recientes">Más recientes</option>
              <option value="menor">Menor precio</option>
              <option value="mayor">Mayor precio</option>
            </select>
          </label>
        </div>
        {cargando
          ? <Cargando />
          : productos.length
            ? <div className="rejilla-productos">{productos.slice(0, 4).map((producto) => <TarjetaProducto key={producto.id} producto={producto} alAbrir={() => onProducto(producto)} alAgregar={() => onAgregar(producto)} />)}</div>
            : <Vacio titulo="No encontramos cartas" texto="Probá otra búsqueda o volvé más tarde." />}
      </section>

      <section className="bloque-subastas" aria-labelledby="subastas-titulo">
        <div className="cabecera-seccion">
          <div>
            <span className="sobrelinea"><i /> SUBASTAS 1de1</span>
            <h2 id="subastas-titulo">Lotes en juego</h2>
          </div>
          <button className="enlace-flecha" onClick={() => onSeccion('subastas')}>Todas las subastas <span>↗</span></button>
        </div>
        {cargando
          ? <Cargando />
          : subastasVisibles.length
            ? <div className="rejilla-productos">{subastasVisibles.slice(0, 4).map((subasta) => <TarjetaSubasta key={subasta.id} subasta={subasta} diferenciaServidor={diferenciaServidor} alAbrir={() => onSubasta(subasta)} />)}</div>
            : <Vacio titulo="No hay subastas abiertas" texto="Los próximos lotes aparecerán acá cuando estén disponibles." />}
      </section>

      <section className="bloque-marca">
        <div className="bloque-marca-numero">01</div>
        <div>
          <span className="sobrelinea"><i /> NUESTRA MIRADA</span>
          <h2>Las historias se viven.<br /><em>La colección se construye.</em></h2>
        </div>
        <p>1de1 reúne cartas Topps seleccionadas de distintas temáticas, con una mirada editorial para quienes entienden que cada carta guarda una historia.</p>
      </section>

      <Newsletter />
    </>
  )
}

import { Cargando, TarjetaProducto, TarjetaSubasta, Vacio } from '../components/Common'
import './Inicio.css'

export default function Inicio({ catalogo, cargando, diferenciaServidor, onSeccion, onProducto, onSubasta, onAgregar }) {
  const subastasVisibles = catalogo.subastas.filter((subasta) => ['programada', 'activa'].includes(subasta.estado))
  return (
    <>
      <section className="hero-portada">
        <div className="hero-texto">
          <span className="sobrelinea"><i /> CARTAS QUE CUENTAN HISTORIAS</span>
          <h1>La próxima joya<br />de tu colección.</h1>
          <p>Encontrá cartas Topps únicas, comprá directo o competí en subastas en vivo.</p>
          <div className="hero-acciones"><button className="boton-principal" onClick={() => onSeccion('tienda')}>Explorar tienda <span>↗</span></button><button className="boton-texto" onClick={() => onSeccion('subastas')}>Ver subastas <span>→</span></button></div>
          <div className="hero-confianza"><span>✦ Cartas seleccionadas</span><span>⌁ Comunidad coleccionista</span></div>
        </div>
        <div className="hero-arte" aria-hidden="true">
          <div className="aro aro-grande" /><div className="aro aro-chico" />
          <div className="cromo"><div className="cromo-top">TOPPS · 1V1</div><div className="jugador-silueta"><span>10</span></div><div className="cromo-nombre">THE<br />COLLECTION</div></div>
          <span className="hero-sticker">FÚTBOL<br />EDICIÓN<br />LIMITADA</span>
        </div>
        <div className="hero-numero">01 <span>/ 03</span></div>
      </section>
      <section className="seccion-contenido">
        <div className="cabecera-seccion"><div><span className="sobrelinea">SELECCIÓN 1V1</span><h2>Descubrí la tienda</h2></div><button className="enlace-flecha" onClick={() => onSeccion('tienda')}>Ver todas las cartas <span>↗</span></button></div>
        {cargando ? <Cargando /> : catalogo.productos.length
          ? <div className="rejilla-productos">{catalogo.productos.slice(0, 4).map((producto) => <TarjetaProducto key={producto.id} producto={producto} alAbrir={() => onProducto(producto)} alAgregar={() => onAgregar(producto)} />)}</div>
          : <Vacio titulo="Todavía no hay cartas publicadas" texto="Las cartas aparecerán acá cuando se conecte Supabase y el administrador las publique." />}
      </section>
      <section className="bloque-subastas">
        <div className="cabecera-seccion"><div><span className="sobrelinea">EL PRÓXIMO GOLPE DE SUERTE</span><h2>Subastas activas</h2></div><button className="enlace-flecha" onClick={() => onSeccion('subastas')}>Todas las subastas <span>↗</span></button></div>
        {cargando ? <Cargando /> : subastasVisibles.length
          ? <div className="rejilla-productos">{subastasVisibles.slice(0, 4).map((subasta) => <TarjetaSubasta key={subasta.id} subasta={subasta} diferenciaServidor={diferenciaServidor} alAbrir={() => onSubasta(subasta)} />)}</div>
          : <Vacio titulo="No hay subastas programadas" texto="Las subastas publicadas desde el panel aparecerán en esta sección." />}
      </section>
      <section className="franja-llamada"><span>UNA CARTA. UNA HISTORIA. UNA NUEVA OPORTUNIDAD.</span><button onClick={() => onSeccion('subastas')}>Encontrá la tuya <b>↗</b></button></section>
    </>
  )
}

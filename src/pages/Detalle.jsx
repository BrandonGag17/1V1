import { useEffect, useState } from 'react'
import { CuentaRegresiva, ImagenCarta } from '../components/Common'
import { moneda, stockDisponible } from '../utils/tienda'
import './Detalle.css'

export default function Detalle({ elemento, usuario, cargando, diferenciaServidor, onOferta, onAgregar, onCerrar }) {
  const { tipo, item } = elemento
  const esSubasta = tipo === 'subasta'
  const producto = esSubasta ? item.producto : item
  const [restante, setRestante] = useState(null)
  useEffect(() => {
    const timer = window.setInterval(() => setRestante(Date.now() + diferenciaServidor), 1000)
    return () => window.clearInterval(timer)
  }, [diferenciaServidor])
  const ofertable = esSubasta && restante !== null && ['activa', 'programada'].includes(item.estado) && new Date(item.fecha_inicio).getTime() <= restante && new Date(item.fecha_finalizacion).getTime() > restante
  const minimo = Number(item.oferta_actual || item.precio_inicial) + Number(item.incremento_minimo)

  return (
    <section className="detalle-pagina">
      <button className="enlace-flecha volver" onClick={onCerrar}>← Volver</button>
      <div className="detalle-grid"><ImagenCarta producto={producto} className="detalle-imagen" /><div className="detalle-info">
        <span className="sobrelinea">{esSubasta ? 'SUBASTA 1de1' : producto?.coleccion || 'CARTA COLECCIONABLE'}</span><h1>{producto?.nombre}</h1>
        <p className="texto-secundario">{[producto?.jugador, producto?.equipo, producto?.temporada, producto?.rareza].filter(Boolean).join(' · ')}</p>
        <p>{producto?.descripcion || 'Una carta seleccionada para quienes viven el juego y coleccionan sus grandes momentos.'}</p>
        {esSubasta
          ? <div className="detalle-precio"><span>{item.estado === 'finalizada' ? 'Oferta ganadora' : ['sin_ganador', 'cancelada'].includes(item.estado) ? 'Resultado' : ofertable ? 'Oferta actual' : 'Precio inicial'}</span><strong>{['programada', 'activa', 'finalizada'].includes(item.estado) ? moneda.format(Number(item.oferta_actual || item.precio_inicial)) : item.estado.replace('_', ' ')}</strong><small>{ofertable ? <>Finaliza en <CuentaRegresiva fecha={item.fecha_finalizacion} diferenciaServidor={diferenciaServidor} /></> : restante !== null && new Date(item.fecha_inicio).getTime() > restante ? `Comienza ${new Date(item.fecha_inicio).toLocaleString('es-AR')}` : item.estado}</small></div>
          : <div className="detalle-precio"><span>Compra directa</span><strong>{moneda.format(Number(producto?.precio || 0))}</strong><small>{stockDisponible(producto)} disponibles</small></div>}
        {esSubasta
          ? <form className="formulario-oferta" onSubmit={(event) => { event.preventDefault(); onOferta(item, new FormData(event.currentTarget)) }}>
            <label>Tu oferta (mínimo {moneda.format(minimo)})<input name="importe" type="number" step="1" min={minimo} placeholder={String(minimo)} required disabled={!ofertable || cargando} /></label>
            <button className="boton-principal" disabled={!ofertable || cargando}>{!ofertable ? item.estado === 'cancelada' ? 'Subasta cancelada' : ['finalizada', 'sin_ganador'].includes(item.estado) ? 'Subasta finalizada' : item.estado === 'activa' ? 'Subasta finalizada' : 'Subasta programada' : usuario ? 'Realizar oferta' : 'Iniciá sesión para ofertar'}</button>
            <small>Las ofertas se validan y registran en PostgreSQL.</small>
          </form>
          : <button className="boton-principal boton-comprar" disabled={!producto?.en_venta || producto?.subastada || !producto?.cantidad_stock} onClick={() => onAgregar(producto)}>Agregar al carrito <span>↗</span></button>}
      </div></div>
    </section>
  )
}

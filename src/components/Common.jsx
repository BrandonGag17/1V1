import { useEffect, useState } from 'react'
import { moneda, stockDisponible } from '../utils/tienda'
import './Common.css'

export function ImagenCarta({ producto, className = '' }) {
  const imagen = producto?.imagenes?.[0]
  return (
    <div className={`imagen-carta ${className}`}>
      {imagen
        ? <img src={imagen} alt={producto?.nombre || 'Carta coleccionable'} />
        : <div className="imagen-vacia" aria-label="Sin imagen cargada"><span>1de1</span></div>}
    </div>
  )
}

export function CuentaRegresiva({ fecha, diferenciaServidor = 0 }) {
  const [ahora, setAhora] = useState(null)
  useEffect(() => {
    const timer = window.setInterval(() => setAhora(Date.now() + diferenciaServidor), 1000)
    return () => window.clearInterval(timer)
  }, [diferenciaServidor])
  if (ahora === null) return <span className="cuenta-regresiva">--:--:--</span>
  const restante = Math.max(0, new Date(fecha).getTime() - ahora)
  const dias = Math.floor(restante / 86400000)
  const horas = Math.floor((restante % 86400000) / 3600000)
  const minutos = Math.floor((restante % 3600000) / 60000)
  const segundos = Math.floor((restante % 60000) / 1000)
  return <span className="cuenta-regresiva">{dias ? `${dias}d ` : ''}{String(horas).padStart(2, '0')}:{String(minutos).padStart(2, '0')}:{String(segundos).padStart(2, '0')}</span>
}

export function TarjetaProducto({ producto, alAbrir, enCarrito = false, alAlternar }) {
  return (
    <article className="tarjeta">
      <button className="tarjeta-imagen boton-limpio" onClick={alAbrir} aria-label={`Ver ${producto.nombre}`}>
        <ImagenCarta producto={producto} />
      </button>
      <div className="tarjeta-contenido">
        <div className="tarjeta-etiquetas"><span>{producto.genero?.nombre || producto.coleccion || 'Colección 1de1'}</span></div>
        <button className="titulo-tarjeta boton-limpio" onClick={alAbrir}>{producto.jugador || producto.nombre}</button>
        <p className="texto-secundario">{[producto.equipo, producto.temporada].filter(Boolean).join(' · ') || producto.descripcion || 'Carta Topps coleccionable'}</p>
        <span className={`disponible ${stockDisponible(producto) > 0 ? 'stock-disponible' : 'stock-agotado'}`}>{stockDisponible(producto) > 0 ? 'En Stock' : 'Sin Stock'}</span>
        <div className="tarjeta-pie">
          <strong>{moneda.format(Number(producto.precio))}</strong>
          <button
            className={`boton-icono boton-carrito-producto ${enCarrito ? 'boton-icono-seleccionado' : ''}`}
            onClick={alAlternar}
            aria-label={enCarrito ? `Quitar ${producto.nombre} de Mi Carrito` : `Agregar ${producto.nombre} a Mi Carrito`}
            aria-pressed={enCarrito}
            title={enCarrito ? 'Quitar de Mi Carrito' : 'Agregar a Mi Carrito'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L20.5 8H6" />
              <circle cx="10" cy="19" r="1.25" />
              <circle cx="17" cy="19" r="1.25" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  )
}

export function TarjetaSubasta({ subasta, alAbrir, diferenciaServidor = 0, etiquetaTienda = false }) {
  const [ahora, setAhora] = useState(null)
  useEffect(() => {
    const timer = window.setInterval(() => setAhora(Date.now() + diferenciaServidor), 1000)
    return () => window.clearInterval(timer)
  }, [diferenciaServidor])
  const producto = subasta.producto
  const comienza = ahora === null || new Date(subasta.fecha_inicio).getTime() > ahora
  const activa = ['activa', 'programada'].includes(subasta.estado) && !comienza && new Date(subasta.fecha_finalizacion).getTime() > ahora
  const estado = activa ? 'En vivo' : comienza ? 'Próximamente' : subasta.estado === 'sin_ganador' ? 'Sin ganador' : subasta.estado === 'cancelada' ? 'Cancelada' : 'Finalizada'
  const etiquetaPrecio = subasta.estado === 'finalizada' ? 'Oferta ganadora' : subasta.estado === 'sin_ganador' || subasta.estado === 'cancelada' ? 'Resultado' : activa ? 'Oferta actual' : 'Precio inicial'
  return (
    <article className="tarjeta tarjeta-subasta">
      <button className="tarjeta-imagen boton-limpio" onClick={alAbrir} aria-label={`Ver subasta de ${producto?.nombre || 'carta'}`}>
        <ImagenCarta producto={producto} />
        {etiquetaTienda
          ? <span className="insignia-estado insignia-subasta">En Subasta</span>
          : estado !== 'Finalizada' && <span className={`insignia-estado ${activa ? 'insignia-activa' : ''}`}>{estado}</span>}
      </button>
      <div className="tarjeta-contenido">
        <div className="tarjeta-etiquetas"><span>Subasta 1de1</span><span>{subasta.cantidad_ofertas || 0} ofertas</span></div>
        <button className="titulo-tarjeta boton-limpio" onClick={alAbrir}>{producto?.nombre || 'Carta'}</button>
        <p className="texto-secundario">{etiquetaPrecio}</p>
        <div className="tarjeta-pie">
          <strong>{moneda.format(Number(subasta.oferta_actual || subasta.precio_inicial))}</strong>
          <button className="boton-secundario boton-chico" onClick={alAbrir}>Ver subasta</button>
        </div>
        <div className="subasta-tiempo">
          {estado === 'Finalizada'
            ? <span className="subasta-finalizada">Finalizada</span>
            : ['sin_ganador', 'cancelada'].includes(subasta.estado)
              ? estado
              : <>{comienza ? 'Comienza en ' : 'Finaliza en '}<CuentaRegresiva fecha={comienza ? subasta.fecha_inicio : subasta.fecha_finalizacion} diferenciaServidor={diferenciaServidor} /></>}
        </div>
      </div>
    </article>
  )
}

export function Cargando() {
  return <div className="estado-cargando" role="status">Cargando información de Supabase…</div>
}

export function Vacio({ titulo, texto }) {
  return <div className="estado-vacio"><span className="estado-vacio-marca">1de1</span><h3>{titulo}</h3><p>{texto}</p></div>
}

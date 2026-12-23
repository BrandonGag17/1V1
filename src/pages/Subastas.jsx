import { useEffect, useMemo, useState } from 'react'
import { Cargando, TarjetaSubasta, Vacio } from '../components/Common'
import './Subastas.css'

export default function Subastas({ subastas, cargando, diferenciaServidor, onSubasta }) {
  const [busqueda, setBusqueda] = useState('')
  const [genero, setGenero] = useState('Todas')
  const [estado, setEstado] = useState('todas')
  const [ahora, setAhora] = useState(null)
  useEffect(() => {
    const timer = window.setInterval(() => setAhora(Date.now() + diferenciaServidor), 1000)
    return () => window.clearInterval(timer)
  }, [diferenciaServidor])
  const generos = useMemo(() =>
    [...new Set(subastas.map((subasta) => subasta.producto?.genero?.nombre).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es')),
  [subastas])
  const subastasFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase('es')
    return subastas.filter((subasta) => {
      const producto = subasta.producto
      const coincideGenero = genero === 'Todas' || producto?.genero?.nombre === genero
      const coincideBusqueda = [producto?.nombre, producto?.jugador, producto?.equipo, producto?.coleccion, producto?.descripcion, producto?.genero?.nombre]
        .some((valor) => valor?.toLocaleLowerCase('es').includes(termino))
      const enCurso = ahora !== null && subasta.estado === 'activa'
        && new Date(subasta.fecha_inicio).getTime() <= ahora
        && new Date(subasta.fecha_finalizacion).getTime() > ahora
      const finalizada = ['finalizada', 'sin_ganador', 'cancelada'].includes(subasta.estado)
      const coincideEstado = estado === 'todas'
        || (estado === 'en_curso' && enCurso)
        || (estado === 'finalizadas' && finalizada)
      return coincideGenero && coincideBusqueda && coincideEstado
    })
  }, [subastas, busqueda, genero, estado, ahora])

  return (
    <section className="pagina-listado">
      <div className="titulo-pagina"><span className="sobrelinea">UNA OPORTUNIDAD ÚNICA</span><h1>Subastas</h1><p>Ofertá en tiempo real por cartas especiales.</p></div>
      <div className="generos-filtro" aria-label="Filtrar subastas por género">
        <button className={genero === 'Todas' ? 'genero-activo' : ''} onClick={() => setGenero('Todas')}>Todas</button>
        {generos.map((nombre) => <button key={nombre} className={genero === nombre ? 'genero-activo' : ''} onClick={() => setGenero(nombre)}>{nombre}</button>)}
      </div>
      <div className="filtros filtros-subastas">
        <label className="buscador"><span>⌕</span><input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Buscar carta, jugador o colección..." /></label>
        <label className="ordenar">Mostrar <select value={estado} onChange={(event) => setEstado(event.target.value)}><option value="todas">Todas</option><option value="en_curso">En curso</option><option value="finalizadas">Finalizadas</option></select></label>
      </div>
      {cargando ? <Cargando /> : subastasFiltradas.length
        ? <div className="rejilla-productos">{subastasFiltradas.map((subasta) => <TarjetaSubasta key={subasta.id} subasta={subasta} diferenciaServidor={diferenciaServidor} alAbrir={() => onSubasta(subasta)} />)}</div>
        : <Vacio titulo="No hay subastas disponibles" texto="Volvé pronto para encontrar nuevas oportunidades." />}
    </section>
  )
}

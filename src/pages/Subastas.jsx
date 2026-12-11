import { Cargando, TarjetaSubasta, Vacio } from '../components/Common'
import './Subastas.css'

export default function Subastas({ subastas, cargando, diferenciaServidor, onSubasta }) {
  return (
    <section className="pagina-listado">
      <div className="titulo-pagina"><span className="sobrelinea">UNA OPORTUNIDAD ÚNICA</span><h1>Subastas</h1><p>Ofertá en tiempo real por cartas especiales.</p></div>
      {cargando ? <Cargando /> : subastas.length
        ? <div className="rejilla-productos">{subastas.map((subasta) => <TarjetaSubasta key={subasta.id} subasta={subasta} diferenciaServidor={diferenciaServidor} alAbrir={() => onSubasta(subasta)} />)}</div>
        : <Vacio titulo="No hay subastas disponibles" texto="Volvé pronto para encontrar nuevas oportunidades." />}
    </section>
  )
}

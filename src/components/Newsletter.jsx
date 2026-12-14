import { useState } from 'react'
import './Newsletter.css'

export default function Newsletter() {
  const [estado, setEstado] = useState('')

  function enviar(event) {
    event.preventDefault()
    setEstado('Demostración: la suscripción no se envió ni se guardó.')
  }

  return (
    <section className="newsletter" aria-labelledby="newsletter-titulo">
      <div>
        <span className="sobrelinea"><i /> CLUB 1de1</span>
        <h2 id="newsletter-titulo">Novedades para coleccionistas.</h2>
        <p>Recibí próximas piezas, novedades de subastas y contenido editorial.</p>
      </div>
      <form onSubmit={enviar}>
        <label htmlFor="newsletter-correo">Correo electrónico</label>
        <div className="newsletter-controles">
          <input id="newsletter-correo" type="email" placeholder="tu@correo.com" required />
          <button type="submit">Suscribirme</button>
        </div>
        <small aria-live="polite">{estado || 'Demostración: no hay backend conectado.'}</small>
      </form>
    </section>
  )
}

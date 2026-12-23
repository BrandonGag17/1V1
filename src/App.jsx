import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from './components/Header'
import Footer from './components/Footer'
import ModalAuth from './components/ModalAuth'
const Admin = lazy(() => import('./pages/Admin'))
const Carrito = lazy(() => import('./pages/Carrito'))
const Cuenta = lazy(() => import('./pages/Cuenta'))
const Detalle = lazy(() => import('./pages/Detalle'))
const Inicio = lazy(() => import('./pages/Inicio'))
const Subastas = lazy(() => import('./pages/Subastas'))
const Tienda = lazy(() => import('./pages/Tienda'))
import {
  configurationSupabasePendiente,
  supabase,
} from './services/supabase'
import {
  actualizarEstadoPedido,
  actualizarGeneroProducto,
  actualizarProducto,
  cancelarSubasta,
  crearOferta,
  crearPedido,
  crearProducto,
  crearSubasta,
  desactivarProducto,
  guardarPerfil,
  iniciarPagoPedido,
  marcarNotificacionLeida,
  obtenerCatalogo,
  obtenerCarritoUsuario,
  obtenerDatosAdmin,
  obtenerNotificaciones,
  obtenerOfertasUsuario,
  obtenerPedidos,
  obtenerPerfil,
  reconciliarPagoPedido,
  guardarEntregaPedido,
  subirComprobantePago,
  subirImagenProducto,
  sincronizarCarritoUsuario,
} from './services/tienda'
import { mensajeError, stockDisponible } from './utils/tienda'
import './App.css'

function App() {
  const abrirPedidosDesdeCorreo = new URLSearchParams(window.location.search).get('cuenta') === 'pedidos'
  const [seccion, setSeccion] = useState(() => abrirPedidosDesdeCorreo ? 'cuenta' : localStorage.getItem('1v1-seccion') || 'inicio')
  const [catalogo, setCatalogo] = useState({ productos: [], cartas: [], generos: [], subastas: [] })
  const [cargandoCatalogo, setCargandoCatalogo] = useState(false)
  const [errorRealtime, setErrorRealtime] = useState(false)
  const [usuario, setUsuario] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [esAdmin, setEsAdmin] = useState(false)
  const [carrito, setCarrito] = useState(() => {
    try { return JSON.parse(localStorage.getItem('1v1-carrito') || '[]') } catch { return [] }
  })
  const [busqueda, setBusqueda] = useState('')
  const [orden, setOrden] = useState('recientes')
  const [generoSeleccionado, setGeneroSeleccionado] = useState('Todas')
  const [detalle, setDetalle] = useState(() => {
    try { return JSON.parse(localStorage.getItem('1v1-detalle') || 'null') } catch { return null }
  })
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [modalAuth, setModalAuth] = useState('')
  const [registroPendiente, setRegistroPendiente] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [datosCuenta, setDatosCuenta] = useState({ pedidos: [], ofertas: [], notificaciones: [] })
  const [datosAdmin, setDatosAdmin] = useState({ productos: [], generos: [], pedidos: [], usuarios: [], subastas: [], ofertas: [] })
  const [pestanaCuenta, setPestanaCuenta] = useState(() => abrirPedidosDesdeCorreo ? 'pedidos' : 'datos')
  const [pestanaAdmin, setPestanaAdmin] = useState('productos')
  const [menuMovil, setMenuMovil] = useState(false)
  const cargaCatalogoId = useRef(0)
  const carritoUsuarioCargado = useRef(false)

  const cargarCatalogo = useCallback(async () => {
    if (!supabase) return
    const cargaId = ++cargaCatalogoId.current
    setCargandoCatalogo(true)
    setError('')
    try {
      const datos = await obtenerCatalogo()
      if (cargaId !== cargaCatalogoId.current) return
      setCatalogo(datos)
      setCarrito((actual) => actual.flatMap((item) => {
        const producto = datos.productos.find((carta) => carta.id === item.id)
        const stock = stockDisponible(producto)
        return producto && stock > 0
          ? [{ ...item, nombre: producto.nombre, precio: Number(producto.precio), imagenes: producto.imagenes, stock, cantidad: Math.min(item.cantidad, stock) }]
          : []
      }))
    } catch (e) {
      if (cargaId === cargaCatalogoId.current) setError(mensajeError(e))
    } finally {
      if (cargaId === cargaCatalogoId.current) setCargandoCatalogo(false)
    }
  }, [])

  const cargarUsuario = useCallback(async (sesionUsuario) => {
    setUsuario(sesionUsuario)
    setPerfil(null)
    setEsAdmin(false)
    if (!sesionUsuario) {
      try {
        setCarrito(JSON.parse(localStorage.getItem('1v1-carrito') || '[]'))
      } catch {
        setCarrito([])
      }
      return
    }
    try {
      const datos = await obtenerPerfil(sesionUsuario.id)
      setPerfil(datos || {})
      setEsAdmin(datos?.es_admin === true)
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [])

  const cargarCuenta = useCallback(async () => {
    if (!usuario) return
    try {
      const [pedidos, ofertas, notificaciones] = await Promise.all([
        obtenerPedidos(usuario.id),
        obtenerOfertasUsuario(usuario.id),
        obtenerNotificaciones(usuario.id),
      ])
      setDatosCuenta({ pedidos, ofertas, notificaciones })
    } catch (e) {
      setError(mensajeError(e))
    }
  }, [usuario])

  useEffect(() => {
    const timer = window.setTimeout(cargarCatalogo, 0)
    if (!supabase) return undefined
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) setError(sessionError.message)
      cargarUsuario(data.session?.user || null)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setModalAuth('restablecer')
      window.setTimeout(() => cargarUsuario(session?.user || null), 0)
    })
    return () => {
      window.clearTimeout(timer)
      listener.subscription.unsubscribe()
    }
  }, [cargarCatalogo, cargarUsuario])

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search)
    if (parametros.get('cuenta') !== 'pedidos') return
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href)
      url.searchParams.delete('cuenta')
      window.history.replaceState({}, '', url)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.search)
    const pedidoId = Number(parametros.get('pedido'))
    if (!usuario || parametros.get('pago') !== 'pendiente' || !Number.isSafeInteger(pedidoId)) return undefined

    let cancelado = false
    async function reconciliarRetorno() {
      try {
        if (!cancelado) {
          const resultado = await reconciliarPagoPedido(pedidoId)
          if (resultado?.estado === 'aprobado') {
            await cargarCuenta()
            setSeccion('cuenta')
            setPestanaCuenta('pedidos')
            notificar('Pago confirmado. Tu pedido quedó registrado.')
          }
        }
      } catch (e) {
        if (!cancelado) setError(mensajeError(e))
      } finally {
        const url = new URL(window.location.href)
        url.searchParams.delete('pago')
        window.history.replaceState({}, '', url)
      }
    }

    reconciliarRetorno()
    return () => { cancelado = true }
  }, [usuario, cargarCuenta])

  useEffect(() => {
    if (!usuario) {
      localStorage.setItem('1v1-carrito', JSON.stringify(carrito))
      return undefined
    }
    if (!carritoUsuarioCargado.current) return undefined
    const timer = window.setTimeout(() => {
      sincronizarCarritoUsuario(usuario.id, carrito).catch((e) => setError(mensajeError(e)))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [usuario, carrito])

  useEffect(() => {
    if (!usuario) {
      carritoUsuarioCargado.current = true
      return
    }
    carritoUsuarioCargado.current = false
    obtenerCarritoUsuario(usuario.id)
      .then((datos) => {
        let local
        try { local = JSON.parse(localStorage.getItem('1v1-carrito') || '[]') } catch { local = [] }
        const porId = new Map(datos.map((item) => [item.id, item]))
        for (const item of local) {
          const existente = porId.get(item.id)
          if (existente) porId.set(item.id, { ...existente, cantidad: Math.min(existente.stock, existente.cantidad + Number(item.cantidad || 0)) })
          else {
            const producto = catalogo.productos.find((actual) => actual.id === item.id)
            const stock = stockDisponible(producto)
            if (producto && producto.en_venta && !producto.subastada && stock > 0) {
              porId.set(item.id, { ...producto, cantidad: Math.min(stock, Number(item.cantidad || 1)), stock })
            }
          }
        }
        const fusionado = [...porId.values()]
        setCarrito(fusionado)
        carritoUsuarioCargado.current = true
        localStorage.removeItem('1v1-carrito')
      })
      .catch((e) => setError(mensajeError(e)))
  }, [usuario, catalogo.productos])

  useEffect(() => {
    localStorage.setItem('1v1-seccion', seccion)
  }, [seccion])

  useEffect(() => {
    localStorage.setItem('1v1-detalle', JSON.stringify(detalle))
  }, [detalle])

  useEffect(() => {
    if (!supabase) return undefined
    let timer
    const actualizarCatalogo = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(cargarCatalogo, 120)
    }
    const canal = supabase.channel('tienda-en-vivo')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subastas' }, actualizarCatalogo)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ofertas' }, actualizarCatalogo)
      .subscribe((estado) => {
        if (estado === 'SUBSCRIBED') setErrorRealtime(false)
        if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT') setErrorRealtime(true)
      })
    return () => {
      window.clearTimeout(timer)
      supabase.removeChannel(canal)
    }
  }, [cargarCatalogo])

  useEffect(() => {
    if (seccion !== 'cuenta') return undefined
    const timer = window.setTimeout(cargarCuenta, 0)
    return () => window.clearTimeout(timer)
  }, [seccion, cargarCuenta])

  useEffect(() => {
    if (seccion !== 'admin' || !esAdmin) return
    obtenerDatosAdmin().then(setDatosAdmin).catch((e) => setError(mensajeError(e)))
  }, [seccion, esAdmin])

  const cartasFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase('es')
    const filtradas = catalogo.cartas.filter((producto) =>
      (generoSeleccionado === 'Todas' || producto.genero?.nombre === generoSeleccionado)
      && [producto.nombre, producto.jugador, producto.equipo, producto.coleccion, producto.descripcion, producto.genero?.nombre]
        .some((valor) => valor?.toLocaleLowerCase('es').includes(termino)))
    if (orden === 'menor') return filtradas.sort((a, b) => Number(a.precio) - Number(b.precio))
    if (orden === 'mayor') return filtradas.sort((a, b) => Number(b.precio) - Number(a.precio))
    return filtradas
  }, [catalogo.cartas, busqueda, generoSeleccionado, orden])

  const detalleActual = useMemo(() => {
    if (!detalle?.item?.id) return detalle
    const item = detalle.tipo === 'subasta'
      ? catalogo.subastas.find((subasta) => subasta.id === detalle.item.id)
      : catalogo.productos.find((producto) => producto.id === detalle.item.id)
    return item ? { ...detalle, item } : detalle
  }, [catalogo, detalle])

  const subastaActivaVisible = detalleActual?.tipo === 'subasta'
    && ['activa', 'programada'].includes(detalleActual.item?.estado)

  useEffect(() => {
    if (!supabase || !subastaActivaVisible) return undefined
    const timer = window.setInterval(cargarCatalogo, 2500)
    return () => window.clearInterval(timer)
  }, [subastaActivaVisible, cargarCatalogo])

  const cantidadCarrito = carrito.reduce((total, item) => total + item.cantidad, 0)
  const subtotalCarrito = carrito.reduce((total, item) => total + Number(item.precio) * item.cantidad, 0)
  const diferenciaServidor = catalogo.diferenciaServidor || 0

  function notificar(texto) {
    setAviso(texto)
    window.setTimeout(() => setAviso(''), 3500)
  }

  function agregarAlCarrito(producto) {
    const stock = stockDisponible(producto)
    if (!producto.en_venta || producto.subastada || stock < 1) {
      setError('Esta carta no está disponible para compra directa.')
      return
    }
    setCarrito((actual) => {
      const existente = actual.find((item) => item.id === producto.id)
      if (existente) {
        return actual.map((item) => item.id === producto.id
          ? { ...item, cantidad: Math.min(item.cantidad + 1, stock) }
          : item)
      }
      return [...actual, { id: producto.id, nombre: producto.nombre, precio: Number(producto.precio), cantidad: 1, imagenes: producto.imagenes, stock }]
    })
    notificar('Carta agregada al carrito.')
  }

  function alternarCarrito(producto) {
    const existente = carrito.find((item) => item.id === producto.id)
    if (existente) {
      setCarrito((actual) => actual.filter((item) => item.id !== producto.id))
      notificar('Carta quitada de Mi Carrito.')
      return
    }
    agregarAlCarrito(producto)
  }

  function cambiarCantidad(id, cantidad) {
    setCarrito((actual) => actual.map((item) => item.id === id
      ? { ...item, cantidad: Math.max(1, Math.min(Number(cantidad), item.stock)) }
      : item))
  }

  async function hacerOferta(subasta, form) {
    if (!usuario) {
      setModalAuth('iniciar')
      return
    }
    setCargando(true)
    setError('')
    try {
      await crearOferta(subasta.id, Number(form.get('importe')))
      notificar('Tu oferta fue registrada.')
      await cargarCatalogo()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function completarPedido(form) {
    if (!usuario) {
      setModalAuth('iniciar')
      return
    }

    if (!perfil?.nombre || !perfil?.apellido || !perfil?.telefono || !perfil?.fecha_nacimiento) {
      setSeccion('cuenta')
      setError('Completá tus datos personales antes de comprar.')
      setPestanaCuenta('datos')
      return
    }
    const datosEntrega = Object.fromEntries(new FormData(form).entries())
    setCargando(true)
    setError('')
    try {
      const pedido = await crearPedido(carrito, datosEntrega, datosEntrega.medio_pago)
      setCarrito([])
      if (datosEntrega.medio_pago === 'mercado_pago') {
        setSeccion('cuenta')
        setPestanaCuenta('pedidos')
        setAviso('Abriendo Mercado Pago…')
        void cargarCatalogo().catch((e) => setError(mensajeError(e)))
        await iniciarPagoPedido(pedido.id)
        return
      }
      await cargarCatalogo()
      notificar(`Pedido ${pedido.numero_pedido || ''} creado. El pago queda pendiente de confirmación.`)
      setSeccion('cuenta')
      setPestanaCuenta('pedidos')
      await cargarCuenta()
    } catch (e) {
      setAviso('')
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function continuarPagoPedido(pedidoId) {
    try {
      const resultado = await reconciliarPagoPedido(pedidoId)
      await cargarCuenta()
      if (resultado?.estado === 'aprobado') {
        setPestanaCuenta('pedidos')
        notificar('Pago confirmado. Tu pedido quedó registrado.')
        return
      }
      await iniciarPagoPedido(pedidoId)
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function guardarEntrega(pedidoId, form) {
    setCargando(true)
    setError('')
    try {
      await guardarEntregaPedido(pedidoId, Object.fromEntries(new FormData(form).entries()))
      await cargarCuenta()
      notificar('Los datos de entrega fueron guardados. Ya podés continuar con el pago.')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function cargarComprobante(pedidoId, archivo) {
    setCargando(true)
    setError('')
    try {
      await subirComprobantePago(usuario.id, pedidoId, archivo)
      await cargarCuenta()
      notificar('Comprobante enviado. Verificaremos el pago antes de preparar el pedido.')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function guardarDatosPerfil(event) {
    event.preventDefault()
    setCargando(true)
    setError('')
    try {
      const resultado = await guardarPerfil(usuario.id, perfil)
      notificar(resultado.correoCambio ? 'Confirmá el cambio de correo desde el mensaje que te envió Supabase.' : 'Tus datos fueron guardados.')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  function actualizarPerfil(campo, valor) {
    setPerfil((actual) => ({ ...actual, [campo]: valor }))
  }

  async function manejarAuth(event) {
    event.preventDefault()
    if (!supabase) return
    const valores = Object.fromEntries(new FormData(event.currentTarget).entries())
    setCargando(true)
    setError('')
    try {
      if (modalAuth === 'registro') {
        const { error: authError } = await supabase.auth.signInWithOtp({
          email: valores.correo,
          options: {
            shouldCreateUser: true,
            data: { nombre: valores.nombre, apellido: valores.apellido },
          },
        })
        if (authError) throw authError
        setRegistroPendiente({
          correo: valores.correo,
          contrasena: valores.contrasena,
          nombre: valores.nombre,
          apellido: valores.apellido,
        })
        setModalAuth('verificar')
        notificar('Ingresá el código que enviamos a tu correo.')
      } else if (modalAuth === 'verificar') {
        if (!registroPendiente) throw new Error('Volvé a solicitar el código.')
        const { data: autenticacion, error: otpError } = await supabase.auth.verifyOtp({
          email: registroPendiente.correo,
          token: valores.codigo.trim(),
          type: 'email',
        })
        if (otpError) throw otpError
        if (!autenticacion.session) throw new Error('El código fue válido, pero Supabase no inició la sesión.')
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: autenticacion.session.access_token,
          refresh_token: autenticacion.session.refresh_token,
        })
        if (sessionError) throw sessionError
        const { error: passwordError } = await supabase.auth.updateUser({
          password: registroPendiente.contrasena,
          data: {
            nombre: registroPendiente.nombre,
            apellido: registroPendiente.apellido,
          },
        })
        if (passwordError) throw passwordError
        setRegistroPendiente(null)
        setModalAuth('')
        notificar('Correo confirmado. Sesión iniciada.')
      } else if (modalAuth === 'recuperar') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(valores.correo)
        if (authError) throw authError
        setModalAuth('')
        notificar('Si el correo está registrado, recibirás instrucciones para recuperar la contraseña.')
      } else if (modalAuth === 'restablecer') {
        const { error: authError } = await supabase.auth.updateUser({ password: valores.contrasena })
        if (authError) throw authError
        setModalAuth('')
        notificar('Tu contraseña fue actualizada.')
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: valores.correo, password: valores.contrasena })
        if (authError) throw authError
        setModalAuth('')
        notificar('Sesión iniciada.')
      }
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function crearProductoAdmin(valores) {
    setCargando(true)
    try {
      if (valores.archivoImagen) valores.imagen = await subirImagenProducto(valores.archivoImagen)
      await crearProducto(valores)
      notificar(valores.modo_subasta ? 'Producto creado y publicado en subasta.' : 'Producto creado.')
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
      return true
    } catch (e) {
      setError(mensajeError(e))
      return false
    } finally {
      setCargando(false)
    }
  }

  async function actualizarProductoAdmin(id, valores) {
    setCargando(true)
    try {
      if (valores.archivoImagen) valores.imagen = await subirImagenProducto(valores.archivoImagen)
      await actualizarProducto(id, valores)
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
      notificar(valores.modo_subasta ? 'Producto actualizado y publicado en subasta.' : 'Producto actualizado.')
      return true
    } catch (e) {
      setError(mensajeError(e))
      return false
    } finally {
      setCargando(false)
    }
  }

  async function actualizarGeneroProductoAdmin(id, genero) {
    setCargando(true)
    try {
      await actualizarGeneroProducto(id, genero)
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
      notificar(`Género actualizado a "${genero}".`)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function desactivarProductoAdmin(id) {
    try {
      await desactivarProducto(id)
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
      notificar('Producto desactivado.')
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function crearSubastaAdmin(event) {
    event.preventDefault()
    const formulario = event.currentTarget
    const valores = Object.fromEntries(new FormData(formulario).entries())
    setCargando(true)
    try {
      await crearSubasta(valores)
      notificar('Subasta programada.')
      formulario.reset()
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
  }

  async function cambiarEstadoPedidoAdmin(id, estado) {
    try {
      await actualizarEstadoPedido(id, estado)
      setDatosAdmin(await obtenerDatosAdmin())
      notificar('Estado del pedido actualizado.')
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function cancelarSubastaAdmin(id) {
    try {
      await cancelarSubasta(id)
      setDatosAdmin(await obtenerDatosAdmin())
      await cargarCatalogo()
      notificar('Subasta cancelada; las ofertas quedaron anuladas y se notificó a sus participantes.')
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function salir() {
    const { error: authError } = await supabase.auth.signOut()
    if (authError) setError(authError.message)
    else {
      setSeccion('inicio')
      notificar('Sesión cerrada.')
    }
  }

  function abrirDetalle(tipo, item) {
    setDetalle({ tipo, item })
    setSeccion(tipo === 'producto' ? 'tienda' : 'subastas')
  }

  return (
    <div className="app-shell">
      <Header seccion={seccion} detalle={detalle} usuario={usuario} perfil={perfil} esAdmin={esAdmin} cantidadCarrito={cantidadCarrito} menuMovil={menuMovil} setMenuMovil={setMenuMovil} onSeccion={setSeccion} onDetalle={setDetalle} generos={catalogo.generos} generoSeleccionado={generoSeleccionado} onGenero={(genero) => { setGeneroSeleccionado(genero); setSeccion('tienda') }} />
      <main>
        {configurationSupabasePendiente && (
          <div className="aviso-configuracion">
            <span>Supabase todavía no está conectado.</span>
            <p>Configurá las variables del archivo <code>.env</code> y ejecutá la migración para cargar productos y subastas reales.</p>
          </div>
        )}
        {errorRealtime && <div className="aviso-configuracion" role="status"><span>Actualización en vivo desconectada.</span><p>La tienda sigue consultando Supabase, pero las ofertas no se refrescarán en tiempo real. Revisá la API key y que <code>subastas</code> y <code>ofertas</code> estén habilitadas en la publicación <code>supabase_realtime</code>.</p></div>}
        {error && <div className="mensaje mensaje-error" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Cerrar">×</button></div>}
        {aviso && <div className="mensaje mensaje-ok" role="status">{aviso}</div>}

        <div className="contenido-vista" key={detalleActual ? `detalle-${detalleActual.tipo}-${detalleActual.item?.id || ''}` : seccion}>
        <Suspense fallback={<div className="estado-cargando" role="status">Cargando sección…</div>}>
        {detalleActual
            ? <Detalle elemento={detalleActual} usuario={usuario} cargando={cargando} diferenciaServidor={diferenciaServidor} onOferta={hacerOferta} onAgregar={agregarAlCarrito} onCerrar={() => setDetalle(null)} />
            : seccion === 'inicio'
              ? <Inicio catalogo={catalogo} productos={catalogo.productos} cargando={cargandoCatalogo} diferenciaServidor={diferenciaServidor} onSeccion={setSeccion} onProducto={(p) => abrirDetalle('producto', p)} onSubasta={(s) => abrirDetalle('subasta', s)} carrito={carrito} onAlternar={alternarCarrito} />
              : seccion === 'tienda'
                ? <Tienda productos={cartasFiltradas} generos={catalogo.generos} generoSeleccionado={generoSeleccionado} setGeneroSeleccionado={setGeneroSeleccionado} subastas={catalogo.subastas} diferenciaServidor={diferenciaServidor} cargando={cargandoCatalogo} busqueda={busqueda} setBusqueda={setBusqueda} orden={orden} setOrden={setOrden} onProducto={(p) => abrirDetalle('producto', p)} onSubasta={(s) => abrirDetalle('subasta', s)} carrito={carrito} onAlternar={alternarCarrito} />
                : seccion === 'subastas'
                  ? <Subastas subastas={catalogo.subastas} cargando={cargandoCatalogo} diferenciaServidor={diferenciaServidor} onSubasta={(s) => abrirDetalle('subasta', s)} />
                  : seccion === 'carrito'
                    ? <Carrito carrito={carrito} subtotal={subtotalCarrito} cargando={cargando} onExplorar={() => setSeccion('tienda')} onCantidad={cambiarCantidad} onEliminar={(id) => setCarrito((actual) => actual.filter((item) => item.id !== id))} onComprar={completarPedido} onAuth={() => setModalAuth('iniciar')} usuario={usuario} />
                    : seccion === 'cuenta'
                      ? <Cuenta usuario={usuario} perfil={perfil} esAdmin={esAdmin} datos={datosCuenta} pestana={pestanaCuenta} setPestana={setPestanaCuenta} onPerfil={actualizarPerfil} onGuardar={guardarDatosPerfil} onAuth={setModalAuth} onSalir={salir} onPagar={continuarPagoPedido} onGuardarEntrega={guardarEntrega} onComprobante={cargarComprobante} cargando={cargando} onLeer={async (id) => { try { await marcarNotificacionLeida(id); await cargarCuenta() } catch (e) { setError(mensajeError(e)) } }} onAdmin={() => setSeccion('admin')} />
                      : seccion === 'admin' && esAdmin
                        ? <Admin datos={datosAdmin} pestana={pestanaAdmin} setPestana={setPestanaAdmin} productos={catalogo.productos} onCrearProducto={crearProductoAdmin} onActualizarProducto={actualizarProductoAdmin} onGeneroProducto={actualizarGeneroProductoAdmin} onDesactivarProducto={desactivarProductoAdmin} onCrearSubasta={crearSubastaAdmin} onCancelarSubasta={cancelarSubastaAdmin} onEstadoPedido={cambiarEstadoPedidoAdmin} cargando={cargando} />
                        : <section className="pagina-vacia"><h1>Acceso restringido</h1><p>Iniciá sesión con una cuenta autorizada para acceder al panel.</p><button className="boton-principal" onClick={() => setModalAuth('iniciar')}>Iniciar sesión</button></section>}
        </Suspense>
        </div>
      </main>
      <Footer onSeccion={setSeccion} />
      {modalAuth && <ModalAuth tipo={modalAuth} correoPendiente={registroPendiente?.correo} cargando={cargando} onCerrar={() => { setModalAuth(''); setRegistroPendiente(null) }} onTipo={setModalAuth} onSubmit={manejarAuth} />}
    </div>
  )
}

export default App

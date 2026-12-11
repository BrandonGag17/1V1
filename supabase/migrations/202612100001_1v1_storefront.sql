-- Migration aditiva para la tienda 1V1. Preserva las tablas y datos existentes.

ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS subastada BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS en_venta BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS cantidad_reservada INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.usuarios
  ADD COLUMN IF NOT EXISTS es_admin BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.productos'::regclass
      AND conname = 'productos_reserva_no_negativa'
  ) THEN
    ALTER TABLE public.productos
      ADD CONSTRAINT productos_reserva_no_negativa CHECK (cantidad_reservada >= 0);
  END IF;
END;
$$;

ALTER TABLE public.ganadores_subasta
  ADD COLUMN IF NOT EXISTS pedido_id BIGINT REFERENCES public.pedidos(id);

CREATE OR REPLACE FUNCTION public.hora_servidor()
RETURNS TIMESTAMPTZ
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT clock_timestamp();
$$;

ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS estado_pedido_valido;
ALTER TABLE public.pedidos
  ADD CONSTRAINT estado_pedido_valido CHECK (estado IN (
    'pendiente',
    'pendiente_pago',
    'confirmado',
    'preparando',
    'enviado',
    'entregado',
    'cancelado'
  ));

CREATE OR REPLACE FUNCTION public.sincronizar_disponibilidad_producto()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.subastada THEN
    NEW.en_venta := FALSE;
  ELSIF NEW.en_venta THEN
    NEW.subastada := FALSE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sincronizar_disponibilidad_producto ON public.productos;
CREATE TRIGGER sincronizar_disponibilidad_producto
BEFORE INSERT OR UPDATE OF en_venta, subastada ON public.productos
FOR EACH ROW EXECUTE FUNCTION public.sincronizar_disponibilidad_producto();

CREATE OR REPLACE FUNCTION public.es_administrador()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = auth.uid() AND es_admin = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.crear_perfil_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.usuarios (id, nombre, apellido, correo)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'nombre', ''), 'Usuario'),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'apellido', ''), '1V1'),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS crear_perfil_1v1 ON auth.users;
CREATE TRIGGER crear_perfil_1v1
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.crear_perfil_usuario();

CREATE OR REPLACE FUNCTION public.sincronizar_correo_usuario()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.usuarios SET correo = NEW.email WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sincronizar_correo_1v1 ON auth.users;
CREATE TRIGGER sincronizar_correo_1v1
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION public.sincronizar_correo_usuario();

INSERT INTO public.usuarios (id, nombre, apellido, correo)
SELECT
  u.id,
  COALESCE(NULLIF(u.raw_user_meta_data->>'nombre', ''), 'Usuario'),
  COALESCE(NULLIF(u.raw_user_meta_data->>'apellido', ''), '1V1'),
  u.email
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.realizar_oferta(p_subasta_id BIGINT, p_importe NUMERIC)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario UUID := auth.uid();
  v_subasta public.subastas%ROWTYPE;
  v_oferta_anterior BIGINT;
  v_usuario_anterior UUID;
  v_oferta_id BIGINT;
  v_minimo NUMERIC;
BEGIN
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Debés iniciar sesión para ofertar.';
  END IF;
  IF p_importe IS NULL OR p_importe <= 0 THEN
    RAISE EXCEPTION 'El importe de la oferta debe ser mayor a cero.';
  END IF;

  SELECT * INTO v_subasta
  FROM public.subastas
  WHERE id = p_subasta_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La subasta no existe.';
  END IF;
  IF v_subasta.vendedor_id = v_usuario THEN
    RAISE EXCEPTION 'No podés ofertar por tu propia carta.';
  END IF;
  IF v_subasta.estado NOT IN ('programada', 'activa')
    OR v_subasta.fecha_inicio > NOW()
    OR v_subasta.fecha_finalizacion <= NOW() THEN
    RAISE EXCEPTION 'La subasta no está aceptando ofertas.';
  END IF;

  v_minimo := GREATEST(v_subasta.precio_inicial, v_subasta.oferta_actual + v_subasta.incremento_minimo);
  IF p_importe < v_minimo THEN
    RAISE EXCEPTION 'La oferta mínima permitida es %.', v_minimo;
  END IF;

  SELECT id, usuario_id INTO v_oferta_anterior, v_usuario_anterior
  FROM public.ofertas
  WHERE subasta_id = p_subasta_id AND estado = 'valida'
  ORDER BY importe_ofertado DESC, fecha_oferta DESC
  LIMIT 1;

  UPDATE public.ofertas
  SET estado = 'superada'
  WHERE subasta_id = p_subasta_id AND estado = 'valida';

  INSERT INTO public.ofertas (subasta_id, usuario_id, importe_ofertado, estado)
  VALUES (p_subasta_id, v_usuario, p_importe, 'valida')
  RETURNING id INTO v_oferta_id;

  UPDATE public.subastas
  SET oferta_actual = p_importe,
      estado = 'activa'
  WHERE id = p_subasta_id;

  IF v_usuario_anterior IS NOT NULL AND v_usuario_anterior <> v_usuario THEN
    INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
    VALUES (
      v_usuario_anterior,
      'Superaron tu oferta',
      'Hay una nueva oferta en una subasta en la que participaste.',
      'oferta_superada'
    );
  END IF;

  RETURN jsonb_build_object(
    'oferta_id', v_oferta_id,
    'importe', p_importe,
    'oferta_anterior_id', v_oferta_anterior
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.crear_subasta(
  p_producto_id BIGINT,
  p_precio_inicial NUMERIC,
  p_incremento_minimo NUMERIC,
  p_precio_reserva NUMERIC,
  p_fecha_inicio TIMESTAMPTZ,
  p_fecha_finalizacion TIMESTAMPTZ
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario UUID := auth.uid();
  v_producto public.productos%ROWTYPE;
  v_subasta_id BIGINT;
BEGIN
  IF v_usuario IS NULL OR NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para publicar subastas.';
  END IF;
  IF p_precio_inicial IS NULL OR p_incremento_minimo IS NULL
    OR p_fecha_inicio IS NULL OR p_fecha_finalizacion IS NULL
    OR p_precio_inicial <= 0 OR p_incremento_minimo <= 0
    OR p_fecha_inicio <= NOW()
    OR p_fecha_finalizacion <= p_fecha_inicio
    OR (p_precio_reserva IS NOT NULL AND p_precio_reserva < p_precio_inicial) THEN
    RAISE EXCEPTION 'Revisá los precios y fechas de la subasta.';
  END IF;

  SELECT * INTO v_producto
  FROM public.productos
  WHERE id = p_producto_id
  FOR UPDATE;
  IF NOT FOUND OR NOT v_producto.disponible
    OR NOT v_producto.en_venta OR v_producto.subastada
    OR v_producto.cantidad_stock - v_producto.cantidad_reservada < 1 THEN
    RAISE EXCEPTION 'La carta no está disponible para subasta.';
  END IF;

  INSERT INTO public.subastas (
    producto_id, vendedor_id, precio_inicial, incremento_minimo,
    oferta_actual, precio_reserva, fecha_inicio, fecha_finalizacion, estado
  )
  VALUES (
    p_producto_id, v_usuario, p_precio_inicial, p_incremento_minimo,
    p_precio_inicial, p_precio_reserva, p_fecha_inicio, p_fecha_finalizacion, 'programada'
  )
  RETURNING id INTO v_subasta_id;

  UPDATE public.productos
  SET en_venta = FALSE, subastada = TRUE
  WHERE id = p_producto_id;

  RETURN v_subasta_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_subasta(p_subasta_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subasta public.subastas%ROWTYPE;
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para cancelar subastas.';
  END IF;

  SELECT * INTO v_subasta
  FROM public.subastas WHERE id = p_subasta_id FOR UPDATE;
  IF NOT FOUND OR v_subasta.estado NOT IN ('programada', 'activa') THEN
    RAISE EXCEPTION 'La subasta no se puede cancelar.';
  END IF;

  UPDATE public.subastas SET estado = 'cancelada' WHERE id = p_subasta_id;
  UPDATE public.ofertas SET estado = 'anulada'
  WHERE subasta_id = p_subasta_id AND estado IN ('valida', 'superada');
  UPDATE public.productos
  SET subastada = FALSE,
      en_venta = disponible AND cantidad_stock > cantidad_reservada
  WHERE id = v_subasta.producto_id;

  INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
  SELECT DISTINCT usuario_id, 'Subasta cancelada', 'La subasta en la que participaste fue cancelada.', 'subasta_cancelada'
  FROM public.ofertas
  WHERE subasta_id = p_subasta_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.actualizar_producto_admin(
  p_producto_id BIGINT,
  p_nombre TEXT,
  p_descripcion TEXT,
  p_jugador TEXT,
  p_equipo TEXT,
  p_coleccion TEXT,
  p_temporada TEXT,
  p_rareza TEXT,
  p_estado_conservacion TEXT,
  p_precio NUMERIC,
  p_cantidad_stock INTEGER,
  p_imagenes TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_producto public.productos%ROWTYPE;
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para editar productos.';
  END IF;
  SELECT * INTO v_producto FROM public.productos WHERE id = p_producto_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El producto no existe.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.subastas
    WHERE producto_id = p_producto_id AND estado IN ('programada', 'activa')
  ) THEN
    RAISE EXCEPTION 'No se puede editar una carta mientras está en subasta.';
  END IF;
  IF p_nombre IS NULL OR BTRIM(p_nombre) = ''
    OR p_precio IS NULL OR p_precio <= 0
    OR p_cantidad_stock IS NULL OR p_cantidad_stock < v_producto.cantidad_reservada THEN
    RAISE EXCEPTION 'Revisá el nombre, precio y stock. El stock no puede bajar de las unidades reservadas.';
  END IF;

  UPDATE public.productos SET
    nombre = BTRIM(p_nombre),
    descripcion = p_descripcion,
    jugador = p_jugador,
    equipo = p_equipo,
    coleccion = p_coleccion,
    temporada = p_temporada,
    rareza = p_rareza,
    estado_conservacion = p_estado_conservacion,
    precio = p_precio,
    cantidad_stock = p_cantidad_stock,
    imagenes = COALESCE(p_imagenes, '{}'::TEXT[]),
    disponible = TRUE,
    en_venta = TRUE,
    subastada = FALSE
  WHERE id = p_producto_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.desactivar_producto_admin(p_producto_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para desactivar productos.';
  END IF;
  PERFORM 1 FROM public.productos WHERE id = p_producto_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El producto no existe.'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.subastas
    WHERE producto_id = p_producto_id AND estado IN ('programada', 'activa')
  ) THEN
    RAISE EXCEPTION 'Cancelá la subasta antes de desactivar la carta.';
  END IF;
  UPDATE public.productos
  SET disponible = FALSE, en_venta = FALSE, subastada = FALSE
  WHERE id = p_producto_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.crear_pedido(
  p_lineas JSONB,
  p_datos_entrega JSONB,
  p_medio_pago TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usuario UUID := auth.uid();
  v_linea RECORD;
  v_producto public.productos%ROWTYPE;
  v_subtotal NUMERIC(12,2) := 0;
  v_pedido_id BIGINT;
  v_numero_pedido VARCHAR(30);
  v_cantidad INTEGER;
  v_precio NUMERIC(12,2);
BEGIN
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Debés iniciar sesión para comprar.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = v_usuario
      AND COALESCE(nombre, '') <> ''
      AND COALESCE(apellido, '') <> ''
      AND COALESCE(correo, '') <> ''
      AND COALESCE(telefono, '') <> ''
      AND fecha_nacimiento IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Completá nombre, apellido, correo, teléfono y fecha de nacimiento en tu perfil.';
  END IF;
  IF p_lineas IS NULL OR jsonb_typeof(p_lineas) <> 'array' THEN
    RAISE EXCEPTION 'El carrito está vacío.';
  END IF;
  IF jsonb_array_length(p_lineas) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío.';
  END IF;
  IF p_medio_pago IS NULL OR p_medio_pago NOT IN ('mercado_pago', 'transferencia', 'efectivo') THEN
    RAISE EXCEPTION 'El medio de pago no es válido.';
  END IF;
  IF COALESCE(p_datos_entrega->>'nombre_receptor', '') = ''
    OR COALESCE(p_datos_entrega->>'telefono_receptor', '') = ''
    OR COALESCE(p_datos_entrega->>'direccion_envio', '') = ''
    OR COALESCE(p_datos_entrega->>'localidad', '') = ''
    OR COALESCE(p_datos_entrega->>'codigo_postal', '') = '' THEN
    RAISE EXCEPTION 'Completá todos los datos de entrega.';
  END IF;

  FOR v_linea IN
    SELECT (linea->>'producto_id')::BIGINT AS producto_id,
           SUM((linea->>'cantidad')::INTEGER)::INTEGER AS cantidad
    FROM jsonb_array_elements(p_lineas) AS linea
    GROUP BY (linea->>'producto_id')::BIGINT
    ORDER BY (linea->>'producto_id')::BIGINT
  LOOP
    IF v_linea.cantidad < 1 THEN
      RAISE EXCEPTION 'La cantidad solicitada no es válida.';
    END IF;
    SELECT * INTO v_producto
    FROM public.productos
    WHERE id = v_linea.producto_id
    FOR UPDATE;
    IF NOT FOUND OR NOT v_producto.disponible
      OR NOT v_producto.en_venta OR v_producto.subastada
      OR v_producto.cantidad_stock - v_producto.cantidad_reservada < v_linea.cantidad THEN
      RAISE EXCEPTION 'Una carta ya no está disponible o no tiene stock suficiente.';
    END IF;
    v_subtotal := v_subtotal + (v_producto.precio * v_linea.cantidad);
  END LOOP;

  IF v_subtotal <= 0 THEN
    RAISE EXCEPTION 'El importe del pedido no es válido.';
  END IF;

  v_numero_pedido := '1V1-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 12));
  INSERT INTO public.pedidos (
    usuario_id, numero_pedido, tipo, estado, subtotal, costo_envio, total,
    nombre_receptor, telefono_receptor, direccion_envio, localidad, codigo_postal
  )
  VALUES (
    v_usuario, v_numero_pedido, 'compra_directa', 'pendiente_pago', v_subtotal, 0, v_subtotal,
    p_datos_entrega->>'nombre_receptor',
    p_datos_entrega->>'telefono_receptor',
    p_datos_entrega->>'direccion_envio',
    p_datos_entrega->>'localidad',
    p_datos_entrega->>'codigo_postal'
  )
  RETURNING id INTO v_pedido_id;

  FOR v_linea IN
    SELECT (linea->>'producto_id')::BIGINT AS producto_id,
           SUM((linea->>'cantidad')::INTEGER)::INTEGER AS cantidad
    FROM jsonb_array_elements(p_lineas) AS linea
    GROUP BY (linea->>'producto_id')::BIGINT
    ORDER BY (linea->>'producto_id')::BIGINT
  LOOP
    SELECT * INTO v_producto FROM public.productos WHERE id = v_linea.producto_id FOR UPDATE;
    v_cantidad := v_linea.cantidad;
    v_precio := v_producto.precio;
    INSERT INTO public.detalles_pedido (
      pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal
    )
    VALUES (
      v_pedido_id, v_producto.id, v_producto.nombre, v_cantidad, v_precio, v_precio * v_cantidad
    );
    UPDATE public.productos
    SET cantidad_reservada = cantidad_reservada + v_cantidad
    WHERE id = v_producto.id;
  END LOOP;

  INSERT INTO public.pagos (pedido_id, medio_pago, estado, importe)
  VALUES (v_pedido_id, p_medio_pago, 'pendiente', v_subtotal);

  RETURN jsonb_build_object('id', v_pedido_id, 'numero_pedido', v_numero_pedido, 'total', v_subtotal);
END;
$$;

CREATE OR REPLACE FUNCTION public.administrar_pedido(p_pedido_id BIGINT, p_estado TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos%ROWTYPE;
  v_medio TEXT;
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para actualizar pedidos.';
  END IF;
  IF p_estado NOT IN ('confirmado', 'preparando', 'enviado', 'entregado', 'cancelado') THEN
    RAISE EXCEPTION 'El estado solicitado no es válido.';
  END IF;

  SELECT * INTO v_pedido FROM public.pedidos WHERE id = p_pedido_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El pedido no existe.'; END IF;

  IF p_estado = 'confirmado' THEN
    SELECT medio_pago INTO v_medio FROM public.pagos
    WHERE pedido_id = p_pedido_id AND estado = 'pendiente'
    ORDER BY id DESC LIMIT 1 FOR UPDATE;
    IF v_medio IS NULL OR v_medio = 'mercado_pago' THEN
      RAISE EXCEPTION 'Mercado Pago sólo puede confirmarse mediante un webhook validado.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.detalles_pedido d
      JOIN public.productos p ON p.id = d.producto_id
      WHERE d.pedido_id = p_pedido_id
        AND (p.cantidad_stock < d.cantidad OR p.cantidad_reservada < d.cantidad)
    ) THEN
      RAISE EXCEPTION 'No se pudo confirmar la reserva de stock.';
    END IF;
    UPDATE public.pagos
    SET estado = 'aprobado', fecha_pago = NOW()
    WHERE pedido_id = p_pedido_id AND estado = 'pendiente';
    UPDATE public.productos p
    SET cantidad_stock = p.cantidad_stock - d.cantidad,
        cantidad_reservada = p.cantidad_reservada - d.cantidad
    FROM public.detalles_pedido d
    WHERE d.pedido_id = p_pedido_id AND d.producto_id = p.id;
  ELSIF p_estado = 'cancelado' AND v_pedido.estado <> 'cancelado' THEN
    IF EXISTS (SELECT 1 FROM public.pagos WHERE pedido_id = p_pedido_id AND estado = 'aprobado') THEN
      RAISE EXCEPTION 'El pago está confirmado; la devolución debe gestionarse manualmente.';
    END IF;
    UPDATE public.productos p
    SET cantidad_reservada = p.cantidad_reservada - d.cantidad
    FROM public.detalles_pedido d
    WHERE d.pedido_id = p_pedido_id AND d.producto_id = p.id
      AND p.cantidad_reservada >= d.cantidad;
    UPDATE public.pagos SET estado = 'cancelado'
    WHERE pedido_id = p_pedido_id AND estado = 'pendiente';
  ELSIF p_estado IN ('preparando', 'enviado', 'entregado')
    AND v_pedido.estado NOT IN ('confirmado', 'preparando', 'enviado') THEN
    RAISE EXCEPTION 'El pedido debe estar pagado antes de avanzar su preparación.';
  END IF;

  UPDATE public.pedidos SET estado = p_estado WHERE id = p_pedido_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.contar_ofertas_subasta(p_subasta_id BIGINT)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*) FROM public.ofertas
  WHERE subasta_id = p_subasta_id AND estado IN ('valida', 'superada');
$$;

CREATE OR REPLACE FUNCTION public.registrar_pago_validado(
  p_pedido_id BIGINT,
  p_identificador_externo TEXT,
  p_importe NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos%ROWTYPE;
  v_pago public.pagos%ROWTYPE;
BEGIN
  SELECT * INTO v_pedido
  FROM public.pedidos WHERE id = p_pedido_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'El pedido no existe.'; END IF;

  SELECT * INTO v_pago
  FROM public.pagos
  WHERE pedido_id = p_pedido_id AND medio_pago = 'mercado_pago'
    AND (
      estado IN ('pendiente', 'cancelado')
      OR (estado = 'aprobado' AND identificador_externo = p_identificador_externo)
    )
  ORDER BY id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_pago.importe <> p_importe OR v_pedido.total <> p_importe THEN
    RAISE EXCEPTION 'El importe confirmado no coincide con el pedido.';
  END IF;
  IF v_pago.estado = 'aprobado' THEN RETURN; END IF;
  IF v_pedido.estado NOT IN ('pendiente_pago', 'cancelado') THEN
    RAISE EXCEPTION 'El pedido no está pendiente de pago.';
  END IF;

  IF v_pedido.estado = 'cancelado' THEN
    PERFORM 1
    FROM public.productos p
    JOIN public.detalles_pedido d ON d.producto_id = p.id
    WHERE d.pedido_id = p_pedido_id
    ORDER BY p.id
    FOR UPDATE OF p;

    IF EXISTS (
      SELECT 1 FROM public.detalles_pedido d
      LEFT JOIN public.productos p ON p.id = d.producto_id
      WHERE d.pedido_id = p_pedido_id
        AND (p.id IS NULL OR p.cantidad_stock - p.cantidad_reservada < d.cantidad)
    ) THEN
      UPDATE public.pagos
      SET estado = 'aprobado', identificador_externo = p_identificador_externo, fecha_pago = NOW()
      WHERE id = v_pago.id;
      INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
      VALUES (
        v_pedido.usuario_id,
        'Pago recibido: contactanos',
        'El pago se aprobó luego de cancelarse el pedido y ya no hay stock disponible. Contactanos para resolverlo.',
        'pago_requiere_revision'
      );
      RETURN;
    END IF;

    UPDATE public.productos p
    SET cantidad_stock = p.cantidad_stock - d.cantidad
    FROM public.detalles_pedido d
    WHERE d.pedido_id = p_pedido_id AND d.producto_id = p.id;
    UPDATE public.pagos
    SET estado = 'aprobado', identificador_externo = p_identificador_externo, fecha_pago = NOW()
    WHERE id = v_pago.id;
    UPDATE public.pedidos SET estado = 'confirmado' WHERE id = p_pedido_id;
    UPDATE public.ganadores_subasta SET estado_pago = 'pagado' WHERE pedido_id = p_pedido_id;
    INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
    VALUES (v_pedido.usuario_id, 'Pago confirmado', 'Tu pago fue confirmado y el pedido quedó registrado.', 'pago_confirmado');
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.detalles_pedido d
    JOIN public.productos p ON p.id = d.producto_id
    WHERE d.pedido_id = p_pedido_id
      AND (p.cantidad_stock < d.cantidad OR p.cantidad_reservada < d.cantidad)
  ) THEN
    RAISE EXCEPTION 'No se pudo confirmar la reserva de stock.';
  END IF;

  UPDATE public.productos p
  SET cantidad_stock = p.cantidad_stock - d.cantidad,
      cantidad_reservada = p.cantidad_reservada - d.cantidad
  FROM public.detalles_pedido d
  WHERE d.pedido_id = p_pedido_id AND d.producto_id = p.id;

  IF EXISTS (
    SELECT 1 FROM public.detalles_pedido d
    JOIN public.productos p ON p.id = d.producto_id
    WHERE d.pedido_id = p_pedido_id
      AND (p.cantidad_stock < 0 OR p.cantidad_reservada < 0)
  ) THEN
    RAISE EXCEPTION 'No se pudo confirmar la reserva de stock.';
  END IF;

  UPDATE public.pagos
  SET estado = 'aprobado',
      identificador_externo = p_identificador_externo,
      fecha_pago = NOW()
  WHERE id = v_pago.id;
  UPDATE public.pedidos SET estado = 'confirmado' WHERE id = p_pedido_id;
  INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
  VALUES (v_pedido.usuario_id, 'Pago confirmado', 'Tu pago fue confirmado y el pedido está en preparación.', 'pago_confirmado');
END;
$$;

CREATE OR REPLACE FUNCTION public.cancelar_pedidos_vencidos()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pedido RECORD;
  v_total INTEGER := 0;
BEGIN
  FOR v_pedido IN
    SELECT p.id, p.usuario_id
    FROM public.pedidos p
    LEFT JOIN public.ganadores_subasta g ON g.pedido_id = p.id
    WHERE p.estado = 'pendiente_pago'
      AND COALESCE(g.fecha_limite_pago, p.fecha_creacion + INTERVAL '72 hours') <= NOW()
    ORDER BY p.id
    FOR UPDATE OF p SKIP LOCKED
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.detalles_pedido d
      JOIN public.productos p ON p.id = d.producto_id
      WHERE d.pedido_id = v_pedido.id AND p.cantidad_reservada < d.cantidad
    ) THEN
      RAISE EXCEPTION 'No se pudo liberar la reserva del pedido %.', v_pedido.id;
    END IF;
    UPDATE public.productos p
    SET cantidad_reservada = p.cantidad_reservada - d.cantidad
    FROM public.detalles_pedido d
    WHERE d.pedido_id = v_pedido.id AND d.producto_id = p.id;
    UPDATE public.pagos SET estado = 'cancelado'
    WHERE pedido_id = v_pedido.id AND estado = 'pendiente';
    UPDATE public.pedidos SET estado = 'cancelado' WHERE id = v_pedido.id;
    UPDATE public.ganadores_subasta SET estado_pago = 'vencido'
    WHERE pedido_id = v_pedido.id AND estado_pago = 'pendiente';
    INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
    VALUES (v_pedido.usuario_id, 'Venció el plazo de pago', 'El pedido pendiente fue cancelado y su reserva de stock se liberó.', 'pago_vencido');
    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalizar_subastas_vencidas()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subasta RECORD;
  v_oferta RECORD;
  v_pedido_id BIGINT;
  v_numero_pedido VARCHAR(30);
  v_total INTEGER := 0;
BEGIN
  PERFORM public.cancelar_pedidos_vencidos();

  FOR v_subasta IN
    SELECT * FROM public.subastas
    WHERE estado IN ('programada', 'activa')
      AND fecha_finalizacion <= NOW()
    ORDER BY id
    FOR UPDATE SKIP LOCKED
  LOOP
    SELECT id, usuario_id, importe_ofertado INTO v_oferta
    FROM public.ofertas
    WHERE subasta_id = v_subasta.id AND estado IN ('valida', 'superada')
    ORDER BY importe_ofertado DESC, fecha_oferta DESC
    LIMIT 1;

    IF v_oferta.id IS NULL
      OR (v_subasta.precio_reserva IS NOT NULL AND v_oferta.importe_ofertado < v_subasta.precio_reserva) THEN
      UPDATE public.subastas SET estado = 'sin_ganador' WHERE id = v_subasta.id;
      UPDATE public.productos SET subastada = FALSE, en_venta = TRUE
      WHERE id = v_subasta.producto_id;
    ELSE
      UPDATE public.subastas
      SET estado = 'finalizada',
          ganador_id = v_oferta.usuario_id,
          oferta_ganadora_id = v_oferta.id
      WHERE id = v_subasta.id;

      INSERT INTO public.ganadores_subasta (
        subasta_id, usuario_id, oferta_id, importe_final, estado_pago, fecha_limite_pago
      )
      VALUES (
        v_subasta.id, v_oferta.usuario_id, v_oferta.id, v_oferta.importe_ofertado,
        'pendiente', NOW() + INTERVAL '72 hours'
      )
      ON CONFLICT (subasta_id) DO NOTHING;

      v_numero_pedido := '1V1-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 12));
      INSERT INTO public.pedidos (
        usuario_id, numero_pedido, tipo, estado, subtotal, costo_envio, total,
        nombre_receptor, telefono_receptor
      )
      SELECT v_oferta.usuario_id, v_numero_pedido, 'subasta', 'pendiente_pago',
             v_oferta.importe_ofertado, 0, v_oferta.importe_ofertado,
             u.nombre || ' ' || u.apellido, u.telefono
      FROM public.usuarios u WHERE u.id = v_oferta.usuario_id
      RETURNING id INTO v_pedido_id;

      INSERT INTO public.detalles_pedido (
        pedido_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal
      )
      SELECT v_pedido_id, p.id, p.nombre, 1, v_oferta.importe_ofertado, v_oferta.importe_ofertado
      FROM public.productos p WHERE p.id = v_subasta.producto_id;

      UPDATE public.productos SET cantidad_reservada = cantidad_reservada + 1
      WHERE id = v_subasta.producto_id AND cantidad_stock - cantidad_reservada >= 1;

      INSERT INTO public.pagos (pedido_id, medio_pago, estado, importe)
      VALUES (v_pedido_id, 'transferencia', 'pendiente', v_oferta.importe_ofertado);
      UPDATE public.ganadores_subasta SET pedido_id = v_pedido_id
      WHERE subasta_id = v_subasta.id;

      INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
      VALUES (v_oferta.usuario_id, 'Ganaste la subasta', 'Tu pedido ya está creado y pendiente de pago.', 'subasta_ganada');

      INSERT INTO public.notificaciones (usuario_id, titulo, mensaje, tipo)
      SELECT DISTINCT usuario_id, 'La subasta finalizó', 'La subasta en la que participaste ya finalizó.', 'subasta_finalizada'
      FROM public.ofertas
      WHERE subasta_id = v_subasta.id AND usuario_id <> v_oferta.usuario_id
      ON CONFLICT DO NOTHING;
    END IF;
    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END;
$$;

ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalles_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subastas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ofertas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ganadores_subasta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.envios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS usuarios_lectura_propios ON public.usuarios;
CREATE POLICY usuarios_lectura_propios ON public.usuarios
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.es_administrador());
DROP POLICY IF EXISTS usuarios_actualizar_propios ON public.usuarios;
CREATE POLICY usuarios_actualizar_propios ON public.usuarios
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.es_administrador())
  WITH CHECK (id = auth.uid() OR public.es_administrador());

REVOKE UPDATE ON public.usuarios FROM authenticated;
REVOKE UPDATE (es_admin) ON public.usuarios FROM authenticated;
REVOKE UPDATE (correo) ON public.usuarios FROM authenticated;
GRANT UPDATE (nombre, apellido, telefono, fecha_nacimiento) ON public.usuarios TO authenticated;

DROP POLICY IF EXISTS productos_lectura_publica ON public.productos;
CREATE POLICY productos_lectura_publica ON public.productos
  FOR SELECT TO anon, authenticated
  USING (
    public.es_administrador()
    OR (disponible = TRUE AND (
      (en_venta = TRUE AND subastada = FALSE AND cantidad_stock > cantidad_reservada)
      OR subastada = TRUE
    ))
  );
DROP POLICY IF EXISTS productos_admin_insertar ON public.productos;
CREATE POLICY productos_admin_insertar ON public.productos
  FOR INSERT TO authenticated WITH CHECK (public.es_administrador());
DROP POLICY IF EXISTS productos_admin_actualizar ON public.productos;
CREATE POLICY productos_admin_actualizar ON public.productos
  FOR UPDATE TO authenticated
  USING (public.es_administrador()) WITH CHECK (public.es_administrador());
DROP POLICY IF EXISTS productos_admin_eliminar ON public.productos;
CREATE POLICY productos_admin_eliminar ON public.productos
  FOR DELETE TO authenticated USING (public.es_administrador());

DROP POLICY IF EXISTS subastas_lectura_publica ON public.subastas;
CREATE POLICY subastas_lectura_publica ON public.subastas
  FOR SELECT TO anon, authenticated USING (TRUE);
DROP POLICY IF EXISTS subastas_admin_gestion ON public.subastas;
CREATE POLICY subastas_admin_gestion ON public.subastas
  FOR ALL TO authenticated
  USING (public.es_administrador()) WITH CHECK (public.es_administrador());

DROP POLICY IF EXISTS ofertas_lectura_propia ON public.ofertas;
CREATE POLICY ofertas_lectura_propia ON public.ofertas
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid() OR public.es_administrador());

DROP POLICY IF EXISTS pedidos_lectura_propios ON public.pedidos;
CREATE POLICY pedidos_lectura_propios ON public.pedidos
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid() OR public.es_administrador());
DROP POLICY IF EXISTS pedidos_admin_actualizar ON public.pedidos;
CREATE POLICY pedidos_admin_actualizar ON public.pedidos
  FOR UPDATE TO authenticated
  USING (public.es_administrador()) WITH CHECK (public.es_administrador());

DROP POLICY IF EXISTS detalles_lectura_propios ON public.detalles_pedido;
CREATE POLICY detalles_lectura_propios ON public.detalles_pedido
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pedidos p
    WHERE p.id = pedido_id AND (p.usuario_id = auth.uid() OR public.es_administrador())
  ));

DROP POLICY IF EXISTS pagos_lectura_propios ON public.pagos;
CREATE POLICY pagos_lectura_propios ON public.pagos
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pedidos p
    WHERE p.id = pedido_id AND (p.usuario_id = auth.uid() OR public.es_administrador())
  ));
DROP POLICY IF EXISTS pagos_admin_actualizar ON public.pagos;
CREATE POLICY pagos_admin_actualizar ON public.pagos
  FOR UPDATE TO authenticated USING (public.es_administrador()) WITH CHECK (public.es_administrador());

DROP POLICY IF EXISTS ganadores_lectura_propia ON public.ganadores_subasta;
CREATE POLICY ganadores_lectura_propia ON public.ganadores_subasta
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid() OR public.es_administrador());

DROP POLICY IF EXISTS envios_lectura_propios ON public.envios;
CREATE POLICY envios_lectura_propios ON public.envios
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.pedidos p
    WHERE p.id = pedido_id AND (p.usuario_id = auth.uid() OR public.es_administrador())
  ));
DROP POLICY IF EXISTS envios_admin_gestion ON public.envios;
CREATE POLICY envios_admin_gestion ON public.envios
  FOR ALL TO authenticated
  USING (public.es_administrador()) WITH CHECK (public.es_administrador());

DROP POLICY IF EXISTS notificaciones_lectura_propias ON public.notificaciones;
CREATE POLICY notificaciones_lectura_propias ON public.notificaciones
  FOR SELECT TO authenticated USING (usuario_id = auth.uid() OR public.es_administrador());
DROP POLICY IF EXISTS notificaciones_marcar_propias ON public.notificaciones;
CREATE POLICY notificaciones_marcar_propias ON public.notificaciones
  FOR UPDATE TO authenticated
  USING (usuario_id = auth.uid() OR public.es_administrador())
  WITH CHECK (usuario_id = auth.uid() OR public.es_administrador());

CREATE INDEX IF NOT EXISTS productos_disponibilidad_directa
  ON public.productos(disponible, en_venta, subastada);
CREATE INDEX IF NOT EXISTS productos_stock_reservado
  ON public.productos(cantidad_stock, cantidad_reservada);
CREATE INDEX IF NOT EXISTS subastas_por_estado_y_cierre
  ON public.subastas(estado, fecha_finalizacion);
CREATE INDEX IF NOT EXISTS pedidos_pendientes_pago
  ON public.pedidos(estado, fecha_creacion);

GRANT EXECUTE ON FUNCTION public.es_administrador() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.realizar_oferta(BIGINT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.realizar_oferta(BIGINT, NUMERIC) TO authenticated;
REVOKE ALL ON FUNCTION public.crear_subasta(BIGINT, NUMERIC, NUMERIC, NUMERIC, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_subasta(BIGINT, NUMERIC, NUMERIC, NUMERIC, TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;
REVOKE ALL ON FUNCTION public.cancelar_subasta(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancelar_subasta(BIGINT) TO authenticated;
REVOKE ALL ON FUNCTION public.actualizar_producto_admin(BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.actualizar_producto_admin(BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, INTEGER, TEXT[]) TO authenticated;
REVOKE ALL ON FUNCTION public.desactivar_producto_admin(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.desactivar_producto_admin(BIGINT) TO authenticated;
REVOKE ALL ON FUNCTION public.crear_pedido(JSONB, JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_pedido(JSONB, JSONB, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.administrar_pedido(BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.administrar_pedido(BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.contar_ofertas_subasta(BIGINT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hora_servidor() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.finalizar_subastas_vencidas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_subastas_vencidas() TO service_role;
REVOKE ALL ON FUNCTION public.cancelar_pedidos_vencidos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_pedidos_vencidos() TO service_role;
REVOKE ALL ON FUNCTION public.registrar_pago_validado(BIGINT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_pago_validado(BIGINT, TEXT, NUMERIC) TO service_role;

GRANT SELECT ON public.productos, public.subastas TO anon, authenticated;
GRANT SELECT ON public.usuarios, public.pedidos, public.detalles_pedido, public.pagos,
  public.ofertas, public.ganadores_subasta, public.envios, public.notificaciones TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.productos TO authenticated;
REVOKE UPDATE ON public.notificaciones FROM authenticated;
GRANT UPDATE (leida) ON public.notificaciones TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.subastas;
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END IF;
END;
$$;

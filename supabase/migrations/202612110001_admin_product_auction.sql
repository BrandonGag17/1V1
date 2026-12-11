CREATE OR REPLACE FUNCTION public.crear_producto_admin(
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
  p_imagenes TEXT[],
  p_modo_subasta BOOLEAN,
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
  v_producto_id BIGINT;
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para crear productos.';
  END IF;

  IF p_nombre IS NULL OR BTRIM(p_nombre) = ''
    OR p_precio IS NULL OR p_precio <= 0
    OR p_cantidad_stock IS NULL OR p_cantidad_stock < 1 THEN
    RAISE EXCEPTION 'Revisá el nombre, precio y stock del producto.';
  END IF;

  IF p_modo_subasta IS TRUE AND (
    p_precio_inicial IS NULL OR p_incremento_minimo IS NULL
    OR p_fecha_inicio IS NULL OR p_fecha_finalizacion IS NULL
    OR p_precio_inicial <= 0 OR p_incremento_minimo <= 0
    OR p_fecha_inicio <= NOW()
    OR p_fecha_finalizacion <= p_fecha_inicio
    OR (p_precio_reserva IS NOT NULL AND p_precio_reserva < p_precio_inicial)
  ) THEN
    RAISE EXCEPTION 'Revisá los precios y fechas de la subasta.';
  END IF;

  INSERT INTO public.productos (
    nombre, descripcion, jugador, equipo, coleccion, temporada, rareza,
    estado_conservacion, precio, cantidad_stock, imagenes,
    disponible, en_venta, subastada
  )
  VALUES (
    BTRIM(p_nombre), p_descripcion, p_jugador, p_equipo, p_coleccion,
    p_temporada, p_rareza, p_estado_conservacion, p_precio,
    p_cantidad_stock, COALESCE(p_imagenes, '{}'::TEXT[]),
    TRUE, TRUE, FALSE
  )
  RETURNING id INTO v_producto_id;

  IF p_modo_subasta IS TRUE THEN
    PERFORM public.crear_subasta(
      v_producto_id,
      p_precio_inicial,
      p_incremento_minimo,
      p_precio_reserva,
      p_fecha_inicio,
      p_fecha_finalizacion
    );
  END IF;

  RETURN v_producto_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.actualizar_producto_admin_completo(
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
  p_imagenes TEXT[],
  p_modo_subasta BOOLEAN,
  p_precio_inicial NUMERIC,
  p_incremento_minimo NUMERIC,
  p_precio_reserva NUMERIC,
  p_fecha_inicio TIMESTAMPTZ,
  p_fecha_finalizacion TIMESTAMPTZ
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.es_administrador() THEN
    RAISE EXCEPTION 'No tenés permisos para editar productos.';
  END IF;

  IF p_modo_subasta IS TRUE AND (
    p_precio_inicial IS NULL OR p_incremento_minimo IS NULL
    OR p_fecha_inicio IS NULL OR p_fecha_finalizacion IS NULL
    OR p_precio_inicial <= 0 OR p_incremento_minimo <= 0
    OR p_fecha_inicio <= NOW()
    OR p_fecha_finalizacion <= p_fecha_inicio
    OR (p_precio_reserva IS NOT NULL AND p_precio_reserva < p_precio_inicial)
  ) THEN
    RAISE EXCEPTION 'Revisá los precios y fechas de la subasta.';
  END IF;

  PERFORM public.actualizar_producto_admin(
    p_producto_id,
    p_nombre,
    p_descripcion,
    p_jugador,
    p_equipo,
    p_coleccion,
    p_temporada,
    p_rareza,
    p_estado_conservacion,
    p_precio,
    p_cantidad_stock,
    p_imagenes
  );

  IF p_modo_subasta IS TRUE THEN
    PERFORM public.crear_subasta(
      p_producto_id,
      p_precio_inicial,
      p_incremento_minimo,
      p_precio_reserva,
      p_fecha_inicio,
      p_fecha_finalizacion
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.crear_producto_admin(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  NUMERIC, INTEGER, TEXT[], BOOLEAN, NUMERIC, NUMERIC,
  NUMERIC, TIMESTAMPTZ, TIMESTAMPTZ
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.actualizar_producto_admin_completo(
  BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
  NUMERIC, INTEGER, TEXT[], BOOLEAN, NUMERIC, NUMERIC,
  NUMERIC, TIMESTAMPTZ, TIMESTAMPTZ
) TO authenticated;

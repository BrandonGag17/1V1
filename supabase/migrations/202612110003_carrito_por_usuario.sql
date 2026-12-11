CREATE TABLE IF NOT EXISTS public.carritos (
  usuario_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  producto_id BIGINT NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usuario_id, producto_id)
);

ALTER TABLE public.carritos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS carritos_lectura_propios ON public.carritos;
CREATE POLICY carritos_lectura_propios ON public.carritos
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid());

DROP POLICY IF EXISTS carritos_insertar_propios ON public.carritos;
CREATE POLICY carritos_insertar_propios ON public.carritos
  FOR INSERT TO authenticated
  WITH CHECK (usuario_id = auth.uid());

DROP POLICY IF EXISTS carritos_actualizar_propios ON public.carritos;
CREATE POLICY carritos_actualizar_propios ON public.carritos
  FOR UPDATE TO authenticated
  USING (usuario_id = auth.uid())
  WITH CHECK (usuario_id = auth.uid());

DROP POLICY IF EXISTS carritos_eliminar_propios ON public.carritos;
CREATE POLICY carritos_eliminar_propios ON public.carritos
  FOR DELETE TO authenticated
  USING (usuario_id = auth.uid());

REVOKE ALL ON public.carritos FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.carritos TO authenticated;

CREATE OR REPLACE FUNCTION public.sincronizar_carrito_usuario(p_items JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_usuario UUID := auth.uid();
  v_item RECORD;
BEGIN
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'Debés iniciar sesión para guardar el carrito.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'El carrito no tiene un formato válido.';
  END IF;

  DELETE FROM public.carritos WHERE usuario_id = v_usuario;

  FOR v_item IN
    SELECT
      (item->>'producto_id')::BIGINT AS producto_id,
      SUM((item->>'cantidad')::INTEGER)::INTEGER AS cantidad
    FROM jsonb_array_elements(p_items) AS item
    GROUP BY (item->>'producto_id')::BIGINT
  LOOP
    IF v_item.producto_id IS NULL OR v_item.cantidad IS NULL OR v_item.cantidad < 1 THEN
      RAISE EXCEPTION 'El carrito contiene una cantidad o producto inválido.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.productos
      WHERE id = v_item.producto_id
        AND disponible = TRUE
        AND en_venta = TRUE
        AND subastada = FALSE
        AND cantidad_stock - cantidad_reservada >= v_item.cantidad
    ) THEN
      RAISE EXCEPTION 'Una carta ya no está disponible o no tiene stock suficiente.';
    END IF;

    INSERT INTO public.carritos (usuario_id, producto_id, cantidad)
    VALUES (v_usuario, v_item.producto_id, v_item.cantidad);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.sincronizar_carrito_usuario(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sincronizar_carrito_usuario(JSONB) TO authenticated;

ALTER TABLE public.ganadores_subasta
  ADD COLUMN IF NOT EXISTS correo_ganador_enviado_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correo_vendedor_enviado_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correo_ganador_error TEXT,
  ADD COLUMN IF NOT EXISTS correo_vendedor_error TEXT;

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
      VALUES (v_pedido_id, 'mercado_pago', 'pendiente', v_oferta.importe_ofertado);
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

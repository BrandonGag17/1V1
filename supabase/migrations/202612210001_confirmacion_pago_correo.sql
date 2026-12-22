ALTER TABLE public.pagos
  ADD COLUMN IF NOT EXISTS correo_confirmacion_enviado_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS correo_confirmacion_error TEXT;

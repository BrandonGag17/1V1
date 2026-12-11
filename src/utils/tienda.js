export const moneda = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

export function mensajeError(error) {
  return error?.message || 'Ocurrió un error inesperado.'
}

export function stockDisponible(producto) {
  return Math.max(0, Number(producto?.cantidad_stock || 0) - Number(producto?.cantidad_reservada || 0))
}

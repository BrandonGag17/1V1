import test from 'node:test'
import assert from 'node:assert/strict'
import { moneda, stockDisponible } from '../src/utils/tienda.js'

test('calcula el stock realmente disponible descontando reservas', () => {
  assert.equal(stockDisponible({ cantidad_stock: 3, cantidad_reservada: 2 }), 1)
  assert.equal(stockDisponible({ cantidad_stock: 1, cantidad_reservada: 4 }), 0)
})

test('formatea los importes en pesos argentinos sin decimales', () => {
  assert.equal(moneda.format(1250), '$ 1.250')
})

import { describe, expect, it } from 'vitest'
import { flujoOffline, type Flujo } from './sinConexion'

describe('flujoOffline', () => {
  it('formulario: sin conexión -> guardar -> guardado', () => {
    let s: Flujo = { fase: 'editando' }
    s = flujoOffline(s, { t: 'sin-conexion' })
    s = flujoOffline(s, { t: 'guardar' })
    expect(s).toEqual({ fase: 'guardando' })
    expect(flujoOffline(s, { t: 'guardado', id: 'a' })).toEqual({ fase: 'guardado', id: 'a' })
  })
  it('fallo al guardar vuelve a sin-conexion con error', () => {
    const s = flujoOffline({ fase: 'guardando' }, { t: 'fallo', error: 'x' })
    expect(s).toEqual({ fase: 'sin-conexion', error: 'x' })
  })
  it('lista: reintentar -> enviar -> fallo vuelve a reintento', () => {
    let s: Flujo = flujoOffline({ fase: 'lista' }, { t: 'reintentar', id: 'a' })
    s = flujoOffline(s, { t: 'enviar' })
    expect(s).toEqual({ fase: 'reenviando', id: 'a' })
    expect(flujoOffline(s, { t: 'fallo', error: 'x' })).toEqual({
      fase: 'reintento',
      id: 'a',
      error: 'x',
    })
  })
  it('volver sale de reintento a lista', () => {
    expect(flujoOffline({ fase: 'reintento', id: 'a' }, { t: 'volver' })).toEqual({ fase: 'lista' })
  })
  it('ignora eventos imposibles', () => {
    const s: Flujo = { fase: 'editando' }
    expect(flujoOffline(s, { t: 'guardado', id: 'a' })).toBe(s)
    expect(flujoOffline({ fase: 'lista' }, { t: 'enviar' })).toEqual({ fase: 'lista' })
  })
})

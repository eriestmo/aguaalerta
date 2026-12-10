import { supabase } from './supabase'
import type { Punto } from '../componentes/Mapa'

// Flujo RF-11 (pantallas 16, 17 y 18). Formulario: editando -> sin-conexion -> guardando -> guardado.
// Lista: lista -> reintento -> reenviando (el éxito navega fuera; el fallo vuelve a reintento).
export type Flujo =
  | { fase: 'editando' }
  | { fase: 'sin-conexion'; error?: string }
  | { fase: 'guardando' }
  | { fase: 'guardado'; id: string }
  | { fase: 'lista' }
  | { fase: 'reintento'; id: string; error?: string }
  | { fase: 'reenviando'; id: string }
export type Evento =
  | { t: 'sin-conexion' }
  | { t: 'guardar' }
  | { t: 'guardado'; id: string }
  | { t: 'reintentar'; id: string }
  | { t: 'enviar' }
  | { t: 'fallo'; error: string }
  | { t: 'volver' }

export function flujoOffline(s: Flujo, e: Evento): Flujo {
  switch (s.fase) {
    case 'editando':
      return e.t === 'sin-conexion' ? { fase: 'sin-conexion' } : s
    case 'sin-conexion':
      return e.t === 'guardar' ? { fase: 'guardando' } : s
    case 'guardando':
      if (e.t === 'guardado') return { fase: 'guardado', id: e.id }
      return e.t === 'fallo' ? { fase: 'sin-conexion', error: e.error } : s
    case 'lista':
      return e.t === 'reintentar' ? { fase: 'reintento', id: e.id } : s
    case 'reintento':
      if (e.t === 'volver') return { fase: 'lista' }
      return e.t === 'enviar' ? { fase: 'reenviando', id: s.id } : s
    case 'reenviando':
      return e.t === 'fallo' ? { fase: 'reintento', id: s.id, error: e.error } : s
    default:
      return s
  }
}

export interface FotoEnvio {
  archivo: Blob
  ext: string
  ruta?: string
}
export interface Borrador {
  solicitud: string
  usuario: string
  tipo: string
  descripcion: string
  senas: string
  punto: Punto | null
  fotos: FotoEnvio[]
  creado: number
}

export const esErrorDeRed = (e: unknown) =>
  !navigator.onLine ||
  /fetch|network|load failed|failed to load/i.test(String((e as Error)?.message ?? e))

export interface AsistidoExtra {
  medio: string
  nombre: string
  telefono: string
}
// Envío compartido por el formulario y el reintento. Muta foto.ruta para no resubir fotos ya subidas.
export async function enviarReporte(
  usuario: string,
  b: Omit<Borrador, 'usuario' | 'creado'>,
  asistido?: AsistidoExtra
) {
  for (const foto of b.fotos) {
    if (foto.ruta) continue
    const ruta = `${usuario}/${b.solicitud}/${crypto.randomUUID()}.${foto.ext}`
    const { error: fallo } = await supabase.storage.from('fotos').upload(ruta, foto.archivo, {
      contentType: foto.ext === 'jpg' ? 'image/jpeg' : 'image/png',
    })
    if (fallo) throw fallo
    foto.ruta = ruta
  }
  const parametros = {
    p_solicitud: b.solicitud,
    p_tipo: b.tipo,
    p_descripcion: b.descripcion,
    p_lat: b.punto?.[0] ?? null,
    p_lng: b.punto?.[1] ?? null,
    p_senas: b.senas,
  }
  const { data, error: fallo } = asistido
    ? await supabase.rpc('registrar_reporte_asistido', {
        ...parametros,
        p_medio: asistido.medio,
        p_nombre: asistido.nombre,
        p_telefono: asistido.telefono,
      })
    : await supabase.rpc('crear_reporte', { ...parametros, p_fotos: b.fotos.map((f) => f.ruta) })
  if (fallo || !data?.[0]) throw fallo || new Error('sin-confirmacion')
  return data[0] as { id: string; numero: string }
}

// IndexedDB nativa: un almacén de borradores con clave `solicitud`.
function almacen<T>(modo: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((ok, no) => {
    const abrir = indexedDB.open('aguaalerta', 1)
    abrir.onupgradeneeded = () =>
      abrir.result.createObjectStore('borradores', { keyPath: 'solicitud' })
    abrir.onerror = () => no(abrir.error)
    abrir.onsuccess = () => {
      const db = abrir.result
      try {
        const transaccion = db.transaction('borradores', modo)
        const peticion = op(transaccion.objectStore('borradores'))
        transaccion.oncomplete = () => {
          db.close()
          ok(peticion.result)
        }
        transaccion.onabort = () => {
          db.close()
          no(transaccion.error ?? peticion.error)
        }
      } catch (error) {
        db.close()
        no(error)
      }
    }
  })
}
export const guardarBorrador = (b: Borrador) => almacen('readwrite', (s) => s.put(b))
export const borrarBorrador = (solicitud: string) =>
  almacen('readwrite', (s) => s.delete(solicitud))
export const listarBorradores = (usuario: string) =>
  almacen<Borrador[]>('readonly', (s) => s.getAll()).then((l) =>
    l.filter((b) => b.usuario === usuario).sort((a, b) => b.creado - a.creado)
  )

import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSesion } from '../lib/sesion'
import { tipos, medios } from '../lib/formato'
import { ubicacionValida, validarFoto } from '../lib/validaciones'
import { Campo, ErrorAviso, PantallaEstado } from './UI'
import { enviarReporte, esErrorDeRed, flujoOffline, guardarBorrador } from '../lib/sinConexion'
import { MapaSelector } from './Mapa'
import { Icono } from './Icono'
import { enfocarError } from '../lib/formato'
import type { Punto } from './Mapa'
interface Foto {
  archivo: File
  ext: string
  vista: string
  ruta?: string
}
export function FormularioReporte({ asistido = false }: { asistido?: boolean }) {
  const { session } = useSesion()
  const navegar = useNavigate()
  const [solicitud] = useState(() => crypto.randomUUID())
  const enviando = useRef(false)
  const [flujo, dispatch] = useReducer(flujoOffline, { fase: 'editando' })
  const [tipo, setTipo] = useState(''),
    [descripcion, setDescripcion] = useState(''),
    [senas, setSenas] = useState('')
  const [nombre, setNombre] = useState(''),
    [telefono, setTelefono] = useState(''),
    [medio, setMedio] = useState('telefono')
  const [punto, setPunto] = useState<Punto | null>(null),
    [fotos, setFotos] = useState<Foto[]>([])
  const [errores, setErrores] = useState<Record<string, string>>({}),
    [error, setError] = useState(''),
    [errorFoto, setErrorFoto] = useState('')
  const [ocupado, setOcupado] = useState(false),
    [validando, setValidando] = useState(false)
  const vistas = useRef(new Set<string>())
  useEffect(
    () => () => {
      vistas.current.forEach(URL.revokeObjectURL)
    },
    []
  )
  async function adjuntar(archivos: FileList | null) {
    if (!archivos) return
    setValidando(true)
    setErrorFoto('')
    const nuevas: Foto[] = []
    try {
      for (const archivo of Array.from(archivos)) {
        if (fotos.length + nuevas.length >= 3) {
          setErrorFoto('Puede adjuntar hasta 3 fotografías')
          break
        }
        const ext = await validarFoto(archivo),
          vista = URL.createObjectURL(archivo)
        vistas.current.add(vista)
        nuevas.push({ archivo, ext, vista })
      }
    } catch (fallo) {
      setErrorFoto(fallo instanceof Error ? fallo.message : 'No se pudo cargar la fotografía')
    } finally {
      setFotos((previas) => [...previas, ...nuevas])
      setValidando(false)
    }
  }
  async function enviar(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    if (enviando.current || validando) return
    const fallos: Record<string, string> = {}
    if (!tipo) fallos.tipo = 'Seleccione el tipo de incidente'
    if (descripcion.trim().length < 3) fallos.descripcion = 'Escriba la descripción del incidente'
    if (!ubicacionValida(punto, senas))
      fallos.ubicacion = 'Indique la ubicación en el mapa o con señas'
    if (asistido && nombre.trim().length < 2) fallos.nombre = 'Escriba el nombre del vecino'
    if (asistido && telefono.trim().length < 8) fallos.telefono = 'Falta el teléfono de contacto'
    setErrores(fallos)
    if (Object.keys(fallos).length) {
      enfocarError()
      return
    }
    if (!asistido && !navigator.onLine) {
      dispatch({ t: 'sin-conexion' })
      return
    }
    enviando.current = true
    setOcupado(true)
    setError('')
    try {
      if (!session) throw new Error('sesion')
      const r = await enviarReporte(
        session.user.id,
        { solicitud, tipo, descripcion, senas, punto, fotos },
        asistido ? { medio, nombre, telefono } : undefined
      )
      navegar(asistido ? `/panel/reportes/${r.id}` : `/reportes/${r.id}/confirmacion`, {
        state: { numero: r.numero },
      })
    } catch (fallo) {
      if (!asistido && esErrorDeRed(fallo)) dispatch({ t: 'sin-conexion' })
      else setError('No se pudo confirmar el envío. Inténtelo de nuevo')
    } finally {
      enviando.current = false
      setOcupado(false)
    }
  }
  async function guardar() {
    dispatch({ t: 'guardar' })
    try {
      await guardarBorrador({
        solicitud,
        usuario: session!.user.id,
        tipo,
        descripcion,
        senas,
        punto,
        fotos: fotos.map(({ archivo, ext, ruta }) => ({ archivo, ext, ruta })),
        creado: Date.now(),
      })
      dispatch({ t: 'guardado', id: solicitud })
    } catch {
      dispatch({ t: 'fallo', error: 'No se pudo guardar en este dispositivo' })
    }
  }
  if (flujo.fase !== 'editando')
    return flujo.fase === 'guardado' ? (
      <PantallaEstado
        ok
        titulo="Reporte guardado"
        texto="El reporte sigue disponible al volver a abrir la app. Puede reintentar el envío desde Mis reportes."
        valor="En cola"
        pill="Sin conexión"
      >
        <Link className="btn btn-pri" to="/reportes" state={{ reintentar: flujo.id }}>
          Reintentar envío
        </Link>
        <Link className="btn btn-sec" to="/reportes">
          Volver a mis reportes
        </Link>
      </PantallaEstado>
    ) : (
      <PantallaEstado
        titulo="Sin conexión"
        texto="Puedes guardar el reporte con su descripción, fotos y ubicación en este dispositivo."
        valor="Sin enviar"
        pill="Sin conexión"
        aviso={flujo.fase === 'sin-conexion' ? (flujo.error ?? '') : ''}
      >
        <button
          className="btn btn-pri"
          disabled={flujo.fase === 'guardando'}
          onClick={() => void guardar()}
        >
          {flujo.fase === 'guardando' ? 'Guardando…' : 'Guardar en este dispositivo'}
        </button>
        <Link className="btn btn-sec" to="/reportes">
          Volver a mis reportes
        </Link>
      </PantallaEstado>
    )
  return (
    <>
      <header className="hd bar">
        {!asistido && (
          <Link className="ib" to="/reportes" aria-label="Volver a mis reportes">
            <Icono nombre="back" size={24} />
          </Link>
        )}
        <h1>{asistido ? 'Registrar reporte de un vecino' : 'Nuevo reporte'}</h1>
      </header>
      <form className="c col" onSubmit={enviar} noValidate>
        <fieldset disabled={ocupado} className="col">
          {asistido && (
            <>
              <div className="field">
                <label htmlFor="medio">Medio de recepción</label>
                <select
                  id="medio"
                  className="inp"
                  value={medio}
                  onChange={(e) => setMedio(e.target.value)}
                >
                  {Object.entries(medios)
                    .filter(([v]) => v !== 'app')
                    .map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                </select>
              </div>
              <Campo
                id="vecino"
                label="Nombre del vecino"
                maxLength={120}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                error={errores.nombre}
              />
              <Campo
                id="contacto"
                label="Teléfono de contacto"
                type="tel"
                maxLength={30}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                error={errores.telefono}
              />
            </>
          )}
          <div className="field">
            <label htmlFor="tipo">{asistido ? 'Tipo de incidente' : '¿Qué pasa?'}</label>
            <select
              id="tipo"
              className="inp"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              aria-invalid={Boolean(errores.tipo)}
              aria-describedby={errores.tipo ? 'tipo-error' : undefined}
            >
              <option value="">Seleccione el tipo de incidente</option>
              {Object.entries(tipos).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
            {errores.tipo && (
              <p className="err" id="tipo-error">
                {errores.tipo}
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="descripcion">Descripción</label>
            <textarea
              id="descripcion"
              className="inp area"
              rows={4}
              maxLength={1000}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              aria-invalid={Boolean(errores.descripcion)}
              aria-describedby={errores.descripcion ? 'descripcion-error' : undefined}
            />
            {errores.descripcion && (
              <p className="err" id="descripcion-error">
                {errores.descripcion}
              </p>
            )}
          </div>
          {!asistido && (
            <div className="field">
              <label htmlFor="fotos">
                Fotografías <span className="opt">hasta 3 · opcional</span>
              </label>
              <input
                id="fotos"
                type="file"
                accept="image/jpeg,image/png"
                multiple
                disabled={validando}
                aria-invalid={Boolean(errorFoto)}
                aria-describedby={errorFoto ? 'fotos-error' : undefined}
                onChange={(e) => {
                  void adjuntar(e.target.files)
                  e.target.value = ''
                }}
              />
              {validando && <p role="status">Revisando fotografías…</p>}
              <div className="fotos">
                {fotos.map((f, i) => (
                  <div key={f.vista}>
                    <img
                      className="foto"
                      src={f.vista}
                      alt={`Fotografía ${i + 1}`}
                      width="86"
                      height="86"
                    />
                    <button
                      type="button"
                      className="btn btn-sec sm"
                      onClick={() => {
                        URL.revokeObjectURL(f.vista)
                        vistas.current.delete(f.vista)
                        setFotos(fotos.filter((x) => x !== f))
                      }}
                    >
                      Quitar {i + 1}
                    </button>
                  </div>
                ))}
              </div>
              {errorFoto && (
                <p className="err" id="fotos-error">
                  {errorFoto}
                </p>
              )}
            </div>
          )}
          <h2 className="lab">¿Dónde es?</h2>
          <MapaSelector punto={punto} cambiar={setPunto} />
          <Campo
            id="senas"
            label="Señas del lugar"
            maxLength={300}
            value={senas}
            onChange={(e) => setSenas(e.target.value)}
            error={errores.ubicacion}
          />
          <ErrorAviso texto={error} />
          <button className="btn btn-pri" disabled={ocupado || validando}>
            {ocupado ? 'Enviando…' : asistido ? 'Guardar reporte' : 'Enviar reporte'}
          </button>
        </fieldset>
      </form>
    </>
  )
}

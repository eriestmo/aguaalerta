import { useEffect, useReducer, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Reporte } from '../../lib/supabase'
import { useSesion } from '../../lib/sesion'
import { fecha, tipos } from '../../lib/formato'
import { ErrorAviso, Estado, PantallaEstado, Prioridad } from '../../componentes/UI'
import { Icono } from '../../componentes/Icono'
import {
  borrarBorrador,
  enviarReporte,
  flujoOffline,
  listarBorradores,
  type Borrador,
  type Flujo,
} from '../../lib/sinConexion'
export function ListaReportes({ asignados = false }: { asignados?: boolean }) {
  const { session } = useSesion()
  const [reportes, setReportes] = useState<Reporte[]>([]),
    [error, setError] = useState(''),
    [cargando, setCargando] = useState(true),
    [revision, setRevision] = useState(0)
  const navegar = useNavigate(),
    { state } = useLocation()
  const [pendientes, setPendientes] = useState<Borrador[]>([])
  const [flujo, dispatch] = useReducer(flujoOffline, undefined, (): Flujo => {
    const id = (state as { reintentar?: string } | null)?.reintentar
    return id ? { fase: 'reintento', id } : { fase: 'lista' }
  })
  useEffect(() => {
    if (!asignados) void listarBorradores(session!.user.id).then(setPendientes, () => {})
  }, [session, asignados])
  async function reenviar(b: Borrador) {
    dispatch({ t: 'enviar' })
    try {
      const r = await enviarReporte(b.usuario, b)
      await borrarBorrador(b.solicitud)
      navegar(`/reportes/${r.id}/confirmacion`, { state: { numero: r.numero } })
    } catch {
      dispatch({ t: 'fallo', error: 'No se pudo confirmar el envío. Inténtelo de nuevo' })
    }
  }
  const borrador = !('id' in flujo) ? undefined : pendientes.find((b) => b.solicitud === flujo.id)
  useEffect(() => {
    let vigente = true
    setCargando(true)
    setError('')
    void (async () => {
      try {
        const { data, error: fallo } = await supabase
          .from('reportes')
          .select('*')
          .eq(asignados ? 'responsable_id' : 'ciudadano_id', session!.user.id)
          .order('creado_en', { ascending: false })
        if (fallo) throw fallo
        if (vigente) setReportes(data as Reporte[])
      } catch {
        if (vigente) setError('No se pudieron cargar los reportes')
      } finally {
        if (vigente) setCargando(false)
      }
    })()
    return () => {
      vigente = false
    }
  }, [session, asignados, revision])
  if (flujo.fase !== 'lista' && borrador)
    return (
      <PantallaEstado
        titulo="Envío sin confirmar"
        texto="Si el reporte ya llegó, el reintento recuperará el mismo número."
        valor="Sin confirmar"
        pill="Con conexión"
        aviso={flujo.fase === 'reintento' ? (flujo.error ?? '') : ''}
      >
        <button
          className="btn btn-pri"
          disabled={flujo.fase === 'reenviando'}
          onClick={() => void reenviar(borrador)}
        >
          {flujo.fase === 'reenviando' ? 'Enviando…' : 'Reintentar envío'}
        </button>
        <button
          className="btn btn-sec"
          onClick={() => {
            dispatch({ t: 'volver' })
            navegar('/reportes', { replace: true, state: null })
          }}
        >
          Volver a mis reportes
        </button>
      </PantallaEstado>
    )
  return (
    <>
      <header className="bar">
        <h1>{asignados ? 'Mis asignados' : 'Mis reportes'}</h1>
      </header>
      <div className="c g">
        {pendientes.map((b) => (
          <div key={b.solicitud} className="rc">
            <div className="rt">
              <b>Sin enviar</b>
            </div>
            <h3>{tipos[b.tipo]}</h3>
            <p>{b.senas || b.descripcion}</p>
            <div className="rf">
              <span>{fecha(new Date(b.creado).toISOString())}</span>
              <button
                className="btn btn-sec sm"
                onClick={() => dispatch({ t: 'reintentar', id: b.solicitud })}
              >
                Reintentar envío
              </button>
            </div>
          </div>
        ))}
        {cargando ? (
          <p role="status">Cargando reportes…</p>
        ) : error ? (
          <>
            <ErrorAviso texto={error} />
            <button className="btn btn-sec" onClick={() => setRevision((v) => v + 1)}>
              Reintentar
            </button>
          </>
        ) : !reportes.length && !pendientes.length ? (
          <p className="note">
            {asignados ? 'No tiene reportes asignados' : 'Aún no tiene reportes'}
          </p>
        ) : (
          reportes.map((r) => (
            <Link
              key={r.id}
              className="rc"
              to={`${asignados ? '/asignados' : '/reportes'}/${r.id}`}
            >
              <div className="rt">
                <b className="mono">{r.numero}</b>
                {!asignados &&
                  Date.parse(r.estado_cambiado_en) > Date.parse(r.visto_en ?? r.creado_en) && (
                    <span className="nov">Novedad</span>
                  )}
                {asignados ? <Prioridad valor={r.prioridad} /> : <Estado valor={r.estado} />}
              </div>
              <h3>{tipos[r.tipo]}</h3>
              <p>{r.senas || r.descripcion}</p>
              <div className="rf">
                {asignados ? <Estado valor={r.estado} /> : <span>{fecha(r.creado_en)}</span>}
                <Icono nombre="next" />
              </div>
            </Link>
          ))
        )}
        {!asignados && (
          <Link className="btn btn-pri" to="/reportes/nuevo">
            <Icono nombre="plus" />
            Nuevo reporte
          </Link>
        )}
      </div>
    </>
  )
}
export function Confirmacion() {
  const { id } = useParams(),
    { state } = useLocation()
  const [numero, setNumero] = useState((state as { numero?: string } | null)?.numero ?? ''),
    [error, setError] = useState('')
  useEffect(() => {
    if (!numero)
      void supabase
        .from('reportes')
        .select('numero')
        .eq('id', id!)
        .single()
        .then(({ data, error: fallo }) => {
          if (fallo) setError('No se pudo cargar el reporte')
          else setNumero(data.numero)
        })
  }, [id, numero])
  return (
    <>
      <div className="done">
        <span className="okc" aria-hidden="true">
          <Icono nombre="check" size={38} />
        </span>
        <h1>Reporte enviado</h1>
        <p>La ASADA ya lo recibió. Guarde este número para consultarlo.</p>
        <div className="tick">
          <span>Número de seguimiento</span>
          <b className="mono">{numero || 'Cargando…'}</b>
        </div>
        <ErrorAviso texto={error} />
        <Estado valor="pendiente" />
      </div>
      <div className="c">
        <Link className="btn btn-pri" to={`/reportes/${id}`}>
          Ver mi reporte
        </Link>
        <Link className="btn btn-sec" to="/reportes">
          Volver a mis reportes
        </Link>
      </div>
    </>
  )
}

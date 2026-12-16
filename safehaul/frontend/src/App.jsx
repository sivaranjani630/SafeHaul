
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { planTrip } from './api'
import CheckpointPanel from './components/CheckpointPanel'
import DeparturePanel from './components/DeparturePanel'
import LoadPanel from './components/LoadPanel'
import MapView from './components/MapView'
import PlannerForm from './components/PlannerForm'
import RouteCards from './components/RouteCards'
import TimelineBar from './components/TimelineBar'
import { LEVELS, defaultDeparture, fmtDay } from './util'

const TABS = [
  ['routes', 'Routes'],
  ['checkpoint', 'Checkpoints'],
  ['departure', 'Departure advisor'],
  ['load', 'Load impact'],
]

export default function App() {
  const [form, setForm] = useState({
    origin: null,
    destination: null,
    departure: defaultDeparture(),
    load: 45000,
    interval: 25,
    basis: 'sustained',
  })

  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const [selectedId, setSelectedId] = useState(null)
  const [cpIndex, setCpIndex] = useState(null)
  const [tab, setTab] = useState('routes')

  const [mode, setMode] = useState('eta')
  const [hour, setHour] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [showHeat, setShowHeat] = useState(true)

  const requestId = useRef(0)

  // Plan a weather-aware trip
  const run = useCallback(async (f) => {
    const id = ++requestId.current

    setLoading(true)
    setError(null)
    setPlaying(false)

    try {
      const data = await planTrip({
        origin: f.origin,
        destination: f.destination,
        departure: new Date(f.departure).toISOString(),
        load_lb: f.load,
        interval_miles: f.interval,
        wind_basis: f.basis,
      })

      if (id !== requestId.current) return

      if (!data?.routes?.length) {
        throw new Error(
          'No routes were returned. Please try another trip.'
        )
      }

      const recommended =
        data.recommended_route_id ||
        [...data.routes].sort(
          (a, b) =>
            (a.rank ?? Infinity) - (b.rank ?? Infinity)
        )[0]?.id

      setResult(data)
      setSelectedId(recommended)
      setCpIndex(null)
      setMode('eta')
      setHour(0)
      setTab('routes')
    } catch (e) {
      if (id === requestId.current) {
        setError(e.message || 'Unable to plan this trip.')
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false)
      }
    }
  }, [])

  // Timeline playback
  useEffect(() => {
    if (!playing) return undefined

    const timer = setInterval(() => {
      setHour((h) => (h >= 48 ? 0 : h + 1))
    }, 450)

    return () => clearInterval(timer)
  }, [playing])

  // Currently selected route
  const selected = useMemo(
    () =>
      result?.routes?.find((r) => r.id === selectedId) || null,
    [result, selectedId]
  )

  // Timeline date and time label
  const hourLabel = result?.meta?.base_hour
    ? fmtDay(
        new Date(
          Date.parse(result.meta.base_hour) + hour * 3600e3
        ).toISOString()
      )
    : ''

  // Select a checkpoint
  const selectCp = (index) => {
    setCpIndex(index)
    setTab('checkpoint')
  }

  // Select a route hotspot
  const showHotspot = (routeId, index) => {
    setSelectedId(routeId)
    setCpIndex(index)
    setTab('checkpoint')
  }

  // Apply departure advisor recommendation
  const applyDeparture = (iso) => {
    const d = new Date(iso)
    const p = (n) => String(n).padStart(2, '0')

    const local =
      `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` +
      `T${p(d.getHours())}:${p(d.getMinutes())}`

    const next = {
      ...form,
      departure: local,
    }

    setForm(next)
    run(next)
  }

  return (
    <div className="app">
      <aside className="side">

        {/* Brand */}
        <header className="brand">
          <svg
            width="30"
            height="30"
            viewBox="0 0 32 32"
            aria-hidden="true"
          >
            <rect width="32" height="32" rx="7" fill="#f2a900" />
            <path d="M6 23 L16 8 L26 23 Z" fill="#1b232c" />
          </svg>

          <div>
            <h1>SafeHaul</h1>
            <p>Route by weather and by what you are hauling</p>
          </div>
        </header>

        {/* Trip planner */}
        <PlannerForm
          form={form}
          setForm={setForm}
          onSubmit={() => run(form)}
          loading={loading}
        />

        {error && (
          <div className="notice danger" role="alert">
            {error}
          </div>
        )}

        {/* Feature navigation */}
        <section className="panel results">
          <nav
            className="tabs"
            role="tablist"
            aria-label="SafeHaul features"
          >
            {TABS.map(([key, name]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                aria-controls="feature-panel"
                disabled={!result}
                onClick={() => setTab(key)}
              >
                {name}
              </button>
            ))}
          </nav>

          <div
            id="feature-panel"
            role="tabpanel"
            className="feature-content"
          >

            {/* Route comparison */}
            {tab === 'routes' && result && (
              <RouteCards
                result={result}
                selectedId={selectedId}
                onSelect={(id) => {
                  setSelectedId(id)
                  setCpIndex(null)
                }}
                onShowHotspot={showHotspot}
              />
            )}

            {/* Checkpoint weather */}
            {tab === 'checkpoint' && result && (
              <CheckpointPanel
                route={selected}
                cpIndex={cpIndex}
                mode={mode}
                hour={hour}
                hourLabel={hourLabel}
                onPick={setCpIndex}
              />
            )}

            {/* Departure advisor */}
            {tab === 'departure' && result && (
              <DeparturePanel
                key={result.meta.departure}
                advisor={result.advisor}
                onApply={applyDeparture}
                loading={loading}
              />
            )}

            {/* Load impact */}
            {tab === 'load' && result && (
              <LoadPanel
                matrix={result.load_matrix}
                routes={result.routes}
              />
            )}

            {/* Initial message */}
            {!result && (
              <div className="empty-state">
                <strong>Ready to plan a safer journey?</strong>
                <p>
                  Enter your starting point and destination
                  to compare weather-aware routes.
                </p>
              </div>
            )}

          </div>
        </section>

        {/* Credits */}
        <footer className="credits">
          Routes by OSRM and OpenStreetMap contributors.
          Weather by Open-Meteo.
        </footer>

      </aside>

      {/* Map */}
      <main className="stage">
        <MapView
          result={result}
          selectedId={selectedId}
          cpIndex={cpIndex}
          mode={mode}
          hour={hour}
          showHeat={showHeat}
          onSelectRoute={(id) => {
            setSelectedId(id)
            setCpIndex(null)
          }}
          onSelectCp={selectCp}
        />

        {loading && (
          <div className="overlay" role="status">
            <div className="spinner" />
            <p>
              Finding routes and reading the forecast
              at each arrival time…
            </p>
          </div>
        )}

        {!result && !loading && (
          <div className="map-hint">
            Plan a trip to explore weather-aware routes.
          </div>
        )}

        {/* Map legend and timeline */}
        {result && (
          <>
            <div className="legend map-legend">
              {LEVELS.map((level) => (
                <span key={level.name}>
                  <i style={{ background: level.color }} />
                  {level.name}
                </span>
              ))}

              <span>
                <i style={{ background: '#8b97a3' }} />
                No data
              </span>
            </div>

            <TimelineBar
              route={selected}
              baseHour={result.meta.base_hour}
              mode={mode}
              setMode={setMode}
              hour={hour}
              setHour={setHour}
              playing={playing}
              setPlaying={setPlaying}
              showHeat={showHeat}
              setShowHeat={setShowHeat}
            />
          </>
        )}
      </main>
    </div>
  )
}

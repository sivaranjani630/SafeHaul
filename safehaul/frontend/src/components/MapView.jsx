
import { useEffect, useMemo, useRef } from 'react'
import '../leafletSetup'
import 'leaflet.heat'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from 'react-leaflet'

import {
  cpLevel,
  fmtTime,
  levelColor,
  levelName,
} from '../util'

// Dark, high-contrast route colours
const ROUTE_PALETTE = [
  '#9c4611', // Dark orange
  '#2f1155', // Deep purple
  '#16483e', // Deep green
]

const SELECTED_ROUTE_COLOR = '#123B66'

const HEAT_WEIGHT = [0.12, 0.4, 0.65, 0.85, 1]

function getRouteColor(route, index) {
  return ROUTE_PALETTE[index % ROUTE_PALETTE.length]
}

function FitBounds({ routes, token }) {
  const map = useMap()

  useEffect(() => {
    if (!routes.length) return

    const points = routes.flatMap((route) =>
      route.geometry.filter((_, index) => index % 10 === 0)
    )

    if (points.length) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [55, 55],
        maxZoom: 9,
      })
    }
  }, [token, routes, map])

  return null
}

function FocusPoint({ point }) {
  const map = useMap()

  useEffect(() => {
    if (point) {
      map.panTo(point, { animate: true })
    }
  }, [point, map])

  return null
}

function HeatLayer({ points, visible }) {
  const map = useMap()
  const layerRef = useRef(null)

  useEffect(() => {
    const layer = L.heatLayer([], {
      radius: 17,
      blur: 15,
      maxZoom: 9,
      max: 1,
      minOpacity: 0.16,
      gradient: {
        0.0: '#2f9e44',
        0.3: '#e8b800',
        0.55: '#f08c00',
        0.8: '#e03131',
        1.0: '#7b2cbf',
      },
    })

    layer.addTo(map)
    layerRef.current = layer

    return () => {
      map.removeLayer(layer)
      layerRef.current = null
    }
  }, [map])

  useEffect(() => {
    if (layerRef.current) {
      layerRef.current.setLatLngs(visible ? points : [])
    }
  }, [points, visible])

  return null
}

const pin = (text, cls) =>
  L.divIcon({
    className: '',
    html: `<span class="pin ${cls}">${text}</span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  })

export default function MapView({
  result,
  selectedId,
  cpIndex,
  mode,
  hour,
  showHeat,
  onSelectRoute,
  onSelectCp,
}) {
  const routes = result?.routes || []

  const selected = routes.find(
    (route) => route.id === selectedId
  )

  // Weather heatmap points
  const heatPoints = useMemo(() => {
    const points = []

    for (const route of routes) {
      for (const cp of route.checkpoints || []) {
        const level = cpLevel(cp, mode, hour)

        if (level < 0) continue

        const [startIndex, endIndex] = cp.seg
        const span = Math.max(1, endIndex - startIndex)
        const count = Math.min(6, span)

        for (let k = 0; k <= count; k++) {
          const point =
            route.geometry[
              startIndex + Math.round((k * span) / count)
            ]

          if (point) {
            points.push([
              point[0],
              point[1],
              HEAT_WEIGHT[level],
            ])
          }
        }
      }
    }

    return points
  }, [routes, mode, hour])

  // Weather risk segments for selected route
  const segments = useMemo(() => {
    if (!selected) return []

    return (selected.checkpoints || []).map((cp) => ({
      cp,
      positions: selected.geometry.slice(
        cp.seg[0],
        cp.seg[1] + 1
      ),
      color: levelColor(cpLevel(cp, mode, hour)),
    }))
  }, [selected, mode, hour])

  const focus =
    selected &&
    cpIndex != null &&
    selected.checkpoints?.[cpIndex]
      ? [
          selected.checkpoints[cpIndex].lat,
          selected.checkpoints[cpIndex].lon,
        ]
      : null

  const start = selected?.geometry?.[0]

  const end =
    selected?.geometry?.[selected.geometry.length - 1]

  const mapToken = result
    ? `${result.meta.departure}-${routes
        .map((route) => route.distance_mi)
        .join('-')}`
    : 'empty'

  return (
    <MapContainer
      center={[39.5, -98.35]}
      zoom={4}
      className="map"
      preferCanvas
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
      />

      {routes.length > 0 && (
        <FitBounds routes={routes} token={mapToken} />
      )}

      <HeatLayer points={heatPoints} visible={showHeat} />

      <FocusPoint point={focus} />

      {/* Alternative routes with dark colours and white outlines */}
      {routes
        .filter((route) => route.id !== selectedId)
        .map((route) => {
          const routeIndex = routes.findIndex(
            (item) => item.id === route.id
          )

          const color = getRouteColor(route, routeIndex)

          return (
            <g key={route.id}>
              <Polyline
                positions={route.geometry}
                pathOptions={{
                  color: '#ffffff',
                  weight: 10,
                  opacity: 1,
                  lineCap: 'round',
                  lineJoin: 'round',
                }}
                interactive={false}
              />

              <Polyline
                positions={route.geometry}
                pathOptions={{
                  color,
                  weight: 6,
                  opacity: 1,
                  dashArray: '12 7',
                  lineCap: 'round',
                  lineJoin: 'round',
                }}
                eventHandlers={{
                  click: () => onSelectRoute(route.id),
                }}
              >
                <Tooltip sticky>
                  {route.label} · {route.verdict} · Click to select
                </Tooltip>
              </Polyline>
            </g>
          )
        })}

      {/* Selected route white outline */}
      {selected && (
        <Polyline
          positions={selected.geometry}
          pathOptions={{
            color: '#ffffff',
            weight: 14,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
            interactive: false,
          }}
        />
      )}

      {/* Selected route dark blue main line */}
      {selected && (
        <Polyline
          positions={selected.geometry}
          pathOptions={{
            color: SELECTED_ROUTE_COLOR,
            weight: 9,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
          }}
          eventHandlers={{
            click: () => onSelectRoute(selected.id),
          }}
        >
          <Tooltip sticky>
            {selected.label} · Selected route
          </Tooltip>
        </Polyline>
      )}

      {/* Weather risk overlays */}
      {segments.map(({ cp, positions, color }) => (
        <Polyline
          key={`risk-${cp.i}`}
          positions={positions}
          pathOptions={{
            color,
            weight: 3,
            opacity: 1,
            lineCap: 'round',
            dashArray:
              cpLevel(cp, mode, hour) < 0
                ? '4 7'
                : undefined,
          }}
          eventHandlers={{
            click: () => onSelectCp(cp.i),
          }}
        />
      ))}

      {/* Alternative route checkpoints */}
      {routes
        .filter((route) => route.id !== selectedId)
        .flatMap((route) =>
          (route.checkpoints || []).map((cp) => (
            <CircleMarker
              key={`${route.id}-${cp.i}`}
              center={[cp.lat, cp.lon]}
              radius={2}
              pathOptions={{
                color: '#ffffff',
                weight: 1,
                fillColor: getRouteColor(
                  route,
                  routes.findIndex((item) => item.id === route.id)
                ),
                fillOpacity: 1,
              }}
              eventHandlers={{
                click: () => onSelectRoute(route.id),
              }}
            >
              <Tooltip>
                {route.label} · Mile {cp.mile}
              </Tooltip>
            </CircleMarker>
          ))
        )}

      {/* Selected route checkpoints */}
      {selected &&
        (selected.checkpoints || []).map((cp) => {
          const level = cpLevel(cp, mode, hour)
          const active = cp.i === cpIndex

          return (
            <CircleMarker
              key={`selected-${cp.i}`}
              center={[cp.lat, cp.lon]}
              radius={active ? 7 : 3}
              pathOptions={{
                color: active ? '#172b40' : '#ffffff',
                weight: active ? 2.5 : 1,
                fillColor: levelColor(level),
                fillOpacity: 1,
              }}
              eventHandlers={{
                click: () => onSelectCp(cp.i),
              }}
            >
              <Tooltip direction="top">
                Mile {cp.mile} · {levelName(level)}
                {mode === 'eta'
                  ? ` · ${fmtTime(cp.eta)}`
                  : ''}
              </Tooltip>
            </CircleMarker>
          )
        })}

      {/* Start and destination markers */}
      {start && (
        <Marker
          position={start}
          icon={pin('A', 'start')}
          interactive={false}
          zIndexOffset={1000}
        />
      )}

      {end && (
        <Marker
          position={end}
          icon={pin('B', 'end')}
          interactive={false}
          zIndexOffset={1000}
        />
      )}
    </MapContainer>
  )
}

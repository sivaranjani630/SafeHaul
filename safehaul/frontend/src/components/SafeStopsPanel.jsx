
import { useMemo, useState } from 'react'

function distanceKm(a, b) {
  const rad = (value) => (value * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(dLon / 2) ** 2

  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

function getRouteCenter(route) {
  if (!route?.geometry?.length) return null

  if (route.hotspot) {
    const checkpoint = route.checkpoints?.[route.hotspot.checkpoint_index]
    if (checkpoint) {
      return { lat: checkpoint.lat, lon: checkpoint.lon }
    }
  }

  const point = route.geometry[Math.floor(route.geometry.length / 2)]

  return point ? { lat: point[0], lon: point[1] } : null
}

function categoryIcon(category = '') {
  const value = category.toLowerCase()

  if (value.includes('fuel')) return '⛽'
  if (value.includes('parking')) return '🅿️'
  if (value.includes('rest')) return '🛣️'

  return '🚛'
}

export default function SafeStopsPanel({
  route,
  data,
  loading,
  error,
  onSearch
}) {
  const [radius, setRadius] = useState(25000)
  const [latitude, setLatitude] = useState('39.7392')
  const [longitude, setLongitude] = useState('-104.9903')
  const [coordinateError, setCoordinateError] = useState('')

  const routeCenter = useMemo(
    () => getRouteCenter(route),
    [route]
  )

  const center = useMemo(() => {
    if (routeCenter) return routeCenter

    const lat = Number(latitude)
    const lon = Number(longitude)

    if (
      !latitude.trim() ||
      !longitude.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      return null
    }

    return { lat, lon }
  }, [routeCenter, latitude, longitude])

  const facilities = useMemo(() => {
    if (!data?.facilities || !center) return []

    return [...data.facilities]
      .map((item) => ({
        ...item,
        distance_km: distanceKm(center, item)
      }))
      .sort((a, b) => a.distance_km - b.distance_km)
  }, [data, center])

  const handleSearch = () => {
    if (!center) {
      setCoordinateError('Enter valid latitude and longitude.')
      return
    }

    setCoordinateError('')
    onSearch(center, radius)
  }

  return (
    <div className="stack safe-stops-panel">

      <div className="safe-intro">
        <div className="safe-icon">✳</div>

        <div>
          <p className="eyebrow">ROADSIDE SUPPORT INTELLIGENCE</p>
          <h3>Find a place to pause</h3>
          <p className="muted">
            Discover mapped truck parking, rest areas,
            highway services and truck fuel stops.
          </p>
        </div>
      </div>

      <div className="safe-search-row">

        <div className="safe-location-fields">
          <div className="field">
            <label htmlFor="safe-latitude">Latitude</label>
            <input
              id="safe-latitude"
              type="number"
              step="any"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="39.7392"
            />
          </div>

          <div className="field">
            <label htmlFor="safe-longitude">Longitude</label>
            <input
              id="safe-longitude"
              type="number"
              step="any"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="-104.9903"
            />
          </div>
        </div>

        {routeCenter && (
          <p className="muted">
            Search focus:{' '}
            {route?.hotspot
              ? 'Highest-risk checkpoint'
              : 'Route midpoint'}
          </p>
        )}

        <div className="safe-search-controls">
          <label htmlFor="safe-radius">Search radius</label>

          <select
            id="safe-radius"
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
          >
            <option value={10000}>10 km</option>
            <option value={25000}>25 km</option>
            <option value={50000}>50 km</option>
          </select>
        </div>

        <button
          type="button"
          className="primary compact"
          onClick={handleSearch}
          disabled={loading || !center}
        >
          {loading ? 'Searching map data...' : 'Scan nearby facilities'}
        </button>
      </div>

      {coordinateError && (
        <div className="notice danger" role="alert">
          {coordinateError}
        </div>
      )}

      {error && (
        <div className="notice danger" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <div className="empty-state">
          <strong>Searching OpenStreetMap...</strong>
          <p>
            Looking for mapped roadside facilities around
            your search location.
          </p>
        </div>
      )}

      {data && !loading && (
        <>
          <div className="safe-summary">
            <strong>{data.count ?? facilities.length}</strong>
            <span>mapped facilities found</span>
            <span className="source-tag">OPENSTREETMAP</span>
          </div>

          {facilities.length > 0 ? (
            facilities.map((item) => (
              <article
                className="stop-card"
                key={`${item.osm_type}-${item.osm_id}`}
              >
                <div className="stop-symbol">
                  {categoryIcon(item.category)}
                </div>

                <div className="stop-main">
                  <h4>
                    {item.name || item.category || 'Roadside facility'}
                  </h4>

                  <p>
                    {item.category || 'Facility'} ·{' '}
                    {item.distance_km.toFixed(1)} km from search focus
                  </p>

                  <div className="stop-meta">
                    {item.hgv && item.hgv !== 'unknown' && (
                      <span>HGV: {item.hgv}</span>
                    )}

                    {item.capacity && (
                      <span>Capacity: {item.capacity}</span>
                    )}

                    {item.toilets && (
                      <span>Toilets: {item.toilets}</span>
                    )}
                  </div>

                  {item.opening_hours && (
                    <small>Mapped hours: {item.opening_hours}</small>
                  )}

                  <small>
                    OpenStreetMap ID: {item.osm_type}/{item.osm_id}
                  </small>
                </div>
              </article>
            ))
          ) : (
            <div className="empty-state">
              <strong>No mapped facilities found.</strong>
              <p>
                Try a wider radius or another search location.
                An empty result does not mean no real-world
                facilities exist.
              </p>
            </div>
          )}

          <p className="data-caveat">
            Mapped locations only. Live parking availability,
            opening status and truck access are not independently
            verified.
          </p>
        </>
      )}

      {!data && !loading && (
        <div className="empty-state">
          <strong>Ready to discover roadside facilities</strong>
          <p>
            Enter coordinates or plan a route, choose a search
            radius and scan OpenStreetMap data. Results are also
            passed to the map.
          </p>
        </div>
      )}

    </div>
  )
}

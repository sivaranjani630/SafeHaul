"""SafeStop Intelligence: discover mapped roadside facilities from OpenStreetMap.

OSM data describes mapped facilities, not live parking availability or legal truck access.
"""
from . import config
from .cache import TTLCache
import requests

_cache = TTLCache(ttl_seconds=21600, max_items=300)

# Regional endpoint first for the current North-American route examples; public global
# endpoint is a fallback. Override with SAFESTOP_OVERPASS_URL in the environment.
DEFAULT_ENDPOINTS = (
    "https://ovp.dresel.systems/api-na/interpreter",
    "https://overpass-api.de/api/interpreter",
)


class SafeStopError(Exception):
    """Raised when no Overpass endpoint can return valid facility data."""


def _facility_category(tags):
    highway = tags.get("highway", "")
    amenity = tags.get("amenity", "")
    if highway == "rest_area":
        return "Rest area"
    if highway == "services":
        return "Highway services"
    if amenity == "parking" and tags.get("hgv") in ("yes", "designated", "permissive"):
        return "Truck parking"
    if amenity == "fuel" and tags.get("hgv") in ("yes", "designated", "permissive"):
        return "Truck fuel stop"
    return None


def _query(lat, lon, radius):
    return f"""[out:json][timeout:25];
(
 node[\"highway\"=\"rest_area\"](around:{radius},{lat},{lon});
 way[\"highway\"=\"rest_area\"](around:{radius},{lat},{lon});
 relation[\"highway\"=\"rest_area\"](around:{radius},{lat},{lon});
 node[\"highway\"=\"services\"](around:{radius},{lat},{lon});
 way[\"highway\"=\"services\"](around:{radius},{lat},{lon});
 relation[\"highway\"=\"services\"](around:{radius},{lat},{lon});
 node[\"amenity\"=\"parking\"][\"hgv\"](around:{radius},{lat},{lon});
 way[\"amenity\"=\"parking\"][\"hgv\"](around:{radius},{lat},{lon});
 node[\"amenity\"=\"fuel\"][\"hgv\"](around:{radius},{lat},{lon});
 way[\"amenity\"=\"fuel\"][\"hgv\"](around:{radius},{lat},{lon});
);
out center tags;"""


def search_near(lat, lon, radius_m=None):
    try:
        lat, lon = float(lat), float(lon)
        radius = int(radius_m or config.SAFESTOP_SEARCH_RADIUS_M)
    except (TypeError, ValueError) as exc:
        raise ValueError("Provide valid coordinates and search radius.") from exc
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Invalid latitude or longitude.")
    if not 1000 <= radius <= 50000:
        raise ValueError("Search radius must be between 1 and 50 km.")

    key = ("safestops-v3", round(lat, 3), round(lon, 3), radius)
    cached = _cache.get(key)
    if cached is not None:
        return cached

    configured = getattr(config, "SAFESTOP_OVERPASS_URL", "").strip()
    endpoints = [configured] if configured else list(DEFAULT_ENDPOINTS)
    endpoints.extend(url for url in DEFAULT_ENDPOINTS if url not in endpoints)
    query = _query(lat, lon, radius)
    last_error = None
    elements = None
    for endpoint in endpoints:
        try:
            response = requests.post(
                endpoint,
                data={"data": query},
                headers={"User-Agent": config.USER_AGENT, "Accept": "application/json"},
                timeout=min(float(config.HTTP_TIMEOUT), 35),
            )
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict) or not isinstance(payload.get("elements"), list):
                raise ValueError("Overpass returned an unexpected response format")
            elements = payload["elements"]
            break
        except (requests.RequestException, ValueError) as exc:
            last_error = exc

    if elements is None:
        raise SafeStopError("Roadside facility discovery is temporarily unavailable.") from last_error

    facilities, seen = [], set()
    for item in elements:
        tags = item.get("tags") or {}
        category = _facility_category(tags)
        if not category:
            continue
        point = item.get("center") or item
        try:
            facility_lat, facility_lon = float(point["lat"]), float(point["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        key = (round(facility_lat, 5), round(facility_lon, 5))
        if key in seen:
            continue
        seen.add(key)
        facilities.append({
            "id": f"osm-{item.get('type', 'item')}-{item.get('id', len(facilities))}",
            "name": tags.get("name") or category,
            "category": category,
            "lat": facility_lat,
            "lon": facility_lon,
            "hgv": tags.get("hgv", "unknown"),
            "capacity": tags.get("capacity"),
            "toilets": tags.get("toilets"),
            "opening_hours": tags.get("opening_hours"),
            "source": "OpenStreetMap",
            "osm_type": item.get("type"),
            "osm_id": item.get("id"),
            "availability_verified": False,
        })

    facilities.sort(key=lambda item: (item["category"] not in ("Truck parking", "Rest area"), item["name"].casefold()))
    result = facilities[:config.SAFESTOP_MAX_RESULTS]
    _cache.set(("safestops-v3", round(lat, 3), round(lon, 3), radius), result)
    return result

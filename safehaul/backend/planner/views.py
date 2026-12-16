import logging

import requests
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.views import APIView, exception_handler

from .serializers import PlanRequestSerializer
from .services import geocode as geocode_service
from .services.planner import PlanError, plan_trip
from .services.routing import RoutingError

log = logging.getLogger(__name__)


def api_exception_handler(exc, context):
    """Every error leaves the API as {"detail": "..."} so the UI can show a clear message."""
    response = exception_handler(exc, context)
    if response is not None and isinstance(response.data, dict) and "detail" not in response.data:
        response.data = {"detail": "Please check the form.", "errors": response.data}
    return response


@api_view(["GET"])
def health(request):
    return Response({"status": "ok"})


@api_view(["GET"])
def geocode(request):
    q = request.query_params.get("q", "").strip()
    if len(q) < 2:
        return Response([])
    try:
        return Response(geocode_service.search(q))
    except requests.RequestException:
        return Response({"detail": "The place search service is unavailable right now. You can also type 'lat, lon'."}, status=502)


class PlanView(APIView):
    def post(self, request):
        serializer = PlanRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            return Response(plan_trip(**serializer.validated_data))
        except RoutingError as exc:
            return Response({"detail": str(exc)}, status=502)
        except PlanError as exc:
            return Response({"detail": str(exc)}, status=422)


@api_view(["POST"])
def safestops(request):
    """Return mapped roadside facilities near a route hazard/checkpoint."""
    from .services.safestops import SafeStopError, search_near

    try:
        lat = float(request.data.get("lat"))
        lon = float(request.data.get("lon"))
        radius = int(request.data.get("radius_m", 25000))
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return Response({"detail": "Latitude or longitude is outside its valid range."}, status=400)
        if not 1000 <= radius <= 50000:
            return Response({"detail": "Radius must be between 1000 and 50000 metres."}, status=400)
        facilities = search_near(lat, lon, radius)
        return Response({
            "count": len(facilities),
            "search_center": {"lat": lat, "lon": lon},
            "radius_m": radius,
            "facilities": facilities,
            "source": "OpenStreetMap",
            "availability_verified": False,
            "notice": "Mapped facilities only. Live parking availability, opening status and truck access are not verified.",
        })
    except (TypeError, ValueError):
        return Response({"detail": "Provide valid latitude, longitude and radius."}, status=400)
    except SafeStopError as exc:
        log.exception("SafeStop discovery failed")
        return Response({"detail": str(exc)}, status=502)

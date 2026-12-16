from unittest.mock import Mock, patch

from django.test import SimpleTestCase
from rest_framework.test import APIClient
import requests

from planner.services import safestops


class SafeStopServiceTests(SimpleTestCase):
    @patch("planner.services.safestops.requests.post")
    def test_returns_named_hgv_parking_and_way_center(self, post):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = {
            "elements": [
                {"type": "way", "id": 101, "center": {"lat": 39.7, "lon": -104.9},
                 "tags": {"name": "Example Truck Parking", "amenity": "parking", "hgv": "yes"}},
                {"type": "node", "id": 102, "lat": 39.71, "lon": -104.91,
                 "tags": {"name": "Example Rest Area", "highway": "rest_area"}},
            ]
        }
        post.return_value = response
        safestops._cache._data.clear()
        found = safestops.search_near(39.7, -104.9, 25000)
        self.assertEqual(len(found), 2)
        self.assertEqual(found[0]["category"], "Truck parking")
        self.assertEqual(found[0]["lat"], 39.7)
        self.assertFalse(found[0]["availability_verified"])

    def test_rejects_invalid_coordinates(self):
        with self.assertRaises(ValueError):
            safestops.search_near(120, -104.9, 25000)

    @patch("planner.services.safestops.requests.post")
    def test_uses_fallback_when_first_endpoint_fails(self, post):
        ok = Mock()
        ok.raise_for_status.return_value = None
        ok.json.return_value = {"elements": []}
        post.side_effect = [requests.Timeout("endpoint down"), ok]
        safestops._cache._data.clear()
        with patch.object(safestops.config, "SAFESTOP_OVERPASS_URL", "https://first.example/api"):
            result = safestops.search_near(38.1, -97.2, 10000)
        self.assertEqual(result, [])
        self.assertEqual(post.call_count, 2)


class SafeStopApiTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()

    @patch("planner.services.safestops.search_near", return_value=[])
    def test_endpoint_returns_metadata(self, search):
        response = self.client.post(
            "/api/safestops/", {"lat": 39.7, "lon": -104.9, "radius_m": 25000}, format="json"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertFalse(response.data["availability_verified"])

    def test_endpoint_rejects_invalid_radius(self):
        response = self.client.post(
            "/api/safestops/", {"lat": 39.7, "lon": -104.9, "radius_m": 100}, format="json"
        )
        self.assertEqual(response.status_code, 400)

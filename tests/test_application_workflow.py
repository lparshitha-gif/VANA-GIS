import os
import json
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("VANA_SECRET", "test-only-secret-not-for-deployment")

import app as vana
from werkzeug.security import generate_password_hash


class ApplicationWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db = vana.DB
        vana.DB = Path(self.temp_dir.name) / "vana-test.db"
        vana.init()
        with vana.connect() as connection:
            citizen_id = connection.execute(
                "INSERT INTO users(name,username,password,role) VALUES(?,?,?,'citizen')",
                ("Test Citizen", "testcitizen", generate_password_hash("citizen-password")),
            ).lastrowid
            connection.execute(
                "INSERT INTO users(name,username,password,role) VALUES(?,?,?,'officer')",
                ("Test Officer", "testofficer", generate_password_hash("officer-password")),
            )
            cursor = connection.execute(
                """INSERT INTO applications(
                    app_no,user_id,applicant,species,tree_count,reason,state,district,
                    locality,lat,lng,created,updated
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    "VANA-TEST1234", citizen_id, "Test Citizen", "Neem", 1,
                    "Safety concern", "Tamil Nadu", "Salem", "Yercaud",
                    11.826631, 78.247063, "2026-12-24T09:00:00",
                    "2026-12-24T09:00:00",
                ),
            )
            self.application_id = cursor.lastrowid
            connection.execute(
                "INSERT INTO audit(app_id,actor,action,detail,created) VALUES(?,?,?,?,?)",
                (
                    self.application_id, "Test Citizen", "Submitted",
                    "Citizen submitted application.", "2026-12-24T09:00:00",
                ),
            )
            connection.execute(
                """INSERT INTO applications(
                    app_no,user_id,applicant,species,tree_count,reason,state,district,
                    locality,lat,lng,status,created,updated
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    "VANA-REVIEW1234", citizen_id, "Test Citizen", "Neem", 1,
                    "Safety concern", "Tamil Nadu", "Salem", "Yercaud",
                    11.826631, 78.247063, "Under review",
                    "2026-12-23T09:00:00", "2026-12-24T08:00:00",
                ),
            )

    def tearDown(self):
        vana.DB = self.original_db
        self.temp_dir.cleanup()

    def officer_client(self):
        client = vana.app.test_client()
        response = client.post(
            "/login",
            data={"role": "officer", "username": "testofficer", "password": "officer-password"},
        )
        self.assertEqual(response.status_code, 302)
        return client

    def test_officer_status_updates_appear_in_public_timeline_without_remarks(self):
        client = self.officer_client()
        for status, note in (
            ("Under review", "Officer started the review."),
            ("More information required", "Please provide a site plan."),
            ("Under review", "Applicant response received."),
        ):
            response = client.post(
                f"/application/{self.application_id}/decision",
                data={"status": status, "note": note},
            )
            self.assertEqual(response.status_code, 302)

        tracking = client.get("/track?app_no=VANA-TEST1234")
        page = tracking.get_data(as_text=True)
        self.assertEqual(tracking.status_code, 200)
        self.assertIn("Application timeline", page)
        self.assertIn("Under review", page)
        self.assertIn("More information required", page)
        self.assertNotIn("Please provide a site plan.", page)

    def test_officer_can_still_approve_with_validated_tree_coordinates(self):
        client = self.officer_client()
        response = client.post(
            f"/application/{self.application_id}/decision",
            data={
                "status": "Approved",
                "note": "Location and tree evidence reviewed.",
                "approved_count": "1",
                "radius": "100",
                "validity": "30",
                "tree_points": "TREE-001, 11.826631, 78.247063",
            },
        )
        self.assertEqual(response.status_code, 302)
        with vana.connect() as connection:
            application = connection.execute(
                "SELECT status,approved_count FROM applications WHERE id=?",
                (self.application_id,),
            ).fetchone()
            tree = connection.execute(
                "SELECT tree_code,lat,lng FROM approved_trees WHERE app_id=?",
                (self.application_id,),
            ).fetchone()
        self.assertEqual(application["status"], "Approved")
        self.assertEqual(application["approved_count"], 1)
        self.assertEqual((tree["tree_code"], tree["lat"], tree["lng"]), ("TREE-001", 11.826631, 78.247063))

    def test_officer_dashboard_prioritizes_new_cases_and_includes_active_statuses(self):
        client = self.officer_client()
        response = client.get("/officer")
        page = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Under review", page)
        self.assertIn("Applications ready for review", page)
        queue = page.split('<tbody id="officerApplicationRows">', 1)[1].split("</tbody>", 1)[0]
        self.assertLess(queue.index("VANA-TEST1234"), queue.index("VANA-REVIEW1234"))

    def test_invalid_locations_are_excluded_from_map_instead_of_becoming_zero_zero(self):
        with vana.connect() as connection:
            citizen_id = connection.execute(
                "SELECT id FROM users WHERE username='testcitizen'"
            ).fetchone()["id"]
            connection.execute(
                """INSERT INTO applications(app_no,user_id,applicant,species,tree_count,reason,created,updated)
                   VALUES(?,?,?,?,?,?,?,?)""",
                (
                    "VANA-NOMAP0001", citizen_id, "Test Citizen", "Neem", 1,
                    "Missing location", "2026-12-24T10:00:00", "2026-12-24T10:00:00",
                ),
            )
        page = self.officer_client().get("/officer").get_data(as_text=True)
        map_json = page.split('<script id="officerMapData" type="application/json">', 1)[1].split("</script>", 1)[0]
        map_data = json.loads(map_json)
        self.assertEqual(map_data["location_issues"], 1)
        self.assertNotIn("VANA-NOMAP0001", [application["app_no"] for application in map_data["applications"]])

    def test_exact_saved_coordinates_are_rendered_for_citizen_review(self):
        client = vana.app.test_client()
        client.post(
            "/login",
            data={"role": "citizen", "username": "testcitizen", "password": "citizen-password"},
        )
        response = client.get(f"/application/{self.application_id}")
        page = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn('data-lat="11.826631"', page)
        self.assertIn('data-lng="78.247063"', page)
        self.assertIn("Open exact coordinates in OpenStreetMap", page)


if __name__ == "__main__":
    unittest.main()

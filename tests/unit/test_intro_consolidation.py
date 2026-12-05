"""The Verdict dossier is the canonical introduction: / redirects to it, the legacy film stays served."""

from dataclasses import replace

from fastapi.testclient import TestClient

from mortgage.api.app import create_app


def test_homepage_redirects_to_the_dossier_and_the_legacy_film_stays_reachable(env):
    assert env.settings.frontend_home == "/dossier/"
    settings = replace(env.settings, serve_frontend=True)
    with TestClient(create_app(settings, env.db), raise_server_exceptions=True) as client:
        home = client.get("/", follow_redirects=False)
        assert home.status_code == 307 and home.headers["location"] == "/dossier/"
        assert client.get("/dossier/").status_code == 200
        assert client.get("/v3-performance/").status_code == 200

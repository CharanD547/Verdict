"""Container liveness probe.

The API rejects an untrusted `Host` with 421, so a probe that omits the header reports a healthy
server as unhealthy forever. Derive the Host from the same configured value the server trusts.
"""
from __future__ import annotations

import os
import sys
import urllib.request

URL = os.environ.get("HEALTHCHECK_URL", "http://127.0.0.1:8000/healthz")


def trusted_host() -> str:
    env = os.environ
    configured = env.get("TRUSTED_HOSTS") or env.get("PUBLIC_ORIGIN", "")
    return configured.split(",")[0].strip().split("//")[-1].rstrip("/")


def main() -> int:
    host = trusted_host()
    request = urllib.request.Request(URL, headers={"Host": host} if host else {})
    try:
        with urllib.request.urlopen(request, timeout=4) as response:
            return 0 if response.status == 200 else 1
    except Exception:  # noqa: BLE001 - any failure means "not alive"
        return 1


if __name__ == "__main__":
    sys.exit(main())

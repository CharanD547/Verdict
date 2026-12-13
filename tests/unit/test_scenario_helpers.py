"""Scenario preview helper tests: a malformed stored APR must not 500 an advisory preview."""

from __future__ import annotations

from mortgage.services.scenarios import _delta_pp


def test_delta_pp_formats_numeric_rates():
    assert _delta_pp("7.1288", "7.2000") == "+0.0712"


def test_delta_pp_returns_none_for_missing_rates():
    assert _delta_pp(None, "7.1288") is None
    assert _delta_pp("7.1288", None) is None


def test_delta_pp_returns_none_for_malformed_rates():
    # A legacy evaluation row can hold an empty or non-numeric computed_pct.
    # The preview is advisory and read-only, so this must degrade to no delta, not raise.
    assert _delta_pp("", "7.1288") is None
    assert _delta_pp("n/a", "7.1288") is None

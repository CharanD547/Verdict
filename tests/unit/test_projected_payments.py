"""Projected Payments extraction: a blank-form row number must never become money,
while a real dollar amount must still extract exactly.

Regression for the V5.1 "$-required money" change, which tightened the scalar
fields but left the Projected Payments table accepting bare digits, so a form
row number like "03" was stored as $3.00 (300 minor units).
"""

from __future__ import annotations

from mortgage.services.standard_disclosure import _extract_projected_payments as extract

LABELS = [
    "Principal & Interest",
    "Mortgage Insurance",
    "Estimated Escrow",
    "Amount can increase over time",
]


def test_blank_form_row_numbers_are_not_money():
    lines = LABELS + ["03", "09", "01", "+ 1,234.56", "+ 206.13", "+ 310.00"]
    assert extract([lines]) is None


def test_real_dollar_amounts_extract_exactly():
    lines = LABELS + ["$1,234.56", "+$206.13", "+$310.00"]
    result = extract([lines])
    assert result is not None, "real dollar amounts must still extract"
    assert result["principal_interest_payment_minor"] == 123456
    assert result["mortgage_insurance_minor"] == 20613
    assert result["estimated_escrow_minor"] == 31000


def test_continuation_amounts_may_omit_the_dollar_sign():
    # Real TRID forms often print "+ 206.13"; only the leading amount needs "$".
    lines = LABELS + ["$1,234.56", "+ 206.13", "+ 310.00"]
    result = extract([lines])
    assert result is not None
    assert result["mortgage_insurance_minor"] == 20613
    assert result["estimated_escrow_minor"] == 31000

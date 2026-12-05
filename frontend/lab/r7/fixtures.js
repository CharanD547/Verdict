// Demonstration data for demo.html only. Nothing here is fetched, and the page
// says so on every screen. The real workspace never imports this file.
export const DEMO_LOANS = [
  {
    id: "SYN-DEMO-0142",
    principal: 41200000,
    rate: "6.875",
    payment: 270690,
    closing: "2026-12-18",
    readiness: "HELD",
    cure: 61500,
    zeroTolerance: 49500,
    reason: "A processing fee appeared on the Closing Disclosure that was not on the Loan Estimate. Zero tolerance, no recorded cure credit.",
    findings: [
      ["TRID_ZERO", "FAIL", "Zero-tolerance increases total 495.00", 49500],
      ["TRID_CURE", "FAIL", "Required cure 615.00; recorded credit 0.00", 61500],
      ["APR_REGULAR", "FAIL", "Disclosed APR differs from the computed APR", 0],
    ],
  },
  {
    id: "SYN-DEMO-0188",
    principal: 26850000,
    rate: "6.500",
    payment: 169780,
    closing: "2026-12-22",
    readiness: "READY_FOR_EXTERNAL_REVIEW",
    cure: 0,
    zeroTolerance: 0,
    reason: "Every fee on the disclosure matches the estimate, and the cure credit was recorded. An independent approver confirmed the record.",
    findings: [["TRID_ZERO", "PASS", "No zero-tolerance increase", 0]],
  },
  {
    id: "SYN-DEMO-0203",
    principal: 73500000,
    rate: "7.125",
    payment: 495210,
    closing: "2027-01-08",
    readiness: "INCOMPLETE",
    cure: 0,
    zeroTolerance: 0,
    reason: "The Closing Disclosure has not arrived, so nothing can be reconciled yet.",
    findings: [],
  },
];

export const DEMO_WORKFLOW = [
  ["Estimate", "The closer records the Loan Estimate the borrower received. It becomes the baseline for every tolerance check."],
  ["Disclosure", "The Closing Disclosure arrives and is applied to a new version of the case with a receipt."],
  ["Reconcile", "Each rule reports pass or fail with the amount at stake and the fee that caused it."],
  ["Approve", "A correction is proposed against a specific version and decided by a different person."],
];

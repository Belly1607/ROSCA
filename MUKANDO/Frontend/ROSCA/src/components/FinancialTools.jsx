
import { useEffect, useState } from "react";
import { apiRequest } from "../utils/api";

// ====================================================
// FORMATTING
// ====================================================

const formatMoney = (amount) =>
  "P" +
  Number(amount || 0).toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }
  );

const sectionStyle = {
  border:
    "1px solid var(--theme-border, #dddddd)",
  borderRadius: 16,
  padding: 20,
  background:
    "var(--theme-surface, #ffffff)",
  color:
    "var(--theme-text, #111111)",
  marginTop: 20
};

const fieldStyle = {
  width: "100%",
  border:
    "1px solid var(--theme-border, #aaaaaa)",
  borderRadius: 8,
  padding: 12,
  background:
    "var(--theme-surface, #ffffff)",
  color:
    "var(--theme-text, #111111)",
  boxSizing: "border-box"
};

const primaryButton = {
  border: 0,
  borderRadius: 9,
  padding: "11px 16px",
  cursor: "pointer",
  background:
    "var(--theme-primary, #a51c30)",
  color: "#ffffff",
  fontWeight: 700
};

const secondaryButton = {
  ...primaryButton,
  background: "transparent",
  border:
    "1px solid var(--theme-border, #aaaaaa)",
  color:
    "var(--theme-text, #111111)"
};

// ====================================================
// FINANCIAL MANAGEMENT COMPONENT
// ====================================================

export default function FinancialTools() {
  const [tab, setTab] = useState(
    "corrections"
  );

  const [members, setMembers] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [contributions, setContributions] =
    useState([]);

  const [
    selectedMember,
    setSelectedMember
  ] = useState("");

  const [
    selectedContribution,
    setSelectedContribution
  ] = useState("");

  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");

  const [
    corrections,
    setCorrections
  ] = useState([]);

  const [
    selectedCycle,
    setSelectedCycle
  ] = useState("");

  const [report, setReport] = useState(null);

  const [finalized, setFinalized] =
    useState(false);

  const [countedCash, setCountedCash] =
    useState("");

  const [loading, setLoading] = useState(
    false
  );

  const [message, setMessage] = useState(
    ""
  );

  const [error, setError] = useState("");

  // ==================================================
  // FETCH MEMBERS, CONTRIBUTIONS AND CYCLES
  // ==================================================

  async function reload() {
    const [
      memberData,
      contributionData,
      cycleData
    ] = await Promise.all([
      apiRequest("/members"),

      apiRequest("/admin/contributions"),

      apiRequest("/admin/savings-cycles")
    ]);

    setMembers(
      Array.isArray(memberData)
        ? memberData
        : []
    );

    setContributions(
      Array.isArray(contributionData)
        ? contributionData
        : []
    );

    setCycles(
      Array.isArray(cycleData)
        ? cycleData
        : []
    );
  }

  useEffect(() => {
    reload().catch((err) => {
      setError(err.message);
    });
  }, []);

  // ==================================================
  // FETCH CORRECTION HISTORY
  // ==================================================

  useEffect(() => {
    setSelectedContribution("");
    setCorrections([]);

    if (!selectedMember) {
      return;
    }

    apiRequest(
      `/admin/members/${selectedMember}/corrections`
    )
      .then((data) => {
        setCorrections(
          Array.isArray(data)
            ? data
            : []
        );
      })
      .catch((err) => {
        setError(err.message);
      });
  }, [selectedMember]);

  // ==================================================
  // VERIFIED CONTRIBUTIONS FOR SELECTED MEMBER
  // ==================================================

  const visibleContributions =
    contributions.filter(
      (contribution) =>
        String(contribution.user_id) ===
          String(selectedMember) &&

        contribution.status === "verified" &&

        cycles.some(
          (cycle) =>
            String(cycle.cycle_id) ===
              String(contribution.cycle_id) &&

            cycle.status === "active"
        )
    );

  const originalContribution =
    visibleContributions.find(
      (contribution) =>
        String(contribution.contribution_id) ===
        String(selectedContribution)
    );

  const previewShares =
    originalContribution &&
    amount &&
    Number(originalContribution.share_price) > 0
      ? Number(amount) /
        Number(originalContribution.share_price)
      : null;

  const validShares =
    previewShares !== null &&
    Number.isSafeInteger(previewShares) &&
    previewShares > 0;

  // ==================================================
  // CORRECT CONTRIBUTION
  // ==================================================

  async function correctContribution(event) {
    event.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const result = await apiRequest(
        `/admin/contributions/${selectedContribution}/correct`,
        {
          method: "POST",

          body: JSON.stringify({
            correct_amount: amount,
            reason
          })
        }
      );

      setMessage(result.message);

      setAmount("");
      setReason("");
      setSelectedContribution("");

      await reload();

      if (selectedMember) {
        const history = await apiRequest(
          `/admin/members/${selectedMember}/corrections`
        );

        setCorrections(
          Array.isArray(history)
            ? history
            : []
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // ==================================================
  // PREVIEW OR VIEW YEAR-END CALCULATION
  // ==================================================

  async function getYearEnd(
    viewFinalized = false
  ) {
    if (!selectedCycle) {
      return;
    }

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const path = viewFinalized
        ? `/admin/year-end/${selectedCycle}`
        : `/admin/year-end/${selectedCycle}/preview`;

      const result = await apiRequest(
        path
      );

      setReport(result);
      setFinalized(
        Boolean(viewFinalized)
      );
    } catch (err) {
      setReport(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // ==================================================
  // FINALIZE YEAR-END SHARE VALUE
  // ==================================================

  async function finalizeYearEnd(event) {
    event.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      const result = await apiRequest(
        `/admin/year-end/${selectedCycle}/finalize`,
        {
          method: "POST",

          body: JSON.stringify({
            counted_cash: countedCash
          })
        }
      );

      setReport(result);
      setFinalized(true);

      setMessage(
        "Year-end share calculation finalized. No cash payout has been recorded yet."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // ==================================================
  // PAGE
  // ==================================================

  return (
    <section style={sectionStyle}>
      <h2 style={{ marginTop: 0 }}>
        Financial Management
      </h2>

      <p style={{ opacity: 0.8 }}>
        Correct verified transactions or
        calculate each member's year-end
        share value.
      </p>

      {/* ========================================== */}
      {/* TABS */}
      {/* ========================================== */}

      <div
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 20
        }}
      >
        <button
          type="button"
          style={
            tab === "corrections"
              ? primaryButton
              : secondaryButton
          }
          onClick={() => {
            setTab("corrections");
            setError("");
            setMessage("");
          }}
        >
          Transaction Corrections
        </button>

        <button
          type="button"
          style={
            tab === "yearend"
              ? primaryButton
              : secondaryButton
          }
          onClick={() => {
            setTab("yearend");
            setError("");
            setMessage("");
          }}
        >
          Year-End Share Value
        </button>
      </div>

      {/* ========================================== */}
      {/* MESSAGES */}
      {/* ========================================== */}

      {error && (
        <div
          role="alert"
          style={{
            padding: 12,
            borderRadius: 8,
            background: "#7c202a",
            color: "#ffffff",
            marginBottom: 12
          }}
        >
          {error}
        </div>
      )}

      {message && (
        <div
          role="status"
          style={{
            padding: 12,
            borderRadius: 8,
            border: "1px solid #438654",
            marginBottom: 12
          }}
        >
          {message}
        </div>
      )}

      {/* ========================================== */}
      {/* TRANSACTION CORRECTIONS TAB */}
      {/* ========================================== */}

      {tab === "corrections" ? (
        <div>
          <h3>
            Correct a Contribution
          </h3>

          <p>
            Original entries are preserved.
            Only verified contributions from
            an active savings cycle can be
            corrected.
          </p>

          <label
            htmlFor="correct-member"
            style={{
              display: "block",
              marginBottom: 7
            }}
          >
            Choose Member
          </label>

          <select
            id="correct-member"
            style={fieldStyle}
            value={selectedMember}
            onChange={(event) =>
              setSelectedMember(
                event.target.value
              )
            }
          >
            <option value="">
              Select member
            </option>

            {members.map((member) => (
              <option
                key={member.user_id}
                value={member.user_id}
              >
                {member.full_name}
                {" "}
                (#{member.user_id})
              </option>
            ))}
          </select>

          {selectedMember && (
            <>
              <label
                htmlFor="correct-contribution"
                style={{
                  display: "block",
                  margin: "15px 0 7px"
                }}
              >
                Verified Contribution
              </label>

              <select
                id="correct-contribution"
                style={fieldStyle}
                value={selectedContribution}
                onChange={(event) => {
                  setSelectedContribution(
                    event.target.value
                  );

                  setAmount("");
                  setReason("");
                }}
              >
                <option value="">
                  Select contribution
                </option>

                {visibleContributions.map(
                  (contribution) => (
                    <option
                      key={
                        contribution.contribution_id
                      }
                      value={
                        contribution.contribution_id
                      }
                    >
                      #
                      {contribution.contribution_id}
                      {" — "}
                      {formatMoney(
                        Number(
                          contribution.number_of_shares
                        ) *
                        Number(
                          contribution.share_price
                        )
                      )}
                      {" — "}
                      {contribution.number_of_shares}
                      {" shares"}
                    </option>
                  )
                )}
              </select>

              {visibleContributions.length === 0 && (
                <p>
                  No editable contributions
                  found for an active savings
                  cycle.
                </p>
              )}

              {/* ================================= */}
              {/* CORRECTION FORM */}
              {/* ================================= */}

              {originalContribution && (
                <form
                  onSubmit={correctContribution}
                  style={{
                    marginTop: 18
                  }}
                >
                  <p>
                    Original Amount:
                    {" "}
                    <strong>
                      {formatMoney(
                        Number(
                          originalContribution.number_of_shares
                        ) *
                        Number(
                          originalContribution.share_price
                        )
                      )}
                    </strong>
                    {" "}
                    (
                    {
                      originalContribution.number_of_shares
                    }
                    {" shares)"}
                  </p>

                  <label
                    htmlFor="correct-amount"
                    style={{
                      display: "block",
                      marginBottom: 7
                    }}
                  >
                    Correct Cash Amount (P)
                  </label>

                  <input
                    id="correct-amount"
                    style={fieldStyle}
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(event) =>
                      setAmount(
                        event.target.value
                      )
                    }
                  />

                  <p>
                    New Number of Shares:
                    {" "}
                    <strong>
                      {validShares
                        ? previewShares
                        : "Enter a whole-share amount"}
                    </strong>
                  </p>

                  <label
                    htmlFor="correct-reason"
                    style={{
                      display: "block",
                      marginBottom: 7
                    }}
                  >
                    Reason for Correction
                  </label>

                  <textarea
                    id="correct-reason"
                    style={fieldStyle}
                    minLength={5}
                    maxLength={500}
                    rows={3}
                    required
                    value={reason}
                    onChange={(event) =>
                      setReason(
                        event.target.value
                      )
                    }
                    placeholder="Example: Admin entered P150 but received P100"
                  />

                  <button
                    type="submit"
                    disabled={
                      loading ||
                      !validShares
                    }
                    style={{
                      ...primaryButton,
                      opacity:
                        loading || !validShares
                          ? 0.6
                          : 1
                    }}
                  >
                    {loading
                      ? "Saving..."
                      : "Save Correction"}
                  </button>
                </form>
              )}

              {/* ================================= */}
              {/* CORRECTION HISTORY */}
              {/* ================================= */}

              <h3 style={{ marginTop: 28 }}>
                Correction History
              </h3>

              <div
                style={{
                  overflowX: "auto"
                }}
              >
                <table
                  style={{
                    width: "100%",
                    textAlign: "left",
                    borderCollapse: "collapse"
                  }}
                >
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Old Amount</th>
                      <th>New Amount</th>
                      <th>Reason</th>
                      <th>Corrected By</th>
                    </tr>
                  </thead>

                  <tbody>
                    {corrections.map(
                      (correction) => (
                        <tr
                          key={
                            correction.correction_id
                          }
                        >
                          <td>
                            {String(
                              correction.corrected_at
                            ).slice(0, 10)}
                          </td>

                          <td>
                            {formatMoney(
                              correction.old_amount
                            )}
                          </td>

                          <td>
                            {formatMoney(
                              correction.new_amount
                            )}
                          </td>

                          <td>
                            {correction.reason}
                          </td>

                          <td>
                            {
                              correction.corrected_by_name
                            }
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {corrections.length === 0 && (
                <p>
                  No corrections recorded.
                </p>
              )}
            </>
          )}
        </div>
      ) : (
        /* ======================================== */
        /* YEAR-END SHARE CALCULATION TAB */
        /* ======================================== */

        <div>
          <h3>
            Calculate Year-End Distribution
          </h3>

          <p>
            The system counts verified
            shares and collected loan
            interest, deducts fund expenses,
            then divides distributable
            money by total shares.
          </p>

          <label
            htmlFor="yearend-cycle"
            style={{
              display: "block",
              marginBottom: 7
            }}
          >
            Savings Cycle
          </label>

          <select
            id="yearend-cycle"
            style={fieldStyle}
            value={selectedCycle}
            onChange={(event) => {
              setSelectedCycle(
                event.target.value
              );

              setReport(null);
              setFinalized(false);
              setCountedCash("");
            }}
          >
            <option value="">
              Select cycle
            </option>

            {cycles.map((cycle) => (
              <option
                key={cycle.cycle_id}
                value={cycle.cycle_id}
              >
                {cycle.cycle_year}
                {" — "}
                {cycle.status}
              </option>
            ))}
          </select>

          {/* ===================================== */}
          {/* PREVIEW BUTTONS */}
          {/* ===================================== */}

          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              margin: "15px 0"
            }}
          >
            <button
              type="button"
              disabled={
                !selectedCycle ||
                loading
              }
              style={primaryButton}
              onClick={() =>
                getYearEnd(false)
              }
            >
              Preview Calculation
            </button>

            <button
              type="button"
              disabled={
                !selectedCycle ||
                loading
              }
              style={secondaryButton}
              onClick={() =>
                getYearEnd(true)
              }
            >
              View Finalized
            </button>
          </div>

          {/* ===================================== */}
          {/* CALCULATION RESULTS */}
          {/* ===================================== */}

          {report && (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: 12,
                  margin: "15px 0"
                }}
              >
                {[
                  [
                    "Total Verified Shares",
                    report.total_shares
                  ],

                  [
                    "Member Contributions",
                    formatMoney(
                      report.contributions_total
                    )
                  ],

                  [
                    "Collected Loan Interest",
                    formatMoney(
                      report.interest_total
                    )
                  ],

                  [
                    "Fund Expenses",
                    formatMoney(
                      report.expenses_total
                    )
                  ],

                  [
                    "Distributable Money",
                    formatMoney(
                      report.distributable_total
                    )
                  ],

                  [
                    "New Value Per Share",
                    formatMoney(
                      report.new_share_value
                    )
                  ]
                ].map(
                  ([label, value]) => (
                    <div
                      key={label}
                      style={{
                        ...sectionStyle,
                        margin: 0,
                        padding: 12
                      }}
                    >
                      <small>
                        {label}
                      </small>

                      <div
                        style={{
                          fontSize: 21,
                          fontWeight: 750,
                          marginTop: 5
                        }}
                      >
                        {value}
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* ================================= */}
              {/* MEMBER PAYOUT TABLE */}
              {/* ================================= */}

              <h3>
                Member Payouts
              </h3>

              <div
                style={{
                  overflowX: "auto"
                }}
              >
                <table
                  style={{
                    width: "100%",
                    textAlign: "left",
                    borderCollapse: "collapse"
                  }}
                >
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Shares</th>
                      <th>Year-End Payout</th>
                    </tr>
                  </thead>

                  <tbody>
                    {report.members.map(
                      (member) => (
                        <tr
                          key={member.user_id}
                        >
                          <td>
                            {member.full_name}
                          </td>

                          <td>
                            {member.shares}
                          </td>

                          <td>
                            {formatMoney(
                              member.payout
                            )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              {/* ================================= */}
              {/* FINALIZATION */}
              {/* ================================= */}

              {finalized ? (
                <p style={{ marginTop: 20 }}>
                  <strong>
                    Finalized Calculation:
                  </strong>
                  {" "}
                  This is a locked snapshot.
                  Recording the actual cash
                  payouts is a separate step.
                </p>
              ) : (
                <form
                  onSubmit={finalizeYearEnd}
                  style={{
                    marginTop: 24
                  }}
                >
                  <p>
                    Before finalization,
                    close the savings cycle,
                    settle all loans and
                    independently count
                    the cash/bank balance.
                  </p>

                  <label
                    htmlFor="counted-cash"
                    style={{
                      display: "block",
                      marginBottom: 7
                    }}
                  >
                    Independently Counted
                    Cash/Bank Balance (P)
                  </label>

                  <input
                    id="counted-cash"
                    style={fieldStyle}
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={countedCash}
                    onChange={(event) =>
                      setCountedCash(
                        event.target.value
                      )
                    }
                    placeholder="Enter counted amount"
                  />

                  <button
                    type="submit"
                    disabled={loading}
                    style={{
                      ...primaryButton,
                      marginTop: 12
                    }}
                  >
                    {loading
                      ? "Finalizing..."
                      : "Finalize Share Value"}
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

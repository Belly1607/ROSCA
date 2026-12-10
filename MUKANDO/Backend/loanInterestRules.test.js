
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateOverdueInterestCents,
  shouldApplyOverdueInterest
} = require("./loanInterestRules");

// Test the 20% calculation.

test("P50 outstanding produces P10 interest", () => {
  assert.equal(
    calculateOverdueInterestCents(5000),
    1000
  );
});

test("P250 outstanding produces P50 interest", () => {
  assert.equal(
    calculateOverdueInterestCents(25000),
    5000
  );
});

test("Interest rounds to the nearest cent", () => {
  assert.equal(
    calculateOverdueInterestCents(5028),
    1006
  );
});

// Test when the system should charge interest.

test("Overdue active loan with unpaid principal qualifies", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "active",
      isPastDue: true,
      principalOutstandingCents: 5000,
      hasExistingCharge: false
    }),
    true
  );
});

test("Loan not yet overdue receives no charge", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "active",
      isPastDue: false,
      principalOutstandingCents: 5000,
      hasExistingCharge: false
    }),
    false
  );
});

test("Fully paid loan receives no charge", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "paid",
      isPastDue: true,
      principalOutstandingCents: 0,
      hasExistingCharge: false
    }),
    false
  );
});

test("Cancelled loan receives no charge", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "cancelled",
      isPastDue: true,
      principalOutstandingCents: 5000,
      hasExistingCharge: false
    }),
    false
  );
});

test("Existing interest charge prevents another charge", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "overdue",
      isPastDue: true,
      principalOutstandingCents: 5000,
      hasExistingCharge: true
    }),
    false
  );
});

test("Zero outstanding principal receives no charge", () => {
  assert.equal(
    shouldApplyOverdueInterest({
      loanStatus: "active",
      isPastDue: true,
      principalOutstandingCents: 0,
      hasExistingCharge: false
    }),
    false
  );
});

test("Negative principal is rejected", () => {
  assert.throws(
    () => calculateOverdueInterestCents(-500),
    /Invalid outstanding principal/
  );
});

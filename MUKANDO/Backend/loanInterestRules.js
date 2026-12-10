
const OVERDUE_INTEREST_PERCENT = 20;

function calculateOverdueInterestCents(principalOutstandingCents) {
  if (
    !Number.isSafeInteger(principalOutstandingCents) ||
    principalOutstandingCents < 0
  ) {
    throw new TypeError("Invalid outstanding principal");
  }

  // Calculate 20%, rounding to the nearest cent.
  const amount =
    (BigInt(principalOutstandingCents) * 20n + 50n) / 100n;

  return Number(amount);
}

function shouldApplyOverdueInterest({
  loanStatus,
  isPastDue,
  principalOutstandingCents,
  hasExistingCharge
}) {
  if (
    !Number.isSafeInteger(principalOutstandingCents) ||
    principalOutstandingCents < 0
  ) {
    throw new TypeError("Invalid outstanding principal");
  }

  if (
    typeof isPastDue !== "boolean" ||
    typeof hasExistingCharge !== "boolean"
  ) {
    throw new TypeError("Invalid overdue assessment");
  }

  return (
    ["active", "overdue"].includes(loanStatus) &&
    isPastDue &&
    principalOutstandingCents > 0 &&
    !hasExistingCharge
  );
}

module.exports = {
  OVERDUE_INTEREST_PERCENT,
  calculateOverdueInterestCents,
  shouldApplyOverdueInterest
};

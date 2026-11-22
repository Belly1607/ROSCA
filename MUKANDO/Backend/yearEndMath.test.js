
const test = require("node:test");
const assert = require("node:assert/strict");

// ==============================================
// UBC ROSCA YEAR-END SHARE CALCULATION TEST
// Uses fictional profit, not actual database data
// ==============================================

function calculateYearEnd({
  members,
  contributionsCents,
  interestCents,
  expensesCents
}) {
  const totalShares = members.reduce(
    (sum, member) => sum + member.shares,
    0
  );

  if (
    !Number.isSafeInteger(totalShares) ||
    totalShares <= 0 ||
    members.some(
      member =>
        !Number.isSafeInteger(member.shares) ||
        member.shares <= 0
    )
  ) {
    throw new Error("Invalid shares");
  }

  const distributableCents =
    contributionsCents +
    interestCents -
    expensesCents;

  if (
    !Number.isSafeInteger(distributableCents) ||
    distributableCents < 0
  ) {
    throw new Error("Invalid distributable amount");
  }

  const totalMoneyBig = BigInt(distributableCents);
  const totalSharesBig = BigInt(totalShares);

  const payouts = members.map(member => {
    const numerator =
      totalMoneyBig * BigInt(member.shares);

    return {
      ...member,
      payoutCents: Number(
        numerator / totalSharesBig
      ),
      remainder: numerator % totalSharesBig
    };
  });

  let leftover =
    distributableCents -
    payouts.reduce(
      (sum, member) => sum + member.payoutCents,
      0
    );

  payouts.sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return a.remainder > b.remainder ? -1 : 1;
    }

    return a.id - b.id;
  });

  for (let i = 0; i < leftover; i++) {
    payouts[i].payoutCents += 1;
  }

  payouts.sort((a, b) => a.id - b.id);

  return {
    totalShares,
    distributableCents,
    shareValue: distributableCents / 100 / totalShares,
    payouts
  };
}

// ==============================================
// MEMBERS FROM OUR TEST EXAMPLE
// ==============================================

const members = [
  { id: 1, name: "Esabel Mutisi", shares: 100 },
  { id: 2, name: "Eee Mutisi", shares: 90 }
];

// ==============================================
// TEST 1: CURRENT VALUE, NO INTEREST
// ==============================================

test("No profit keeps shares at P5", () => {
  const result = calculateYearEnd({
    members,
    contributionsCents: 95000,
    interestCents: 0,
    expensesCents: 0
  });

  assert.equal(result.totalShares, 190);
  assert.equal(result.distributableCents, 95000);
  assert.equal(result.shareValue, 5);
  assert.equal(result.payouts[0].payoutCents, 50000);
  assert.equal(result.payouts[1].payoutCents, 45000);
});

// ==============================================
// TEST 2: PROFIT INCREASES SHARE VALUE TO P8
// ==============================================

test("P570 profit increases share value to P8", () => {
  const result = calculateYearEnd({
    members,
    contributionsCents: 95000,
    interestCents: 57000,
    expensesCents: 0
  });

  assert.equal(result.totalShares, 190);
  assert.equal(result.distributableCents, 152000);
  assert.equal(result.shareValue, 8);

  assert.equal(
    result.payouts[0].payoutCents,
    80000
  );

  assert.equal(
    result.payouts[1].payoutCents,
    72000
  );

  console.log("\nUBC ROSCA PROFIT TEST");
  console.log("--------------------------");
  console.log("Total shares:", result.totalShares);
  console.log("Total fund: P1520.00");
  console.log("New share value: P" + result.shareValue);
  console.log("Esabel payout: P800.00");
  console.log("Eee payout: P720.00");
});

// ==============================================
// TEST 3: FUND EXPENSES REDUCE SHARE VALUE
// ==============================================

test("Expenses reduce distributable money", () => {
  const result = calculateYearEnd({
    members,
    contributionsCents: 95000,
    interestCents: 57000,
    expensesCents: 9500
  });

  assert.equal(result.distributableCents, 142500);
  assert.equal(result.shareValue, 7.5);

  assert.equal(
    result.payouts[0].payoutCents,
    75000
  );

  assert.equal(
    result.payouts[1].payoutCents,
    67500
  );
});

// ==============================================
// TEST 4: PAYOUTS MUST EQUAL DISTRIBUTABLE FUND
// ==============================================

test("Rounding never loses or creates money", () => {
  const result = calculateYearEnd({
    members,
    contributionsCents: 95000,
    interestCents: 57001,
    expensesCents: 0
  });

  const sumPayouts = result.payouts.reduce(
    (sum, member) => sum + member.payoutCents,
    0
  );

  assert.equal(
    sumPayouts,
    result.distributableCents
  );
});

// ==============================================
// TEST 5: ZERO SHARES MUST BE REJECTED
// ==============================================

test("Cannot divide by zero shares", () => {
  assert.throws(() => {
    calculateYearEnd({
      members: [],
      contributionsCents: 95000,
      interestCents: 57000,
      expensesCents: 0
    });
  }, /Invalid shares/);
});


const crypto = require('crypto');

module.exports = function registerFinancialRoutes(app, {
  db, authenticateToken, authorizeRole, asyncRoute, fail, httpError, validId, toCents, money
}) {
  const admin = [authenticateToken, authorizeRole('admin')];
  const isSafeAmount = (n) => Number.isSafeInteger(n) && n >= 0;

  // Convert DB money values into exact integer cents.
  function cents(v) {
    const n = toCents(v);
    if (n === null || !isSafeAmount(n)) {
      throw httpError(409, 'Invalid financial amount in database');
    }
    return n;
  }

  async function prepareYearEnd(conn, cycleId, lock = false) {
    const [cycles] = await conn.query(
      `SELECT cycle_id, cycle_year, status, share_price
       FROM savings_cycles
       WHERE cycle_id = ? ${lock ? 'FOR UPDATE' : ''}`,
      [cycleId]
    );

    const cycle = cycles[0];

    if (!cycle) {
      throw httpError(404, 'Savings cycle not found');
    }

    const [rows] = await conn.query(
      `SELECT
         u.user_id,
         u.full_name,
         SUM(c.number_of_shares) AS shares
       FROM contributions c
       JOIN users u ON u.user_id = c.user_id
       WHERE c.cycle_id = ?
         AND c.status = 'verified'
       GROUP BY u.user_id, u.full_name
       ORDER BY u.user_id`,
      [cycleId]
    );

    if (!rows.length) {
      throw httpError(409, 'No verified shares in this cycle');
    }

    const members = rows.map(r => ({
      user_id: r.user_id,
      full_name: r.full_name,
      shares: Number(r.shares)
    }));

    const shares = members.reduce(
      (n, m) => n + m.shares,
      0
    );

    if (!Number.isSafeInteger(shares) || shares <= 0) {
      throw httpError(409, 'Invalid total shares');
    }

    const [[contributions]] = await conn.query(
      `SELECT
         COALESCE(
           SUM(number_of_shares * share_price), 0
         ) AS amount
       FROM contributions
       WHERE cycle_id = ?
         AND status = 'verified'`,
      [cycleId]
    );

    const [[interest]] = await conn.query(
      `SELECT
         COALESCE(SUM(r.interest_paid), 0) AS amount
       FROM repayments r
       JOIN loans l ON l.loan_id = r.loan_id
       WHERE l.cycle_id = ?
         AND r.status = 'verified'`,
      [cycleId]
    );

    // Check the actual fund_expenses schema before calculating expenses.
    const [columns] = await conn.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'fund_expenses'`
    );

    const names = new Set(
      columns.map(c => c.COLUMN_NAME)
    );

    let expenseAmount = '0.00';

    if (names.has('cycle_id')) {
      const [[e]] = await conn.query(
        `SELECT
           COALESCE(SUM(amount), 0) AS amount
         FROM fund_expenses
         WHERE cycle_id = ?
           AND status = 'verified'`,
        [cycleId]
      );

      expenseAmount = e.amount;

    } else if (names.size) {
      const [[e]] = await conn.query(
        `SELECT COUNT(*) AS records
         FROM fund_expenses
         WHERE status = 'verified'`
      );

      if (Number(e.records) > 0) {
        throw httpError(
          409,
          'Expenses have no cycle_id. Assign expenses to a savings cycle before year-end calculation.'
        );
      }

    } else {
      throw httpError(
        409,
        'fund_expenses table not found'
      );
    }

    const contributionsCents = cents(
      contributions.amount
    );

    const interestCents = cents(
      interest.amount
    );

    const expensesCents = cents(
      expenseAmount
    );

    const cashCents =
      contributionsCents +
      interestCents -
      expensesCents;

    if (
      !Number.isSafeInteger(cashCents) ||
      cashCents < 0
    ) {
      throw httpError(
        409,
        'Distributable funds are negative or exceed safe limits'
      );
    }

    // Do not distribute while the fund still has loan assets
    // or unresolved transactions.
    const [[unsettled]] = await conn.query(
      `SELECT COUNT(*) AS n
       FROM loans
       WHERE status NOT IN ('paid', 'cancelled')`
    );

    if (Number(unsettled.n) > 0) {
      throw httpError(
        409,
        'Settle all outstanding loans before finalizing year-end shares'
      );
    }

    const [[cancelled]] = await conn.query(
      `SELECT COUNT(*) AS n
       FROM loans
       WHERE cycle_id = ?
         AND status = 'cancelled'`,
      [cycleId]
    );

    if (Number(cancelled.n) > 0) {
      throw httpError(
        409,
        'Cancelled loans need reconciliation before year-end'
      );
    }

    const [[pendingContributions]] = await conn.query(
      `SELECT COUNT(*) AS n
       FROM contributions
       WHERE cycle_id = ?
         AND status = 'pending'`,
      [cycleId]
    );

    const [[pendingLoans]] = await conn.query(
      `SELECT COUNT(*) AS n
       FROM loan_applications
       WHERE cycle_id = ?
         AND status IN ('pending', 'approved')`,
      [cycleId]
    );

    if (
      Number(pendingContributions.n) +
      Number(pendingLoans.n) > 0
    ) {
      throw httpError(
        409,
        'Resolve pending contributions and loan applications first'
      );
    }

    // Allocate cents proportionally.
    // Any remaining cents are assigned deterministically.
    const totalBig = BigInt(cashCents);
    const sharesBig = BigInt(shares);

    const allocations = members.map(m => {
      const numerator =
        totalBig * BigInt(m.shares);

      const base = numerator / sharesBig;
      const remainder = numerator % sharesBig;

      return {
        ...m,
        payoutCents: Number(base),
        remainder
      };
    });

    let leftover =
      cashCents -
      allocations.reduce(
        (s, m) => s + m.payoutCents,
        0
      );

    allocations.sort((a, b) =>
      a.remainder === b.remainder
        ? Number(a.user_id) - Number(b.user_id)
        : a.remainder > b.remainder ? -1 : 1
    );

    for (let i = 0; i < leftover; i++) {
      allocations[i].payoutCents++;
    }

    allocations.sort(
      (a, b) => Number(a.user_id) - Number(b.user_id)
    );

    return {
      cycle_id: cycle.cycle_id,
      cycle_year: cycle.cycle_year,
      cycle_status: cycle.status,
      original_share_price: cycle.share_price,
      total_shares: shares,
      contributions_total: money(contributionsCents),
      interest_total: money(interestCents),
      expenses_total: money(expensesCents),
      distributable_total: money(cashCents),
      new_share_value: (
        cashCents / 100 / shares
      ).toFixed(6),

      members: allocations.map(({
        user_id,
        full_name,
        shares,
        payoutCents
      }) => ({
        user_id,
        full_name,
        shares,
        payout: money(payoutCents)
      }))
    };
  }

  // GET FINALIZED YEAR-END CALCULATION
  app.get(
    '/admin/year-end/:id',
    ...admin,
    asyncRoute(async (req, res) => {
      const id = validId(req.params.id);

      if (!id) {
        return fail(res, 400, 'Invalid cycle ID');
      }

      const [rows] = await db.query(
        `SELECT snapshot_json
         FROM year_end_calculations
         WHERE cycle_id = ?`,
        [id]
      );

      if (!rows.length) {
        return fail(
          res,
          404,
          'No finalized calculation for this cycle'
        );
      }

      res.json(
        JSON.parse(rows[0].snapshot_json)
      );
    })
  );

  // PREVIEW YEAR-END CALCULATION
  app.get(
    '/admin/year-end/:id/preview',
    ...admin,
    asyncRoute(async (req, res) => {
      const id = validId(req.params.id);

      if (!id) {
        return fail(res, 400, 'Invalid cycle ID');
      }

      const [rows] = await db.query(
        `SELECT calculation_id
         FROM year_end_calculations
         WHERE cycle_id = ?`,
        [id]
      );

      if (rows.length) {
        return fail(
          res,
          409,
          'Already finalized. Open the finalized year-end calculation.'
        );
      }

      res.json(
        await prepareYearEnd(db, id)
      );
    })
  );

  // FINALIZE YEAR-END SHARE VALUE
  app.post(
    '/admin/year-end/:id/finalize',
    ...admin,
    asyncRoute(async (req, res) => {
      const id = validId(req.params.id);
      const verifiedCash = toCents(
        req.body?.counted_cash
      );

      if (!id || verifiedCash === null) {
        return fail(
          res,
          400,
          'Enter a valid physical cash/bank balance'
        );
      }

      const conn = await db.getConnection();

      try {
        await conn.beginTransaction();

        const [existing] = await conn.query(
          `SELECT calculation_id
           FROM year_end_calculations
           WHERE cycle_id = ?
           FOR UPDATE`,
          [id]
        );

        if (existing.length) {
          throw httpError(
            409,
            'Year-end calculation is already finalized'
          );
        }

        const preview = await prepareYearEnd(
          conn,
          id,
          true
        );

        if (preview.cycle_status !== 'closed') {
          throw httpError(
            409,
            'Close the ended savings cycle before finalizing its share value'
          );
        }

        if (
          cents(preview.distributable_total) !==
          verifiedCash
        ) {
          throw httpError(
            409,
            'Counted cash does not match the calculated distributable balance. Reconcile the difference before finalizing.'
          );
        }

        const snapshot = {
          ...preview,
          finalized: true,
          finalized_at: new Date().toISOString(),
          finalized_by: req.user.user_id
        };

        await conn.query(
          `INSERT INTO year_end_calculations
           (
             cycle_id,
             total_shares,
             contributions_total,
             interest_total,
             expenses_total,
             distributable_total,
             share_value,
             snapshot_json,
             finalized_by
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            preview.total_shares,
            preview.contributions_total,
            preview.interest_total,
            preview.expenses_total,
            preview.distributable_total,
            preview.new_share_value,
            JSON.stringify(snapshot),
            req.user.user_id
          ]
        );

        await conn.commit();

        res.status(201).json(snapshot);

      } catch (err) {
        await conn.rollback();
        throw err;

      } finally {
        conn.release();
      }
    })
  );

  // MEMBER CONTRIBUTION CORRECTION HISTORY
  app.get(
    '/admin/members/:id/corrections',
    ...admin,
    asyncRoute(async (req, res) => {
      const id = validId(req.params.id);

      if (!id) {
        return fail(res, 400, 'Invalid member ID');
      }

      const [rows] = await db.query(
        `SELECT
           cc.*,
           a.full_name AS corrected_by_name
         FROM contribution_corrections cc
         JOIN contributions c
           ON c.contribution_id = cc.original_contribution_id
         JOIN users a
           ON a.user_id = cc.corrected_by
         WHERE c.user_id = ?
         ORDER BY cc.corrected_at DESC`,
        [id]
      );

      res.json(rows);
    })
  );

  // CORRECT A VERIFIED CONTRIBUTION
  app.post(
    '/admin/contributions/:id/correct',
    ...admin,
    asyncRoute(async (req, res) => {
      const id = validId(req.params.id);
      const amountCents = toCents(
        req.body?.correct_amount
      );
      const reason = req.body?.reason;

      if (
        !id ||
        !amountCents ||
        typeof reason !== 'string' ||
        reason.trim().length < 5 ||
        reason.trim().length > 500
      ) {
        return fail(
          res,
          400,
          'Enter a positive corrected amount and a reason (5–500 characters)'
        );
      }

      const conn = await db.getConnection();

      try {
        await conn.beginTransaction();

        const [items] = await conn.query(
          `SELECT
             c.*,
             s.status AS cycle_status
           FROM contributions c
           JOIN savings_cycles s
             ON s.cycle_id = c.cycle_id
           WHERE c.contribution_id = ?
           FOR UPDATE`,
          [id]
        );

        if (!items.length) {
          throw httpError(
            404,
            'Contribution not found'
          );
        }

        const old = items[0];

        if (old.status !== 'verified') {
          throw httpError(
            409,
            'Only verified contributions can be corrected'
          );
        }

        if (old.cycle_status !== 'active') {
          throw httpError(
            409,
            'The savings cycle is not active; year-end records are locked'
          );
        }

        const priceCents = cents(old.share_price);

        if (amountCents % priceCents !== 0) {
          throw httpError(
            400,
            'Corrected amount must buy whole shares'
          );
        }

        const newShares =
          amountCents / priceCents;

        if (
          !Number.isSafeInteger(newShares) ||
          newShares < 1 ||
          newShares > 1000000
        ) {
          throw httpError(
            400,
            'Invalid new share count'
          );
        }

        const [[previous]] = await conn.query(
          `SELECT COUNT(*) AS n
           FROM contribution_corrections
           WHERE original_contribution_id = ?`,
          [id]
        );

        if (Number(previous.n)) {
          throw httpError(
            409,
            'This contribution has already been corrected'
          );
        }

        const oldCents =
          cents(old.share_price) *
          Number(old.number_of_shares);

        if (oldCents === amountCents) {
          throw httpError(
            400,
            'Corrected amount is unchanged'
          );
        }

        const ref =
          `CORR-${crypto.randomUUID()}`;

        const [inserted] = await conn.query(
          `INSERT INTO contributions
           (
             user_id,
             cycle_id,
             contribution_month,
             number_of_shares,
             share_price,
             payment_date,
             payment_reference,
             status,
             verified_by,
             verified_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, 'verified', ?, NOW())`,
          [
            old.user_id,
            old.cycle_id,
            old.contribution_month,
            newShares,
            old.share_price,
            old.payment_date,
            ref,
            req.user.user_id
          ]
        );

        await conn.query(
          `UPDATE contributions
           SET status = 'reversed'
           WHERE contribution_id = ?`,
          [id]
        );

        await conn.query(
          `INSERT INTO contribution_corrections
           (
             original_contribution_id,
             replacement_contribution_id,
             old_amount,
             new_amount,
             reason,
             corrected_by
           )
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            id,
            inserted.insertId,
            money(oldCents),
            money(amountCents),
            reason.trim(),
            req.user.user_id
          ]
        );

        await conn.commit();

        res.status(201).json({
          message:
            'Correction saved; original entry preserved',
          original_contribution_id: id,
          replacement_contribution_id: inserted.insertId,
          new_amount: money(amountCents),
          new_shares: newShares
        });

      } catch (err) {
        await conn.rollback();
        throw err;

      } finally {
        conn.release();
      }
    })
  );
};

// Margin-shortfall and square-off simulator. Simplified, educational maths; not a broker's actual rules.
(function (root) {
  const POLICIES = {
    loss: { label: "Biggest loss first", sort: (a, b) => a.pnl - b.pnl },
    margin: { label: "Highest margin % first", sort: (a, b) => b.m - a.m },
    largest: { label: "Largest position first", sort: (a, b) => b.mv - a.mv },
    listed: { label: "In the order listed", sort: (a, b) => a.idx - b.idx },
  };

  // positions: [{name, qty, buy, price, marginPct}], move: % applied to every price,
  // ratePct: interest % a year, days: days the funding has run
  function compute(positions, opts) {
    const move = (opts.move || 0) / 100;
    const rows = positions
      .filter((p) => p.qty > 0 && p.buy > 0 && p.price > 0)
      .map((p, idx) => {
        const c = p.price * (1 + move);
        const m = Math.min(Math.max(p.marginPct, 5), 100) / 100;
        const mv = p.qty * c;
        const loan = p.qty * p.buy * (1 - m);
        return { idx, name: p.name || "Position " + (idx + 1), qty: p.qty, buy: p.buy, c, m, mv, loan, pnl: p.qty * (c - p.buy) };
      });
    const mv = rows.reduce((s, r) => s + r.mv, 0);
    const principal = rows.reduce((s, r) => s + r.loan, 0);
    const interest = principal * (opts.ratePct / 100) * (opts.days / 365);
    const loan = principal + interest;
    const equity = mv - loan;
    const required = rows.reduce((s, r) => s + r.m * r.mv, 0);
    const shortfall = Math.max(0, required - equity);
    return { rows, mv, principal, interest, loan, equity, required, shortfall };
  }

  // Selling value V at market repays V of the loan: equity is unchanged and the requirement falls by m*V,
  // so the shortfall falls by m*V. Sell whole shares, in policy order, until the shortfall is covered.
  function ladder(state, policyKey) {
    const order = state.rows.slice().sort(POLICIES[policyKey].sort);
    let left = state.shortfall;
    const steps = [];
    for (const r of order) {
      if (left <= 1e-6) break;
      let qty = Math.ceil(left / (r.m * r.c) - 1e-9);
      qty = Math.min(qty, r.qty);
      const value = qty * r.c;
      left = Math.max(0, left - r.m * value);
      steps.push({ name: r.name, qty, ofQty: r.qty, price: r.c, value, left, realised: qty * (r.c - r.buy) });
    }
    const sold = steps.reduce((s, x) => s + x.value, 0);
    const realised = steps.reduce((s, x) => s + x.realised, 0);
    return { steps, sold, realised, covered: left <= 1e-6, left, touched: steps.length };
  }

  const api = { POLICIES, compute, ladder };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MTFSim = api;
})(this);

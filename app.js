const $ = (id) => document.getElementById(id);

const state = {
    calc: "invest"
};

const C = 2 * Math.PI * 44; // donut circumference for r=44

function fmtUSD(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return "$0";
    return x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
function fmtUSD2(n) {
    const x = Number(n);
    if (!Number.isFinite(x)) return "$0.00";
    return x.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtPct(x) { return `${Number(x).toFixed(1)}%`; }
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

function setDonut(aVal, bVal) {
    const total = Math.max(0.000001, aVal + bVal);
    const pA = clamp(aVal / total, 0, 1);
    const pB = clamp(bVal / total, 0, 1);

    const dashA = `${(pA * C).toFixed(2)} ${C.toFixed(2)}`;
    const dashB = `${(pB * C).toFixed(2)} ${C.toFixed(2)}`;

    $("donutA").style.strokeDasharray = dashA;
    $("donutA").style.strokeDashoffset = "0";

    $("donutB").style.strokeDasharray = dashB;
    $("donutB").style.strokeDashoffset = (-pA * C).toFixed(2);
}

function adjustForInflation(nominal, annualInflPct, years) {
    const infl = annualInflPct / 100;
    return nominal / Math.pow(1 + infl, years);
}

function computeMonthlyFV({ initial, monthly, annualRatePct, years }) {
    const r = (annualRatePct / 100) / 12;
    const n = years * 12;

    const growthFactor = Math.pow(1 + r, n);
    const fvInitial = initial * growthFactor;

    const fvContrib = (r === 0)
        ? (monthly * n)
        : (monthly * ((growthFactor - 1) / r));

    const total = fvInitial + fvContrib;
    const contributions = initial + (monthly * n);
    const growth = total - contributions;

    return { total, contributions, growth };
}

function computeLumpFV({ initial, annualRatePct, years }) {
    const r = annualRatePct / 100;
    const total = initial * Math.pow(1 + r, years);
    const contributions = initial;
    const growth = total - contributions;
    return { total, contributions, growth };
}

function computeDebtPayoff({ balance, aprPct, payment }) {
    const r = (aprPct / 100) / 12;
    if (payment <= 0) return { months: Infinity, totalPaid: 0, totalInterest: 0 };

    // if payment doesn't cover monthly interest, never pays off
    const monthlyInterest = balance * r;
    if (r > 0 && payment <= monthlyInterest) return { months: Infinity, totalPaid: 0, totalInterest: 0 };

    let b = balance;
    let months = 0;
    let totalPaid = 0;

    while (b > 0 && months < 1200) { // cap 100 years
        const interest = b * r;
        const principal = payment - interest;
        b = b - principal;
        totalPaid += payment;
        months++;
        if (b < 0) break;
    }

    const totalInterest = totalPaid - balance;
    return { months, totalPaid, totalInterest };
}

/* ---------------- UI builders ---------------- */

function rowRange({ id, label, pillId, pillClass = "", min, max, step, value, minLabel, maxLabel, hint }) {
    return `
    <div class="row">
      <div class="labelWrap">
        <div class="label">${label}</div>
        <div class="pill ${pillClass}" id="${pillId}">—</div>
      </div>
      <input class="range" id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
      <div class="minmax"><span>${minLabel}</span><span>${maxLabel}</span></div>
      ${hint ? `<div class="hint">${hint}</div>` : ``}
    </div>
  `;
}

function rowInputs(fields) {
    return `
    <div class="row">
      <div class="inline">
        ${fields.map(f => `
          <div class="field">
            <label for="${f.id}">${f.label}</label>
            <input id="${f.id}" type="${f.type || "number"}" value="${f.value}" ${f.step ? `step="${f.step}"` : ""}>
          </div>
        `).join("")}
      </div>
      ${fields.some(f => f.hint) ? `<div class="hint">${fields.find(f => f.hint)?.hint || ""}</div>` : ``}
    </div>
  `;
}

function setMeta({ title, sub, legendA, legendB, centerK, centerS, showDonut, sideHint }) {
    $("calcTitle").textContent = title;
    $("calcSub").textContent = sub;
    $("legendA").textContent = legendA;
    $("legendB").textContent = legendB;
    $("centerK").textContent = centerK;
    $("centerS").textContent = centerS;
    $("donutSection").style.display = showDonut ? "grid" : "none";
    $("sideHint").textContent = sideHint;
}

function setCallout(text) {
    const c = $("callout");
    if (!text) {
        c.hidden = true;
        c.textContent = "";
        return;
    }
    c.hidden = false;
    c.textContent = text;
}

/* ---------------- calculators config ---------------- */

function renderControls(calc) {
    const controls = $("controls");
    let html = "";

    if (calc === "invest") {
        html += rowRange({ id: "initial", label: "Initial investment", pillId: "p_initial", min: 0, max: 500000, step: 500, value: 10000, minLabel: "$0", maxLabel: "$500k" });
        html += rowRange({ id: "monthly", label: "Monthly contribution", pillId: "p_monthly", min: 0, max: 10000, step: 25, value: 500, minLabel: "$0", maxLabel: "$10k" });
        html += rowRange({ id: "rate", label: "Expected return rate (annual)", pillId: "p_rate", pillClass: "pill--blue", min: 0, max: 20, step: 0.1, value: 7, minLabel: "0%", maxLabel: "20%" });
        html += rowRange({ id: "years", label: "Time period", pillId: "p_years", min: 1, max: 50, step: 1, value: 20, minLabel: "1", maxLabel: "50" });
        html += rowRange({ id: "infl", label: "Annual inflation (optional)", pillId: "p_infl", min: 0, max: 10, step: 0.1, value: 2.5, minLabel: "0%", maxLabel: "10%", hint: "We show both nominal and inflation-adjusted value." });
    }

    if (calc === "retirement") {
        html += rowRange({ id: "start", label: "Current savings", pillId: "p_start", min: 0, max: 1000000, step: 1000, value: 25000, minLabel: "$0", maxLabel: "$1M" });
        html += rowRange({ id: "monthly", label: "Monthly contribution", pillId: "p_monthly", min: 0, max: 20000, step: 50, value: 800, minLabel: "$0", maxLabel: "$20k" });
        html += rowRange({ id: "rate", label: "Expected return rate (annual)", pillId: "p_rate", pillClass: "pill--blue", min: 0, max: 15, step: 0.1, value: 6.5, minLabel: "0%", maxLabel: "15%" });
        html += rowRange({ id: "years", label: "Years until retirement", pillId: "p_years", min: 1, max: 60, step: 1, value: 30, minLabel: "1", maxLabel: "60" });
        html += rowInputs([
            { id: "raise", label: "Annual contribution increase (%)", value: "2", step: "0.1" },
            { id: "infl", label: "Inflation (%)", value: "2.5", step: "0.1" }
        ]);
    }

    if (calc === "401k") {
        html += rowRange({ id: "salary", label: "Annual salary", pillId: "p_salary", min: 20000, max: 400000, step: 1000, value: 90000, minLabel: "$20k", maxLabel: "$400k" });
        html += rowRange({ id: "employeePct", label: "Your contribution (% of salary)", pillId: "p_empPct", pillClass: "pill--blue", min: 0, max: 30, step: 0.5, value: 10, minLabel: "0%", maxLabel: "30%" });
        html += rowRange({ id: "matchPct", label: "Employer match (% of salary)", pillId: "p_matchPct", min: 0, max: 15, step: 0.5, value: 4, minLabel: "0%", maxLabel: "15%", hint: "Simplified: match is a flat % of salary." });
        html += rowRange({ id: "start", label: "Current 401(k) balance", pillId: "p_start", min: 0, max: 1000000, step: 1000, value: 30000, minLabel: "$0", maxLabel: "$1M" });
        html += rowRange({ id: "rate", label: "Expected return rate (annual)", pillId: "p_rate", pillClass: "pill--blue", min: 0, max: 15, step: 0.1, value: 6.5, minLabel: "0%", maxLabel: "15%" });
        html += rowRange({ id: "years", label: "Years invested", pillId: "p_years", min: 1, max: 45, step: 1, value: 25, minLabel: "1", maxLabel: "45" });
    }

    if (calc === "roth") {
        html += rowRange({ id: "start", label: "Current Roth IRA balance", pillId: "p_start", min: 0, max: 500000, step: 500, value: 5000, minLabel: "$0", maxLabel: "$500k" });
        html += rowRange({ id: "annual", label: "Annual contribution", pillId: "p_annual", min: 0, max: 10000, step: 50, value: 7000, minLabel: "$0", maxLabel: "$10k", hint: "We show a simple annual contribution model." });
        html += rowRange({ id: "rate", label: "Expected return rate (annual)", pillId: "p_rate", pillClass: "pill--blue", min: 0, max: 15, step: 0.1, value: 6.5, minLabel: "0%", maxLabel: "15%" });
        html += rowRange({ id: "years", label: "Years invested", pillId: "p_years", min: 1, max: 50, step: 1, value: 30, minLabel: "1", maxLabel: "50" });
        html += rowInputs([
            { id: "infl", label: "Inflation (%)", value: "2.5", step: "0.1" },
            { id: "limit", label: "Annual limit (informational)", value: "7000", step: "50", hint: "Limits vary by year/age. This is informational only." }
        ]);
    }

    if (calc === "debt") {
        html += rowRange({ id: "balance", label: "Debt balance", pillId: "p_balance", min: 100, max: 200000, step: 100, value: 12000, minLabel: "$100", maxLabel: "$200k" });
        html += rowRange({ id: "apr", label: "APR (annual)", pillId: "p_apr", pillClass: "pill--blue", min: 0, max: 35, step: 0.1, value: 19.9, minLabel: "0%", maxLabel: "35%" });
        html += rowRange({ id: "payment", label: "Monthly payment", pillId: "p_payment", min: 0, max: 5000, step: 10, value: 350, minLabel: "$0", maxLabel: "$5k", hint: "If payment doesn’t exceed monthly interest, payoff will never happen." });
    }

    if (calc === "emergency") {
        html += rowRange({ id: "expenses", label: "Monthly expenses", pillId: "p_expenses", min: 500, max: 20000, step: 50, value: 3500, minLabel: "$500", maxLabel: "$20k" });
        html += rowRange({ id: "months", label: "Target months", pillId: "p_months", pillClass: "pill--blue", min: 1, max: 18, step: 1, value: 6, minLabel: "1", maxLabel: "18" });
        html += rowRange({ id: "saved", label: "Currently saved", pillId: "p_saved", min: 0, max: 200000, step: 100, value: 8000, minLabel: "$0", maxLabel: "$200k" });
    }

    if (calc === "college") {
        html += rowRange({ id: "goal", label: "College savings goal", pillId: "p_goal", min: 5000, max: 500000, step: 500, value: 80000, minLabel: "$5k", maxLabel: "$500k" });
        html += rowRange({ id: "start", label: "Already saved", pillId: "p_start", min: 0, max: 250000, step: 250, value: 5000, minLabel: "$0", maxLabel: "$250k" });
        html += rowRange({ id: "rate", label: "Expected return rate (annual)", pillId: "p_rate", pillClass: "pill--blue", min: 0, max: 12, step: 0.1, value: 5.5, minLabel: "0%", maxLabel: "12%" });
        html += rowRange({ id: "years", label: "Years until needed", pillId: "p_years", min: 1, max: 25, step: 1, value: 10, minLabel: "1", maxLabel: "25" });
    }

    controls.innerHTML = html;

    // bind inputs
    controls.querySelectorAll("input").forEach(inp => {
        inp.addEventListener("input", render);
        inp.addEventListener("change", render);
    });
}

function pill(id, text) { const n = document.getElementById(id); if (n) n.textContent = text; }

/* ---------------- render per calculator ---------------- */

function renderInvest() {
    const initial = Number($("initial").value);
    const monthly = Number($("monthly").value);
    const rate = Number($("rate").value);
    const years = Number($("years").value);
    const infl = Number($("infl").value);

    pill("p_initial", fmtUSD(initial));
    pill("p_monthly", fmtUSD(monthly));
    pill("p_rate", fmtPct(rate));
    pill("p_years", `${years} year${years === 1 ? "" : "s"}`);
    pill("p_infl", fmtPct(infl));

    const res = computeMonthlyFV({ initial, monthly, annualRatePct: rate, years });
    const real = adjustForInflation(res.total, infl, years);

    setMeta({
        title: "Investment calculator",
        sub: "Estimate future value with contributions and compound growth. Educational use only.",
        legendA: "Contributions",
        legendB: "Estimated growth",
        centerK: "Projected value",
        centerS: "Monthly investing",
        showDonut: true,
        sideHint: "Boost monthly contributions and see the difference instantly."
    });
    setCallout("");

    $("centerV").textContent = fmtUSD(res.total);

    setDonut(res.contributions, res.growth);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Total contributions</div><div class="results__v">${fmtUSD(res.contributions)}</div></div>
    <div class="results__row"><div class="results__k">Estimated growth</div><div class="results__v">${fmtUSD(res.growth)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Total value (nominal)</div><div class="results__v">${fmtUSD(res.total)}</div></div>
    <div class="results__row"><div class="results__k">Inflation-adjusted value</div><div class="results__v">${fmtUSD(real)}</div></div>
    <div class="note">Assumes monthly compounding and steady contributions. This is a simplified model.</div>
  `;
}

function renderRetirement() {
    const start = Number($("start").value);
    const monthly = Number($("monthly").value);
    const rate = Number($("rate").value);
    const years = Number($("years").value);
    const raise = Number($("raise").value || 0);
    const infl = Number($("infl").value || 0);

    pill("p_start", fmtUSD(start));
    pill("p_monthly", fmtUSD(monthly));
    pill("p_rate", fmtPct(rate));
    pill("p_years", `${years} year${years === 1 ? "" : "s"}`);

    // yearly loop with monthly contributions + optional annual raise in contribution
    let bal = start;
    let contribTotal = start;
    let m = monthly;

    const rM = (rate / 100) / 12;
    const months = years * 12;

    for (let i = 1; i <= months; i++) {
        bal = bal * (1 + rM);
        bal += m;
        contribTotal += m;

        // apply raise at end of each 12 months
        if (raise > 0 && i % 12 === 0) {
            m = m * (1 + raise / 100);
        }
    }
    const growth = bal - contribTotal;
    const real = adjustForInflation(bal, infl, years);

    setMeta({
        title: "Retirement savings",
        sub: "Estimate retirement account growth with monthly contributions and optional annual increases.",
        legendA: "Contributions",
        legendB: "Estimated growth",
        centerK: "Projected balance",
        centerS: "Retirement estimate",
        showDonut: true,
        sideHint: "Boost monthly savings to see how much earlier you hit targets."
    });
    setCallout("");

    $("centerV").textContent = fmtUSD(bal);
    setDonut(contribTotal, growth);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Total contributed</div><div class="results__v">${fmtUSD(contribTotal)}</div></div>
    <div class="results__row"><div class="results__k">Estimated growth</div><div class="results__v">${fmtUSD(growth)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Projected balance (nominal)</div><div class="results__v">${fmtUSD(bal)}</div></div>
    <div class="results__row"><div class="results__k">Inflation-adjusted balance</div><div class="results__v">${fmtUSD(real)}</div></div>
    <div class="note">Simplified projection: steady returns, monthly compounding, optional annual contribution raise.</div>
  `;
}

function render401k() {
    const salary = Number($("salary").value);
    const employeePct = Number($("employeePct").value);
    const matchPct = Number($("matchPct").value);
    const start = Number($("start").value);
    const rate = Number($("rate").value);
    const years = Number($("years").value);

    pill("p_salary", fmtUSD(salary));
    pill("p_empPct", fmtPct(employeePct));
    pill("p_matchPct", fmtPct(matchPct));
    pill("p_start", fmtUSD(start));
    pill("p_rate", fmtPct(rate));
    pill("p_years", `${years} year${years === 1 ? "" : "s"}`);

    const employeeAnnual = salary * (employeePct / 100);
    const matchAnnual = salary * (matchPct / 100);
    const monthly = (employeeAnnual + matchAnnual) / 12;

    const res = computeMonthlyFV({ initial: start, monthly, annualRatePct: rate, years });

    // callout: simple cap warning (not exact/updated rules)
    const approxAnnualCap = 23000; // informational placeholder
    const warn = employeeAnnual > approxAnnualCap
        ? `Note: Your annual employee contribution (${fmtUSD(employeeAnnual)}) exceeds an informational cap (${fmtUSD(approxAnnualCap)}). Limits change by year/age—verify current IRS rules.`
        : "";

    setMeta({
        title: "401(k) growth",
        sub: "Estimate 401(k) growth using salary-based contributions and a simplified employer match.",
        legendA: "Contributions (you + match)",
        legendB: "Estimated growth",
        centerK: "Projected 401(k)",
        centerS: "401(k) estimate",
        showDonut: true,
        sideHint: "Boost contribution % and watch total change."
    });
    setCallout(warn);

    $("centerV").textContent = fmtUSD(res.total);
    setDonut(res.contributions, res.growth);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Employee contribution / year</div><div class="results__v">${fmtUSD(employeeAnnual)}</div></div>
    <div class="results__row"><div class="results__k">Employer match / year</div><div class="results__v">${fmtUSD(matchAnnual)}</div></div>
    <div class="results__row"><div class="results__k">Total contributed</div><div class="results__v">${fmtUSD(res.contributions)}</div></div>
    <div class="results__row"><div class="results__k">Estimated growth</div><div class="results__v">${fmtUSD(res.growth)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Projected balance</div><div class="results__v">${fmtUSD(res.total)}</div></div>
    <div class="note">Simplified: flat employer match % of salary and steady returns.</div>
  `;
}

function renderRoth() {
    const start = Number($("start").value);
    const annual = Number($("annual").value);
    const rate = Number($("rate").value);
    const years = Number($("years").value);
    const infl = Number($("infl").value || 0);
    const limit = Number($("limit").value || 0);

    pill("p_start", fmtUSD(start));
    pill("p_annual", fmtUSD(annual));
    pill("p_rate", fmtPct(rate));
    pill("p_years", `${years} year${years === 1 ? "" : "s"}`);

    // annual contributions with annual compounding
    const r = rate / 100;
    let bal = start;
    let contrib = start;

    for (let y = 1; y <= years; y++) {
        bal = bal * (1 + r);
        bal += annual;
        contrib += annual;
    }

    const growth = bal - contrib;
    const real = adjustForInflation(bal, infl, years);

    const warn = (limit > 0 && annual > limit)
        ? `Note: Annual contribution (${fmtUSD(annual)}) exceeds the informational limit (${fmtUSD(limit)}). Verify current Roth IRA limits and eligibility.`
        : "";

    setMeta({
        title: "Roth IRA estimate",
        sub: "Estimate Roth IRA growth using annual contributions and steady returns (simplified).",
        legendA: "Contributions",
        legendB: "Estimated growth",
        centerK: "Projected Roth IRA",
        centerS: "Roth IRA estimate",
        showDonut: true,
        sideHint: "Try increasing annual contributions or the time horizon."
    });
    setCallout(warn);

    $("centerV").textContent = fmtUSD(bal);
    setDonut(contrib, growth);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Total contributed</div><div class="results__v">${fmtUSD(contrib)}</div></div>
    <div class="results__row"><div class="results__k">Estimated growth</div><div class="results__v">${fmtUSD(growth)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Projected balance (nominal)</div><div class="results__v">${fmtUSD(bal)}</div></div>
    <div class="results__row"><div class="results__k">Inflation-adjusted balance</div><div class="results__v">${fmtUSD(real)}</div></div>
    <div class="note">Simplified annual compounding model. Limits and eligibility vary.</div>
  `;
}

function renderDebt() {
    const balance = Number($("balance").value);
    const apr = Number($("apr").value);
    const payment = Number($("payment").value);

    pill("p_balance", fmtUSD(balance));
    pill("p_apr", fmtPct(apr));
    pill("p_payment", fmtUSD(payment));

    setMeta({
        title: "Debt payoff",
        sub: "Estimate how long it takes to pay off debt using a fixed monthly payment (amortization).",
        legendA: "Principal paid",
        legendB: "Interest paid",
        centerK: "Payoff time",
        centerS: "Debt payoff",
        showDonut: true,
        sideHint: "Boost payment to reduce interest and payoff time."
    });

    const res = computeDebtPayoff({ balance, aprPct: apr, payment });

    if (res.months === Infinity) {
        setCallout("Your monthly payment is not enough to cover interest. Increase payment to pay off the balance.");
        $("centerV").textContent = "Never";
        setDonut(1, 1);
        $("results").innerHTML = `
      <div class="results__row results__row--strong"><div class="results__k">Status</div><div class="results__v">Payment too low</div></div>
      <div class="note">Try increasing the monthly payment.</div>
    `;
        return;
    }

    setCallout("");
    const years = Math.floor(res.months / 12);
    const months = res.months % 12;
    const label = `${years ? `${years}y ` : ""}${months}m`;

    $("centerV").textContent = label;

    // donut: principal vs interest
    const principalPaid = balance;
    const interestPaid = Math.max(0, res.totalInterest);

    setDonut(principalPaid, interestPaid);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Months to payoff</div><div class="results__v">${res.months}</div></div>
    <div class="results__row"><div class="results__k">Total paid</div><div class="results__v">${fmtUSD(res.totalPaid)}</div></div>
    <div class="results__row"><div class="results__k">Total interest</div><div class="results__v">${fmtUSD(interestPaid)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Payoff time</div><div class="results__v">${label}</div></div>
    <div class="note">Simplified amortization with fixed payment and constant APR.</div>
  `;

    $("legendA").textContent = "Principal";
    $("legendB").textContent = "Interest";
    $("centerK").textContent = "Payoff time";
}

function renderEmergency() {
    const expenses = Number($("expenses").value);
    const months = Number($("months").value);
    const saved = Number($("saved").value);

    pill("p_expenses", fmtUSD(expenses));
    pill("p_months", `${months} mo`);
    pill("p_saved", fmtUSD(saved));

    const target = expenses * months;
    const gap = Math.max(0, target - saved);

    setMeta({
        title: "Emergency fund",
        sub: "Estimate a target emergency fund based on monthly expenses and desired coverage.",
        legendA: "Saved",
        legendB: "Gap to target",
        centerK: "Target fund",
        centerS: `${months} months`,
        showDonut: true,
        sideHint: "Boost savings to close the gap faster."
    });
    setCallout("");

    $("centerV").textContent = fmtUSD(target);
    setDonut(saved, gap);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Target fund</div><div class="results__v">${fmtUSD(target)}</div></div>
    <div class="results__row"><div class="results__k">Currently saved</div><div class="results__v">${fmtUSD(saved)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Remaining gap</div><div class="results__v">${fmtUSD(gap)}</div></div>
    <div class="note">Many people target 3–6 months; adjust for stability, dependents, and risk tolerance.</div>
  `;

    $("legendA").textContent = "Saved";
    $("legendB").textContent = "Remaining";
}

function renderCollege() {
    const goal = Number($("goal").value);
    const start = Number($("start").value);
    const rate = Number($("rate").value);
    const years = Number($("years").value);

    pill("p_goal", fmtUSD(goal));
    pill("p_start", fmtUSD(start));
    pill("p_rate", fmtPct(rate));
    pill("p_years", `${years} year${years === 1 ? "" : "s"}`);

    // Solve monthly PMT needed to reach goal with compounding:
    // FV = P*(1+r)^n + PMT*((1+r)^n - 1)/r
    const rM = (rate / 100) / 12;
    const n = years * 12;
    const gf = Math.pow(1 + rM, n);
    const fvStart = start * gf;
    const remainingFV = Math.max(0, goal - fvStart);

    let pmt = 0;
    if (remainingFV === 0) {
        pmt = 0;
    } else if (rM === 0) {
        pmt = remainingFV / n;
    } else {
        pmt = remainingFV * rM / (gf - 1);
    }

    // If you pay that PMT, compute breakdown
    const res = computeMonthlyFV({ initial: start, monthly: pmt, annualRatePct: rate, years });
    const gap = Math.max(0, goal - res.total);

    setMeta({
        title: "College savings",
        sub: "Estimate the monthly contribution needed to reach a savings goal (e.g., 529 plan style).",
        legendA: "Contributions",
        legendB: "Estimated growth",
        centerK: "Monthly needed",
        centerS: "To reach goal",
        showDonut: true,
        sideHint: "Increase time horizon to reduce monthly needed."
    });
    setCallout("");

    $("centerV").textContent = fmtUSD(pmt);

    setDonut(res.contributions, res.growth);

    $("results").innerHTML = `
    <div class="results__row"><div class="results__k">Savings goal</div><div class="results__v">${fmtUSD(goal)}</div></div>
    <div class="results__row"><div class="results__k">Monthly needed</div><div class="results__v">${fmtUSD(pmt)}</div></div>
    <div class="results__row"><div class="results__k">Projected value</div><div class="results__v">${fmtUSD(res.total)}</div></div>
    <div class="results__row results__row--strong"><div class="results__k">Gap (if any)</div><div class="results__v">${fmtUSD(gap)}</div></div>
    <div class="note">Simplified model: steady returns, monthly compounding, no taxes/fees.</div>
  `;
}

/* ---------------- main render ---------------- */

function render() {
    // reset legend defaults each time
    $("legendA").textContent = "Contributions";
    $("legendB").textContent = "Estimated growth";
    $("centerK").textContent = "Projected value";

    if (state.calc === "invest") return renderInvest();
    if (state.calc === "retirement") return renderRetirement();
    if (state.calc === "401k") return render401k();
    if (state.calc === "roth") return renderRoth();
    if (state.calc === "debt") return renderDebt();
    if (state.calc === "emergency") return renderEmergency();
    if (state.calc === "college") return renderCollege();
}

function setCalc(next) {
    state.calc = next;

    document.querySelectorAll(".calcTab").forEach(btn => {
        btn.classList.toggle("is-active", btn.getAttribute("data-calc") === next);
    });

    renderControls(next);
    render();
}

function boost() {
    // context boost per calculator
    if (state.calc === "debt") {
        const p = $("payment");
        p.value = String(Math.min(Number(p.max), Number(p.value) + 50));
        return render();
    }
    if (state.calc === "401k") {
        const p = $("employeePct");
        p.value = String(Math.min(Number(p.max), Number(p.value) + 1));
        return render();
    }
    if (state.calc === "roth") {
        const a = $("annual");
        a.value = String(Math.min(Number(a.max), Number(a.value) + 500));
        return render();
    }
    if (state.calc === "college") {
        const y = $("years");
        y.value = String(Math.min(Number(y.max), Number(y.value) + 1));
        return render();
    }
    if (state.calc === "emergency") {
        const s = $("saved");
        s.value = String(Math.min(Number(s.max), Number(s.value) + 500));
        return render();
    }
    // default: add $50 monthly if exists
    const m = document.getElementById("monthly");
    if (m) {
        m.value = String(Math.min(Number(m.max), Number(m.value) + 50));
        return render();
    }
}

function resetCurrent() {
    // easiest: just re-render controls for current calc (restores defaults)
    renderControls(state.calc);
    render();
}

function init() {
    // assign donut ids
    document.querySelector(".donut__a").setAttribute("id", "donutA");
    document.querySelector(".donut__b").setAttribute("id", "donutB");

    document.querySelectorAll(".calcTab").forEach(btn => {
        btn.addEventListener("click", () => setCalc(btn.getAttribute("data-calc")));
    });

    $("popularList").querySelectorAll("[data-jump]").forEach(btn => {
        btn.addEventListener("click", () => setCalc(btn.getAttribute("data-jump")));
    });

    $("btnBoost").addEventListener("click", boost);
    $("btnReset").addEventListener("click", resetCurrent);

    setCalc("invest");
}

init();
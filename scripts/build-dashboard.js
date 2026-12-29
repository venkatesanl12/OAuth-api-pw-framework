const fs = require('fs');
const path = require('path');

const RESULTS_FILE = process.env.RESULTS_FILE || path.join('test-results', 'results.json');
const PREVIOUS_HISTORY_FILE =
  process.env.PREVIOUS_HISTORY_FILE || 'previous-history.json';
const OUTPUT_DIR = process.env.DASHBOARD_OUTPUT_DIR || path.join('pages-site', 'dashboard');
const MAX_RUNS = 50;

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`Warning: Could not parse ${filePath}: ${err.message}`);
    return fallback;
  }
}

function roundPct(part, total) {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function extractMetrics(results) {
  const empty = {
    passed: 0,
    failed: 0,
    flaky: 0,
    skipped: 0,
    total: 0,
    durationMs: 0,
    suites: [],
    slowestTests: [],
    failedTests: [],
  };

  if (!results || typeof results !== 'object') {
    return empty;
  }

  // Walk suites to build domain breakdown, slowest tests, and failed test names
  const suiteMap = new Map();
  const allTests = [];

  function walkSuite(suite, rootFile) {
    const file = suite.file || rootFile || suite.title || 'unknown';
    const domain = path.basename(file);

    if (!suiteMap.has(domain)) {
      suiteMap.set(domain, {
        name: domain,
        total: 0,
        passed: 0,
        failed: 0,
        flaky: 0,
        skipped: 0,
        durationMs: 0,
      });
    }
    const bucket = suiteMap.get(domain);

    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        const status = test.status;
        const testDuration = (test.results || []).reduce(
          (sum, r) => sum + Number(r.duration || 0),
          0,
        );

        bucket.total += 1;
        bucket.durationMs += testDuration;
        if (status === 'expected') bucket.passed += 1;
        else if (status === 'unexpected') bucket.failed += 1;
        else if (status === 'flaky') bucket.flaky += 1;
        else if (status === 'skipped') bucket.skipped += 1;

        allTests.push({
          title: spec.title || 'Untitled test',
          suite: domain,
          status,
          durationMs: Math.round(testDuration),
        });
      }
    }

    for (const child of suite.suites || []) {
      walkSuite(child, file);
    }
  }

  for (const suite of results.suites || []) {
    walkSuite(suite, suite.file);
  }

  const suites = Array.from(suiteMap.values())
    .filter((s) => s.total > 0)
    .map((s) => ({
      ...s,
      durationMs: Math.round(s.durationMs),
      passRate: roundPct(s.passed + s.flaky, s.total),
    }));

  const slowestTests = [...allTests]
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 5);

  const failedTests = allTests
    .filter((t) => t.status === 'unexpected')
    .map((t) => ({ title: t.title, suite: t.suite }));

  if (results.stats && typeof results.stats === 'object') {
    const passed = Number(results.stats.expected || 0);
    const failed = Number(results.stats.unexpected || 0);
    const flaky = Number(results.stats.flaky || 0);
    const skipped = Number(results.stats.skipped || 0);
    const total = passed + failed + flaky + skipped;
    const durationMs = Math.max(0, Math.round(Number(results.stats.duration || 0)));
    return {
      passed,
      failed,
      flaky,
      skipped,
      total,
      durationMs,
      suites,
      slowestTests,
      failedTests,
    };
  }

  const passed = suites.reduce((s, x) => s + x.passed, 0);
  const failed = suites.reduce((s, x) => s + x.failed, 0);
  const flaky = suites.reduce((s, x) => s + x.flaky, 0);
  const skipped = suites.reduce((s, x) => s + x.skipped, 0);
  const total = passed + failed + flaky + skipped;
  const durationMs = suites.reduce((s, x) => s + x.durationMs, 0);

  return {
    passed,
    failed,
    flaky,
    skipped,
    total,
    durationMs: Math.round(durationMs),
    suites,
    slowestTests,
    failedTests,
  };
}

function buildCurrentRun(metrics) {
  const serverUrl = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const repo = process.env.GITHUB_REPOSITORY || '';
  const runId = process.env.GITHUB_RUN_ID || `local-${Date.now()}`;
  const runNumber = Number(process.env.GITHUB_RUN_NUMBER || 0);
  const sha = process.env.GITHUB_SHA || 'local';
  const shortSha = sha === 'local' ? 'local' : sha.slice(0, 7);
  const branch = process.env.GITHUB_REF_NAME || 'local';

  const runUrl =
    repo && process.env.GITHUB_RUN_ID
      ? `${serverUrl}/${repo}/actions/runs/${runId}`
      : '';
  const commitUrl =
    repo && process.env.GITHUB_SHA ? `${serverUrl}/${repo}/commit/${sha}` : '';

  const effectivePassed = metrics.passed + metrics.flaky;

  return {
    runId,
    runNumber,
    timestamp: new Date().toISOString(),
    branch,
    sha: shortSha,
    commitUrl,
    runUrl,
    total: metrics.total,
    passed: effectivePassed,
    failed: metrics.failed,
    flaky: metrics.flaky,
    skipped: metrics.skipped,
    passRate: roundPct(effectivePassed, metrics.total),
    failRate: roundPct(metrics.failed, metrics.total),
    flakyRate: roundPct(metrics.flaky, metrics.total),
    durationMs: metrics.durationMs,
    avgTestMs: metrics.total ? Math.round(metrics.durationMs / metrics.total) : 0,
    status: metrics.failed === 0 && metrics.total > 0 ? 'PASSED' : 'FAILED',
    suites: metrics.suites,
    slowestTests: metrics.slowestTests,
    failedTests: metrics.failedTests,
  };
}

function loadHistory() {
  const candidates = [
    PREVIOUS_HISTORY_FILE,
    path.join(OUTPUT_DIR, 'history.json'),
  ];
  for (const file of candidates) {
    const parsed = readJsonSafe(file, null);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  }
  return [];
}

function renderDashboardHtml(history) {
  const initialDataJson = JSON.stringify(history).replace(/<\/script/gi, '<\\/script');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Executive Test Automation Dashboard — OAuth API Framework</title>
    <style>
      :root {
        --bg: #f6f8fa;
        --card: #ffffff;
        --border: #d0d7de;
        --text: #1f2328;
        --muted: #656d76;
        --green: #1a7f37;
        --green-bg: #dafbe1;
        --amber: #9a6700;
        --amber-bg: #fff8c5;
        --red: #cf222e;
        --red-bg: #ffebe9;
        --blue: #0969da;
        --blue-bg: #ddf4ff;
        --purple: #8250df;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: var(--bg);
        color: var(--text);
        line-height: 1.5;
      }
      header {
        background: var(--card);
        border-bottom: 1px solid var(--border);
        padding: 1rem 1.5rem;
      }
      .header-inner {
        max-width: 1180px;
        margin: 0 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
      }
      header h1 {
        margin: 0;
        font-size: 1.3rem;
      }
      .subtitle {
        color: var(--muted);
        font-size: 0.85rem;
      }
      nav {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
      }
      nav a {
        text-decoration: none;
        color: var(--text);
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 6px;
        padding: 0.4rem 0.75rem;
        font-size: 0.85rem;
        font-weight: 500;
      }
      nav a:hover {
        border-color: var(--blue);
        color: var(--blue);
      }
      main {
        max-width: 1180px;
        margin: 1.5rem auto 3rem;
        padding: 0 1.5rem;
        display: grid;
        gap: 1.25rem;
      }

      /* Executive Readiness Banner */
      .exec-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
        padding: 1rem 1.25rem;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: var(--card);
      }
      .exec-banner.ready { border-left: 5px solid var(--green); }
      .exec-banner.risk { border-left: 5px solid var(--amber); }
      .exec-banner.blocked { border-left: 5px solid var(--red); }
      .exec-signal {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }
      .signal-pill {
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        padding: 0.3rem 0.7rem;
        border-radius: 999px;
      }
      .signal-pill.ready { background: var(--green-bg); color: var(--green); }
      .signal-pill.risk { background: var(--amber-bg); color: var(--amber); }
      .signal-pill.blocked { background: var(--red-bg); color: var(--red); }
      .exec-highlights {
        display: flex;
        flex-wrap: wrap;
        gap: 1.25rem;
        font-size: 0.85rem;
        color: var(--muted);
      }
      .exec-highlights strong { color: var(--text); }

      /* KPI Cards */
      .kpi-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
        gap: 0.9rem;
      }
      .kpi {
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 0.95rem 1.1rem;
      }
      .kpi-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.5rem;
      }
      .kpi .label {
        font-size: 0.75rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--muted);
        font-weight: 600;
      }
      .delta {
        font-size: 0.72rem;
        font-weight: 600;
        padding: 0.1rem 0.4rem;
        border-radius: 4px;
      }
      .delta.good { background: var(--green-bg); color: var(--green); }
      .delta.bad { background: var(--red-bg); color: var(--red); }
      .delta.flat { background: var(--bg); color: var(--muted); }
      .kpi .value {
        font-size: 1.7rem;
        font-weight: 700;
        margin-top: 0.25rem;
      }
      .kpi .sub {
        font-size: 0.78rem;
        color: var(--muted);
        margin-top: 0.15rem;
      }
      .kpi.pass .value { color: var(--green); }
      .kpi.fail .value { color: var(--red); }
      .kpi.warn .value { color: var(--amber); }
      .kpi.duration .value { color: var(--blue); }
      .kpi.accent .value { color: var(--purple); }

      .charts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(330px, 1fr));
        gap: 1rem;
      }
      .two-col {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
        gap: 1rem;
      }
      .panel {
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 1.15rem 1.25rem;
      }
      .panel-header {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        margin-bottom: 0.75rem;
        gap: 0.5rem;
      }
      .panel h2 {
        margin: 0;
        font-size: 1rem;
      }
      .legend {
        display: flex;
        gap: 0.85rem;
        font-size: 0.78rem;
        color: var(--muted);
      }
      .legend span {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
      }
      .dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        display: inline-block;
      }
      .chart-wrap {
        width: 100%;
        overflow-x: auto;
      }
      svg.chart {
        width: 100%;
        height: auto;
        display: block;
      }

      /* Suite health bars */
      .suite-list {
        display: grid;
        gap: 0.75rem;
      }
      .suite-row {
        display: grid;
        gap: 0.3rem;
      }
      .suite-meta {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.86rem;
        gap: 0.5rem;
      }
      .suite-bar {
        height: 8px;
        border-radius: 999px;
        background: #eaeef2;
        overflow: hidden;
        display: flex;
      }
      .suite-bar .seg-pass { background: var(--green); }
      .suite-bar .seg-fail { background: var(--red); }

      /* Lists for bottlenecks */
      .mini-list {
        list-style: none;
        padding: 0;
        margin: 0;
        display: grid;
        gap: 0.55rem;
      }
      .mini-list li {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.75rem;
        font-size: 0.85rem;
        padding-bottom: 0.5rem;
        border-bottom: 1px solid #eaeef2;
      }
      .mini-list li:last-child {
        border-bottom: none;
        padding-bottom: 0;
      }
      .test-name {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .test-suite-tag {
        display: block;
        font-size: 0.75rem;
        color: var(--muted);
      }

      .table-wrap {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.87rem;
      }
      th, td {
        text-align: left;
        padding: 0.6rem 0.75rem;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
      }
      th {
        font-size: 0.74rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--muted);
        background: var(--bg);
      }
      tr:last-child td { border-bottom: none; }
      td a {
        color: var(--blue);
        text-decoration: none;
        font-weight: 500;
      }
      td a:hover { text-decoration: underline; }
      code {
        background: var(--bg);
        padding: 0.15rem 0.35rem;
        border-radius: 4px;
        font-size: 0.81rem;
      }
      .badge {
        display: inline-block;
        padding: 0.15rem 0.55rem;
        border-radius: 999px;
        font-size: 0.74rem;
        font-weight: 600;
      }
      .badge.pass { background: var(--green-bg); color: var(--green); }
      .badge.fail { background: var(--red-bg); color: var(--red); }
      .num-pass { color: var(--green); font-weight: 600; }
      .num-fail { color: var(--red); font-weight: 600; }
      .num-zero { color: var(--muted); }
      .empty {
        text-align: center;
        color: var(--muted);
        padding: 1.5rem;
        font-size: 0.88rem;
      }
    </style>
  </head>
  <body>
    <header>
      <div class="header-inner">
        <div>
          <h1>Executive Test Automation Dashboard</h1>
          <div class="subtitle" id="meta-line">OAuth Playwright API Automation Framework</div>
        </div>
        <nav>
          <a href="../">&larr; Reports Home</a>
          <a href="../allure/">Allure Report</a>
          <a href="../playwright/">Playwright HTML Report</a>
        </nav>
      </div>
    </header>

    <main>
      <section id="exec-banner"></section>
      <section class="kpi-grid" id="kpis"></section>

      <section class="charts-grid">
        <div class="panel">
          <div class="panel-header">
            <h2>Pass % vs Fail % Trend</h2>
            <div class="legend">
              <span><i class="dot" style="background: var(--green)"></i>Pass %</span>
              <span><i class="dot" style="background: var(--red)"></i>Fail %</span>
            </div>
          </div>
          <div class="chart-wrap" id="rate-chart"></div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h2>Pass # &amp; Fail # per Run</h2>
            <div class="legend">
              <span><i class="dot" style="background: var(--green)"></i>Passed</span>
              <span><i class="dot" style="background: var(--red)"></i>Failed</span>
            </div>
          </div>
          <div class="chart-wrap" id="count-chart"></div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h2>Execution Duration Trend</h2>
            <div class="legend">
              <span><i class="dot" style="background: var(--blue)"></i>Seconds</span>
            </div>
          </div>
          <div class="chart-wrap" id="duration-chart"></div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2>Domain / Suite Health Breakdown (Latest Run)</h2>
          <span class="subtitle">Coverage &amp; pass rate by API domain</span>
        </div>
        <div id="suite-breakdown"></div>
      </section>

      <section class="two-col">
        <div class="panel">
          <div class="panel-header">
            <h2>Slowest Tests (Latest Run)</h2>
            <span class="subtitle">Top 5 latency hotspots</span>
          </div>
          <div id="slowest-tests"></div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <h2>Failure Hotspots (Recent Runs)</h2>
            <span class="subtitle">Most frequent failing tests</span>
          </div>
          <div id="failure-hotspots"></div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header">
          <h2>Recent Runs</h2>
          <span class="subtitle" id="runs-count"></span>
        </div>
        <div class="table-wrap" id="runs-table"></div>
      </section>
    </main>

    <script>
      window.__INITIAL_HISTORY__ = ${initialDataJson};

      function formatDuration(ms) {
        if (!ms || ms < 0) return '0.0s';
        if (ms < 1000) return ms + 'ms';
        const sec = ms / 1000;
        if (sec < 60) return sec.toFixed(2) + 's';
        const mins = Math.floor(sec / 60);
        const rem = (sec % 60).toFixed(1);
        return mins + 'm ' + rem + 's';
      }

      function formatDate(iso) {
        try {
          return new Date(iso).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
        } catch {
          return iso;
        }
      }

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function runLabel(r, idx) {
        return r.runNumber ? '#' + r.runNumber : '#' + (idx + 1);
      }

      function computePercentile(values, p) {
        if (!values.length) return 0;
        const sorted = [...values].sort((a, b) => a - b);
        const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
        return sorted[idx];
      }

      function computeGreenStreak(runs) {
        let streak = 0;
        for (let i = runs.length - 1; i >= 0; i--) {
          if (runs[i].status === 'PASSED') streak += 1;
          else break;
        }
        return streak;
      }

      function deltaBadge(diff, suffix, higherIsBetter) {
        if (diff === null || diff === undefined || Number.isNaN(diff)) return '';
        if (Math.abs(diff) < 0.05) return '<span class="delta flat">0' + suffix + '</span>';
        const sign = diff > 0 ? '+' : '';
        const good = higherIsBetter ? diff > 0 : diff < 0;
        return (
          '<span class="delta ' +
          (good ? 'good' : 'bad') +
          '">' +
          sign +
          (Number.isInteger(diff) ? diff : diff.toFixed(1)) +
          suffix +
          '</span>'
        );
      }

      function renderExecutiveSummary(runs) {
        const bannerEl = document.getElementById('exec-banner');
        const kpisEl = document.getElementById('kpis');

        if (!runs.length) {
          bannerEl.innerHTML = '';
          kpisEl.innerHTML = '<div class="panel empty">No test execution history recorded yet.</div>';
          return;
        }

        const latest = runs[runs.length - 1];
        const prev = runs.length > 1 ? runs[runs.length - 2] : null;

        const greenRuns = runs.filter((r) => r.status === 'PASSED').length;
        const buildStability = Number(((greenRuns / runs.length) * 100).toFixed(1));
        const greenStreak = computeGreenStreak(runs);

        const totalExecutions = runs.reduce((sum, r) => sum + (r.total || 0), 0);
        const totalFlaky = runs.reduce((sum, r) => sum + (r.flaky || 0), 0);
        const overallFlakyRate = totalExecutions
          ? Number(((totalFlaky / totalExecutions) * 100).toFixed(2))
          : 0;

        const durations = runs.map((r) => r.durationMs || 0);
        const avgDuration = Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
        const p95Duration = computePercentile(durations, 95);
        const avgPassRate = (
          runs.reduce((sum, r) => sum + (r.passRate || 0), 0) / runs.length
        ).toFixed(1);

        const avgTestMs =
          latest.avgTestMs || (latest.total ? Math.round(latest.durationMs / latest.total) : 0);

        // Conservative manual regression estimate: ~2 min per API test case
        const manualMinsPerRun = latest.total * 2;
        const totalSavedHours = ((totalExecutions * 2) / 60).toFixed(1);

        // Release Readiness Signal
        let readinessClass = 'ready';
        let readinessLabel = 'RELEASE READY';
        let readinessSummary = 'All ' + latest.total + ' automated API checks passed with 0 failures.';
        if (latest.failed > 0) {
          readinessClass = 'blocked';
          readinessLabel = 'RELEASE BLOCKED';
          readinessSummary =
            latest.failed + ' failing test' + (latest.failed === 1 ? '' : 's') + ' detected in latest run.';
        } else if ((latest.flaky || 0) > 0 || (latest.skipped || 0) > 0) {
          readinessClass = 'risk';
          readinessLabel = 'AT RISK';
          readinessSummary =
            'Run passed with ' +
            (latest.flaky || 0) +
            ' flaky and ' +
            (latest.skipped || 0) +
            ' skipped test(s).';
        }

        document.getElementById('meta-line').textContent =
          'Latest Run ' +
          runLabel(latest, runs.length - 1) +
          ' • Branch: ' +
          latest.branch +
          ' • ' +
          formatDate(latest.timestamp);

        bannerEl.innerHTML =
          '<div class="exec-banner ' + readinessClass + '">' +
          '<div class="exec-signal">' +
          '<span class="signal-pill ' + readinessClass + '">' + readinessLabel + '</span>' +
          '<span>' + readinessSummary + '</span>' +
          '</div>' +
          '<div class="exec-highlights">' +
          '<span>Total Runs Tracked: <strong>' + runs.length + '</strong></span>' +
          '<span>Cumulative Executions: <strong>' + totalExecutions.toLocaleString() + '</strong></span>' +
          '<span>Est. Manual Effort Saved: <strong>' + totalSavedHours + ' hrs</strong> (~' + manualMinsPerRun + 'm/run)</span>' +
          '</div>' +
          '</div>';

        const passDelta = prev ? latest.passed - prev.passed : null;
        const failDelta = prev ? latest.failed - prev.failed : null;
        const passRateDelta = prev ? latest.passRate - prev.passRate : null;
        const durationDeltaSec = prev
          ? Number(((latest.durationMs - prev.durationMs) / 1000).toFixed(2))
          : null;

        kpisEl.innerHTML =
          '<div class="kpi pass">' +
          '<div class="kpi-top"><span class="label">Passed #</span>' + deltaBadge(passDelta, '', true) + '</div>' +
          '<div class="value">' + latest.passed + '</div>' +
          '<div class="sub">of ' + latest.total + ' total tests</div>' +
          '</div>' +

          '<div class="kpi ' + (latest.failed > 0 ? 'fail' : '') + '">' +
          '<div class="kpi-top"><span class="label">Failed #</span>' + deltaBadge(failDelta, '', false) + '</div>' +
          '<div class="value">' + latest.failed + '</div>' +
          '<div class="sub">' + (latest.skipped || 0) + ' skipped • ' + (latest.flaky || 0) + ' flaky</div>' +
          '</div>' +

          '<div class="kpi pass">' +
          '<div class="kpi-top"><span class="label">Pass %</span>' + deltaBadge(passRateDelta, '%', true) + '</div>' +
          '<div class="value">' + latest.passRate.toFixed(1) + '%</div>' +
          '<div class="sub">Rolling avg: ' + avgPassRate + '%</div>' +
          '</div>' +

          '<div class="kpi ' + (latest.failRate > 0 ? 'fail' : '') + '">' +
          '<div class="kpi-top"><span class="label">Fail %</span></div>' +
          '<div class="value">' + latest.failRate.toFixed(1) + '%</div>' +
          '<div class="sub">Latest status: ' + latest.status + '</div>' +
          '</div>' +

          '<div class="kpi duration">' +
          '<div class="kpi-top"><span class="label">Duration</span>' + deltaBadge(durationDeltaSec, 's', false) + '</div>' +
          '<div class="value">' + formatDuration(latest.durationMs) + '</div>' +
          '<div class="sub">Avg ' + formatDuration(avgDuration) + ' • P95 ' + formatDuration(p95Duration) + '</div>' +
          '</div>' +

          '<div class="kpi ' + (buildStability >= 95 ? 'pass' : buildStability >= 80 ? 'warn' : 'fail') + '">' +
          '<div class="kpi-top"><span class="label">Build Stability</span></div>' +
          '<div class="value">' + buildStability.toFixed(1) + '%</div>' +
          '<div class="sub">' + greenRuns + ' of ' + runs.length + ' green builds</div>' +
          '</div>' +

          '<div class="kpi ' + (overallFlakyRate > 2 ? 'warn' : 'pass') + '">' +
          '<div class="kpi-top"><span class="label">Flakiness Rate</span></div>' +
          '<div class="value">' + overallFlakyRate.toFixed(2) + '%</div>' +
          '<div class="sub">' + totalFlaky + ' flaky across ' + totalExecutions + ' runs</div>' +
          '</div>' +

          '<div class="kpi accent">' +
          '<div class="kpi-top"><span class="label">Green Streak</span></div>' +
          '<div class="value">' + greenStreak + '</div>' +
          '<div class="sub">Avg ' + avgTestMs + 'ms / test case</div>' +
          '</div>';
      }

      function renderRateChart(runs) {
        const container = document.getElementById('rate-chart');
        if (!runs.length) {
          container.innerHTML = '<div class="empty">No data yet</div>';
          return;
        }
        const recent = runs.slice(-20);
        const W = 460, H = 200, padL = 38, padR = 16, padT = 14, padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const stepX = recent.length > 1 ? plotW / (recent.length - 1) : 0;

        const xAt = (i) => (recent.length === 1 ? padL + plotW / 2 : padL + i * stepX);
        const yAt = (pct) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

        const gridLines = [0, 25, 50, 75, 100]
          .map((v) => {
            const y = yAt(v);
            return (
              '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#e5e7eb" stroke-dasharray="3 3" />' +
              '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#656d76">' + v + '%</text>'
            );
          })
          .join('');

        const passPoints = recent.map((r, i) => xAt(i) + ',' + yAt(r.passRate)).join(' ');
        const failPoints = recent.map((r, i) => xAt(i) + ',' + yAt(r.failRate)).join(' ');

        const dots = recent
          .map((r, i) => {
            const x = xAt(i);
            const label = runLabel(r, runs.length - recent.length + i);
            return (
              '<circle cx="' + x + '" cy="' + yAt(r.passRate) + '" r="3.5" fill="#1a7f37"><title>' + label + ': Pass ' + r.passRate + '% (' + r.passed + '/' + r.total + ')</title></circle>' +
              '<circle cx="' + x + '" cy="' + yAt(r.failRate) + '" r="3.5" fill="#cf222e"><title>' + label + ': Fail ' + r.failRate + '% (' + r.failed + '/' + r.total + ')</title></circle>'
            );
          })
          .join('');

        const xLabels = recent
          .map((r, i) => {
            if (recent.length > 8 && i % Math.ceil(recent.length / 6) !== 0 && i !== recent.length - 1) return '';
            const label = runLabel(r, runs.length - recent.length + i);
            return '<text x="' + xAt(i) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="#656d76">' + label + '</text>';
          })
          .join('');

        container.innerHTML =
          '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' +
          gridLines +
          (recent.length > 1
            ? '<polyline fill="none" stroke="#1a7f37" stroke-width="2.2" points="' + passPoints + '" />' +
              '<polyline fill="none" stroke="#cf222e" stroke-width="2.2" points="' + failPoints + '" />'
            : '') +
          dots +
          xLabels +
          '</svg>';
      }

      function renderCountChart(runs) {
        const container = document.getElementById('count-chart');
        if (!runs.length) {
          container.innerHTML = '<div class="empty">No data yet</div>';
          return;
        }
        const recent = runs.slice(-20);
        const W = 460, H = 200, padL = 34, padR = 16, padT = 14, padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const maxTotal = Math.max(...recent.map((r) => r.total || 1), 1);
        const slotW = plotW / recent.length;
        const barW = Math.min(28, Math.max(8, slotW * 0.62));

        const gridLines = [0, 0.5, 1]
          .map((ratio) => {
            const val = Math.round(maxTotal * ratio);
            const y = padT + plotH - ratio * plotH;
            return (
              '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#e5e7eb" stroke-dasharray="3 3" />' +
              '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#656d76">' + val + '</text>'
            );
          })
          .join('');

        const bars = recent
          .map((r, i) => {
            const cx = padL + i * slotW + slotW / 2;
            const x = cx - barW / 2;
            const passH = (r.passed / maxTotal) * plotH;
            const failH = (r.failed / maxTotal) * plotH;
            const passY = padT + plotH - passH;
            const failY = passY - failH;
            const label = runLabel(r, runs.length - recent.length + i);
            const showLabel =
              recent.length <= 8 || i % Math.ceil(recent.length / 6) === 0 || i === recent.length - 1;
            return (
              '<rect x="' + x + '" y="' + passY + '" width="' + barW + '" height="' + passH + '" fill="#1a7f37" rx="2"><title>' + label + ': ' + r.passed + ' passed</title></rect>' +
              (failH > 0
                ? '<rect x="' + x + '" y="' + failY + '" width="' + barW + '" height="' + failH + '" fill="#cf222e" rx="2"><title>' + label + ': ' + r.failed + ' failed</title></rect>'
                : '') +
              (showLabel
                ? '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="#656d76">' + label + '</text>'
                : '')
            );
          })
          .join('');

        container.innerHTML =
          '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' +
          gridLines +
          bars +
          '</svg>';
      }

      function renderDurationChart(runs) {
        const container = document.getElementById('duration-chart');
        if (!runs.length) {
          container.innerHTML = '<div class="empty">No data yet</div>';
          return;
        }
        const recent = runs.slice(-20);
        const W = 460, H = 200, padL = 42, padR = 16, padT = 14, padB = 28;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const secs = recent.map((r) => Number(((r.durationMs || 0) / 1000).toFixed(2)));
        const maxSec = Math.max(...secs, 0.5) * 1.15;
        const stepX = recent.length > 1 ? plotW / (recent.length - 1) : 0;

        const xAt = (i) => (recent.length === 1 ? padL + plotW / 2 : padL + i * stepX);
        const yAt = (s) => padT + plotH - (s / maxSec) * plotH;

        const gridLines = [0, 0.5, 1]
          .map((ratio) => {
            const val = (maxSec * ratio).toFixed(1) + 's';
            const y = padT + plotH - ratio * plotH;
            return (
              '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#e5e7eb" stroke-dasharray="3 3" />' +
              '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="#656d76">' + val + '</text>'
            );
          })
          .join('');

        const points = secs.map((s, i) => xAt(i) + ',' + yAt(s)).join(' ');
        const areaPoints =
          xAt(0) + ',' + (padT + plotH) + ' ' + points + ' ' + xAt(secs.length - 1) + ',' + (padT + plotH);

        const dots = recent
          .map((r, i) => {
            const label = runLabel(r, runs.length - recent.length + i);
            return '<circle cx="' + xAt(i) + '" cy="' + yAt(secs[i]) + '" r="3.5" fill="#0969da"><title>' + label + ': ' + formatDuration(r.durationMs) + '</title></circle>';
          })
          .join('');

        const xLabels = recent
          .map((r, i) => {
            if (recent.length > 8 && i % Math.ceil(recent.length / 6) !== 0 && i !== recent.length - 1) return '';
            const label = runLabel(r, runs.length - recent.length + i);
            return '<text x="' + xAt(i) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="10" fill="#656d76">' + label + '</text>';
          })
          .join('');

        container.innerHTML =
          '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">' +
          gridLines +
          (recent.length > 1
            ? '<polygon fill="rgba(9,105,218,0.12)" points="' + areaPoints + '" />' +
              '<polyline fill="none" stroke="#0969da" stroke-width="2.2" points="' + points + '" />'
            : '') +
          dots +
          xLabels +
          '</svg>';
      }

      function renderSuiteBreakdown(runs) {
        const container = document.getElementById('suite-breakdown');
        const latest = runs[runs.length - 1];
        const suites = latest && Array.isArray(latest.suites) ? latest.suites : [];

        if (!suites.length) {
          container.innerHTML = '<div class="empty">Domain breakdown will appear after the next workflow run.</div>';
          return;
        }

        const rows = suites
          .map((s) => {
            const passPct = s.total ? (((s.passed + (s.flaky || 0)) / s.total) * 100) : 0;
            const failPct = s.total ? ((s.failed / s.total) * 100) : 0;
            return (
              '<div class="suite-row">' +
              '<div class="suite-meta">' +
              '<span><code>' + escapeHtml(s.name) + '</code></span>' +
              '<span>' +
              '<strong class="num-pass">' + (s.passed + (s.flaky || 0)) + ' passed</strong>' +
              (s.failed > 0 ? ' &middot; <strong class="num-fail">' + s.failed + ' failed</strong>' : '') +
              ' &middot; ' + s.passRate.toFixed(1) + '% &middot; ' + formatDuration(s.durationMs) +
              '</span>' +
              '</div>' +
              '<div class="suite-bar">' +
              '<div class="seg-pass" style="width:' + passPct + '%"></div>' +
              '<div class="seg-fail" style="width:' + failPct + '%"></div>' +
              '</div>' +
              '</div>'
            );
          })
          .join('');

        container.innerHTML = '<div class="suite-list">' + rows + '</div>';
      }

      function renderBottlenecks(runs) {
        const slowEl = document.getElementById('slowest-tests');
        const failEl = document.getElementById('failure-hotspots');
        const latest = runs[runs.length - 1];
        const slowest = latest && Array.isArray(latest.slowestTests) ? latest.slowestTests : [];

        if (!slowest.length) {
          slowEl.innerHTML = '<div class="empty">No per-test timing data yet.</div>';
        } else {
          slowEl.innerHTML =
            '<ul class="mini-list">' +
            slowest
              .map(
                (t) =>
                  '<li>' +
                  '<div class="test-name">' +
                  escapeHtml(t.title) +
                  '<span class="test-suite-tag">' + escapeHtml(t.suite) + '</span>' +
                  '</div>' +
                  '<code>' + formatDuration(t.durationMs) + '</code>' +
                  '</li>',
              )
              .join('') +
            '</ul>';
        }

        const failCounts = new Map();
        for (const r of runs) {
          for (const ft of r.failedTests || []) {
            const key = ft.suite + ' :: ' + ft.title;
            const entry = failCounts.get(key) || { title: ft.title, suite: ft.suite, count: 0 };
            entry.count += 1;
            failCounts.set(key, entry);
          }
        }
        const topFails = Array.from(failCounts.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 5);

        if (!topFails.length) {
          failEl.innerHTML =
            '<div class="empty">No test failures recorded across recent runs.</div>';
        } else {
          failEl.innerHTML =
            '<ul class="mini-list">' +
            topFails
              .map(
                (f) =>
                  '<li>' +
                  '<div class="test-name">' +
                  escapeHtml(f.title) +
                  '<span class="test-suite-tag">' + escapeHtml(f.suite) + '</span>' +
                  '</div>' +
                  '<span class="badge fail">' + f.count + ' fail' + (f.count === 1 ? '' : 's') + '</span>' +
                  '</li>',
              )
              .join('') +
            '</ul>';
        }
      }

      function renderTable(runs) {
        const container = document.getElementById('runs-table');
        document.getElementById('runs-count').textContent =
          'Showing ' + runs.length + ' recent run' + (runs.length === 1 ? '' : 's');

        if (!runs.length) {
          container.innerHTML = '<div class="empty">No runs recorded yet.</div>';
          return;
        }

        const reversed = [...runs].reverse();
        const rows = reversed
          .map((r, revIdx) => {
            const label = runLabel(r, runs.length - 1 - revIdx);
            const runCell = r.runUrl
              ? '<a href="' + r.runUrl + '" target="_blank" rel="noopener">' + label + '</a>'
              : label;
            const commitCell = r.commitUrl
              ? '<a href="' + r.commitUrl + '" target="_blank" rel="noopener"><code>' + r.sha + '</code></a>'
              : '<code>' + r.sha + '</code>';
            const badgeClass = r.status === 'PASSED' ? 'pass' : 'fail';
            return (
              '<tr>' +
              '<td>' + runCell + '</td>' +
              '<td>' + formatDate(r.timestamp) + '</td>' +
              '<td>' + commitCell + '</td>' +
              '<td><code>' + escapeHtml(r.branch) + '</code></td>' +
              '<td class="num-pass">' + r.passed + '</td>' +
              '<td class="' + (r.failed > 0 ? 'num-fail' : 'num-zero') + '">' + r.failed + '</td>' +
              '<td class="num-pass">' + r.passRate.toFixed(1) + '%</td>' +
              '<td class="' + (r.failRate > 0 ? 'num-fail' : 'num-zero') + '">' + r.failRate.toFixed(1) + '%</td>' +
              '<td>' + formatDuration(r.durationMs) + '</td>' +
              '<td><span class="badge ' + badgeClass + '">' + r.status + '</span></td>' +
              '</tr>'
            );
          })
          .join('');

        container.innerHTML =
          '<table>' +
          '<thead><tr>' +
          '<th>Run</th><th>Date</th><th>Commit</th><th>Branch</th>' +
          '<th>Pass #</th><th>Fail #</th><th>Pass %</th><th>Fail %</th>' +
          '<th>Duration</th><th>Status</th>' +
          '</tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
          '</table>';
      }

      function renderAll(runs) {
        renderExecutiveSummary(runs);
        renderRateChart(runs);
        renderCountChart(runs);
        renderDurationChart(runs);
        renderSuiteBreakdown(runs);
        renderBottlenecks(runs);
        renderTable(runs);
      }

      fetch('./history.json', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : window.__INITIAL_HISTORY__))
        .then((data) => renderAll(Array.isArray(data) ? data : window.__INITIAL_HISTORY__))
        .catch(() => renderAll(window.__INITIAL_HISTORY__ || []));
    </script>
  </body>
</html>
`;
}

function main() {
  const results = readJsonSafe(RESULTS_FILE, null);
  const metrics = extractMetrics(results);
  const currentRun = buildCurrentRun(metrics);

  const previous = loadHistory();
  const deduped = previous.filter((item) => item && item.runId !== currentRun.runId);
  const history = [...deduped, currentRun].slice(-MAX_RUNS);

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'history.json'),
    JSON.stringify(history, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'index.html'),
    renderDashboardHtml(history),
    'utf8',
  );

  console.log(
    `Dashboard built in ${OUTPUT_DIR} (${history.length} run(s); latest: ${currentRun.passed}/${currentRun.total} passed, ${currentRun.passRate}%, ${currentRun.durationMs}ms)`,
  );
}

main();

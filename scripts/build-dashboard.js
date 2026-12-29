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

function extractMetrics(results) {
  if (!results || typeof results !== 'object') {
    return { passed: 0, failed: 0, flaky: 0, skipped: 0, total: 0, durationMs: 0 };
  }

  if (results.stats && typeof results.stats === 'object') {
    const passed = Number(results.stats.expected || 0);
    const failed = Number(results.stats.unexpected || 0);
    const flaky = Number(results.stats.flaky || 0);
    const skipped = Number(results.stats.skipped || 0);
    const total = passed + failed + flaky + skipped;
    const durationMs = Math.max(0, Math.round(Number(results.stats.duration || 0)));
    return { passed, failed, flaky, skipped, total, durationMs };
  }

  // Fallback: walk suites recursively
  let passed = 0;
  let failed = 0;
  let flaky = 0;
  let skipped = 0;
  let durationMs = 0;

  function walkSuite(suite) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        const status = test.status;
        if (status === 'expected') passed += 1;
        else if (status === 'unexpected') failed += 1;
        else if (status === 'flaky') flaky += 1;
        else if (status === 'skipped') skipped += 1;
        for (const r of test.results || []) {
          durationMs += Number(r.duration || 0);
        }
      }
    }
    for (const child of suite.suites || []) {
      walkSuite(child);
    }
  }

  for (const suite of results.suites || []) {
    walkSuite(suite);
  }

  const total = passed + failed + flaky + skipped;
  return { passed, failed, flaky, skipped, total, durationMs: Math.round(durationMs) };
}

function roundPct(part, total) {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(1));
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
    skipped: metrics.skipped,
    passRate: roundPct(effectivePassed, metrics.total),
    failRate: roundPct(metrics.failed, metrics.total),
    durationMs: metrics.durationMs,
    status: metrics.failed === 0 && metrics.total > 0 ? 'PASSED' : 'FAILED',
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
    <title>Test Execution Trends Dashboard — OAuth API Framework</title>
    <style>
      :root {
        --bg: #f6f8fa;
        --card: #ffffff;
        --border: #d0d7de;
        --text: #1f2328;
        --muted: #656d76;
        --green: #1a7f37;
        --green-bg: #dafbe1;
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
        max-width: 1120px;
        margin: 0 auto;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
      }
      header h1 {
        margin: 0;
        font-size: 1.25rem;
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
        max-width: 1120px;
        margin: 1.5rem auto 3rem;
        padding: 0 1.5rem;
        display: grid;
        gap: 1.25rem;
      }
      .kpi-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 1rem;
      }
      .kpi {
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 1rem 1.15rem;
      }
      .kpi .label {
        font-size: 0.78rem;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--muted);
        font-weight: 600;
      }
      .kpi .value {
        font-size: 1.8rem;
        font-weight: 700;
        margin-top: 0.25rem;
      }
      .kpi .sub {
        font-size: 0.8rem;
        color: var(--muted);
        margin-top: 0.15rem;
      }
      .kpi.pass .value { color: var(--green); }
      .kpi.fail .value { color: var(--red); }
      .kpi.duration .value { color: var(--blue); }

      .charts-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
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
      .table-wrap {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.88rem;
      }
      th, td {
        text-align: left;
        padding: 0.65rem 0.75rem;
        border-bottom: 1px solid var(--border);
        white-space: nowrap;
      }
      th {
        font-size: 0.75rem;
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
        font-size: 0.82rem;
      }
      .badge {
        display: inline-block;
        padding: 0.15rem 0.55rem;
        border-radius: 999px;
        font-size: 0.75rem;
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
        padding: 2rem;
      }
    </style>
  </head>
  <body>
    <header>
      <div class="header-inner">
        <div>
          <h1>Test Execution Trends Dashboard</h1>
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

      function runLabel(r, idx) {
        return r.runNumber ? '#' + r.runNumber : '#' + (idx + 1);
      }

      function renderKpis(runs) {
        const el = document.getElementById('kpis');
        if (!runs.length) {
          el.innerHTML = '<div class="panel empty">No test execution history recorded yet.</div>';
          return;
        }
        const latest = runs[runs.length - 1];
        const avgDuration = Math.round(
          runs.reduce((sum, r) => sum + (r.durationMs || 0), 0) / runs.length,
        );
        const avgPassRate = (
          runs.reduce((sum, r) => sum + (r.passRate || 0), 0) / runs.length
        ).toFixed(1);

        document.getElementById('meta-line').textContent =
          'Latest Run ' +
          runLabel(latest, runs.length - 1) +
          ' • Branch: ' +
          latest.branch +
          ' • ' +
          formatDate(latest.timestamp);

        el.innerHTML =
          '<div class="kpi pass">' +
          '<div class="label">Passed #</div>' +
          '<div class="value">' + latest.passed + '</div>' +
          '<div class="sub">of ' + latest.total + ' total tests</div>' +
          '</div>' +
          '<div class="kpi ' + (latest.failed > 0 ? 'fail' : '') + '">' +
          '<div class="label">Failed #</div>' +
          '<div class="value">' + latest.failed + '</div>' +
          '<div class="sub">' + (latest.skipped ? latest.skipped + ' skipped' : '0 skipped') + '</div>' +
          '</div>' +
          '<div class="kpi pass">' +
          '<div class="label">Pass %</div>' +
          '<div class="value">' + latest.passRate.toFixed(1) + '%</div>' +
          '<div class="sub">Avg (' + runs.length + ' runs): ' + avgPassRate + '%</div>' +
          '</div>' +
          '<div class="kpi ' + (latest.failRate > 0 ? 'fail' : '') + '">' +
          '<div class="label">Fail %</div>' +
          '<div class="value">' + latest.failRate.toFixed(1) + '%</div>' +
          '<div class="sub">Status: ' + latest.status + '</div>' +
          '</div>' +
          '<div class="kpi duration">' +
          '<div class="label">Duration</div>' +
          '<div class="value">' + formatDuration(latest.durationMs) + '</div>' +
          '<div class="sub">Avg: ' + formatDuration(avgDuration) + '</div>' +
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
              '<td><code>' + r.branch + '</code></td>' +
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
        renderKpis(runs);
        renderRateChart(runs);
        renderCountChart(runs);
        renderDurationChart(runs);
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

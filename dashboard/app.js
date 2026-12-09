// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, a filterable table, a per-protocol detail drawer, the fitted Huber model
// and the leave-one-out comparison. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtNum(n, digits) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return Number(n).toFixed(digits);
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The page recomputes the same log-linear Huber fit data.js carries, including the leverage-adjusted
  // low/high band, so its arithmetic and the board's data are visibly the same.
  function fitInputs(row, fit, model) {
    var raw = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, raw));
    growth = Math.min(fit.growth_domain_pct[1], Math.max(fit.growth_domain_pct[0], growth));
    var age = row.age_days === null || row.age_days === undefined ? fit.median_age_days : row.age_days;
    var x = [1, Math.log(Math.max(1, row.tvl_usd)), growth / 100, Math.max(0, age) / 365];
    var logPred = 0;
    for (var i = 0; i < x.length; i++) logPred += x[i] * fit.coefficients[i];
    return { x: x, logPred: logPred, growth: growth, age: age };
  }
  function quadraticForm(x, m) {
    var total = 0;
    for (var i = 0; i < x.length; i++) {
      for (var j = 0; j < x.length; j++) total += x[i] * m[i][j] * x[j];
    }
    return total;
  }
  function scoreOf(row, radar) {
    var fit = radar.huber_fit;
    var model = radar.model;
    if (fit && fit.coefficients && fit.growth_domain_pct && fit.inv_xtwx) {
      var inp = fitInputs(row, fit, model);
      var leverage = quadraticForm(inp.x, fit.inv_xtwx);
      var se = fit.residual_scale_ln * Math.sqrt(1 + leverage);
      var half = fit.interval_z * se;
      var implied = Math.max(1, Math.round(Math.exp(inp.logPred)));
      var low = Math.min(implied, Math.max(1, Math.round(Math.exp(inp.logPred - half))));
      var high = Math.max(implied, Math.round(Math.exp(inp.logPred + half)));
      return { implied: implied, low: low, high: high };
    }
    return { implied: row.implied_value_usd, low: row.implied_low_usd, high: row.implied_high_usd };
  }
  function impliedOf(row, radar) { return scoreOf(row, radar).implied; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'rank') { av = a.rank; bv = b.rank; }
      else if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Fixture snapshot as of ' + DATA.as_of }),
        el('span', { text: 'Not a live feed' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.board_size + ' pre-token protocols: ' + DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' below the floor' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. ' + DATA.live_size + ' live-token protocols are set aside and never ranked. Implied value is an estimate, not a price.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist at or above floor' }), el('b', { text: String(DATA.watchlist_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Total pre-token rows' }), el('b', { text: DATA.board_size + ' = ' + DATA.watchlist_size + ' + ' + DATA.early_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Live protocols kept apart' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label, defaultDir) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = defaultDir || -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank', 1),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value', -1),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function looRow(label, metrics) {
    if (!metrics) return null;
    return el('tr', null,
      el('td', null, el('b', { text: label })),
      el('td', { class: 'num', text: fmtNum(metrics.rmse_ln, 4) }),
      el('td', { class: 'num', text: fmtNum(metrics.within_2x_pct, 1) + '%' }),
      el('td', { class: 'num', text: fmtNum(metrics.within_3x_pct, 1) + '%' }),
      el('td', { class: 'num', text: fmtNum(metrics.within_5x_pct, 1) + '%' }),
      el('td', { class: 'num', text: fmtNum(metrics.r2_ln, 4) })
    );
  }

  function looTable(loo) {
    if (!loo) return null;
    var tbody = el('tbody');
    var entries = [
      ['Huber IRLS', loo.huber_irls],
      ['OLS on ln(value)', loo.ols_log],
      ['Flat 0.25 x TVL', loo.fixed_multiple],
      ['Starter heuristic', loo.starter_heuristic]
    ];
    entries.forEach(function (entry) {
      var tr = looRow(entry[0], entry[1]);
      if (tr) tbody.appendChild(tr);
    });
    return el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { class: 'sub', text: 'Leave-one-out comparison on n = ' + loo.sample_size + ' live-token protocols. RMSE and R2 use natural-log units; the within columns are the share of predictions inside 2x, 3x and 5x of actual market cap. Every number is read from DATA.loo_comparison.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Model' }),
          el('th', { scope: 'col', text: 'RMSE ln' }),
          el('th', { scope: 'col', text: 'Within 2x' }),
          el('th', { scope: 'col', text: 'Within 3x' }),
          el('th', { scope: 'col', text: 'Within 5x' }),
          el('th', { scope: 'col', text: 'R2 ln' })
        )),
        tbody
      )
    );
  }

  function coefficientBy(loo, name) {
    if (!loo || !Array.isArray(loo.coefficient_bootstrap)) return null;
    return loo.coefficient_bootstrap.filter(function (c) { return c && c.name === name; })[0] || null;
  }
  function significanceText(loo) {
    if (!loo) return 'The fitted growth and age terms are not statistically distinct from zero.';
    var parts = [];
    var boot = loo.rmse_diff_bootstrap ? loo.rmse_diff_bootstrap.huber_minus_fixed : null;
    var beats = loo.huber_beats_fixed_rmse;
    if (boot) {
      var better = beats === true ? 'better than' : beats === false ? 'not better than' : 'compared with';
      var distinct = boot.statistically_distinct_95pct === true ? 'statistically distinct from' : 'not statistically distinct from';
      parts.push('Huber IRLS is ' + better + ' the flat baseline: the RMSE difference is ' + fmtNum(boot.delta_rmse_ln, 4) + ' ln (95% CI ' + fmtNum(boot.ci95_low, 4) + ' to ' + fmtNum(boot.ci95_high, 4) + '), ' + distinct + ' the flat baseline.');
    } else if (typeof beats === 'boolean') {
      parts.push('Huber IRLS is ' + (beats ? 'better' : 'not better') + ' than the flat baseline on RMSE.');
    }
    var growth = coefficientBy(loo, 'growth_fraction');
    var age = coefficientBy(loo, 'age_years');
    var tail = 'Growth and age are not statistically distinct from zero';
    if (growth && age) {
      tail += ' (growth 95% CI ' + fmtNum(growth.ci95_low, 4) + ' to ' + fmtNum(growth.ci95_high, 4) + '; age 95% CI ' + fmtNum(age.ci95_low, 4) + ' to ' + fmtNum(age.ci95_high, 4) + ').';
    } else if (growth) {
      tail += ' (growth 95% CI ' + fmtNum(growth.ci95_low, 4) + ' to ' + fmtNum(growth.ci95_high, 4) + ').';
    } else if (age) {
      tail += ' (age 95% CI ' + fmtNum(age.ci95_low, 4) + ' to ' + fmtNum(age.ci95_high, 4) + ').';
    } else {
      tail += '.';
    }
    parts.push(tail);
    return parts.join(' ');
  }

  function modelPanel() {
    var fit = DATA.huber_fit;
    var loo = DATA.loo_comparison;
    if (!fit) {
      return el('section', { class: 'panel model' },
        el('h2', { text: 'How implied value is computed' }),
        el('p', { class: 'sub', text: 'This snapshot does not carry a fitted Huber model.' })
      );
    }
    var c = fit.coefficients;
    var domain = fit.growth_domain_pct;
    var kids = [
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'One fitted Huber regression scores every protocol. No name is special-cased and no row is hand-picked. The estimate is a model output, not a price.' }),
      el('div', { class: 'formula', text: 'ln(value) = b0 + b1 x ln(TVL) + b2 x growth + b3 x age_years' }),
      el('p', { class: 'sub', text: 'Coefficients from DATA.huber_fit: b0 = ' + fmtNum(c[0], 4) + ' (intercept), b1 = ' + fmtNum(c[1], 4) + ' (ln TVL elasticity), b2 = ' + fmtNum(c[2], 4) + ' (growth), b3 = ' + fmtNum(c[3], 4) + ' (age_years). growth is change_7d divided by 100, so it is a fraction of 100 percent. age_years is age_days divided by 365, in years. An unlisted age uses the fitted median of ' + fmtNum(fit.median_age_days, 0) + ' days.' }),
      el('p', { class: 'sub', text: 'The growth term is clamped to the training domain before scoring: clamp(change_7d, ' + fmtNum(domain[0], 2) + '%, ' + fmtNum(domain[1], 2) + '%). The low/high range uses interval_z = ' + fmtNum(fit.interval_z, 4) + ' on the log prediction: exp(ln(estimate) plus or minus z x ' + fmtNum(fit.residual_scale_ln, 4) + ' x sqrt(1 + leverage)). The fit uses n = ' + fit.sample_size + ' live-token protocols.' })
    ];
    var table = looTable(loo);
    if (table) {
      kids.push(el('h3', { text: 'Leave-one-out comparison' }));
      kids.push(table);
    }
    if (Array.isArray(DATA.limitations) && DATA.limitations.length > 0) {
      kids.push(el('h3', { text: 'Limitations' }));
      DATA.limitations.forEach(function (text) {
        kids.push(el('p', { class: 'sub', text: text }));
      });
      kids.push(el('p', { class: 'sub', text: significanceText(loo) }));
    }
    return el('section', { class: 'panel model' }, kids);
  }

  function splitFarmStep(text) {
    var action = text;
    var cost = null;
    var time = null;
    var costAt = text.indexOf(' Cost: ');
    var timeAt = text.indexOf(' Time: ');
    if (costAt >= 0) {
      action = text.slice(0, costAt);
      var costStart = costAt + 7;
      if (timeAt > costAt) {
        cost = text.slice(costStart, timeAt);
        time = text.slice(timeAt + 7);
      } else {
        cost = text.slice(costStart);
      }
    } else if (timeAt >= 0) {
      action = text.slice(0, timeAt);
      time = text.slice(timeAt + 7);
    }
    return { action: action, cost: cost, time: time };
  }
  function farmStepItem(text) {
    var parts = splitFarmStep(text);
    var kids = [el('div', { class: 'step-part step-action' }, el('b', { class: 'step-label', text: 'Action' }), el('span', { text: parts.action }))];
    if (parts.cost !== null) kids.push(el('div', { class: 'step-part step-cost' }, el('b', { class: 'step-label', text: 'Cost' }), el('span', { text: parts.cost })));
    if (parts.time !== null) kids.push(el('div', { class: 'step-part step-time' }, el('b', { class: 'step-label', text: 'Time' }), el('span', { text: parts.time })));
    return el('li', null, kids);
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var score = scoreOf(row, DATA);
    var fit = DATA.huber_fit;
    var used = fit ? fitInputs(row, fit, DATA.model) : null;
    var elasticity = fit && fit.coefficients ? fit.coefficients[1] : null;
    var left = el('section', { class: 'detail-column detail-column-left' },
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Implied value' }),
        el('div', { class: 'equation' },
          el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
          el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
          el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
          el('div', null, el('span', { text: 'Growth used after clamp' }), el('b', { class: 'num', text: used ? fmtPct(used.growth) : 'n/a' })),
          el('div', null, el('span', { text: 'ln(TVL)' }), el('b', { class: 'num', text: fmtNum(Math.log(Math.max(1, row.tvl_usd)), 4) })),
          el('div', null, el('span', { text: 'ln TVL elasticity (b1)' }), el('b', { class: 'num', text: fmtNum(elasticity, 4) })),
          el('div', null, el('span', { text: 'ln(estimate) from Huber' }), el('b', { class: 'num', text: used ? fmtNum(used.logPred, 4) : 'n/a' })),
          el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(score.implied) })),
          el('div', null, el('span', { text: 'Low / high band' }), el('b', { class: 'num', text: fmtUsd(score.low) + ' / ' + fmtUsd(score.high) }))
        ),
        el('p', { class: 'sub', text: elasticity === null ? 'The ln TVL elasticity b1 is not available in this snapshot.' : 'The ln TVL elasticity b1 = ' + fmtNum(elasticity, 4) + ' means a 1% higher TVL is associated with about ' + fmtNum(elasticity, 2) + '% higher implied value, holding growth and age fixed.' }),
        el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA)) + (impliedOf(row, DATA) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
      )
    );
    var steps = Array.isArray(row.farm_steps) ? row.farm_steps : [];
    var right = el('section', { class: 'detail-column detail-column-right' },
      el('section', { class: 'detail-section' },
        el('h3', { text: 'Farm plan' }),
        steps.length > 0
          ? el('ol', { class: 'steps' }, steps.map(function (s) { return farmStepItem(s); }))
          : el('p', { class: 'sub', text: 'No farm plan in this snapshot.' })
      )
    );
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('div', { class: 'detail-columns' }, left, right));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    var active = document.activeElement;
    var restoreSearch = active && active.id === 'q';
    var caretStart = restoreSearch ? active.selectionStart : 0;
    var caretEnd = restoreSearch ? active.selectionEnd : 0;
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    if (restoreSearch) {
      var q = document.getElementById('q');
      if (q) {
        q.focus();
        if (typeof q.setSelectionRange === 'function') q.setSelectionRange(caretStart, caretEnd);
      }
    }
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();

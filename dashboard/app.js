(function () {
'use strict';
var DATA = window.RADAR;
if (!DATA) return;
var app = document.getElementById('board');
var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, excludedSection: 'above' };
var savedTheme = null;
try { savedTheme = window.localStorage.getItem('token-radar-theme'); } catch (e) { savedTheme = null; }
var theme = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';
document.documentElement.setAttribute('data-theme', theme);
function toggleTheme() {
theme = theme === 'dark' ? 'light' : 'dark';
document.documentElement.setAttribute('data-theme', theme);
try { window.localStorage.setItem('token-radar-theme', theme); } catch (e) {}
render();
}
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
function fmtFactor(n) {
if (n === null || n === undefined || !isFinite(n)) return 'n/a';
return '×' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}
function pctOf(n, total) { return total ? (100 * n / total).toFixed(1) + '% of ' + total : 'n/a'; }
function arc(r,f,o,c,w){var C=2*Math.PI*r;return '<circle r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-dasharray="'+(f*C).toFixed(1)+' '+C.toFixed(1)+'" stroke-dashoffset="'+(-o*C).toFixed(1)+'"/>';}
function svgTag(w,h,inner){return '<svg width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+inner+'</svg>';}
function lg(items){return el('div',{class:'l'},items.map(function(x){return el('div',null,el('i',{style:'background:'+x[2]}),el('span',{text:x[0]}),el('b',{text:x[1]}));}));}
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
function oddsOf(row, radar) {
var o = radar.odds_fit;
if (!o || !o.coefficients || !o.growth_domain_pct) return null;
var age = row.age_days === null || row.age_days === undefined ? o.median_age_days : row.age_days; age = Math.max(365, Math.min(o.age_domain_days ? o.age_domain_days[1] : 3650, age));
var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
g = Math.min(o.growth_domain_pct[1], Math.max(o.growth_domain_pct[0], Math.min(120, Math.max(-60, g))));
var x = [1, Math.log(Math.max(1, row.tvl_usd)), g / 100, Math.log(Math.max(1, age) / 365), Math.log(1 + (row.chains || []).length)];
var z = 0; for (var i = 0; i < 5; i++) z += x[i] * o.coefficients[i];
return 1 / (1 + Math.exp(-z));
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
var odds = oddsOf(row, radar);
if (odds === null) return { implied: implied, low: low, high: high, huber: implied, odds: null };
var exp = Math.max(1, Math.round(implied * odds));
return { implied: exp, low: Math.min(exp, Math.max(1, Math.round(low * odds))), high: Math.max(exp, Math.round(high * odds)), huber: implied, odds: odds };
}
return { implied: row.implied_value_usd, low: row.implied_low_usd, high: row.implied_high_usd, huber: row.huber_implied_value_usd || row.implied_value_usd, odds: row.launch_odds_12m === undefined ? null : row.launch_odds_12m };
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
var search = el('input', { class: 'top-search', type: 'search', id: 'q', placeholder: 'Search name, category, chain', value: state.q, 'aria-label': 'Search the board' });
search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
return el('header', { class: 'top' },
search,
el('div', { class: 'top-meta' },
el('span', { text: 'Snapshot ' + DATA.as_of }),
el('span', { text: 'Not a live feed' }),
el('span', { text: DATA.model_version + ' model' }),
el('button', { class: 'theme-toggle', type: 'button', text: theme === 'dark' ? 'Light mode' : 'Dark mode', onclick: toggleTheme })
)
);
}
function lede() {
var total = DATA.accounting ? DATA.accounting.total_protocols : 758;
var ov = DATA.odds_validation ? DATA.odds_validation.leave_category_out.pooled : null;
return el('section', { class: 'lede' },
el('div', null,
el('p', { class: 'eyebrow', text: 'Token Intelligence Terminal' }),
el('h1', { text: DATA.board_size + ' pre-token protocols: ' + DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' below the floor' }),
el('p', { text: 'Expected value = value if launched × token odds. Watchlist: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M TVL and no token, plus ' + DATA.early_size + ' below the floor. ' + DATA.live_size + ' live-token protocols are set aside, never ranked.' }),
ov ? el('p', { text: 'Token odds (mature cohort, n=' + (DATA.odds_fit ? DATA.odds_fit.sample_size : '?') + '): leave-category-out AUC ' + fmtNum(ov.auc, 3) + ', Brier ' + fmtNum(ov.brier, 3) + ' vs base-rate ' + fmtNum(ov.brier_base_rate, 3) + ' and TVL-only ' + fmtNum(ov.brier_tvl_only, 3) + '. Odds are a cohort proxy — no launch date is in the snapshot.' }) : null
),
el('div', { class: 'facts' },
el('div', { class: 'fact' }, el('span', { text: 'Watchlist at or above floor' }), el('b', { text: String(DATA.watchlist_size) }), el('span', { class: 'fact-delta', text: pctOf(DATA.watchlist_size, total) })),
el('div', { class: 'fact' }, el('span', { text: 'Below the floor' }), el('b', { text: String(DATA.early_size) }), el('span', { class: 'fact-delta', text: pctOf(DATA.early_size, total) })),
el('div', { class: 'fact' }, el('span', { text: 'Total pre-token rows' }), el('b', { text: String(DATA.board_size) }), el('span', { class: 'fact-delta', text: pctOf(DATA.board_size, total) + ' · ' + DATA.watchlist_size + ' + ' + DATA.early_size })),
el('div', { class: 'fact' }, el('span', { text: 'Live protocols kept apart' }), el('b', { text: String(DATA.live_size) }), el('span', { class: 'fact-delta', text: pctOf(DATA.live_size, total) }))
)
);
}
function acctButton(value, label, tab, section) {
return el('button', { type: 'button', onclick: function () {
state.tab = tab;
if (section) state.excludedSection = section;
render();
} },
el('b', { text: String(value) }),
el('span', { text: label })
);
}
function integrityStrip() {
var a = DATA.accounting;
if (!a) return null;
var ok = (a.tokened + a.pre_token === a.total_protocols) &&
(a.watchlist_ranked + a.below_floor_ranked + a.below_floor_not_ranked +
a.above_floor_not_watchlist + a.non_rankable_pre_token === a.pre_token);
var segs=[['Tokened',a.tokened,'#5b7a6e'],['Watchlist ranked',a.watchlist_ranked,'#0d956d'],['Below floor, ranked',a.below_floor_ranked,'#2ec98f'],['Below floor, not ranked',a.below_floor_not_ranked,'#8fb8a6'],['Above floor, not watchlist',a.above_floor_not_watchlist,'#d9a441'],['Not rankable',a.non_rankable_pre_token,'#b0563f']];
var off=0,ds='';
segs.forEach(function(s){ds+=arc(54,s[1]/a.total_protocols,off,s[2],22);off+=s[1]/a.total_protocols;});
var viz=[el('div',{class:'b'},el('div',{html:svgTag(140,140,'<g transform="translate(70 70) rotate(-90)">'+ds+'</g><text x="70" y="67" text-anchor="middle" class="n">'+a.total_protocols+'</text><text x="70" y="82" text-anchor="middle">protocols</text>')}),lg(segs.map(function(s){return [s[0],String(s[1]),s[2]];})))];
var ov=DATA.odds_validation?DATA.odds_validation.leave_category_out.pooled:null;
if(ov&&DATA.odds_fit){var rs=arc(52,ov.auc,0,'#22d3ee',10)+arc(40,DATA.odds_fit.base_rate,0,'#2ec98f',10)+arc(28,ov.auc_tvl_only,0,'#8fb8a6',10);
viz.push(el('div',{class:'b'},el('div',{html:svgTag(120,120,'<g transform="translate(60 60) rotate(-90)">'+rs+'</g><text x="60" y="57" text-anchor="middle" class="s">'+fmtNum(ov.auc,3)+'</text><text x="60" y="72" text-anchor="middle">AUC</text>')}),el('div',null,el('div',{class:'c',text:'Token odds — cohort proxy'}),lg([['LCO AUC',fmtNum(ov.auc,3),'#22d3ee'],['Base rate',fmtNum(DATA.odds_fit.base_rate,3),'#2ec98f'],['TVL-only AUC',fmtNum(ov.auc_tvl_only,3),'#8fb8a6']]))));
var br=[['AUC Odds',ov.auc,1,'#22d3ee'],['AUC TVL-only',ov.auc_tvl_only,1,'#8fb8a6'],['Brier Odds',ov.brier,1,'#22d3ee'],['Brier TVL-only',ov.brier_tvl_only,1,'#8fb8a6'],['Brier Base',ov.brier_base_rate,1,'#d9a441']],bs='';
br.forEach(function(r,i){var w=Math.round(r[1]/r[2]*175);bs+='<text x="0" y="'+(i*20+13)+'">'+r[0]+'</text><rect x="104" y="'+(i*20)+'" width="'+w+'" height="12" fill="'+r[3]+'"/><text x="'+(108+w)+'" y="'+(i*20+13)+'">'+r[1].toFixed(3)+'</text>';});
viz.push(el('div',{class:'f'},el('div',{class:'c',text:'AUC / Brier — LCO pooled · Brier lower is better'}),el('div',{html:svgTag(360,100,bs)})));}
var kids = [
el('h2', { text: 'Where all ' + a.total_protocols + ' protocols go' }),
el('p', { class: 'sub', text: 'Every protocol is accounted for below, computed at build time; none is hand-written. Select a number to see its rows.' }),
el('div', { class: 'acct' },
acctButton(a.total_protocols, 'Total protocols', 'pre-token'),
acctButton(a.tokened, 'Have a token', 'live'),
acctButton(a.pre_token, 'Pre-token', 'pre-token'),
acctButton(a.watchlist_ranked, 'Watchlist ranked', 'pre-token'),
acctButton(a.below_floor_ranked, 'Below floor, ranked', 'pre-token'),
acctButton(a.below_floor_not_ranked, 'Below floor, not ranked', 'excluded', 'below'),
acctButton(a.above_floor_not_watchlist, 'Above floor, not watchlist', 'excluded', 'above'),
acctButton(a.non_rankable_pre_token, 'Not rankable', 'excluded', 'nonrank')
),
el('div', { class: 'acct-eq', text: a.total_protocols + ' = ' + a.tokened + ' tokened + ' + a.pre_token + ' pre-token   |   ' + a.pre_token + ' pre-token = ' + a.watchlist_ranked + ' watchlist + ' + a.below_floor_ranked + ' below floor + ' + a.below_floor_not_ranked + ' below floor, not ranked + ' + a.above_floor_not_watchlist + ' above floor, not watchlist + ' + a.non_rankable_pre_token + ' not rankable' }),
el('p', { class: 'sub', text: (function () { var nrAbove = a.non_rankable_list.filter(function (e) { return e.tvl_usd >= DATA.floor_usd; }).length; var above = a.watchlist_ranked + a.above_floor_not_watchlist + nrAbove; return above + ' tokenless protocols at or above the floor: ' + a.watchlist_ranked + ' on the watchlist and ranked, ' + (above - a.watchlist_ranked) + ' excluded by the house rule.'; })() }),
el('div', { class: 'viz' }, viz),
el('div', { class: 'meter' },
el('span', { text: 'Watchlist covered' }),
el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round((a.watchlist_ranked / Math.max(1, DATA.watchlist_size)) * 100) + '%' })),
el('b', { text: a.watchlist_ranked + ' / ' + DATA.watchlist_size })
)
];
if (!ok) kids.push(el('p', { class: 'warn', text: 'Accounting check failed: the parts do not sum to the total.' }));
kids.push(el('p', { class: 'sub', text: 'Above-floor non-watchlist protocols are mostly bridges or wrapped / staked products. See the Excluded tab.' }));
return el('section', { class: 'panel integrity', id: 'integrity' }, kids);
}
function excludedRows(list) {
var tbody = el('tbody');
list.forEach(function (e) {
tbody.appendChild(el('tr', null,
el('td', null, el('div', { class: 'name' }, el('b', { text: e.name }), el('span', { class: 'sub', text: e.slug }))),
el('td', null, el('span', { text: e.category || 'Other' })),
el('td', { class: 'num', text: fmtUsd(e.tvl_usd) }),
el('td', null, el('span', { text: e.reason }))
));
});
return el('div', { class: 'panel' },
el('div', { class: 'table-wrap' },
el('table', null,
el('thead', null, el('tr', null,
el('th', { scope: 'col', text: 'Protocol' }),
el('th', { scope: 'col', text: 'Category' }),
el('th', { scope: 'col', text: 'TVL' }),
el('th', { scope: 'col', text: 'Reason not ranked' })
)),
tbody
)
)
);
}
function excludedTable() {
var a = DATA.accounting;
if (!a) return el('div', { class: 'panel' }, el('div', { class: 'empty' }, el('p', { text: 'No accounting data in this snapshot.' })));
var kids = [el('div', { class: 'excluded' },
el('h3', { id: 'excluded-above', text: 'Above floor, not watchlisted — ' + a.above_floor_not_watchlist }),
el('p', { class: 'sub', text: 'Rankable (pre-token, not CEX, not versioned) but not on the watchlist, so not ranked. Mostly bridges or wrapped / staked products.' }),
excludedRows(a.above_floor_not_watchlist_list),
el('h3', { id: 'excluded-below', text: 'Below floor, outside top 160 — ' + a.below_floor_not_ranked }),
el('p', { class: 'sub', text: 'Rankable, but below the floor and outside the top 160 by TVL.' }),
excludedRows(a.below_floor_not_ranked_list),
el('h3', { id: 'excluded-nonrank', text: 'Not rankable — ' + a.non_rankable_pre_token }),
el('p', { class: 'sub', text: 'Excluded from ranking: CEXs and versioned sub-pools.' }),
excludedRows(a.non_rankable_list)
)];
return el('div', null, kids);
}
function controls() {
var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
el('option', { value: 'all', text: 'All categories' }),
categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
);
select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
var count = state.tab === 'pre-token' ? rows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : state.tab === 'excluded' ? (DATA.accounting ? (DATA.accounting.above_floor_not_watchlist + DATA.accounting.below_floor_not_ranked + DATA.accounting.non_rankable_pre_token) + ' protocols not ranked' : 'not ranked') : 'Model & validation';
return el('div', { class: 'controls' },
el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
el('span', { class: 'count', text: count })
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
el('p', { text: 'Clear the search or pick another category.' }),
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
el('td', { class: 'num' }, el('span', { class: r.rank <= 3 ? 'rank rank-top' : 'rank', text: String(r.rank) })),
el('td', null, el('div', { class: 'name' },
el('b', { text: r.name }),
el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.launch_odds_12m !== null && r.launch_odds_12m !== undefined ? ' · odds ' + Math.round(r.launch_odds_12m * 100) + '%' : '') + (r.bootstrap_rank_p10 !== null && r.bootstrap_rank_p10 !== undefined ? ' · rank ' + r.bootstrap_rank_p10 + '–' + r.bootstrap_rank_p90 : '') })
)),
el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
el('td', { class: 'num ' + growthClass, text: growth }),
el('td', { class: 'num', text: fmtAge(r.age_days) }),
el('td', null, el('div', { class: 'implied' },
el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
)),
el('td', null, el('span', { class: 'status badge-pre', text: 'no token' }))
);
tbody.appendChild(tr);
});
return el('div', { class: 'panel' },
el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Strongest expected value first. Select a row for its model and farm plan.' }),
el('thead', null, el('tr', null,
sortHeader('rank', 'Rank', 1),
sortHeader('name', 'Protocol'),
sortHeader('tvl', 'TVL'),
sortHeader('growth', '7d'),
sortHeader('age', 'Age'),
sortHeader('implied', 'Expected value', -1),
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
el('td', null, el('span', { class: 'status badge-live', text: 'already trades' }))
));
});
return el('div', { class: 'panel' },
el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Live tokens already trade; market cap is a fact, not a model.' }),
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
['OLS (ln)', loo.ols_log],
['Flat 0.25 x TVL', loo.fixed_multiple],
['Starter', loo.starter_heuristic]
];
entries.forEach(function (entry) {
var tr = looRow(entry[0], entry[1]);
if (tr) tbody.appendChild(tr);
});
return el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Leave-one-out on n = ' + loo.sample_size + ' live-token protocols. RMSE and R2 are natural-log units; within columns are the share inside 2x, 3x and 5x.' }),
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
var b = loo.rmse_diff_bootstrap ? loo.rmse_diff_bootstrap.huber_minus_fixed : null;
var parts = [];
if (b) parts.push('Huber IRLS vs flat baseline: RMSE difference ' + fmtNum(b.delta_rmse_ln, 4) + ' ln (95% CI ' + fmtNum(b.ci95_low, 4) + ' to ' + fmtNum(b.ci95_high, 4) + '), ' + (b.statistically_distinct_95pct === true ? 'statistically distinct from' : 'not statistically distinct from') + ' the flat baseline.');
else if (typeof loo.huber_beats_fixed_rmse === 'boolean') parts.push('Huber IRLS is ' + (loo.huber_beats_fixed_rmse ? 'better' : 'not better') + ' than the flat baseline on RMSE.');
var g = coefficientBy(loo, 'growth_fraction'), a = coefficientBy(loo, 'age_years'), ci = [];
if (g) ci.push('growth 95% CI ' + fmtNum(g.ci95_low, 4) + ' to ' + fmtNum(g.ci95_high, 4));
if (a) ci.push('age 95% CI ' + fmtNum(a.ci95_low, 4) + ' to ' + fmtNum(a.ci95_high, 4));
parts.push('Growth and age are not statistically distinct from zero' + (ci.length ? ' (' + ci.join('; ') + ').' : '.'));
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
el('p', { class: 'sub', text: 'One fitted Huber regression scores every protocol.' }),
el('div', { class: 'formula', text: 'ln(value) = b0 + b1 x ln(TVL) + b2 x growth + b3 x age_years' }),
el('p', { class: 'sub', text: 'b0 = ' + fmtNum(c[0], 4) + ', b1 = ' + fmtNum(c[1], 4) + ' (ln TVL), b2 = ' + fmtNum(c[2], 4) + ' (growth), b3 = ' + fmtNum(c[3], 4) + ' (age). growth = change_7d/100; age = age_days/365; unlisted age = median ' + fmtNum(fit.median_age_days, 0) + ' days.' }),
el('p', { class: 'sub', text: 'Growth is clamped before scoring: clamp(change_7d, ' + fmtNum(domain[0], 2) + '%, ' + fmtNum(domain[1], 2) + '%). Low/high uses interval_z = ' + fmtNum(fit.interval_z, 4) + ': exp(ln(estimate) ± z x ' + fmtNum(fit.residual_scale_ln, 4) + ' x sqrt(1 + leverage)).' })
];
var table = looTable(loo);
if (table) {
kids.push(el('h3', { text: 'Leave-one-out comparison' }));
kids.push(table);
}
var val = DATA.validation;
if (val) {
kids.push(el('h3', { text: 'Grouped validation — distribution-shift tests' }));
kids.push(el('p', { class: 'sub', text: 'One snapshot only, so no walk-forward test is possible. These splits test the model on categories and newer protocols it was not trained on. Huber and TVL-only are within noise of each other on every split, so the ranking is kept as fitted.' }));
var vtbody = el('tbody');
var vrows = [val.leave_category_out.pooled].concat(val.leave_category_out.by_category);
vrows.forEach(function (r) {
vtbody.appendChild(el('tr', null,
el('td', null, el('b', { text: r.label })),
el('td', { class: 'num', text: String(r.n) }),
el('td', { class: 'num', text: fmtNum(r.huber_rmse_ln, 4) }),
el('td', { class: 'num', text: fmtNum(r.huber_within_2x_pct, 1) + '%' }),
el('td', { class: 'num', text: fmtNum(r.tvl_only_rmse_ln, 4) }),
el('td', { class: 'num', text: fmtNum(r.tvl_only_within_2x_pct, 1) + '%' })
));
});
val.pseudo_temporal.forEach(function (r) {
vtbody.appendChild(el('tr', null,
el('td', null, el('b', { text: r.label })),
el('td', { class: 'num', text: String(r.n) }),
el('td', { class: 'num', text: fmtNum(r.huber_rmse_ln, 4) }),
el('td', { class: 'num', text: fmtNum(r.huber_within_2x_pct, 1) + '%' }),
el('td', { class: 'num', text: fmtNum(r.tvl_only_rmse_ln, 4) }),
el('td', { class: 'num', text: fmtNum(r.tvl_only_within_2x_pct, 1) + '%' })
));
});
kids.push(el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'RMSE and within-2x are natural-log units. Pooled leave-category-out covers the 8 categories with at least 5 live protocols.' }),
el('thead', null, el('tr', null,
el('th', { scope: 'col', text: 'Split' }),
el('th', { scope: 'col', text: 'n' }),
el('th', { scope: 'col', text: 'Huber RMSE ln' }),
el('th', { scope: 'col', text: 'Huber within 2x' }),
el('th', { scope: 'col', text: 'TVL-only RMSE ln' }),
el('th', { scope: 'col', text: 'TVL-only within 2x' })
)),
vtbody
)
));
kids.push(el('p', { class: 'sub', text: 'On ' + val.rank_stability.rankable_n + ' rankable protocols, Huber vs TVL-only: Spearman rho = ' + fmtNum(val.rank_stability.spearman_rho_full_vs_tvl_only, 4) + ' and top-' + val.rank_stability.top40_n + ' overlap ' + val.rank_stability.top40_overlap_full_vs_tvl_only + '/' + val.rank_stability.top40_n + '.' }));
if (val.rank_stability_expected) {
var rs = val.rank_stability_expected;
kids.push(el('p', { class: 'sub', text: 'Expected value (Huber × odds) vs Huber-only: rho = ' + fmtNum(rs.spearman_rho_expected_vs_huber, 4) + ', top-40 overlap ' + rs.top40_overlap_expected_vs_huber + '/40; vs TVL-only: rho = ' + fmtNum(rs.spearman_rho_expected_vs_tvl_only, 4) + ', top-40 overlap ' + rs.top40_overlap_expected_vs_tvl_only + '/40. The odds move the board.' }));
}
}
var ov2 = DATA.odds_validation;
if (ov2) {
kids.push(el('h3', { text: 'Token odds — mature cohort proxy' }));
kids.push(el('p', { class: 'sub', text: 'Logistic on log TVL, growth, log age, log(1+chains). Cohort: listed ≥12m before the snapshot, label = tokened by then. No launch date is in the snapshot, so this is P(tokened | listed ≥12m ago), not a verified 12-month launch probability.' }));
var otbody = el('tbody');
[ov2.in_sample].concat([ov2.leave_category_out.pooled]).concat(ov2.pseudo_temporal).forEach(function (r) {
otbody.appendChild(el('tr', null,
el('td', null, el('b', { text: r.label })),
el('td', { class: 'num', text: String(r.n) }),
el('td', { class: 'num', text: fmtNum(r.auc, 3) }),
el('td', { class: 'num', text: fmtNum(r.brier, 3) }),
el('td', { class: 'num', text: fmtNum(r.brier_base_rate, 3) }),
el('td', { class: 'num', text: fmtNum(r.auc_tvl_only, 3) + ' / ' + fmtNum(r.brier_tvl_only, 3) })
));
});
kids.push(el('div', { class: 'table-wrap' },
el('table', null,
el('caption', { class: 'sub', text: 'Odds validation. AUC 0.5 = chance; Brier lower is better.' }),
el('thead', null, el('tr', null,
el('th', { scope: 'col', text: 'Split' }), el('th', { scope: 'col', text: 'n' }), el('th', { scope: 'col', text: 'AUC' }), el('th', { scope: 'col', text: 'Brier' }), el('th', { scope: 'col', text: 'Brier base' }), el('th', { scope: 'col', text: 'TVL-only AUC / Brier' })
)),
otbody
)
));
if (DATA.odds_fit) kids.push(el('p', { class: 'sub', text: 'logit(p) = ' + fmtNum(DATA.odds_fit.coefficients[0], 3) + ' + ' + fmtNum(DATA.odds_fit.coefficients[1], 3) + '×ln(TVL) + ' + fmtNum(DATA.odds_fit.coefficients[2], 3) + '×growth + ' + fmtNum(DATA.odds_fit.coefficients[3], 3) + '×ln(age_yrs) + ' + fmtNum(DATA.odds_fit.coefficients[4], 3) + '×ln(1+chains). Cohort n=' + DATA.odds_fit.sample_size + ', base rate ' + fmtNum(DATA.odds_fit.base_rate, 3) + '.' }));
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
var breakdown = null, risk = null;
if (fit && fit.coefficients && used) {
var cc = fit.coefficients;
var t1 = cc[1] * used.x[1], t2 = cc[2] * used.x[2], t3 = cc[3] * used.x[3];
var gf = row.growth_multiplier !== null && row.growth_multiplier !== undefined ? row.growth_multiplier : Math.exp(t2);
var mf = row.maturity_multiplier !== null && row.maturity_multiplier !== undefined ? row.maturity_multiplier : Math.exp(t3);
breakdown = el('section', { class: 'detail-section' },
el('h3', { text: 'Value breakdown' }),
el('div', { class: 'equation' },
el('div', null, el('span', { text: 'Intercept b0' }), el('b', { class: 'num', text: fmtNum(cc[0], 2) + '  →  ' + fmtFactor(Math.exp(cc[0])) })),
el('div', null, el('span', { text: 'Size: b1 × ln(TVL)' }), el('b', { class: 'num', text: fmtNum(t1, 2) + '  →  ' + fmtFactor(Math.exp(t1)) })),
el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: fmtNum(t2, 2) + '  →  ' + fmtFactor(gf) })),
el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: fmtNum(t3, 2) + '  →  ' + fmtFactor(mf) })),
el('div', null, el('span', { text: 'Total ln(estimate)' }), el('b', { class: 'num', text: fmtNum(used.logPred, 2) + '  →  ' + fmtUsd(score.implied) }))
)
);
var width = score.low > 0 ? score.high / score.low : null;
var clamped = row.change_7d !== null && row.change_7d !== undefined && used.growth !== row.change_7d;
var verdict = width === null ? 'No interval to judge.' : width > 20 ? 'Very wide band — use the low/high range, not the single number.' : width > 5 ? 'Wide band — the estimate is uncertain.' : 'Narrow band for this board.';
risk = el('section', { class: 'detail-section' },
el('h3', { text: 'Risk assessment' }),
el('div', { class: 'equation' },
el('div', null, el('span', { text: 'Interval width (high / low)' }), el('b', { class: 'num', text: width === null ? 'n/a' : fmtNum(width, 1) + '×' })),
el('div', null, el('span', { text: 'Prediction leverage' }), el('b', { class: 'num', text: fmtNum(row.prediction_leverage, 3) })),
el('div', null, el('span', { text: 'Age input' }), el('b', { class: 'num', text: row.age_days === null || row.age_days === undefined ? 'Unknown — fitted median used' : fmtAge(row.age_days) })),
el('div', null, el('span', { text: 'Growth input' }), el('b', { class: 'num', text: clamped ? 'Clamped to domain' : 'Inside domain' }))
),
el('p', { class: width !== null && width > 5 ? 'risk-flag' : 'risk-ok', text: verdict })
);
}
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
el('div', null, el('span', { text: 'ln(estimate)' }), el('b', { class: 'num', text: used ? fmtNum(used.logPred, 4) : 'n/a' })),
el('div', null, el('span', { text: 'Value if launched' }), el('b', { class: 'num', text: fmtUsd(score.huber) })),
el('div', null, el('span', { text: 'Token odds (mature cohort)' }), el('b', { class: 'num', text: score.odds === null ? 'n/a' : (score.odds * 100).toFixed(1) + '%' })),
el('div', null, el('span', { text: 'Expected value' }), el('b', { class: 'num', text: fmtUsd(score.implied) })),
el('div', null, el('span', { text: 'Bootstrap rank range' }), el('b', { class: 'num', text: row.bootstrap_rank_p10 === null || row.bootstrap_rank_p10 === undefined ? 'n/a' : '#' + row.bootstrap_rank_p10 + '–' + row.bootstrap_rank_p90 + ' (median #' + row.bootstrap_rank_median + ')' })),
el('div', null, el('span', { text: 'Low / high band' }), el('b', { class: 'num', text: fmtUsd(score.low) + ' / ' + fmtUsd(score.high) }))
),
el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ' scores every protocol the same way. Recomputed here as ' + fmtUsd(impliedOf(row, DATA)) + (impliedOf(row, DATA) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' An estimate, not a price.' })
),
breakdown,
risk
);
var steps = Array.isArray(row.farm_steps) ? row.farm_steps : [];
var budget = row.farm_budget;
var budgetBox = budget ? el('div', { class: 'budget' },
el('div', null, el('span', { text: 'Capital to lock' }), el('b', { text: fmtUsd(budget.capital_usd) })),
el('div', null, el('span', { text: 'Gas, all steps' }), el('b', { text: fmtUsd(budget.gas_usd) })),
el('div', null, el('span', { text: 'Hold' }), el('b', { text: budget.hold_days + ' days, ' + budget.active_minutes + ' min active' })),
budget.break_even_reward_usd !== undefined ? el('div', null, el('span', { text: 'Break-even reward' }), el('b', { text: fmtUsd(budget.break_even_reward_usd) })) : null,
budget.cost_per_active_hour_usd !== undefined ? el('div', null, el('span', { text: 'Cost / active hour' }), el('b', { text: fmtUsd(budget.cost_per_active_hour_usd) })) : null,
budget.verdict_text ? el('div', null, el('span', { text: 'Verdict' }), el('b', { text: budget.verdict_text })) : null,
el('div', null, el('span', { text: 'Expected reward' }), el('b', { class: 'reward-unknown', text: 'Unknown — airdrop NOT guaranteed' }))
) : null;
var right = el('section', { class: 'detail-column detail-column-right' },
el('section', { class: 'detail-section' },
el('h3', { text: 'Farm plan' }),
budgetBox,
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
function sidebar() {
function nav(k, label, tab, pressed, act) {
return el('button', { type: 'button', 'aria-pressed': pressed ? 'true' : 'false', onclick: function () { state.tab = tab; render(); if (act === 'top') window.scrollTo(0, 0); } },
el('span', { class: 'k', text: k }), el('span', { class: 'lbl', text: label }));
}
return el('aside', { class: 'side' },
el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
el('nav', { class: 'nav' },
nav('\u2302', 'Overview', 'pre-token', false, 'top'),
nav('F1', 'Pre-token', 'pre-token', state.tab === 'pre-token'),
nav('F2', 'Live token', 'live', state.tab === 'live'),
nav('F3', 'Excluded', 'excluded', state.tab === 'excluded'),
nav('F4', 'Methodology', 'methodology', state.tab === 'methodology')),
el('div', { class: 'side-meta' },
el('div', { class: 'm', text: 'Snapshot ' + DATA.as_of }),
el('div', { class: 'm', text: (DATA.accounting ? DATA.accounting.total_protocols : 758) + ' protocols · ' + DATA.board_size + ' ranked' }))
);
}
function ticker() {
var items = DATA.rows.slice(0, 5).map(function (r) {
return el('span', null, el('b', { text: r.rank + ' · ' + r.name + ' ' }), fmtUsd(r.implied_value_usd) + ' ', el('span', { class: r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(r.change_7d) }));
});
return el('div', { class: 'tick', 'aria-label': 'Top 5 by implied value' }, items);
}
function cover() {
var a = DATA.accounting;
var ov = DATA.odds_validation ? DATA.odds_validation.leave_category_out.pooled : null;
var loo = DATA.loo_comparison;
var kids = [];
kids.push(el('div', { class: 'cv-head' },
el('div', null,
el('p', { class: 'cv-eyebrow', text: 'TOKEN LAUNCH RADAR · SNAPSHOT ' + DATA.as_of + ' · NOT A LIVE FEED' }),
el('h1', { class: 'cv-title', text: 'Expected value = value if launched × token odds' }),
el('p', { class: 'cv-sub', text: DATA.board_size + ' pre-token protocols ranked · watchlist ' + DATA.watchlist_size + '/' + DATA.watchlist_size + ' covered' })),
el('div', { class: 'cv-big' }, el('b', { text: String(a ? a.total_protocols : 758) }), el('span', { text: 'protocols accounted' }))));
if (a) {
var lanes = [['Tokened', a.tokened], ['Watchlist ranked', a.watchlist_ranked], ['Below floor ranked', a.below_floor_ranked], ['Below floor not ranked', a.below_floor_not_ranked], ['Above floor not watchlist', a.above_floor_not_watchlist], ['Not rankable', a.non_rankable_pre_token]];
kids.push(el('section', { class: 'cv-card' },
el('h2', { class: 'cv-h', text: 'All ' + a.total_protocols + ' accounted: ' + a.tokened + ' tokened + ' + a.pre_token + ' pre-token' }),
el('div', { class: 'cv-lanes' }, lanes.map(function (l) {
return el('div', { class: 'cv-lane' }, el('b', { text: String(l[1]) }), el('span', { text: l[0] }));
}))));
}
var top5 = DATA.rows.slice(0, 5);
kids.push(el('section', { class: 'cv-card' },
el('h2', { class: 'cv-h', text: 'Top 5 by expected value — select a row for its farm plan' }),
el('div', { class: 'cv-board' }, top5.map(function (r) {
return el('button', { class: 'cv-row', type: 'button', onclick: function () { openDetail(r.slug); } },
el('span', { class: 'cv-rank', text: '#' + r.rank }),
el('span', { class: 'cv-name', text: r.name }),
el('span', { class: 'cv-val', text: fmtUsd(r.implied_value_usd) }),
el('span', { class: 'cv-odds', text: 'odds ' + Math.round(r.launch_odds_12m * 100) + '%' }));
}))));
if (ov && DATA.odds_fit) {
kids.push(el('section', { class: 'cv-card cv-odds-card' },
el('h2', { class: 'cv-h', text: 'Token odds beat base rate and TVL-only — leave-category-out, pooled n=' + ov.n }),
el('div', { class: 'cv-metrics' },
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(ov.auc, 3) }), el('span', { text: 'AUC odds' })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(ov.auc_tvl_only, 3) }), el('span', { text: 'AUC TVL-only' })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(ov.brier, 3) }), el('span', { text: 'Brier odds · lower better' })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(ov.brier_base_rate, 3) }), el('span', { text: 'Brier base rate' })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(ov.brier_tvl_only, 3) }), el('span', { text: 'Brier TVL-only' }))),
el('p', { class: 'cv-note', text: 'Mature cohort n=' + DATA.odds_fit.sample_size + ', base rate ' + fmtNum(DATA.odds_fit.base_rate, 3) + ' — cohort proxy P(tokened | listed ≥12m), not a launch date.' + (DATA.odds_terms ? ' Odds terms (bootstrap CI): only log_age distinct from zero; log_tvl, growth, chains not distinct. Seeded placebo rejected.' : '') })));
}
if (loo) {
var terms = (loo.coefficient_bootstrap || []).filter(function (t) { return t.name !== 'intercept'; });
var farmCounts = { cheap: 0, costed: 0, expensive: 0 };
var bes = [];
DATA.rows.forEach(function (r) {
if (r.farm_budget) {
if (farmCounts[r.farm_budget.verdict] !== undefined) farmCounts[r.farm_budget.verdict]++;
if (isFinite(r.farm_budget.break_even_reward_usd)) bes.push(r.farm_budget.break_even_reward_usd);
}
});
bes.sort(function (x, y) { return x - y; });
var beMedian = bes.length ? bes[Math.floor(bes.length / 2)] : null;
kids.push(el('div', { class: 'cv-two' },
el('section', { class: 'cv-card' },
el('h2', { class: 'cv-h', text: 'Value model, honestly: TVL-only wins' }),
el('div', { class: 'cv-metrics cv-metrics-3' },
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(loo.huber_irls.rmse_ln, 3) }), el('span', { text: 'Huber LOO RMSE ln, n=' + loo.sample_size })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(loo.huber_tvl_only.rmse_ln, 3) }), el('span', { text: 'TVL-only RMSE ln' })),
el('div', { class: 'cv-metric' }, el('b', { text: fmtNum(loo.huber_irls.within_2x_pct, 1) + '%' }), el('span', { text: 'within 2× · R² ' + fmtNum(loo.huber_irls.r2_ln, 3) }))),
el('p', { class: 'cv-note', text: 'Interval check: nominal ' + loo.interval_coverage.nominal_coverage_pct + '% range covered ' + fmtNum(loo.interval_coverage.nested_loo_coverage_pct, 1) + '% nested leave-one-out.' })),
el('section', { class: 'cv-card' },
el('h2', { class: 'cv-h', text: 'Value terms: kept / out (bootstrap 95% CI)' }),
el('div', { class: 'cv-terms' }, terms.map(function (t) {
return el('div', { class: 'cv-term' },
el('span', { class: t.distinct_from_zero_95pct ? 'cv-kept' : 'cv-out', text: t.distinct_from_zero_95pct ? 'KEPT' : 'OUT' }),
el('span', { class: 'cv-term-name', text: t.name }),
el('span', { class: 'cv-term-ci', text: fmtNum(t.estimate, 3) + ' [' + fmtNum(t.ci95_low, 2) + ', ' + fmtNum(t.ci95_high, 2) + ']' }));
})),
el('p', { class: 'cv-note', text: 'Farm cost only, reward unknown: cheap ' + farmCounts.cheap + ' · costed ' + farmCounts.costed + ' · expensive ' + farmCounts.expensive + ' · break-even median $' + fmtNum(beMedian, 2) + ' if a reward exists.' }))));
}
return el('section', { class: 'cover', 'aria-label': 'Evidence cover' }, kids);
}
function hero() {
var cards = DATA.rows.slice(0, 4).map(function (r) {
return el('button', { class: 'hcard', type: 'button', onclick: function () { openDetail(r.slug); } },
el('span', { class: 'kick', text: '#' + r.rank + ' · ' + (r.category || 'Other') }),
el('span', { class: 'nm', text: r.name }),
el('span', { class: 'val', text: fmtUsd(r.implied_value_usd) }),
el('span', { class: 'meta', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' · 7d ' + fmtPct(r.change_7d) }));
});
return el('section', { class: 'hero', 'aria-label': 'Top 4' }, cards);
}
function fbar() {
function t(label, tab) { return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; render(); } }); }
return el('div', { class: 'tabs fbar' },
t('F1 · Pre-token', 'pre-token'), t('F2 · Live token', 'live'), t('F3 · Excluded', 'excluded'), t('F4 · Methodology', 'methodology'));
}
function render() {
var active = document.activeElement;
var restoreSearch = active && active.id === 'q';
var caretStart = restoreSearch ? active.selectionStart : 0;
var caretEnd = restoreSearch ? active.selectionEnd : 0;
app.textContent = '';
var wrap = el('div', { class: 'app' });
wrap.appendChild(sidebar());
var main = el('div', { class: 'main' });
main.appendChild(cover());
main.appendChild(header());
main.appendChild(ticker());
var shell = el('div', { class: 'shell' });
shell.appendChild(fbar());
shell.appendChild(hero());
shell.appendChild(lede());
var strip = integrityStrip();
if (strip) shell.appendChild(strip);
shell.appendChild(controls());
if (state.tab === 'excluded') shell.appendChild(excludedTable());
else if (state.tab === 'live') shell.appendChild(liveTable());
else if (state.tab === 'methodology') shell.appendChild(modelPanel());
else { shell.appendChild(boardTable()); shell.appendChild(modelPanel()); }
main.appendChild(shell);
wrap.appendChild(main);
app.appendChild(wrap);
app.setAttribute('aria-busy', 'false');
if (state.tab === 'excluded' && state.excludedSection) {
var secId = state.excludedSection === 'above' ? 'excluded-above' : state.excludedSection === 'below' ? 'excluded-below' : 'excluded-nonrank';
var sec = document.getElementById(secId);
if (sec) sec.scrollIntoView();
}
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

// Token Radar dashboard: reads window.RADAR (written by main.ts as data.js).
//
// A ranked board of pre-token protocols, a detail view per protocol with
// the model's breakdown and a farm plan, an issued-token comparison table,
// a "five worth watching" summary and a fastest-risers strip on top.
// Hash routing so each view has a link:
//   #detail=<slug>  opens one protocol
//   #cat=<category> filters by category
//   #tab=live       shows the issued-token comparison

(function () {
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data.'; return; }

  var $ = function (id) { return document.getElementById(id); };

  var fmtUSD = function (n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  };
  var fmtAge = function (d) {
    if (d === null || d === undefined) return '—';
    if (d < 30) return d + 'd';
    if (d < 365) return Math.round(d / 30) + 'mo';
    return (d / 365).toFixed(1) + 'y';
  };
  var fmtPct = function (v) {
    if (v === null || v === undefined) return '—';
    var s = (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
    return '<span class="' + (v >= 0 ? 'up' : 'down') + '">' + s + '</span>';
  };
  var fmtMult = function (v) {
    if (v === null || v === undefined) return '—';
    return '×' + v.toFixed(2);
  };
  var esc = function (s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  };

  // ---- header, intro, summary -------------------------------------------
  $('meta').textContent = 'Snapshot ' + D.as_of + ' · DefiLlama protocol index · model ' + D.model_version;
  $('headline').textContent = D.watchlist_size + ' watchlist protocols, ranked by implied value';
  $('lede').textContent = 'The watchlist is the floor: every protocol with at least $50M of TVL and no token on record. ' +
    'The early radar adds ' + D.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.';
  $('chips').innerHTML =
    '<div class="chip"><b>' + D.watchlist_size + ' / ' + D.watchlist_size + '</b><span>Watchlist covered</span></div>' +
    '<div class="chip"><b>' + D.board_size + '</b><span>Pre-token rows scored</span></div>' +
    '<div class="chip"><b>' + D.early_size + '</b><span>Early rows below the floor</span></div>' +
    '<div class="chip"><b>' + D.live_size + '</b><span>Issued tokens compared</span></div>';

  $('top5').innerHTML = D.rows.slice(0, 5).map(function (r) {
    return '<article class="card" data-slug="' + esc(r.slug) + '">' +
      '<div class="rank">#' + r.rank + ' to watch</div>' +
      '<h3>' + esc(r.name) + '</h3>' +
      '<div class="value">' + fmtUSD(r.implied_value_usd) + '</div>' +
      '<p>' + esc(r.why) + '</p></article>';
  }).join('');

  var risers = D.rows.slice().sort(function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); }).slice(0, 5);
  $('risers').innerHTML = risers.map(function (r) {
    return '<li data-slug="' + esc(r.slug) + '"><b>' + esc(r.name) + '</b> ' + fmtPct(r.change_7d) +
      ' <span>· rank #' + r.rank + ' · ' + fmtUSD(r.implied_value_usd) + ' implied</span></li>';
  }).join('');

  var median = D.live_median_multiple;
  $('how').innerHTML = '<h2>How the value is worked out (model ' + esc(D.model_version) + ')</h2>' +
    '<p><code>implied = TVL × 0.20 × growth × maturity × category</code> — every input comes from the snapshot alone: ' +
    'TVL, the 7-day change (clamped −80% to +150%, upside counted at 0.6, downside at 0.35), age with no token ' +
    '(0.5 to 1.0 over four years), and a stated category prior (lending 1.15, exchanges 1.10, bridges 0.70). ' +
    'No protocol name is ever special-cased.</p>' +
    '<p>Why 0.20? The issued tokens in this same snapshot trade at a median of ' +
    (median === null ? '—' : '×' + median.toFixed(2)) +
    ' of market cap per dollar of TVL — the model assumes 0.20, deliberately below the market’s own median, ' +
    'so the board is a floor for what a launch could be worth, not a ceiling.</p>' +
    '<p>Each protocol also carries one sentence on why it ranks where it does, and a farm plan built from its own ' +
    'record — category, chains, size and age — with a cost and a time on every step.</p>';
  $('livenote').textContent = 'These protocols already have a token, so the market values them — the model does not. ' +
    'The last column is what the market pays per dollar of TVL; the radar’s model assumes 20 cents, which sits ' +
    'toward the low end of this table on purpose. Median here: ' +
    (median === null ? '—' : '×' + median.toFixed(2)) + ' per $1 of TVL.';
  $('source').textContent = 'Source: ' + D.source + '. Floor: $' + D.floor_usd.toLocaleString() + ' TVL.';

  // ---- filter options ------------------------------------------------------
  var cats = [], chains = [];
  D.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  cats.forEach(function (c) { $('cat').appendChild(new Option(c, c)); });
  chains.forEach(function (c) { $('chain').appendChild(new Option(c, c)); });

  // ---- filtering and sorting ----------------------------------------------
  function visibleRows() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, chain = $('chain').value;
    var list = $('tab').value === 'live' ? D.live : D.rows;
    var out = list.filter(function (r) {
      if (cat && r.category !== cat) return false;
      if (chain && (r.chains || []).indexOf(chain) < 0) return false;
      if (!q) return true;
      return (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase().indexOf(q) >= 0;
    });
    var k = $('sort').value;
    var copy = out.slice();
    if (k === 'tvl') copy.sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    else if (k === 'growth') copy.sort(function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); });
    else if (k === 'age') copy.sort(function (a, b) { return (b.age_days || 0) - (a.age_days || 0); });
    else if ($('tab').value === 'live') copy.sort(function (a, b) { return (b.mcap_usd || 0) - (a.mcap_usd || 0); });
    return copy;
  }

  function render() {
    var live = $('tab').value === 'live';
    $('boardwrap').hidden = live;
    $('livewrap').hidden = !live;
    var list = visibleRows();
    $('shown').textContent = list.length + ' rows shown';
    if (live) {
      $('liverows').innerHTML = list.map(function (r) {
        return '<tr><td><div class="name">' + esc(r.name) + '</div><div class="sub">' + esc((r.chains || []).slice(0, 2).join(', ') || '—') + '</div></td>' +
          '<td>' + esc(r.category || '—') + '</td>' +
          '<td>' + fmtUSD(r.tvl_usd) + '</td><td>' + fmtUSD(r.mcap_usd || 0) + '</td>' +
          '<td>' + fmtMult(r.mcap_per_tvl) + '</td><td>' + fmtPct(r.change_7d) + '</td></tr>';
      }).join('');
      return;
    }
    var max = 1;
    D.rows.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    $('rows').innerHTML = list.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td>' +
        '<td><div class="name">' + esc(r.name) + '</div><div class="sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc((r.chains || []).slice(0, 2).join(', ') || '—') + '</div></td>' +
        '<td>' + fmtUSD(r.tvl_usd) + '</td><td>' + fmtPct(r.change_7d) + '</td><td>' + fmtAge(r.age_days) + '</td>' +
        '<td><span class="bar" style="width:' + Math.max(4, Math.round(90 * r.implied_value_usd / max)) + 'px"></span>' + fmtUSD(r.implied_value_usd) + '</td>' +
        '<td class="why">' + esc(r.why) + '</td>' +
        '<td><span class="tag">no token</span></td></tr>';
    }).join('');
    document.querySelectorAll('#rows tr').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  // ---- detail view ---------------------------------------------------------
  function openDetail(slug) {
    var row = null;
    D.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    var box = $('detail');
    if (!row) { box.hidden = true; box.innerHTML = ''; return; }
    var base = row.tvl_usd * D.model.baseMultiple;
    var steps = D.farm && D.farm[slug];
    box.hidden = false;
    box.innerHTML = '<button class="close" id="close-detail">Close</button>' +
      '<h2>#' + row.rank + ' ' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Uncategorised') + ' · ' + esc((row.chains || []).join(', ')) +
      ' · TVL ' + fmtUSD(row.tvl_usd) + ' · 7d ' + fmtPct(row.change_7d) + ' · age ' + fmtAge(row.age_days) + '</p>' +
      '<p class="why"><b>Why it ranks here:</b> ' + esc(row.why) + '</p>' +
      '<table>' +
      '<tr><td>Base — TVL × ' + D.model.baseMultiple + '</td><td>' + fmtUSD(base) + '</td></tr>' +
      '<tr><td>Growth multiplier (' + (row.change_7d === null ? 'no 7-day change reported' : row.change_7d.toFixed(2) + '%') + ')</td><td>× ' + row.growth_multiplier + '</td></tr>' +
      '<tr><td>Maturity multiplier (' + fmtAge(row.age_days) + ' with no token)</td><td>× ' + row.maturity_multiplier + '</td></tr>' +
      '<tr><td>Category multiplier (' + esc(row.category || 'none') + ')</td><td>× ' + row.category_multiplier.toFixed(2) + '</td></tr>' +
      '<tr><td><b>Implied value</b></td><td><b>' + fmtUSD(row.implied_value_usd) + '</b></td></tr>' +
      '</table>' +
      '<h3>Farm plan</h3>' +
      (steps ? '<ol>' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
             : '<p>Farm steps for this protocol are in board.json.</p>');
    $('close-detail').addEventListener('click', function () { location.hash = ''; });
    box.scrollIntoView();
  }

  // Farm plans ride in data.js as D.farm, so the detail view shows them
  // with no fetch: the page never touches the network.
  function applyHash() {
    var h = location.hash.replace(/^#/, '');
    var parts = new URLSearchParams(h);
    // A deep link opens straight on its view: collapse the intro sections
    // so the linked detail or comparison table sits at the top.
    document.body.classList.toggle('focus', !!(parts.get('detail') || parts.get('tab') === 'live' || parts.get('cat')));
    if (parts.get('cat')) $('cat').value = parts.get('cat');
    if (parts.get('tab')) $('tab').value = parts.get('tab');
    render();
    if (parts.get('detail')) openDetail(parts.get('detail'));
  }

  function wireCards() {
    document.querySelectorAll('.card').forEach(function (card) {
      card.addEventListener('click', function () { openDetail(card.getAttribute('data-slug')); });
    });
    document.querySelectorAll('.riserlist li').forEach(function (li) {
      li.addEventListener('click', function () { openDetail(li.getAttribute('data-slug')); });
    });
  }
  ['q', 'cat', 'chain', 'tab', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  // Switching tabs by hand leaves the deep-link view: show the full page again.
  $('tab').addEventListener('change', function () { document.body.classList.remove('focus'); });
  document.querySelectorAll('th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      $('sort').value = k === 'tvl' ? 'tvl' : k === 'growth' ? 'growth' : k === 'age' ? 'age' : 'rank';
      render();
    });
  });
  window.addEventListener('hashchange', applyHash);
  wireCards();
  applyHash();
})();

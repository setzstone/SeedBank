/* Scale Space Ferro's codes, as SeedBank reads them. One file for the browse page, the submit page and the ingest script.
   A Ferro code is a run of letter and whole-number pairs, one for each dial, then N (resolution) and Z (seed).
   The dial list below is copied from Ferro v1.0 (page round 95): key, label, scale in the code, least, most, decimals shown,
   counted by ratios (1) or not (0), and its kind (place: one of the 33 dials that give a find its place; look; view; hidden). */
(function (root) {
  var DIALS = [
  ['S','attraction',1000,-8,8,2,0,'place'],
  ['g','growth',1000,0,24,2,0,'place'],
  ['l','frustration',1000,0,1,3,0,'place'],
  ['q','definition',100,-6,6,2,0,'place'],
  ['n','bias',10000,-0.1,0.1,4,0,'place'],
  ['h','cohesion',100,0,5,2,0,'place'],
  ['a','diffusion',1000,0.005,4,2,1,'place'],
  ['f','focus',100,-1,2.5,2,0,'place'],
  ['b','synthetic',1000,-2,4,2,0,'place'],
  ['x','warping',1000,-6,6,2,0,'place'],
  ['r','free energy',10,0,200,1,0,'place'],
  ['t','symmetry',1000,0,1,2,0,'place'],
  ['e','matter',1000,0.002,0.98,3,0,'place'],
  ['k','clumping',1000,-1,1,2,0,'place'],
  ['I','capacity',1000,0,1.8,2,0,'place'],
  ['y','damping',10,1,64,1,1,'place'],
  ['s','skin',100,0,3,2,0,'look'],
  ['o','spectrum',100,0,1,2,0,'look'],
  ['d','relief',100,0,2,2,0,'look'],
  ['C','coherence',100,1,64,1,1,'place'],
  ['H','half-life',10,0.1,1000,0,1,'place'],
  ['E','fluctuation',10000,0.002,2,3,1,'place'],
  ['T','temperature',100,0,16,2,0,'place'],
  ['V','viscosity',100,-1,2,2,0,'place'],
  ['M','mass',100,-1,0.99,2,0,'place'],
  ['O','tempo',100,-1,1000,2,0,'place'],
  ['R','complexity',10,-24,24,1,0,'place'],
  ['J','random',100,0,1,2,0,'place'],
  ['K','spiral',100,0,1,2,0,'place'],
  ['L','uniform',100,0,1,2,0,'place'],
  ['W','winding',100,0,12,2,0,'place'],
  ['D','divergence',10000,0,1,4,0,'place'],
  ['Y','crystallize',1,0,5,0,0,'place'],
  ['A','rule',1,0,255,0,0,'look'],
  ['B','strobe',1,1,8,0,0,'place'],
  ['Q','persistence',100,0,1,2,0,'place'],
  ['P','friction',100,0,4,2,0,'place'],
  ['X','fluid',1,0,9,0,0,'look'],
  ['U','wavelength',1000,0,1,3,0,'look'],
  ['j','purity',100,0,1,2,0,'look'],
  ['i','albedo',100,0,1,2,0,'look'],
  ['F','reflectance',100,0,1,2,0,'look'],
  ['G','roughness',100,0,1,2,0,'look'],
  ['u','turn',1000,-3.1416,3.1416,2,0,'view'],
  ['p','tilt',1000,-1.45,1.45,2,0,'view'],
  ['z','zoom',1000,0.2,10,2,1,'view'],
  ['v','view',1,0,2,0,0,'hidden'],
  ['w','walls',1,0,3,0,0,'hidden']
  ];
  var SHOWN = 'OrHIJKLDWASCETVMgxtYlqnhbafRyBQPkesodXUjiFGupz';   // the order Ferro's own panels list the dials in
  var FLUIDS = ['ferrofluid', 'mercury', 'gold', 'oil', 'pearl', 'honey', 'glass', 'lava', 'plasma', 'water'];
  var SYMS = ['none', 'mirror', '4-fold', '6-fold', 'turns', 'cubic'];
  var CELLS = [32, 48, 64, 80, 96], CELLW = ['low', 'medium', 'high', 'very high', 'max'];
  var BY = {}; DIALS.forEach(function (d) { BY[d[0]] = d; });
  var MAXLEN = 400;   // Ferro keeps at most this much of a code

  function hash(s) {   // the string hash behind the bank's SS-XXXXXX ids
    var n = 0; for (var i = 0; i < s.length; i++) n = ((n << 5) - n) + s.charCodeAt(i) | 0;
    return 'SS-' + Math.abs(n).toString(36).toUpperCase().slice(0, 8);
  }

  /* Reads a Ferro code out of pasted text. A code is taken only when it is whole: every dial once, in range, with its
     resolution and seed. Ferro itself fills a missing dial from wherever the reader happens to be, so a code with gaps
     would not grow the same form for everyone. */
  function read(text) {
    var m = String(text || '').match(/(?:[A-Za-z]-?\d+){20,}/);
    if (!m) return { ok: false, error: 'no Ferro code found' };
    var run = m[0];
    if (run.length > MAXLEN) return { ok: false, error: 'the code is longer than a Ferro code can be' };
    var re = /([A-Za-z])(-?\d+)/g, p, got = {}, n = null, z = null;
    while ((p = re.exec(run))) {
      var k = p[1], v = +p[2];
      if (k === 'N') { if (n !== null) return { ok: false, error: 'the code names its resolution twice' }; n = v; }
      else if (k === 'Z') { if (z !== null) return { ok: false, error: 'the code names its seed twice' }; z = v; }
      else if (!BY[k]) return { ok: false, error: 'the code has a dial Ferro does not have (' + k + ')' };
      else if (k in got) return { ok: false, error: 'the code names a dial twice (' + BY[k][1] + ')' };
      else got[k] = v;
    }
    var missing = DIALS.filter(function (d) { return !(d[0] in got); });
    if (missing.length || n === null || z === null)
      return { ok: false, error: 'the code is not whole: copy it again from a find in the current Ferro' };
    if (CELLS.indexOf(n) < 0) return { ok: false, error: 'the code has a resolution Ferro does not have' };
    if (!(z >= 1 && z < 2147483647)) return { ok: false, error: 'the code has a seed Ferro does not have' };
    var dials = {}, canon = '', place = '';
    for (var i = 0; i < DIALS.length; i++) {
      var d = DIALS[i], val = got[d[0]] / d[2], slack = 1 / d[2];
      if (val < d[3] - slack || val > d[4] + slack) return { ok: false, error: 'the code sets ' + d[1] + ' outside its range' };
      dials[d[0]] = val; canon += d[0] + got[d[0]]; if (d[7] === 'place') place += d[0] + got[d[0]];
    }
    canon += 'N' + n + 'Z' + z;
    return { ok: true, code: canon, dials: dials, cells: n, seed: z, id: hash(place + 'N' + n + 'Z' + z) };
  }

  /* A dial's value in words, the way Ferro's readout says it. */
  function fmt(k, v) {
    var d = BY[k];
    if (k === 'H' && v >= 999.5) return '\u221e';
    if (k === 'Y') return SYMS[v | 0] || SYMS[0];
    if (k === 'X') return FLUIDS[v | 0] || FLUIDS[0];
    if (k === 'A') return v < .5 ? 'none' : String(v | 0);
    if (k === 'R') return v === 0 ? 'none' : Math.abs(v).toFixed(1) + (v > 0 ? ' out' : ' in');
    if (k === 'O' && v >= 10) return v.toFixed(0);
    return v.toFixed(d[5] + (d[6] && v < 20 * Math.pow(10, -d[5]) ? 1 : 0));
  }
  var cellsWord = function (n) { var i = CELLS.indexOf(n); return i < 0 ? String(n) : CELLW[i]; };

  /* What a grain's page shows: a few facts up top, then every dial under its Ferro name. */
  function facts(g) {
    return [['fluid', fmt('X', g.dials.X)], ['rule', fmt('A', g.dials.A)], ['resolution', cellsWord(g.cells)], ['seed', String(g.seed)]];
  }
  function all(g) {
    return SHOWN.split('').map(function (k) { return [BY[k][1], fmt(k, g.dials[k])]; });
  }

  root.FerroCode = { read: read, fmt: fmt, facts: facts, all: all, DIALS: DIALS, FLUIDS: FLUIDS, NAME_MAX: 40, BY_MAX: 32 };
})(typeof globalThis !== 'undefined' ? globalThis : this);

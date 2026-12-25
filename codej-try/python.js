/* Python (celui du programme) -> Algorithme. Aucun accès à la page. */
(function (root) {
  'use strict';
  const T = typeof module !== 'undefined' && module.exports ? require('./traducteur.js') : root.Traducteur;
  class ErreurPy extends Error { constructor(m, l) { super(m); this.ligne = l; } }
  const KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
  const HORS = { break: '« break » est hors programme : utilise la condition de la boucle.', continue: '« continue » est hors programme : utilise un « if ».', class: '« class » est hors programme.', lambda: '« lambda » est hors programme.', global: '« global » est hors programme : passe la valeur en paramètre.', with: '« with » n\'est pas pris en charge.', None: '« None » n\'existe pas en algorithme.', is: 'Utilise « == » à la place de « is ».', del: '« del » est hors programme.', raise: '« raise » est hors programme.', assert: '« assert » est hors programme.' };

  // ---------- Analyse lexicale ----------
  function lexer(src) {
    const tk = [], pile = [0], L = src.normalize('NFC').split('\n');
    let par = 0;
    const re = /[ \t]+|#.*|([\p{L}_][\p{L}\p{N}_]*)|(\d+(?:\.\d+)?|\.\d+)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\*\*=|\/\/=|\*\*|\/\/|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|->|[-+*\/%=<>()[\]{},:.;|])/uy;
    L.forEach((t, k) => {
      const ligne = k + 1;
      if (!par) {
        if (!t.replace(/#.*/, '').trim()) return;
        const ind = /^[ \t]*/.exec(t)[0].replace(/\t/g, '    ').length;
        if (ind > pile[pile.length - 1]) { pile.push(ind); tk.push({ t: 'indent', ligne }); }
        while (ind < pile[pile.length - 1]) { pile.pop(); tk.push({ t: 'dedent', ligne }); }
        if (ind !== pile[pile.length - 1]) throw new ErreurPy("Indentation incorrecte : aligne cette ligne avec le bloc.", ligne);
      }
      let i = 0;
      while (i < t.length) {
        re.lastIndex = i; const m = re.exec(t);
        if (!m) throw new ErreurPy(/["']/.test(t[i]) ? 'Texte non fermé : il manque un guillemet à la fin.' : `Caractère inattendu : « ${t[i]} ».`, ligne);
        i = re.lastIndex;
        if (m[1]) {
          if (/["']/.test(t[i] || '') && /^[fFrRbBuU]{1,2}$/.test(m[1])) throw new ErreurPy(`Les textes ${m[1]}"…" sont hors programme : sépare les éléments par des virgules.`, ligne);
          if (HORS[m[1]]) throw new ErreurPy(HORS[m[1]], ligne);
          tk.push({ t: KW.has(m[1]) ? m[1] : 'id', v: m[1], ligne });
        } else if (m[2]) tk.push({ t: 'num', v: m[2].replace(/^\./, '0.'), ligne });
        else if (m[3]) tk.push({ t: 'str', v: m[3].slice(1, -1).replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t' }[c] || c)), ligne });
        else if (m[4]) { if ('([{'.includes(m[4])) par++; if (')]}'.includes(m[4])) par = Math.max(0, par - 1); tk.push({ t: m[4], v: m[4], ligne }); }
      }
      if (!par) tk.push({ t: 'nl', v: '', ligne });
    });
    if (par) throw new ErreurPy('Une parenthèse ou un crochet n\'est pas fermé.', tk[tk.length - 1].ligne);
    const fin = L.length;
    while (pile.length > 1) { pile.pop(); tk.push({ t: 'dedent', ligne: fin }); }
    tk.push({ t: 'eof', v: '', ligne: fin });
    return tk;
  }

  // ---------- Analyse syntaxique ----------
  function parser(src) {
    const tk = lexer(src), alias = new Set();
    let p = 0, dansDef = false;
    const cur = () => tk[p], est = t => tk[p].t === t, prendre = t => est(t) ? tk[p++] : null;
    const err = (m, l) => { throw new ErreurPy(m, l || cur().ligne); };
    const lib = () => ['nl', 'eof', 'indent', 'dedent'].includes(cur().t) ? 'la fin de la ligne' : `« ${cur().v} »`;
    const exiger = (t, m) => prendre(t) || err(m || `« ${t} » est attendu avant ${lib()}.`);
    function nom() {
      const t = exiger('id', `Un nom est attendu avant ${lib()}.`);
      return verifier(t.v, t.ligne);
    }
    const verifier = (v, l) => T.estMotCle(v) ? err(`« ${v} » est un mot de l'algorithme : choisis un autre nom.`, l) : v;
    const bin = (suiv, ops) => () => { let g = suiv(); while (ops.includes(cur().t)) { const o = tk[p++]; g = { t: 'bin', op: o.t, g, d: suiv(), l: o.ligne }; } return g; };
    function liste(f) { const r = []; while (!est(f)) { r.push(expr()); if (!prendre(',')) break; } exiger(f, `Il manque « ${f} » avant ${lib()}.`); return r; }
    function atome() {
      const t = cur(), l = t.ligne;
      if (prendre('num')) return { t: 'num', v: t.v, l };
      if (prendre('str')) { let v = t.v; while (est('str')) v += tk[p++].v; return { t: 'str', v, l }; }
      if (prendre('True')) return { t: 'bool', v: true, l };
      if (prendre('False')) return { t: 'bool', v: false, l };
      if (prendre('(')) { const e = expr(); if (est(',')) err('Les couples (a, b) sont hors programme.'); exiger(')', `Il manque « ) » avant ${lib()}.`); return e; }
      if (prendre('[')) {
        if (est(']')) { p++; return { t: 'liste', x: [], l }; }
        const e = expr();
        if (prendre('for')) { // [dict(...) for i in range(20)]
          exiger('id'); exiger('in'); const r = expr(); exiger(']', `Il manque « ] » avant ${lib()}.`);
          if (r.t !== 'appel' || r.f !== 'range' || r.args.length !== 1) err('Écris la déclaration ainsi : T = array([dict(nom=str(), moyenne=float()) for i in range(20)]).', l);
          return { t: 'compr', e, n: r.args[0], l };
        }
        if (est(',')) { p++; return { t: 'liste', x: [e, ...liste(']')], l }; }
        exiger(']', `Il manque « ] » avant ${lib()}.`); return { t: 'liste', x: [e], l };
      }
      if (est('{') && (tk[p + 1].t === '}' || tk[p + 2].t === ':')) err('Déclare un enregistrement ainsi : e = dict(nom=str(), moyenne=float()).');
      if (prendre('{')) return { t: 'liste', x: liste('}'), l };
      if (prendre('id')) return { t: 'var', v: t.v, l };
      err(`Une valeur est attendue avant ${lib()}.`);
    }
    function postfixe() {
      let e = atome();
      for (;;) {
        const l = cur().ligne;
        if (prendre('(')) {
          const args = [], kw = {};
          while (!est(')')) {
            if (est('id') && tk[p + 1].t === '=') { const k = tk[p].v; p += 2; kw[k] = expr(); } else args.push(expr());
            if (!prendre(',')) break;
          }
          exiger(')', `Il manque « ) » avant ${lib()}.`);
          if (e.t === 'var') e = { t: 'appel', f: e.v, args, kw, l };
          else if (e.t === 'attr') e = e.o.t === 'var' && alias.has(e.o.v) ? { t: 'appel', f: e.nom, args, kw, l } : { t: 'meth', o: e.o, nom: e.nom, args, l };
          else err('Cet appel n\'est pas pris en charge.', l);
        } else if (prendre('[')) {
          let d = null; if (!est(':')) d = expr();
          if (prendre(':')) { let f = null; if (!est(']')) { if (est(':')) err('Les tranches avec un pas sont hors programme.'); f = expr(); } exiger(']'); e = { t: 'tranche', o: e, d, f, l }; }
          else { const j = prendre(',') ? expr() : null; exiger(']', `Il manque « ] » avant ${lib()}.`); e = j ? { t: 'idx', o: { t: 'idx', o: e, i: d, l }, i: j, l } : { t: 'idx', o: e, i: d, l }; }
        } else if (prendre('.')) { e = { t: 'attr', o: e, nom: exiger('id').v, l }; } else break;
      }
      if (est('**')) err('La puissance « ** » est hors programme : écris x * x.');
      return e;
    }
    const unaire = () => { const l = cur().ligne; if (prendre('-')) return { t: 'neg', e: unaire(), l }; prendre('+'); return postfixe(); };
    const add = bin(bin(unaire, ['*', '/', '//', '%']), ['+', '-']);
    function comp() {
      const x = [add()], ops = [], l = cur().ligne;
      for (;;) {
        if (est('not') && tk[p + 1].t === 'in') { p += 2; return { t: 'non', e: { t: 'in', e: x[0], d: add(), l }, l }; }
        if (est('in')) { p++; return { t: 'in', e: x[0], d: add(), l }; }
        if (!['==', '!=', '<', '>', '<=', '>='].includes(cur().t)) break;
        ops.push(tk[p++].t); x.push(add());
      }
      return ops.length ? { t: 'cmp', x, ops, l } : x[0];
    }
    const non = () => { const l = cur().ligne; return prendre('not') ? { t: 'non', e: non(), l } : comp(); };
    const expr = bin(bin(non, ['and']), ['or']);

    function bloc() {
      const l = cur().ligne;
      exiger(':', `Il manque « : » avant ${lib()}.`);
      if (!est('nl')) return ligneSimple();
      p++;
      if (!prendre('indent')) err('Le bloc doit être décalé vers la droite (indentation).', cur().t === 'eof' ? l : cur().ligne);
      const r = []; while (!est('dedent') && !est('eof')) r.push(...instr());
      prendre('dedent'); return r;
    }
    function ligneSimple() {
      const r = [];
      do { if (est('nl')) break; r.push(...simple()); } while (prendre(';'));
      if (!est('nl')) err(`Élément inattendu : ${lib()}.`);
      p++; return r;
    }
    function simple() {
      const l = cur().ligne;
      if (prendre('pass')) return [];
      if (prendre('import')) { do { let n = exiger('id').v; if (prendre('as')) n = exiger('id').v; alias.add(n); } while (prendre(',')); return []; }
      if (prendre('from')) { exiger('id'); exiger('import'); while (!est('nl')) p++; return []; }
      if (prendre('return')) { if (!dansDef) err('« return » doit être dans une fonction.', l); if (est('nl')) err('« return » doit donner un résultat.', l); const x = [expr()]; while (prendre(',')) x.push(expr()); return [{ t: 'return', e: x[0], x, l }]; }
      const c = expr();
      if (est(',')) { // n, m = saisir()
        const g = [c]; while (prendre(',')) g.push(expr());
        const v = prendre('=') && expr();
        if (!v || v.t !== 'appel' || est(',')) err('Affecte un seul objet par ligne (les affectations multiples sont hors programme).', l);
        return [{ t: 'multi', c: g.map(cible), v, l }];
      }
      if (est('=')) {
        const cibles = [c]; let v;
        while (prendre('=')) { v = expr(); if (est('=')) cibles.push(v); }
        if (est(',')) err('Affecte un seul objet par ligne (les affectations multiples sont hors programme).');
        return cibles.reverse().map(x => ({ t: 'aff', c: cible(x), v, l }));
      }
      const op = { '+=': '+', '-=': '-', '*=': '*', '/=': '/', '//=': '//', '%=': '%' }[cur().t];
      if (op) { p++; return [{ t: 'aff', c: cible(c), v: { t: 'bin', op, g: c, d: expr(), l }, l }]; }
      if (est(',')) err('Affecte un seul objet par ligne (les affectations multiples sont hors programme).');
      if (est(':')) err('Élément inattendu : « : ».');
      if (c.t === 'appel') return [{ t: 'appel', e: c, l }];
      if (c.t === 'meth' && ['close', 'write'].includes(c.nom)) return [{ t: 'fich', e: c, l }];
      if (c.t === 'meth') err(`« .${c.nom}() » n'est pas pris en charge comme instruction.`, l);
      if (c.t === 'str') return [];
      err('Cette ligne ne fait rien : il manque peut-être « = » ou « print ».', l);
    }
    function cible(c) {
      let b = c; while (b.t === 'idx') b = b.o;
      if (b.t !== 'var') err('On ne peut pas affecter une valeur à cette expression.', c.l);
      verifier(b.v, c.l); return c;
    }
    function instr() {
      const l = cur().ligne;
      if (est('indent')) err('Cette ligne est trop décalée vers la droite.');
      if (prendre('if')) {
        const cas = [{ c: expr(), b: bloc(), l }]; let sinon = null;
        for (;;) {
          const k = cur().ligne;
          if (prendre('elif')) cas.push({ c: expr(), b: bloc(), l: k });
          else if (prendre('else')) { sinon = { b: bloc(), l: k }; break; } else break;
        }
        return [{ t: 'if', cas, sinon, l }];
      }
      if (prendre('try')) {
        const b = bloc(), k = cur().ligne;
        if (!prendre('except')) err('Il manque « except » après « try ».');
        if (!est(':')) exiger('id');
        return [{ t: 'try', b, x: bloc(), l, lx: k }];
      }
      if (prendre('while')) return [{ t: 'while', c: expr(), b: bloc(), l }];
      if (prendre('for')) {
        const v = nom(); exiger('in'); const e = expr();
        if (e.t !== 'appel' || e.f !== 'range' || !e.args.length || e.args.length > 3) err('Utilise « for i in range(...) » : on parcourt avec un indice.', l);
        return [{ t: 'for', v, a: e.args, b: bloc(), l }];
      }
      if (prendre('def')) {
        if (dansDef) err('Une fonction ne peut pas être définie dans une autre.', l);
        const n = nom(), params = []; exiger('(');
        while (!est(')')) { const q = { n: nom() }; if (prendre(':')) q.ty = exiger('id').v; if (est('=')) err('Les valeurs par défaut sont hors programme.'); params.push(q); if (!prendre(',')) break; }
        exiger(')'); let ty = null; if (prendre('->')) ty = exiger('id').v;
        dansDef = true; const b = bloc(); dansDef = false;
        return [{ t: 'def', n, params, ty, b, l }];
      }
      if (est('id') && cur().v === 'match' && !['=', '(', '[', '.', '+=', '-=', '*='].includes(tk[p + 1].t) || est('id') && cur().v === 'match' && tk[p + 1].t === '(' && finLigne() === ':') {
        p++; const e = expr(); exiger(':'); exiger('nl'); exiger('indent', 'Les « case » doivent être décalés vers la droite.');
        const cas = [];
        while (!prendre('dedent')) {
          const k = cur().ligne;
          if (!(est('id') && cur().v === 'case')) err('Dans « match », chaque choix commence par « case ».');
          p++;
          if (est('id')) { const cap = tk[p++].v, g = prendre('if') ? expr() : null; cas.push({ cap, g, b: bloc(), l: k }); }
          else { const x = [unaire()]; while (prendre('|')) x.push(unaire()); if (est('if')) err('Écris « case _ if condition ».'); cas.push({ x, b: bloc(), l: k }); }
        }
        return [{ t: 'match', e, cas, l }];
      }
      if (est('elif') || est('else')) err(`« ${cur().t} » sans « if » avant, ou mal aligné.`);
      return ligneSimple();
    }
    const finLigne = () => { let k = p; while (tk[k].t !== 'nl' && tk[k].t !== 'eof') k++; return tk[k - 1].t; };
    const r = []; while (!est('eof')) r.push(...instr());
    return finsDeFichier(r, err);
  }

  /* Fin de fichier : ramène les formes Python à un nœud { t: 'ff', c: conditions, f, b }
     1) ch = f.readline() ; while ch != "": … ch = f.readline()
     2) fini = False ; while not fini: try: x = load(f) … except: fini = True
     3) fini = False ; while not fini: ch = f.readline() ; if ch == "": fini = True ; else: … */
  function finsDeFichier(l, err) {
    const txt = v => JSON.stringify(v, (k, y) => (k === 'l' ? undefined : y));
    const vaut = (s, n, b) => s && s.t === 'aff' && s.c.t === 'var' && s.c.v === n && s.v.t === 'bool' && s.v.v === b;
    const ligneDe = s => s && s.t === 'aff' && s.v.t === 'meth' && s.v.nom === 'readline' && s.v.o.t === 'var' ? s.v.o.v : null;
    const chargeDe = s => s && s.t === 'aff' && s.v.t === 'appel' && s.v.f === 'load' && s.v.args.length === 1 && s.v.args[0].t === 'var' ? s.v.args[0].v : null;
    const et = e => (e.t === 'bin' && e.op === 'and' ? [...et(e.g), ...et(e.d)] : [e]);
    const vide = (e, op) => e.t === 'cmp' && e.ops.join() === op && e.x[1].t === 'str' && !e.x[1].v ? e.x[0] : null;
    const r = [];
    for (const s of l) {
      if (s.t === 'try') err("« try » s'utilise seulement pour détecter la fin d'un fichier, dans « while not fin_fichier ».", s.l);
      if (s.t !== 'while') { for (const o of [s, s.sinon, ...(s.cas || [])]) if (o && o.b) o.b = finsDeFichier(o.b, err); r.push(s); continue; }
      const c = et(s.c), av = r[r.length - 1], f1 = ligneDe(av), der = s.b[s.b.length - 1];
      if (c.length === 1 && f1 && vide(c[0], '!=') && txt(vide(c[0], '!=')) === txt(av.c) && der && txt(der) === txt(av)) {
        r.pop(); r.push({ t: 'ff', c: [null], f: f1, b: finsDeFichier([{ ...av, l2: der.l }, ...s.b.slice(0, -1)], err), l: s.l }); continue;
      }
      let fait = false;
      for (let i = 0; i < c.length && !fait; i++) {
        const n = c[i].t === 'non' && c[i].e.t === 'var' ? c[i].e.v : c[i].t === 'cmp' && c[i].ops.join() === '==' && c[i].x[0].t === 'var' && c[i].x[1].t === 'bool' && !c[i].x[1].v ? c[i].x[0].v : null;
        if (!n) continue;
        const [a, b] = s.b; let corps = null, f = null;
        if (s.b.length === 1 && a.t === 'try' && a.x.length === 1 && vaut(a.x[0], n, true)) { corps = a.b; f = chargeDe(a.b[0]); if (!f) err('Dans « try », commence par x = load(f).', a.l); }
        else if (s.b.length === 2 && ligneDe(a) && b.t === 'if' && b.cas.length === 1 && b.sinon && vide(b.cas[0].c, '==') && txt(vide(b.cas[0].c, '==')) === txt(a.c) && b.cas[0].b.length === 1 && vaut(b.cas[0].b[0], n, true)) { corps = [a, ...b.sinon.b]; f = ligneDe(a); }
        if (!corps) continue;
        let k = r.length - 1; while (k >= 0 && !(r[k].t === 'aff' && r[k].c.t === 'var' && r[k].c.v === n)) k--;
        if (k < 0 || !vaut(r[k], n, false)) err(`Il manque « ${n} = False » avant la boucle.`, s.l);
        r.splice(k, 1); c[i] = null; fait = true;
        r.push({ t: 'ff', c, f, b: finsDeFichier(corps, err), l: s.l });
      }
      if (!fait) { s.b = finsDeFichier(s.b, err); r.push(s); }
    }
    return r;
  }

  // ---------- Écriture de l'algorithme ----------
  const NOMPY = { entier: 'int', reel: 'float', chaine: 'str', booleen: 'bool' };
  /* o = { algo : algorithme actuel, choix, tdnt, tdo } ; rend aussi choix et tdnt mis à jour
     liens[i] = lignes de l'algorithme qui correspondent à la ligne Python i */
  function ecrire(prog, o) {
    const err = (m, l) => { throw new ErreurPy(m, l); };
    const choix = { ...o.choix }, constantes = new Map(), tdnt = [...(o.tdnt || [])], entetes = lireEntetes(o.algo || '');
    // Procédure avec @ : def saisir(): … return n   appelée par   n = saisir()
    const refs = new Map();
    const saisies = [], pris = new Set(), defs = new Map(prog.filter(s => s.t === 'def').map(s => [s.n, s]));
    let ctx;
    const CONV = { int: 'entier', float: 'reel', str: 'chaine', bool: 'booleen' };
    const champsDe = nom => { const t = T.lireTdnt(tdnt).etat.find(q => q.nom === nom); return t && t.champs; };
    const anciens = mod => new Map(((o.tdo || []).find(m => m.module === mod) || { objets: [] }).objets.filter(x => !x.module).map(x => [x.nom, x]));

    const plat = b => b.flatMap(s => [s, ...[s.b, s.sinon && s.sinon.b, ...(s.cas || []).map(c => c.b)].filter(Boolean).flatMap(plat)]);
    // Constantes : une seule affectation d'une valeur simple, hors de tout bloc
    const donne = (s, n) => s.t === 'aff' && s.c.t === 'var' && s.c.v === n || s.t === 'for' && s.v === n || s.t === 'multi' && s.c.some(c => c.t === 'var' && c.v === n);
    const simple = v => (v.t === 'num' ? v.v : v.t === 'neg' && v.e.t === 'num' ? '-' + v.e.v : v.t === 'str' && !/["\n]/.test(v.v) ? `"${v.v}"` : v.t === 'bool' ? (v.v ? 'Vrai' : 'Faux') : null);
    const lit = (b, n) => JSON.stringify(b).includes(`"t":"var","v":${JSON.stringify(n)}`);
    const horsDef = prog.filter(s => s.t !== 'def');
    const globales = new Set(horsDef.filter(s => s.t === 'aff' && s.c.t === 'var' && simple(s.v) !== null).map(s => s.c.v) // lue dans un module sans être un paramètre
      .filter(n => [...defs.values()].some(d => !d.params.some(q => q.n === n) && !plat(d.b).some(s => donne(s, n)) && lit(d.b, n))));
    const cstDe = mod => Object.keys(choix).filter(k => choix[k].cst !== undefined && k.startsWith(mod + '|')).map(k => k.slice(mod.length + 1));
    const communes = new Set([...cstDe(''), ...globales]);
    for (const [mod, b] of [['', horsDef], ...[...defs.values()].map(d => [d.n, d.b])]) {
      for (const n of new Set([...cstDe(mod), ...communes])) {
        const l = plat(b).filter(s => donne(s, n)), s = l[0], v = l.length === 1 && b.includes(s) && s.t === 'aff' ? simple(s.v) : null;
        if (!mod || !communes.has(n) || choix[mod + '|' + n]) delete choix[mod + '|' + n];
        if (v === null || mod && defs.get(mod).params.some(q => q.n === n)) continue;
        verifierNom(n, s.l);
        const cle = !mod || !communes.has(n) || choix['|' + n] && choix['|' + n].cst !== v ? mod + '|' + n : '|' + n; // une constante commune écrite dans son module
        choix[cle] = { cst: v }; constantes.set(cle, T.lireConstante(v).k);
        const z = mod ? defs.get(mod).b : prog; z.splice(z.indexOf(s), 1);
      }
    }
    function verifierNom(n, l) { if (T.estMotCle(n)) err(`« ${n} » est un mot de l'algorithme : choisis un autre nom.`, l); }
    const appels = (v, f) => JSON.stringify(v, (k, y) => y).split(`"t":"appel","f":"${f}"`).length - 1;
    for (const d of defs.values()) {
      const tous = plat(d.b), r = tous.filter(s => s.t === 'return'), fin = d.b[d.b.length - 1], h = entetes.modules[d.n];
      const noms = fin && fin.t === 'return' && r.length === 1 && fin.x.every(q => q.t === 'var') ? fin.x.map(q => q.v) : null;
      if (r.some(s => s.x.length > 1) && !noms) err('« return » avec plusieurs résultats doit être la dernière ligne et ne contenir que des objets.', r[0].l);
      if (!noms) continue;
      const saisi = {}; for (const s of tous) if (s.t === 'aff' && s.c.t === 'var') { const e = entree(s.v); if (e) saisi[s.c.v] = e.k; }
      const directs = plat(prog).filter(s => s.t === 'multi' && s.v.f === d.n || s.t === 'aff' && s.v.t === 'appel' && s.v.f === d.n && s.c.t !== 'tranche').length;
      const proc = noms.length > 1 || h && !h.retour && noms.every(n => h.params[n] && h.params[n].adr) || !h && saisi[noms[0]] && !d.params.some(q => q.n === noms[0]);
      if (!proc || (noms.length === 1 && appels(prog, d.n) !== directs)) continue;
      let ordre = [...d.params.map(q => q.n), ...noms.filter(n => !d.params.some(q => q.n === n))];
      if (!h || Object.keys(h.params).sort().join() !== [...ordre].sort().join()) ordre = [...noms.filter(n => !d.params.some(q => q.n === n)), ...d.params.map(q => q.n)]; else ordre = Object.keys(h.params);
      refs.set(d.n, { noms, saisi, ordre }); d.b = d.b.slice(0, -1);
    }

    // --- types utiles à la traduction
    const txt = e => { const k = typ(e); return k === 'chaine' || k === 'caractere'; };
    function typ(e) {
      switch (e.t) {
        case 'num': return e.v.includes('.') ? 'reel' : 'entier';
        case 'str': case 'tranche': return 'chaine';
        case 'bool': case 'cmp': case 'in': case 'non': return 'booleen';
        case 'neg': return typ(e.e);
        case 'var': { const v = ctx.vars.get(e.v); return v && (v.k || 'tableau'); }
        case 'idx': if (e.i.t === 'str') { const k = typ(e.o), c = T.estRec(k) && champsDe(k.slice(4)), q = c && c.get(e.i.v); return q === 'caractere' ? 'chaine' : q; } else { let b = e.o; if (b.t === 'idx') b = b.o; const v = b.t === 'var' && ctx.vars.get(b.v); return v ? v.de || (v.k === 'chaine' ? 'chaine' : undefined) : undefined; }
        case 'bin': {
          if (e.op === 'and' || e.op === 'or') return 'booleen';
          if (e.op === '/') return 'reel'; if (e.op === '//' || e.op === '%') return 'entier';
          const a = typ(e.g), b = typ(e.d);
          return a === 'chaine' || b === 'chaine' ? 'chaine' : a === 'reel' || b === 'reel' ? 'reel' : a || b;
        }
        case 'appel': return { int: 'entier', len: 'entier', round: 'entier', randint: 'entier', ord: 'entier', float: 'reel', sqrt: 'reel', str: 'chaine', chr: 'chaine', input: 'chaine' }[e.f] || (e.f === 'abs' && e.args[0] ? typ(e.args[0]) : undefined);
        case 'meth': return e.nom === 'copy' ? typ(e.o) : { readline: 'chaine', read: 'chaine', upper: 'chaine', find: 'entier' }[e.nom] || (/^is/.test(e.nom) ? 'booleen' : undefined);
      }
    }

    // --- expressions : [texte, priorité]
    const x = (e, min) => { const [s, q] = ex(e); return q < (min || 0) ? `(${s})` : s; };
    const OP = { and: ['ET', 2], or: ['OU', 1], '+': ['+', 5], '-': ['-', 5], '*': ['*', 6], '/': ['/', 6], '//': ['DIV', 6], '%': ['MOD', 6] };
    const CMP = { '==': '=', '!=': '≠', '<': '<', '>': '>', '<=': '≤', '>=': '≥' };
    function chaine(v, l) {
      v = v.replace(/\n/g, '\\n').replace(/\t/g, '\\t');
      if (!v.includes('"')) return `"${v}"`;
      if (!v.includes("'")) return `'${v}'`;
      err('Un texte ne peut pas contenir à la fois des guillemets et des apostrophes.', l);
    }
    const args = (e, n, nomf) => { if (e.args.length !== n || Object.keys(e.kw || {}).length) err(`« ${nomf} » attend ${n} paramètre(s).`, e.l); return e.args.map(a => x(a)); };
    function ex(e) {
      switch (e.t) {
        case 'num': return [e.v, 9];
        case 'str': return [chaine(e.v, e.l), 9];
        case 'bool': return [e.v ? 'Vrai' : 'Faux', 9];
        case 'var': if (T.estMotCle(e.v)) err(`« ${e.v} » est un mot de l'algorithme : choisis un autre nom.`, e.l); return [e.v, 9];
        case 'neg': return ['-' + x(e.e, 7), 7];
        case 'non': return ['NON ' + (e.e.t === 'var' ? x(e.e) : `(${x(e.e)})`), 3];
        case 'idx': {
          if (e.i.t === 'str') { // e["nom"] -> e.nom
            if (!/^[\p{L}_][\p{L}\d_]*$/u.test(e.i.v)) err(`« ${e.i.v} » n'est pas un nom de champ.`, e.l);
            if (e.o.t !== 'var' && e.o.t !== 'idx' || e.o.t === 'idx' && e.o.i.t === 'str') err("Cette écriture n'est pas prise en charge.", e.l);
            return [`${x(e.o)}.${e.i.v}`, 9];
          }
          if (e.o.t === 'idx' && e.o.i.t === 'str') err("Mets d'abord ce champ dans un objet, puis prends son caractère.", e.l);
          if (e.o.t === 'idx') { if (e.o.o.t !== 'var') err('Cette écriture n\'est pas prise en charge.', e.l); return [`${x(e.o.o)}[${x(e.o.i)}, ${x(e.i)}]`, 9]; }
          if (e.i.t === 'neg' && e.o.t === 'var') return [`${x(e.o)}[Long(${x(e.o)}) - ${x(e.i.e, 6)}]`, 9];
          if (e.o.t !== 'var') err('Mets d\'abord ce texte dans un objet, puis prends son caractère.', e.l);
          return [`${x(e.o)}[${x(e.i)}]`, 9];
        }
        case 'tranche': { const c = x(e.o); return [`Sous_chaine(${c}, ${e.d ? x(e.d) : '0'}, ${e.f ? x(e.f) : `Long(${c})`})`, 9]; }
        case 'cmp': {
          const { x: v, ops } = e;
          if (ops.length === 1) return [`${x(v[0], 5)} ${CMP[ops[0]]} ${x(v[1], 5)}`, 4];
          if (ops.length === 2 && ops.every(q => q === '<=')) return [`${x(v[1], 5)} ∈ [${x(v[0], 5)}..${x(v[2], 5)}]`, 4];
          return [ops.map((q, i) => `(${x(v[i], 5)} ${CMP[q]} ${x(v[i + 1], 5)})`).join(' ET '), 2];
        }
        case 'in': {
          let d = e.d;
          if (d.t === 'appel' && d.f === 'range' && [1, 2].includes(d.args.length)) { const [a, b] = d.args.length === 1 ? [{ t: 'num', v: '0' }, d.args[0]] : d.args; return [`${x(e.e, 5)} ∈ [${x(a, 5)}..${borne(b, -1)}]`, 4]; }
          if (d.t === 'str' && d.v) d = { t: 'liste', x: [...d.v].map(c => ({ t: 'str', v: c })) };
          if (d.t === 'liste' && d.x.length) return [`${x(e.e, 5)} ∈ {${d.x.map(q => x(q, 5)).join(', ')}}`, 4];
          return [`Pos(${x(e.e)}, ${x(e.d)}) ≠ -1`, 4];
        }
        case 'bin': {
          const [s, q] = OP[e.op];
          if (q < 3) return [[e.g, e.d].map(y => { const [u, r] = ex(y); return r === 4 || r < q || y.t === 'non' && 0 ? `(${u})` : u; }).join(` ${s} `), q];
          // ch[:d] + ch[f:] -> Effacer(ch, d, f)
          if (e.op === '+' && e.g.t === 'tranche' && e.d.t === 'tranche' && e.g.f && !e.d.f && e.d.d && (!e.g.d || e.g.d.v === '0') && x(e.g.o) === x(e.d.o)) return [`Effacer(${x(e.g.o)}, ${x(e.g.f)}, ${x(e.d.d)})`, 9];
          return [`${x(e.g, q)} ${s} ${x(e.d, q + 1)}`, q];
        }
        case 'liste': err('Les listes [a, b, c] sont hors programme : crée le tableau avec array([int()] * n), puis remplis-le.', e.l); break;
        case 'compr': err('Cette écriture sert seulement à déclarer un tableau d\'enregistrements.', e.l); break;
        case 'attr': err(`« .${e.nom} » n'est pas pris en charge.`, e.l); break;
        case 'meth': {
          const c = x(e.o), a = e.args.map(q => x(q));
          if (e.nom === 'copy' && !a.length) return ex(e.o);
          if (['readline', 'read'].includes(e.nom)) err(`Mets le résultat dans un objet : ch = ${c}.${e.nom}().`, e.l);
          if (['readlines', 'writelines', 'seek', 'tell'].includes(e.nom)) err(`« .${e.nom}() » est hors programme : lis ou écris ligne par ligne.`, e.l);
          if (e.nom === 'find' && a.length === 1) return [`Pos(${a[0]}, ${c})`, 9];
          if (e.nom === 'upper' && !a.length) return [`Majus(${c})`, 9];
          if (['isdecimal', 'isdigit', 'isnumeric'].includes(e.nom) && !a.length) return [`Estnum(${c})`, 9];
          return err(`« .${e.nom}() » n'a pas d'équivalent dans les conventions.`, e.l);
        }
        case 'appel': return fonction(e);
      }
    }
    function fonction(e) {
      if (defs.has(e.f)) { args(e, defs.get(e.f).params.length, e.f); return [`${e.f}(${e.args.map(a => x(a)).join(', ')})`, 9]; }
      const un = { abs: 'Abs', sqrt: 'RacineCarré', ord: 'Ord', chr: 'Chr', str: 'Convch' };
      if (un[e.f]) return [`${un[e.f]}(${args(e, 1, e.f)[0]})`, 9];
      switch (e.f) {
        case 'len': if (typ(e.args[0] || {}) === 'tableau') err('« len » sur un tableau : utilise plutôt sa taille n.', e.l); return [`Long(${args(e, 1, 'len')[0]})`, 9];
        case 'randint': return [`Aléa(${args(e, 2, 'randint').join(', ')})`, 9];
        case 'round': if (e.args.length === 2) err('« round » avec un nombre de décimales n\'existe pas en algorithme : Arrondi(x) donne un entier.', e.l); return [`Arrondi(${args(e, 1, 'round')[0]})`, 9];
        case 'int': if (!e.args.length) return ['0', 9]; lu(e); return [`${txt(e.args[0]) ? 'Valeur' : 'Ent'}(${args(e, 1, 'int')[0]})`, 9];
        case 'float': if (!e.args.length) return ['0.0', 9]; lu(e); { const a = args(e, 1, 'float')[0]; return txt(e.args[0]) ? [`Valeur(${a})`, 9] : ex(e.args[0]); }
        case 'input': err('« input » doit être seul, par exemple n = int(input("n = ")).', e.l); break;
        case 'print': err('« print » doit être seul sur sa ligne.', e.l); break;
        case 'open': err('Écris : f = open("nom_du_fichier", "mode").', e.l); break;
        case 'load': err('Mets le résultat dans un objet : x = load(f).', e.l); break;
        case 'dict': err('Déclare un enregistrement ainsi : e = dict(nom=str(), moyenne=float()).', e.l); break;
        case 'range': err('« range » s\'utilise seulement avec « for ».', e.l); break;
        case 'array': err('Écris la déclaration ainsi : T = array([int()] * 20).', e.l); break;
      }
      err(`La fonction « ${e.f} » n'existe pas ou n'est pas au programme.`, e.l);
    }
    const lu = e => { if (e.args[0].t === 'appel' && e.args[0].f === 'input') err('« input » doit être seul, par exemple n = int(input("n = ")).', e.l); };

    // --- tableaux : T = array([int()] * 20), M = array([[int()] * 5] * 4)
    function tableau(v) {
      if (v.t === 'appel' && v.f === 'array') { if (!v.args.length) return null; v = v.args[0]; }
      const dims = []; let e = v;
      for (;;) {
        if (e.t === 'bin' && e.op === '*' && e.g.t === 'liste' && e.g.x.length === 1) { dims.push(e.d); e = e.g.x[0]; }
        else if (e.t === 'compr') { dims.push(e.n); e = e.e; } else break;
      }
      if (!dims.length) return null;
      if (dims.length > 2) err('Un tableau a une ou deux dimensions.', v.l);
      if (dims.some(d => d.t !== 'num' || d.v.includes('.'))) err('La taille du tableau doit être un nombre, par exemple 20.', v.l);
      const de = e.t === 'appel' && e.f === 'dict' ? 'rec:' + enregistrement(e, null) : e.t === 'appel' && !e.args.length ? { int: 'entier', float: 'reel', str: 'chaine', bool: 'booleen' }[e.f] :
        e.t === 'var' ? { int: 'entier', float: 'reel', str: 'chaine', bool: 'booleen' }[e.v] : { num: typ(e), str: 'chaine', bool: 'booleen' }[e.t];
      if (!de) err('Le type des éléments doit être int(), float(), str() ou bool().', v.l);
      return { de, n: +dims[0].v, m: dims[1] ? +dims[1].v : null };
    }
    // dict(nom=str(), moyenne=float()) : rend le nom du type du TDNT, créé au besoin
    function enregistrement(e, voulu) {
      const champs = Object.entries(e.kw || {}).map(([c, v]) => {
        const k = v.t === 'var' ? CONV[v.v] : v.t === 'appel' && !v.args.length ? CONV[v.f] : null;
        if (!k) err(`Donne le type du champ « ${c} » : str(), int(), float() ou bool(). Remplis-le ensuite avec e["${c}"] = …`, e.l);
        return [c, k];
      });
      if (!champs.length || e.args.length) err('Indique les champs : e = dict(nom=str(), moyenne=float()).', e.l);
      const { etat } = T.lireTdnt(tdnt), noms = l => l.map(q => q[0]).join();
      const meme = q => q.champs && q.champs.size === champs.length && champs.every(([c, k]) => { const t = q.champs.get(c); return t === k || t === 'caractere' && k === 'chaine'; });
      let i = etat.findIndex(q => q.nom === voulu && meme(q)); if (i < 0) i = etat.findIndex(meme);
      if (i < 0) {
        i = etat.findIndex(q => q.champs && !pris.has(q.nom) && (q.nom === voulu || noms([...q.champs]) === noms(champs)));
        if (i < 0) i = etat.findIndex(q => q.champs && !pris.has(q.nom) && [...q.champs.keys()].some(c => champs.some(z => z[0] === c)));
        const t = T.proposerType({ genre: 'enregistrement', champs }, tdnt);
        if (i >= 0) tdnt[i] = t.replace(/^[^\s=]+/, etat[i].nom); else { tdnt.push(t); i = tdnt.length - 1; }
      }
      const n = T.lireTdnt(tdnt).etat[i]; if (n.erreur) err(n.erreur, e.l);
      pris.add(n.nom); return n.nom;
    }
    function declarer(nom, t) {
      const cle = ctx.module + '|' + nom, { etat } = T.lireTdnt(tdnt), avant = ctx.anciens.get(nom);
      const meme = q => q.nom && q.n === t.n && (q.m || null) === t.m && (q.de === t.de || q.de === 'caractere' && t.de === 'chaine');
      const texte = n => `${n} = Tableau de ${t.n}${t.m ? ' * ' + t.m : ''} ${t.de === 'chaine' ? 'Chaîne' : T.estRec(t.de) ? t.de.slice(4) : T.TYPES[t.de]}`;
      const voulu = (choix[cle] && choix[cle].type) || (avant && avant.type);
      let i = etat.findIndex(q => q.nom === voulu && meme(q));
      if (i < 0) i = etat.findIndex(meme);
      if (i < 0) {
        i = etat.findIndex(q => q.nom === voulu && q.dim && !pris.has(q.nom));
        if (i >= 0) tdnt[i] = texte(etat[i].nom);
        else { const base = t.m ? 'Mat' : 'Tab'; let n = base, k = 1; while (etat.some(q => q.nom && T.sansAccent(q.nom) === T.sansAccent(n))) n = base + ++k; tdnt.push(texte(n)); i = tdnt.length - 1; }
      }
      const type = T.lireTdnt(tdnt).etat[i].nom;
      pris.add(type); choix[cle] = { type }; ctx.vars.set(nom, { k: 'tableau', de: t.de });
    }

    // --- instructions : chaque instruction = [{ s: texte, l: [lignes Python] }]
    const L = (s, ...l) => ({ s, l });
    const dec = b => b.map(q => L('    ' + q.s, ...q.l));
    function suite(b) {
      const r = [];
      b.forEach((s, i) => {
        // Répéter : le traitement écrit une fois, puis while not (…) avec le même traitement
        if (s.t === 'while' && s.c.t === 'non') {
          const c = suite(s.b), but = c.map(q => q.s).join('\n'); let k = r.length, bloc = [];
          while (c.length && k > 0 && bloc.length < c.length) bloc = [...r[--k], ...bloc];
          if (c.length && bloc.map(q => q.s).join('\n') === but) {
            r.splice(k);
            r.push([L('Répéter', bloc[0].l[0]), ...dec(c.map((q, j) => L(q.s, ...bloc[j].l, ...q.l))), L(`Jusqu'à ${x(s.c.e)}`, s.l)]);
            return;
          }
        }
        r.push(instr(s, b[i + 1]));
      });
      return r.flat();
    }
    function entree(v) { const f = v.t === 'appel' && ['int', 'float'].includes(v.f) && v.args.length === 1 ? v.args[0] : v; return f.t === 'appel' && f.f === 'input' ? { k: f === v ? 'chaine' : v.f === 'int' ? 'entier' : 'reel', msg: f.args[0] } : null; }
    // "T[ " + str(i) + " ] : " -> "T[", i, "] : "
    function message(e) {
      const parts = []; (function plat(q) { if (q.t === 'bin' && q.op === '+' && txt(q)) { plat(q.g); plat(q.d); } else parts.push(q); })(e);
      const groupes = []; let colle = true;
      parts.forEach((q, i) => {
        let v = q.t === 'str' ? q.v : null; const suivant = parts[i + 1];
        const blanc = v !== null && !v.trim();
        let neuf = i === 0 || !colle;
        if (!neuf && v !== null && v.startsWith(' ') && !(blanc && !suivant && v.length < 1)) { if (v === ' ' && suivant) { colle = false; return; } if (!(blanc && !suivant)) v = v.slice(1); neuf = true; }
        colle = true;
        if (v !== null && suivant && v.endsWith(' ') && v.trim()) { v = v.slice(0, -1); colle = false; }
        if (neuf) groupes.push([]);
        groupes[groupes.length - 1].push(v === null ? q : { t: 'str', v, l: q.l });
      });
      return groupes.map(g => g.length === 1 ? (g[0].t === 'appel' && g[0].f === 'str' && g[0].args.length === 1 ? x(g[0].args[0]) : x(g[0])) : g.map(q => x(q, 5)).join(' + ')).join(', ');
    }
    function instr(s, suivante) {
      const l = s.l;
      if (s.t === 'multi' || s.t === 'aff' && s.v.t === 'appel' && refs.has(s.v.f)) return procedure(s, s.t === 'multi' ? s.c : [s.c]);
      switch (s.t) {
        case 'ff': {
          const c = s.c.map(q => (q ? (([u, k]) => (k < 3 || k === 4 ? `(${u})` : u))(ex(q)) : `NON Fin_fichier(${s.f})`)).join(' ET ');
          return [L(`Tant que ${c} Faire`, l), ...dec(suite(s.b)), L('Fin Tant que', l)];
        }
        case 'fich': {
          const f = x(s.e.o), a = s.e.args;
          if (s.e.nom === 'close') return [L(`Fermer(${f})`, l)];
          if (a.length !== 1) err('« write » reçoit un seul texte : colle les morceaux avec « + ».', l);
          const e = a[0], nl = e.t === 'bin' && e.op === '+' && e.d.t === 'str' && e.d.v === '\n';
          return [L(`${nl ? 'Ecrire_nl' : 'Ecrire'}(${f}, ${x(nl ? e.g : e)})`, l)];
        }
        case 'aff': {
          const vf = s.v;
          if (vf.t === 'appel' && vf.f === 'dict') {
            if (s.c.t !== 'var') err('Déclare l\'enregistrement dans un objet : e = dict(nom=str(), moyenne=float()).', l);
            const cle = ctx.module + '|' + s.c.v, a = ctx.anciens.get(s.c.v), n = enregistrement(vf, choix[cle] && choix[cle].type || a && a.type);
            choix[cle] = { type: n }; ctx.vars.set(s.c.v, { k: 'rec:' + n }); return [];
          }
          if (vf.t === 'appel' && vf.f === 'open') {
            const [p, q] = vf.args, mode = q ? q.v : 'r';
            if (!p || vf.args.length > 2 || Object.keys(vf.kw).length || q && q.t !== 'str' || !/^[rwa]b?$/.test(mode)) err('Écris : f = open("nom_du_fichier", "mode"), avec le mode "r", "w", "a", "rb", "wb" ou "ab".', l);
            if (s.c.t !== 'var') err('Le fichier va dans un objet simple, par exemple f.', l);
            ctx.vars.set(s.c.v, { k: 'fichier' }); return [L(`Ouvrir(${p.t === 'str' ? `"${p.v}"` : x(p)}, ${x(s.c)}, "${mode}")`, l)];
          }
          const lit = vf.t === 'meth' && ['readline', 'read'].includes(vf.nom) && !vf.args.length ? [vf.nom === 'read' ? 'Lire' : 'Lire_ligne', vf.o] : vf.t === 'appel' && vf.f === 'load' && vf.args.length === 1 ? ['Lire', vf.args[0]] : null;
          if (lit) {
            let b = s.c; while (b.t === 'idx') b = b.o;
            if (s.c.t !== 'var') ctx.modifies.add(b.v); else if (vf.t === 'meth') ctx.vars.set(b.v, { k: 'chaine' });
            return [L(`${lit[0]}(${x(lit[1])}, ${x(s.c)})`, l, ...(s.l2 ? [s.l2] : []))];
          }
          const c = s.c, simple = c.t === 'var', e = entree(s.v), t = simple ? tableau(s.v) : null;
          if (t) { declarer(c.v, t); return []; }
          let base = c; while (base.t === 'idx') base = base.o;
          if (e) {
            if (simple) { ctx.vars.set(c.v, { k: e.k }); saisies.push([ctx.module, c.v, e.k]); } else ctx.modifies.add(base.v);
            return [...(e.msg ? [L(`Ecrire(${message(e.msg)})`, l)] : []), L(`Lire(${x(c)})`, l)];
          }
          const r = L(`${x(c)} ← ${x(s.v)}`, l);
          if (simple) { const k = typ(s.v); if (k) ctx.vars.set(c.v, { k }); } else ctx.modifies.add(base.v);
          return [r];
        }
        case 'appel': {
          const e = s.e;
          if (e.f !== 'print') {
            if (e.f === 'dump') { if (e.args.length !== 2) err('Écris : dump(x, f).', l); return [L(`Ecrire(${x(e.args[1])}, ${x(e.args[0])})`, l)]; }
            if (e.f === 'input') err('Le résultat de « input » doit être mis dans un objet : x = input().', l);
            if (!defs.has(e.f)) { x(e); err(`Le résultat de « ${e.f} » n'est pas utilisé.`, l); }
            return [L(x(e), l)];
          }
          for (const k in e.kw) if (k !== 'end') err(`« ${k}= » n'est pas pris en charge dans print.`, l);
          const fin = e.kw.end, a = e.args.map(q => x(q));
          if (fin && fin.t !== 'str') err('Après « end= », écris le séparateur entre guillemets, par exemple end="-".', l);
          if (fin && fin.v !== '\n') return [L(`Ecrire(${[...a, (a.length && /^ *$/.test(fin.v) ? '' : 'end=') + chaine(fin.v, l)].join(', ')})`, l)];
          if (!a.length) return [L('Ecrire_nl()', l)];
          const d = e.args[e.args.length - 1], piege = a.length > 1 && d.t === 'str' && /^( *|\n)$/.test(d.v);
          const en = suivante && suivante.t === 'aff' && entree(suivante.v);
          return [L(`${en && !en.msg || piege ? 'Ecrire_nl' : 'Ecrire'}(${a.join(', ')})`, l)];
        }
        case 'return': return [L(`Retourner ${x(s.e)}`, l)];
        case 'if': return [...s.cas.flatMap((c, i) => [L(`${i ? 'Sinon Si' : 'Si'} ${x(c.c)} Alors`, c.l), ...dec(suite(c.b))]), ...(s.sinon ? [L('Sinon', s.sinon.l), ...dec(suite(s.sinon.b))] : []), L('FinSi', l)];
        case 'while':
          if (s.c.t === 'bool') err('Écris une vraie condition après « while ».', l);
          return [L(`Tant que ${x(s.c)} Faire`, l), ...dec(suite(s.b)), L('Fin Tant que', l)];
        case 'for': {
          const [d, f] = s.a.length === 1 ? [{ t: 'num', v: '0' }, s.a[0]] : s.a;
          let pas = 1;
          if (s.a[2]) { const q = s.a[2], n = q.t === 'neg' ? q.e : q; if (n.t !== 'num' || n.v.includes('.') || !+n.v) err('Le pas doit être un entier non nul.', l); pas = q.t === 'neg' ? -n.v : +n.v; }
          ctx.vars.set(s.v, { k: 'entier' });
          return [L(`Pour ${s.v} de ${x(d)} à ${borne(f, pas > 0 ? -1 : 1)}${pas === 1 ? '' : ` [Pas = ${pas}]`} Faire`, l), ...dec(suite(s.b)), L('Fin Pour', l)];
        }
        case 'match': {
          const sujet = x(s.e), r = [L(`Selon ${sujet}`, l)];
          s.cas.forEach((c, i) => {
            if (c.cap && !c.g) { if (c.cap !== '_') err('Écris « case _: » pour le cas « sinon ».', c.l); if (i < s.cas.length - 1) err('« case _: » doit être le dernier choix.', c.l); r.push(L('    Sinon', c.l), ...dec(dec(suite(c.b)))); return; }
            const items = c.x ? c.x.map(q => x(q)) : garde(c.g, c.cap === '_' ? sujet : c.cap, c.l);
            r.push(L(`    ${items.join(', ')} :`, c.l), ...dec(dec(suite(c.b))));
          });
          return [...r, L('Fin Selon', l)];
        }
        case 'def': err('Une fonction doit être définie au premier niveau.', l);
      }
    }
    function procedure(s, cibles) {
      const r = refs.get(s.v.f), d = defs.get(s.v.f), avant = [];
      if (!r || r.noms.length !== cibles.length) err(`« ${s.v.f} » ne rend pas ${cibles.length} résultats.`, s.l);
      args(s.v, d.params.length, s.v.f);
      const vals = r.ordre.map(n => {
        const i = d.params.findIndex(q => q.n === n), k = r.noms.indexOf(n), a = i >= 0 ? x(s.v.args[i]) : null;
        if (k < 0) return a;
        const c = x(cibles[k]);
        if (cibles[k].t === 'var' && r.saisi[n]) ctx.vars.set(cibles[k].v, { k: r.saisi[n] });
        if (a !== null && a !== c) avant.push(L(`${c} ← ${a}`, s.l));
        return c;
      });
      for (const c of cibles) if (c.t === 'idx') { let b = c; while (b.t === 'idx') b = b.o; ctx.modifies.add(b.v); }
      return [...avant, L(`${s.v.f}(${vals.join(', ')})`, s.l)];
    }
    function garde(g, sujet, l) {
      if (g.t === 'bin' && g.op === 'or') return [...garde(g.g, sujet, l), ...garde(g.d, sujet, l)];
      const const1 = q => q.t === 'num' || q.t === 'str' || q.t === 'neg' && q.e.t === 'num';
      const nomS = q => (q.t === 'var' ? q.v : x(q)) === sujet;
      if (g.t === 'cmp' && g.ops.join() === '<=,<=' && nomS(g.x[1]) && const1(g.x[0]) && const1(g.x[2])) return [`${x(g.x[0])}..${x(g.x[2])}`];
      if (g.t === 'cmp' && g.ops.join() === '==' && nomS(g.x[0]) && const1(g.x[1])) return [x(g.x[1])];
      if (g.t === 'in' && nomS(g.e) && g.d.t === 'liste') return g.d.x.map(q => x(q));
      err('Cette condition ne se traduit pas en Selon : écris par exemple « case _ if 3 <= x <= 5 », ou utilise if / elif.', l);
    }
    function borne(e, s) {
      if (e.t === 'num') return String(+e.v + s);
      if (e.t === 'neg' && e.e.t === 'num') return String(-e.e.v + s);
      if (e.t === 'bin' && '+-'.includes(e.op) && e.d.t === 'num' && !e.d.v.includes('.')) { const n = (e.op === '+' ? 1 : -1) * e.d.v + s; return n ? `${x(e.g, 5)}${n > 0 ? '+' : '-'}${Math.abs(n)}` : x(e.g); }
      return `${x(e, 5)}${s > 0 ? '+' : '-'}1`;
    }
    function module(nom, params) {
      const h = entetes.modules[nom], an = anciens(nom), vars = new Map();
      for (const q of params) {
        const t = q.ty && { int: 'entier', float: 'reel', str: 'chaine', bool: 'booleen' }[q.ty], a = an.get(q.n);
        vars.set(q.n, t ? { k: t } : a && a.k ? { k: a.k === 'enregistrement' ? 'rec:' + a.type : a.k === 'fichier_texte' ? 'fichier' : a.k === 'caractere' ? 'chaine' : a.k, de: a.de === 'caractere' ? 'chaine' : a.de } : {});
      }
      for (const [c, k] of constantes) { const i = c.indexOf('|'), n = c.slice(i + 1); if ((!i || c.slice(0, i) === nom) && !vars.has(n)) vars.set(n, { k: k === 'caractere' ? 'chaine' : k }); }
      ctx = { module: nom, vars, anciens: an, modifies: new Set(), h };
    }

    // --- assemblage
    module('', []);
    const corps = suite(prog.filter(s => s.t !== 'def'));
    const mods = [...defs.values()].map(d => { module(d.n, d.params); return { d, c: suite(d.b), h: ctx.h, mod: ctx.modifies }; });
    const retourne = b => b.some(s => s.t === 'return' || [s.b, s.sinon && s.sinon.b, ...(s.cas || []).map(c => c.b)].some(q => q && retourne(q)));
    const assembler = types => {
      const r = [L(`Algorithme ${entetes.nom}`), L('Début'), ...dec(corps), L('Fin')];
      for (const { d, c, h, mod } of mods) {
        const fn = retourne(d.b), t = types && types[d.n];
        const rf = refs.get(d.n), liste = rf ? rf.ordre.map(n => ({ n, ...d.params.find(q => q.n === n), ty: (d.params.find(q => q.n === n) || {}).ty || { entier: 'int', reel: 'float' }[rf.saisi[n]] })) : d.params;
        const ps = liste.map((q, i) => {
          const ty = types && choisir(q.ty, h && h.params[q.n] && h.params[q.n].type, t && t.params[i]);
          const at = mod.has(q.n) || rf && rf.noms.includes(q.n) || h && h.params[q.n] && h.params[q.n].adr;
          return (at ? '@' : '') + q.n + (ty ? ` : ${ty}` : '');
        });
        const ret = fn && types ? ` : ${choisir(d.ty, h && h.retour, t && t.retour)}` : '';
        r.push(L(''), L(`${fn ? 'Fonction' : 'Procédure'} ${d.n}(${ps.join(', ')})${ret}`, d.l), L('Début'), ...dec(c), L('Fin'));
      }
      return r;
    };
    const famille = t => { const k = T.typeSimple(T.sansAccent(t)); return k === 'reel' ? 'entier' : k === 'caractere' ? 'chaine' : k || t; };
    function choisir(annote, ancien, deduit) {
      const a = annote && { int: 'Entier', float: 'Réel', str: 'Chaîne', bool: 'Booléen' }[annote];
      if (a) return a;
      if (deduit === T.TYPES.chaine) deduit = 'Chaîne';
      if (ancien && !(deduit && famille(ancien) !== famille(deduit))) return ancien;
      return deduit || 'Entier';
    }
    let types = null;
    if (mods.length) try { types = T.deduire(assembler(null).map(q => q.s).join('\n'), choix, tdnt); } catch (e) { if (!(e instanceof T.ErreurAlgo)) throw e; }
    const lignes = assembler(types || {}), algo = lignes.map(q => q.s).join('\n') + '\n';
    // types de fichiers à ajouter au TDNT : dump(e, f) -> Fiche = Fichier de Eleve
    for (let k = 0; k < 5; k++) {
      const q = T.traduire(algo, choix, tdnt).problemes.find(z => z.tdnt && z.tdnt.genre === 'fichier'); if (!q) break;
      tdnt.push(T.proposerType(q.tdnt, tdnt));
    }

    // types des objets saisis : int(input()) -> Entier, float(input()) -> Réel, input() -> Chaîne
    const res = T.traduire(algo, choix, tdnt);
    if (res.tdo) for (const [mod, nom, k] of saisies) {
      const obj = (res.tdo.find(q => q.module === mod) || { objets: [] }).objets.find(q => q.nom === nom);
      if (obj && !obj.param && obj.k !== k && !(k === 'chaine' && obj.k === 'caractere')) choix[mod + '|' + nom] = { k };
    }
    const liens = [];
    lignes.forEach((q, i) => q.l.forEach(n => { if (n) (liens[n - 1] = liens[n - 1] || []).push(i + 1); }));
    return { ok: true, algo, choix, tdnt, liens };
  }
  function lireEntetes(src) {
    const r = { nom: 'Programme', modules: {} }, n = src.normalize('NFC').split('\n');
    for (const l of n) {
      let m = /^\s*algorithme\s+(\S.*?)\s*$/i.exec(l); if (m) { r.nom = m[1]; continue; }
      m = /^\s*(?:fonction|proc[ée]dure)\s+([\p{L}\p{N}_]+)\s*\((.*)\)\s*(?::\s*(.*?))?\s*$/iu.exec(l);
      if (m) {
        const params = {};
        for (const q of m[2].split(',')) { const k = /^\s*(@?)\s*([\p{L}\p{N}_]+)\s*(?::\s*(.*?))?\s*$/u.exec(q); if (k) params[k[2]] = { adr: !!k[1], type: k[3] }; }
        let suivant; for (const q of Object.values(params).reverse()) { if (q.type) suivant = q.type; else q.type = suivant; } // « a, b : Entier »
        r.modules[m[1]] = { params, retour: m[3] };
      }
    }
    return r;
  }
  function convertir(py, o) {
    try { return ecrire(parser(py), o || {}); } catch (e) {
      if (!(e instanceof ErreurPy)) throw e;
      return { ok: false, erreurs: [{ message: e.message, ligne: e.ligne || 1 }] };
    }
  }
  const api = { convertir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PythonVersAlgo = api;
})(typeof self !== 'undefined' ? self : this);

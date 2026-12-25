/* Traducteur Algorithme (conventions tunisiennes) -> Python.
   Aucun accès à la page : utilisable dans le navigateur et dans Node. */
(function (root) {
  'use strict';

  // ---------- Réglages des conventions (à adapter ici) ----------
  const REGLAGES = {
    ecrireSansRetour: false, // false : Ecrire va à la ligne comme Ecrire_nl -> print(...)
  };

  class ErreurAlgo extends Error {
    constructor(msg, ligne) { super(msg); this.ligne = ligne; }
  }
  const sansAccent = s => Array.from(s.normalize('NFC'), c =>
    c.length > 1 ? c : (c.normalize('NFD')[0].toLowerCase()[0])).join('');

  // ---------- Analyse lexicale ----------
  const MOTS = [
    ['FINSI', 'fin[ _]*si'], ['FINPOUR', 'fin[ _]*pour'],
    ['FINTQ', 'fin[ _]*(?:tant[ _]*que|tq)'], ['FINSELON', 'fin[ _]*selon'],
    ['SINONSI', 'sinon[ _]*si'], ['SINON', 'sinon'], ['SI', 'si'], ['ALORS', 'alors'],
    ['SELON', 'selon'], ['POUR', 'pour'], ['FAIRE', 'faire'], ['TQ', 'tant[ _]*que'],
    ['REPETER', 'repeter'], ['JUSQUA', "jusqu['’ ]?a"], ['ALGO', 'algorithme'],
    ['DEBUT', 'debut'], ['FIN', 'fin(?:[ _]+(?:fonction|procedure))?'], ['FONCTION', 'fonction'], ['PROCEDURE', 'procedure'],
    ['RETOURNER', 'retourner'], ['ET', 'et'], ['OU', 'ou'], ['NON', 'non'],
    ['VRAI', 'vrai'], ['FAUX', 'faux'], ['DIV', 'div'], ['MOD', 'mod'],
    ['ECRIRENL', 'ecrire_nl'], ['ECRIRE', 'ecrire'], ['LIRE', 'lire']
  ].map(([k, r]) => [k, new RegExp('(?:' + r + ')(?![a-z0-9_])', 'y')]);
  const NOMS = {
    FINSI: 'FinSi', FINPOUR: 'Fin Pour', FINTQ: 'Fin Tant que', FINSELON: 'Fin Selon', SINONSI: 'Sinon Si',
    SINON: 'Sinon', SI: 'Si', ALORS: 'Alors', SELON: 'Selon', POUR: 'Pour', FAIRE: 'Faire', TQ: 'Tant que',
    REPETER: 'Répéter', JUSQUA: "Jusqu'à", ALGO: 'Algorithme', DEBUT: 'Début', FIN: 'Fin',
    FONCTION: 'Fonction', PROCEDURE: 'Procédure', RETOURNER: 'Retourner'
  };

  function lexer(source) {
    const src = source.normalize('NFC'), n = sansAccent(src), out = [];
    let i = 0, ligne = 1;
    const add = (t, v, len) => { out.push({ t, v, ligne, brut: src.substr(i, len) }); i += len; };
    boucle: while (i < src.length) {
      const c = src[i];
      if (c === '\n') { add('nl', '\n', 1); ligne++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '#' || src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (/[a-z_]/.test(n[i])) {
        for (const [k, re] of MOTS) {
          re.lastIndex = i;
          const m = re.exec(n);
          if (m) { add(k, k, m[0].length); continue boucle; }
        }
        const m = /[a-z0-9_]+/y; m.lastIndex = i;
        const len = m.exec(n)[0].length;
        add('id', src.substr(i, len), len); continue;
      }
      if (/[0-9]/.test(c)) {
        const m = /\d+(?:\.\d+)?/y; m.lastIndex = i;
        const v = m.exec(src)[0];
        if (/[a-z_]/.test(n[i + v.length] || '')) throw new ErreurAlgo(`« ${v}${src[i + v.length]}… » : un nom ne peut pas commencer par un chiffre.`, ligne);
        add('num', v, v.length); continue;
      }
      if ((c === "'" || c === '’') && i && /[a-z]/.test(n[i - 1])) { add("'", "'", 1); continue; } // Tableau d'entiers
      const ferm = { '"': '"', "'": "'", '“': '”', '«': '»' }[c];
      if (ferm) {
        let j = i + 1;
        while (j < src.length && src[j] !== '\n' && src[j] !== ferm) j++;
        if (src[j] !== ferm) throw new ErreurAlgo('Texte non fermé : il manque un guillemet à la fin.', ligne);
        add('str', src.slice(i + 1, j), j + 1 - i); continue;
      }
      if (src.startsWith('==', i)) throw new ErreurAlgo("En algorithme, l'égalité s'écrit « = » (un seul signe). « == » est réservé à Python.", ligne);
      const deux = src.substr(i, 2);
      const conv = { '<=': '≤', '>=': '≥', '!=': '≠', '<>': '≠', '..': '..' }[deux];
      if (conv) { add(conv, conv, 2); continue; }
      if ('+-*/=<>≤≥≠∈←()[]{},:;@.'.includes(c)) { add(c, c, 1); continue; }
      throw new ErreurAlgo(`Caractère inattendu : « ${c} ».`, ligne);
    }
    out.push({ t: 'eof', v: '', ligne, brut: '' });
    return out;
  }

  // ---------- Fonctions prédéfinies ----------
  // a = types des paramètres, r = type du résultat, py = code Python
  const num = 'num', ent = 'entier', ch = 'chaine';
  const PREDEF = {
    abs: { n: 'Abs', a: [num], r: '=', py: x => `abs(${x})` },
    ent: { n: 'Ent', a: [num], r: ent, py: x => `int(${x})` },
    arrondi: { n: 'Arrondi', a: [num], r: ent, py: x => `round(${x})` },
    racinecarre: { n: 'RacineCarré', a: [num], r: 'reel', py: x => `sqrt(${x})`, imp: 'from math import sqrt' },
    alea: { n: 'Aléa', a: [ent, ent], r: ent, py: (x, y) => `randint(${x}, ${y})`, imp: 'from random import randint' },
    ord: { n: 'Ord', a: ['caractere'], r: ent, py: x => `ord(${x})` },
    chr: { n: 'Chr', a: [ent], r: 'caractere', py: x => `chr(${x})` },
    long: { n: 'Long', a: [ch], r: ent, py: x => `len(${x})` },
    pos: { n: 'Pos', a: [ch, ch], r: ent, py: (x, y) => `${y}.find(${x})`, prim: true },
    convch: { n: 'Convch', a: [num], r: ch, py: x => `str(${x})` },
    estnum: { n: 'Estnum', a: [ch], r: 'booleen', py: x => `${x}.isdecimal()`, prim: true },
    valeur: { n: 'Valeur', a: [ch], r: ent, py: x => `int(${x})` },
    sous_chaine: { n: 'Sous_chaîne', a: [ch, ent, ent], r: ch, py: (x, d, f) => `${x}[${d}:${f}]`, prim: true },
    effacer: { n: 'Effacer', a: [ch, ent, ent], r: ch, py: (x, d, f) => `${x}[:${d}] + ${x}[${f}:]`, prim: true, prec: 5 },
    majus: { n: 'Majus', a: [ch], r: ch, py: x => `${x}.upper()`, prim: true }
  };
  PREDEF.racine_carree = PREDEF.racinecarree = PREDEF.racine_carre = PREDEF.racine = PREDEF.racinecarre;
  const RESERVES = new Set(('False None True and as assert async await break class continue def del elif else except finally for from ' +
    'global if import in is lambda nonlocal not or pass raise return try while with yield print input int float str len round abs ord chr ' +
    'range array randint sqrt bool object dict open load dump _t _lire _p _c _v _fin').split(' '));

  // ---------- Types ----------
  const TYPES = { entier: 'Entier', reel: 'Réel', booleen: 'Booléen', caractere: 'Caractère', chaine: 'Chaîne de caractères' };
  const typeSimple = x => /^entiers?$/.test(x) ? 'entier' : /^reels?$/.test(x) ? 'reel' : /^booleen/.test(x) ? 'booleen' :
    /^chaines?( de caracteres?)?$/.test(x) ? 'chaine' : /^caracteres?$/.test(x) ? 'caractere' : null;
  // Un enregistrement de type Eleve a pour genre « rec:Eleve »
  const estRec = k => !!k && k.startsWith('rec:');
  const nomK = k => TYPES[k] || (estRec(k) ? k.slice(4) : k === 'fichier' ? 'Fichier' : 'Tableau');
  const racine = c => c.t === 'var' ? c.nom : racine(c.base); // T[i].nom -> T
  const estMotCle = nom => { const n = sansAccent(nom); return MOTS.some(([, re]) => { re.lastIndex = 0; const m = re.exec(n); return m && m[0].length === n.length; }); };

  // TDNT : « Tab = Tableau de 30 Entier », « Mat = Tableau de 10 * 5 Réel », « Fiche = Fichier de Eleve »,
  // « Eleve = Enregistrement (retour à la ligne) nom : Chaîne (retour à la ligne) moy : Réel (retour à la ligne) Fin »
  const RE_TDNT = /^\s*([a-z_][a-z0-9_]*)\s*=\s*tableau\s+de\s+(\d+)\s*(?:lignes?\s*)?(?:[*x×]\s*(\d+)\s*(?:colonnes?\s*)?)?(?:de\s+|d['’]\s*)?([a-z][a-z0-9_ ]*?)\s*$/;
  const RE_ENREG = /^\s*([a-z_][a-z0-9_]*)\s*=\s*enregistrement(?![a-z0-9_])([\s\S]*)$/;
  const RE_FICHIER = /^\s*([a-z_][a-z0-9_]*)\s*=\s*fichier\s+(?:de\s+|d['’]\s*)?([a-z][a-z0-9_ ]*?)\s*$/;
  function lireChamps(corps) {
    const n = sansAccent(corps), f = /(?:^|[\s;])fin[\s;]*$/.exec(n), champs = new Map();
    if (!f) return { erreur: 'Un enregistrement se termine par Fin.' };
    for (const l of corps.slice(0, f.index).split(/[\n;]/)) {
      if (!l.trim()) continue;
      const g = /^\s*([\p{L}_][\p{L}\d_]*(?:\s*,\s*[\p{L}_][\p{L}\d_]*)*)\s*:\s*(.+?)\s*$/u.exec(l);
      if (!g) return { erreur: `Champ incorrect : « ${l.trim()} ». Écris un champ par ligne, par exemple nom : Chaîne.` };
      const k = typeSimple(sansAccent(g[2]));
      if (!k) return { erreur: `Type du champ « ${g[1]} » inconnu : utilise Entier, Réel, Booléen, Caractère ou Chaîne.` };
      for (const c of g[1].split(',').map(x => x.trim())) {
        if (champs.has(c)) return { erreur: `Le champ « ${c} » est déclaré deux fois.` };
        if (RESERVES.has(c) || estMotCle(c)) return { erreur: `« ${c} » est un mot réservé : choisis un autre nom de champ.` };
        champs.set(c, k);
      }
    }
    return champs.size ? { champs } : { erreur: 'Ajoute au moins un champ, par exemple nom : Chaîne.' };
  }
  function lireTdnt(lignes) {
    const types = new Map(), etat = [], L = (lignes || []).map(l => { const t = l.normalize('NFC'); return { t, n: sansAccent(t) }; });
    const un = ({ t, n }) => {
      const e = RE_ENREG.exec(n), f = !e && RE_FICHIER.exec(n), g = e || f || RE_TDNT.exec(n);
      if (!g) return { erreur: /=\s*fichier/.test(n) ? 'Écris par exemple : Fiche = Fichier de Entier, ou Fiche = Fichier de Eleve.' : 'Écris par exemple : Tab = Tableau de 30 Entier, ou Mat = Tableau de 10 * 10 Entier.' };
      const nom = t.trim().slice(0, g[1].length), cle = g[1];
      if (estMotCle(nom) || typeSimple(cle) || ['tableau', 'fichier', 'enregistrement', 'texte'].includes(cle)) return { erreur: `« ${nom} » est déjà un mot de l'algorithme : choisis un autre nom.` };
      if (types.has(cle)) return { erreur: `« ${nom} » est déclaré deux fois.` };
      let ty;
      if (e) {
        const c = lireChamps(t.slice(t.length - g[2].length)); if (c.erreur) return c;
        ty = { genre: 'enregistrement', nom, champs: c.champs };
      } else {
        const texte = !!f && g[2] === 'texte', el = f ? g[2] : g[4], rec = types.get(el);
        const de = texte ? 'chaine' : typeSimple(el) || (rec && rec.genre === 'enregistrement' ? 'rec:' + rec.nom : null);
        if (!de) return { erreur: `Type d'élément inconnu : « ${el} ». Utilise Entier, Réel, Booléen, Caractère, Chaîne, ou un enregistrement déclaré dans le TDNT.` };
        if (f) ty = { genre: 'fichier', nom, de, texte };
        else {
          const nb = +g[2], m = g[3] ? +g[3] : null;
          if (!nb || m === 0 || nb * (m || 1) > 10000) return { erreur: 'La taille doit être comprise entre 1 et 10000 éléments.' };
          ty = { genre: 'tableau', nom, de, n: nb, m, dim: m ? 2 : 1 };
        }
      }
      types.set(cle, ty); return ty;
    };
    L.forEach((l, i) => { if (RE_ENREG.test(l.n)) etat[i] = un(l); }); // les enregistrements d'abord : les autres types les utilisent
    L.forEach((l, i) => { if (!etat[i]) etat[i] = un(l); });
    return { types, etat };
  }
  const texteConstante = t => String(t).normalize('NFC').trim().replace(/^constante(?![\p{L}\d_])\s*/iu, '').replace(/^=\s*/, '');
  // Valeur d'une constante du TDO : 3.14, -5, "texte", Vrai
  function lireConstante(texte) {
    const v = texteConstante(texte), n = sansAccent(v), g = /^(-?)\s*(\d+(?:\.\d+)?)$/.exec(v);
    if (g) { const e = { t: 'num', v: g[2] }; return { e: g[1] ? { t: 'neg', e } : e, k: g[2].includes('.') ? 'reel' : 'entier' }; }
    if (/^"[^"\n]*"$|^'[^'\n]*'$/.test(v)) return { e: { t: 'str', v: v.slice(1, -1) }, k: v.length === 3 ? 'caractere' : 'chaine' };
    if (n === 'vrai' || n === 'faux') return { e: { t: 'bool', v: n === 'vrai' }, k: 'booleen' };
    return { erreur: !v ? 'donne sa valeur dans le TDO, par exemple 3.14.' : /^-?\d+,\d+$/.test(v) ? `écris ${v.replace(',', '.')} avec un point, pas une virgule.` : 'sa valeur doit être un nombre, un texte entre guillemets, Vrai ou Faux.' };
  }
  // Ligne de TDNT proposée : { genre, dim, de, champs } -> « Tab = Tableau de 20 Entier »
  function proposerType(p, tdnt) {
    const pris = (tdnt || []).map(l => (/^\s*([a-z_][a-z0-9_]*)/.exec(sansAccent(l.normalize('NFC'))) || [])[1]);
    const base = p.genre === 'enregistrement' ? 'Enreg' : p.genre === 'fichier' ? 'Fiche' : p.dim === 2 ? 'Mat' : 'Tab', t = k => k === 'chaine' ? 'Chaîne' : k ? nomK(k) : 'Entier';
    let n = base, k = 1; while (pris.includes(sansAccent(n))) n = base + ++k;
    if (p.genre === 'enregistrement') return `${n} = Enregistrement\n${(p.champs || [['nom', 'chaine'], ['moyenne', 'reel']]).map(([c, q]) => `    ${c} : ${t(q)}`).join('\n')}\nFin`;
    return p.genre === 'fichier' ? `${n} = Fichier de ${t(p.de)}` : `${n} = Tableau de ${p.n || (p.dim === 2 ? '10' : '20')}${p.dim === 2 ? ' * ' + (p.m || 10) : ''} ${t(p.de)}`;
  }

  // ---------- Mots proches ----------
  const compact = x => sansAccent(x).replace(/[^a-z0-9]/g, '');
  function distance(a, b) {
    let av = [], l = Array.from({ length: b.length + 1 }, (_, i) => i); // une lettre oubliée, en trop, changée ou deux lettres inversées = 1
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) c[j] = Math.min(l[j] + 1, c[j - 1] + 1, l[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? av[j - 2] + 1 : 99);
      av = l; l = c;
    }
    return l[b.length];
  }

  // ---------- Analyse syntaxique ----------
  // souple : types des paramètres et du résultat facultatifs (utilisé pour les déduire)
  function parser(source, types, souple) {
    const tk = lexer(source);
    let p = 0;
    const cur = () => tk[p], est = t => tk[p].t === t;
    const err = (m, l) => { throw new ErreurAlgo(m, l || cur().ligne); };
    const lib = t => t.t === 'nl' ? 'la fin de la ligne' : t.t === 'eof' ? "la fin de l'algorithme" : `« ${t.brut} »`;
    const nl = () => { while (est('nl') || est(';')) p++; };
    const prendre = t => est(t) ? tk[p++] : null;
    const exiger = (t, m) => prendre(t) || err(m || `Il manque « ${NOMS[t] || t} » avant ${lib(cur())}.`);
    const mot = m => est('id') && sansAccent(cur().v) === m;
    function nom() {
      const t = exiger('id', `Un nom d'objet est attendu avant ${lib(cur())}.`);
      if (RESERVES.has(t.v)) err(`« ${t.v} » est un mot réservé de Python : choisis un autre nom.`, t.ligne);
      return t.v;
    }

    // --- expressions
    const bin = (suiv, ops) => () => {
      let g = suiv();
      while (ops.includes(cur().t)) { const o = tk[p++]; g = { t: 'bin', op: o.t, g, d: suiv(), ligne: o.ligne }; }
      return g;
    };
    function primaire() {
      const t = cur(), ligne = t.ligne;
      if (prendre('num')) return { t: 'num', v: t.v, ligne };
      if (prendre('str')) return { t: 'str', v: t.v, ligne };
      if (prendre('VRAI')) return { t: 'bool', v: true, ligne };
      if (prendre('FAUX')) return { t: 'bool', v: false, ligne };
      if (prendre('(')) {
        const e = expr();
        exiger(')', `Parenthèse non fermée : il manque « ) » avant ${lib(cur())}.`);
        return e;
      }
      if (est('id')) {
        const suivantPas = ['(', '['].includes(tk[p + 1].t) && tk[p + 2].t === 'id' && sansAccent(tk[p + 2].v) === 'pas' && ['=', 'num', '-'].includes(tk[p + 3].t);
        if (tk[p + 1].t === '(' && !suivantPas) return appel();
        if (suivantPas) return { t: 'var', nom: nom(), ligne };
        return cible();
      }
      err(`Une valeur ou une expression est attendue avant ${lib(t)}.`);
    }
    function appel() {
      const t = tk[p++], args = [];
      exiger('(');
      if (!est(')')) do args.push(expr()); while (prendre(','));
      exiger(')', `Parenthèse non fermée : il manque « ) » avant ${lib(cur())}.`);
      return { t: 'appel', nom: t.v, args, ligne: t.ligne };
    }
    function cible() {
      const ligne = cur().ligne, v = { t: 'var', nom: nom(), ligne };
      if (!prendre('[')) return champ(v);
      const i = expr();
      const j = prendre(',') ? expr() : null;
      exiger(']', `Crochet non fermé : il manque « ] » avant ${lib(cur())}.`);
      if (est('[')) err(`En algorithme, une matrice s'écrit avec une virgule : ${v.nom}[i, j].`);
      return champ({ t: 'idx', base: v, i, j, ligne });
    }
    function champ(base) { // e.nom ou T[i].nom
      if (!prendre('.')) return base;
      const c = { t: 'champ', base, champ: nom(), ligne: base.ligne };
      if (est('[')) err(`Mets d'abord ce champ dans un objet, par exemple ch ← ${racine(base)}${base.t === 'idx' ? '[…]' : ''}.${c.champ}, puis utilise ch[…].`);
      if (est('.')) err('Un champ ne contient pas d\'autres champs.');
      return c;
    }
    function unaire() {
      const t = cur();
      if (prendre('-')) return { t: 'neg', e: unaire(), ligne: t.ligne };
      return primaire();
    }
    const mul = bin(unaire, ['*', '/', 'DIV', 'MOD']), add = bin(mul, ['+', '-']);
    function comp() {
      const g = add(), o = cur();
      if (prendre('∈')) {
        const f = est('{') ? '}' : est('[') ? ']' : err('Après « ∈ », écris un intervalle [1..9] ou un ensemble {"a", "b"}.');
        p++;
        const items = [];
        do { const a = add(); items.push(prendre('..') ? [a, add()] : [a]); } while (prendre(','));
        exiger(f);
        return { t: 'dans', e: g, items, ligne: o.ligne };
      }
      if (!['=', '≠', '<', '>', '≤', '≥'].includes(o.t)) return g;
      p++;
      const e = { t: 'cmp', op: o.t, g, d: add(), ligne: o.ligne };
      if (['=', '≠', '<', '>', '≤', '≥'].includes(cur().t)) err('Une seule comparaison à la fois : relie-les avec ET, par exemple (0 ≤ x) ET (x ≤ 20).');
      return e;
    }
    function non() {
      const t = cur();
      return prendre('NON') ? { t: 'non', e: non(), ligne: t.ligne } : comp();
    }
    const etE = bin(non, ['ET']), expr = bin(etE, ['OU']);

    // --- instructions
    const FERMANTS = ['FINSI', 'FINPOUR', 'FINTQ', 'FINSELON', 'SINONSI', 'SINON', 'JUSQUA', 'FIN', 'eof', 'FONCTION', 'PROCEDURE', 'ALGO'];
    function bloc(ouvrant, ligne, fins, fermant, stop) {
      const r = [];
      for (;;) {
        nl();
        if (fins.includes(cur().t) || (stop && stop())) break;
        if (FERMANTS.includes(cur().t)) {
          if (ouvrant === 'Début') err(['FONCTION', 'PROCEDURE', 'ALGO', 'eof'].includes(cur().t) ? `Il manque le « Fin » ${duModule}` + (est('eof') ? '.' : `, avant ${lib(cur())}. Chaque module s'écrit après, avec son propre Début et Fin.`) : `${lib(cur())} ne correspond à aucun bloc ouvert.`);
          err(`Le « ${ouvrant} » de la ligne ${ligne} n'est pas fermé : il manque « ${fermant} » avant ${lib(cur())}.`);
        }
        r.push(instr());
        if (!est('nl') && !est(';') && !FERMANTS.includes(cur().t) && !(stop && stop())) err(`Élément inattendu : ${lib(cur())}. Écris une seule instruction par ligne.`);
      }
      return r;
    }
    function instr() {
      const t = cur(), ligne = t.ligne;
      switch (t.t) {
        case 'ECRIRE': case 'ECRIRENL': {
          p++; const args = [];
          exiger('(', `« ${t.brut} » a besoin de parenthèses : ${t.brut}("message").`);
          let end = null; // Ecrire(x, end="-") : n'importe quel séparateur
          if (!est(')')) do {
            if (est('id') && cur().v.toLowerCase() === 'end' && tk[p + 1].t === '=') {
              p += 2; end = exiger('str', 'Après « end= », écris le séparateur entre guillemets, par exemple end="-".').v;
              if (est(',')) err('« end= » se place à la fin, juste avant la parenthèse.');
            } else args.push(expr());
          } while (prendre(','));
          exiger(')', `Parenthèse non fermée : il manque « ) » avant ${lib(cur())}.`);
          if (end !== null) return { t: 'ecrire', nl: end === '\\n', reste: end === '\\n' ? null : end, args, end: true, mot: t.t, ligne };
          // Ecrire(..., "\n") équivaut à Ecrire_nl(...)
          const d = args[args.length - 1], fin = t.t === 'ECRIRE' && d && d.t === 'str' && d.v === '\\n';
          // Ecrire(x, " ") reste sur la ligne -> print(x, end=" ")
          const reste = t.t === 'ECRIRE' && args.length > 1 && d.t === 'str' && /^ *$/.test(d.v) ? d.v : null;
          const ote = fin || reste !== null ? args.pop() : null; // gardé pour Ecrire(fichier, "\n")
          return { t: 'ecrire', nl: fin || t.t === 'ECRIRENL', reste, args, ote, mot: t.t, ligne };
        }
        case 'LIRE': {
          p++; const cibles = [];
          exiger('(', '« Lire » a besoin de parenthèses : Lire(x).');
          if (est('str')) err('« Lire » ne contient que des objets. Affiche le message avant, avec Ecrire("…").');
          do cibles.push(cible()); while (prendre(','));
          exiger(')', `Parenthèse non fermée : il manque « ) » avant ${lib(cur())}.`);
          return { t: 'lire', cibles, ligne };
        }
        case 'SI': {
          p++; const cas = []; let sinon = null, l = ligne;
          const cond = expr();
          exiger('ALORS', 'Il manque « Alors » après la condition du « Si ».');
          cas.push({ cond, corps: bloc('Si', ligne, ['SINONSI', 'SINON', 'FINSI'], 'FinSi'), ligne });
          while (est('SINONSI')) {
            l = tk[p++].ligne; const c = expr();
            exiger('ALORS', 'Il manque « Alors » après la condition du « Sinon Si ».');
            cas.push({ cond: c, corps: bloc('Si', ligne, ['SINONSI', 'SINON', 'FINSI'], 'FinSi'), ligne: l });
          }
          if (est('SINON')) { l = tk[p++].ligne; sinon = { corps: bloc('Si', ligne, ['FINSI'], 'FinSi'), ligne: l }; }
          exiger('FINSI');
          return { t: 'si', cas, sinon, ligne };
        }
        case 'SELON': {
          p++; const e = expr(), cas = []; let sinon = null;
          prendre('FAIRE'); nl();
          const etiq = () => ['num', 'str', '-', 'VRAI', 'FAUX'].includes(cur().t);
          while (etiq()) {
            const l = cur().ligne, items = [];
            do { const a = add(); items.push(prendre('..') ? [a, add()] : [a]); } while (prendre(','));
            exiger(':', 'Dans « Selon », chaque valeur est suivie de « : ».');
            cas.push({ items, corps: bloc('Selon', ligne, ['SINON', 'FINSELON'], 'Fin Selon', etiq), ligne: l });
          }
          if (!cas.length) err('Dans « Selon », il faut au moins un cas, par exemple « 1 : Ecrire("un") ».');
          if (est('SINON')) { const l = tk[p++].ligne; prendre(':'); sinon = { corps: bloc('Selon', ligne, ['FINSELON'], 'Fin Selon'), ligne: l }; }
          exiger('FINSELON', `Le « Selon » de la ligne ${ligne} n'est pas fermé : il manque « Fin Selon ».`);
          return { t: 'selon', e, cas, sinon, ligne };
        }
        case 'POUR': {
          p++; const v = nom();
          if (!mot('de')) err('Il manque « de » : Pour i de 0 à n-1 Faire.'); p++;
          const deb = expr();
          if (!mot('a')) err('Il manque « à » : Pour i de 0 à n-1 Faire.'); p++;
          const fin = expr(); let pas = 1;
          const par = prendre('(') || prendre('[');
          if (mot('pas')) {
            p++; prendre('=');
            const s = prendre('-') ? -1 : 1, q = exiger('num', 'Le pas doit être un nombre entier, par exemple « pas = 2 ».');
            pas = s * Number(q.v);
            if (!pas || !Number.isInteger(pas)) err('Le pas doit être un entier non nul.', q.ligne);
          }
          if (par) exiger(par.t === '(' ? ')' : ']');
          exiger('FAIRE', 'Il manque « Faire » à la fin de la ligne du « Pour ».');
          const corps = bloc('Pour', ligne, ['FINPOUR'], 'Fin Pour'); p++;
          return { t: 'pour', v, deb, fin, pas, corps, ligne };
        }
        case 'TQ': {
          p++; const cond = expr();
          exiger('FAIRE', 'Il manque « Faire » après la condition du « Tant que ».');
          const corps = bloc('Tant que', ligne, ['FINTQ'], 'Fin Tant que'); p++;
          return { t: 'tq', cond, corps, ligne };
        }
        case 'REPETER': {
          p++; const corps = bloc('Répéter', ligne, ['JUSQUA'], "Jusqu'à"), l = tk[p++].ligne;
          return { t: 'repeter', corps, cond: expr(), ligne, ligneFin: l };
        }
        case 'RETOURNER': p++; return { t: 'retourner', e: expr(), ligne };
        case 'id': {
          if (tk[p + 1].t === '(') return { t: 'proc', appel: appel(), ligne };
          const c = cible();
          if (est('=')) err('Pour affecter une valeur, utilise la flèche « ← » (tape <-). Le signe « = » sert à comparer.');
          if (est('<') && tk[p + 1].t === '-') p += 2;
          else exiger('←', `Instruction incomplète : « ← » est attendu avant ${lib(cur())}.`);
          return { t: 'aff', c, e: expr(), ligne };
        }
      }
      err(`Une instruction ne peut pas commencer par ${lib(t)}.`);
    }

    // --- modules
    function type(fins) {
      const l = cur().ligne, mots = [], bruts = [];
      while (!fins.includes(cur().t) && !est('eof')) { bruts.push(cur().brut); mots.push(sansAccent(tk[p++].brut)); }
      const s = mots.join(' '), brut = bruts.join(' ');
      const decl = types && types.get(s);
      if (decl && decl.genre === 'enregistrement') return { k: 'rec:' + decl.nom };
      if (decl && decl.genre === 'fichier' || s === 'fichier texte') return { k: 'fichier', de: decl ? decl.de : 'chaine', texte: !decl || decl.texte, type: decl ? decl.nom : null };
      if (decl) return { k: 'tableau', de: decl.de, n: decl.n, m: decl.m, dim: decl.dim, type: decl.nom };
      if (/^tableau\b/.test(s)) {
        const n = s.match(/\d+/g) || [];
        return { k: 'tableau', de: typeSimple(s.replace(/^tableau|\d+|[*']|lignes?|colonnes?/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(de?\s+)+/, '')), n: n[0] ? +n[0] : null, m: n[1] ? +n[1] : null, dim: n[1] ? 2 : 1, inline: true };
      }
      const k = typeSimple(s);
      if (!k) err(s ? `Type inconnu : « ${brut} ». Utilise Entier, Réel, Booléen, Caractère, Chaîne, ou déclare « ${brut} » dans le TDNT.` : 'Il manque le type.', l);
      return { k };
    }
    const modules = [];
    let duModule = '';
    nl();
    while (!est('eof')) {
      const t = cur(), m = { ligne: t.ligne, params: [], genre: t.t };
      if (prendre('ALGO')) {
        const mots = [];
        while (!est('nl') && !est('eof')) mots.push(tk[p++]);
        m.nom = mots.map(x => x.brut).join(' ');
        if (!mots.length) err("Il manque le nom de l'algorithme. Exemple : Algorithme Moyenne", t.ligne);
        if (mots.length > 1 || mots[0].t !== 'id') { // un seul mot, comme tous les noms
          const propre = m.nom.replace(/[^\p{L}\p{N}_]+/gu, ' ').trim().split(' ').join('_'), bon = /^[\p{L}_][\p{L}\p{N}_]*$/u.test(propre) && !estMotCle(propre);
          const e = new ErreurAlgo(mots.length > 1 ? `Le nom de l'algorithme doit être un seul mot, sans espace ni symbole${bon ? ` : écris ${propre}` : ''}.` : `${lib(mots[0])} ne peut pas être le nom de l'algorithme : choisis un autre nom.`, t.ligne);
          if (bon) e.algo = propre;
          throw e;
        }
        if (modules.some(x => x.genre === 'ALGO')) err("Il y a deux « Algorithme » : garde un seul programme principal.", t.ligne);
      } else if (prendre('FONCTION') || prendre('PROCEDURE')) {
        m.nom = nom();
        exiger('(', `Il manque les parenthèses après « ${m.nom} ».`);
        if (!est(')')) do {
          const adr = !!prendre('@'), q = { nom: nom(), adr, ligne: t.ligne };
          if (prendre(':')) { // « a, b : Entier » donne le type aux deux
            q.type = type([',', ')', 'nl']);
            for (let i = m.params.length - 1; i >= 0 && !m.params[i].type; i--) m.params[i].type = q.type;
          }
          m.params.push(q);
        } while (prendre(','));
        exiger(')', `Parenthèse non fermée : il manque « ) » avant ${lib(cur())}.`);
        if (m.genre === 'FONCTION' && !(souple && !est(':'))) { exiger(':', 'Il manque le type du résultat : Fonction f(x : Entier) : Entier.'); m.retour = type(['nl']); }
      } else err(modules.length ? `Après le « Fin » du programme principal, on écrit seulement des modules (Fonction ou Procédure), pas ${lib(t)}. Cette ligne est peut-être après un « Fin » de trop.` : `Commence par « Algorithme nom », puis « Début » … « Fin ». Les fonctions et les procédures viennent après, chacune avec son Début et son Fin.`);
      duModule = m.genre === 'ALGO' ? 'du programme principal' : `de « ${m.nom} »`;
      nl();
      const d = exiger('DEBUT', `Il manque le « Début » ${duModule}, après la ligne ${t.ligne}. Le programme principal et chaque module ont leur propre Début et Fin.`);
      m.corps = bloc('Début', d.ligne, ['FIN'], 'Fin'); m.ligneFin = tk[p++].ligne;
      nl();
      modules.push(m);
    }
    if (!modules.some(m => m.genre === 'ALGO')) err('Il manque le programme principal : « Algorithme nom », « Début », « Fin ».', 1);
    normaliser(modules, err);
    return modules;
  }

  // ---------- Fichiers ----------
  const FICHIERS = { ouvrir: 'Ouvrir', fermer: 'Fermer', lire_ligne: 'Lire_ligne', fin_fichier: 'Fin_fichier' };
  const visite = (o, f) => { if (!o || typeof o !== 'object') return; if (o.t) f(o); for (const k in o) visite(o[k], f); };
  // Lire(f, x) et Ecrire(f, x) s'écrivent comme au clavier et à l'écran : on repère d'abord les objets qui sont des fichiers
  function normaliser(modules, err) {
    const fcts = new Map(modules.filter(m => m.genre !== 'ALGO').map(m => [m.nom, m]));
    const appels = [];
    for (const m of modules) {
      m.fichiers = new Set(m.params.filter(q => q.type && q.type.k === 'fichier').map(q => q.nom));
      visite(m.corps, o => {
        if (o.t !== 'appel') return;
        if (fcts.has(o.nom)) return appels.push([m, fcts.get(o.nom), o.args]);
        const k = sansAccent(o.nom), a = k === 'ouvrir' ? o.args[1] : FICHIERS[k] && o.args[0];
        if (a && a.t === 'var') m.fichiers.add(a.nom);
      });
    }
    for (let bouge = true; bouge;) {
      bouge = false;
      for (const [m, f, args] of appels) args.forEach((a, i) => {
        const q = f.params[i]; if (!q || a.t !== 'var' || m.fichiers.has(a.nom) === f.fichiers.has(q.nom)) return;
        m.fichiers.add(a.nom); f.fichiers.add(q.nom); bouge = true;
      });
    }
    const convertir = (m, l) => l.forEach((s, i) => {
      const f = a => a && a.t === 'var' ? a : err('Le fichier est désigné par son nom logique, par exemple f.', s.ligne);
      const cible = a => a && ['var', 'idx', 'champ'].includes(a.t) ? a : err('La valeur lue dans un fichier va dans un objet.', s.ligne);
      if (s.t === 'proc' && !fcts.has(s.appel.nom)) {
        const k = sansAccent(s.appel.nom), a = s.appel.args, L = s.ligne;
        if (k === 'ouvrir') {
          if (a.length !== 3) err('Écris : Ouvrir("nom_du_fichier", f, "mode").', L);
          if (a[2].t !== 'str' || !/^[rwa]b?$/.test(a[2].v)) err('Mode inconnu. Fichier texte : "r", "w" ou "a". Fichier de données : "rb", "wb" ou "ab".', L);
          l[i] = { t: 'ouvrir', chemin: a[0], f: f(a[1]), mode: a[2].v, ligne: L };
        } else if (k === 'fermer') { if (a.length !== 1) err('Écris : Fermer(f).', L); l[i] = { t: 'fermer', f: f(a[0]), ligne: L }; }
        else if (k === 'lire_ligne') { if (a.length !== 2) err('Écris : Lire_ligne(f, ch).', L); l[i] = { t: 'lireF', f: f(a[0]), cibles: [cible(a[1])], parLigne: true, ligne: L }; }
      } else if (s.t === 'lire' && s.cibles[0].t === 'var' && m.fichiers.has(s.cibles[0].nom)) {
        if (s.cibles.length < 2) err(`Il manque l'objet qui reçoit la valeur : Lire(${s.cibles[0].nom}, x).`, s.ligne);
        l[i] = { t: 'lireF', f: s.cibles[0], cibles: s.cibles.slice(1), ligne: s.ligne };
      } else if (s.t === 'ecrire' && s.args[0] && s.args[0].t === 'var' && m.fichiers.has(s.args[0].nom)) {
        if (s.end) err('« end= » sert à l\'écran, pas dans un fichier.', s.ligne);
        const v = [...s.args.slice(1), ...(s.ote ? [s.ote] : [])], nl = s.mot === 'ECRIRENL';
        if (v.length > 1) err('Dans un fichier, écris un seul élément à la fois. Pour un texte, colle les morceaux avec « + ».', s.ligne);
        if (!v.length && !nl) err(`Il manque la valeur à écrire : Ecrire(${s.args[0].nom}, x).`, s.ligne);
        l[i] = { t: 'ecrireF', f: s.args[0], e: v[0] || null, nl, ligne: s.ligne };
      }
      for (const b of [s.corps, s.sinon && s.sinon.corps, ...(s.cas || []).map(c => c.corps)]) if (b) convertir(m, b);
    });
    for (const m of modules) convertir(m, m.corps);
  }

  // ---------- Analyse des objets (TDO) ----------
  const estNum = k => k === 'entier' || k === 'reel', estTxt = k => k === 'caractere' || k === 'chaine';
  const cleModule = m => m.genre === 'ALGO' ? '' : m.nom;

  // Pour chaque paramètre : modifie = reçoit une valeur dans le module ; sortie = reçoit une valeur avant d'être lu
  function passages(modules, fcts) {
    const lit = (e, n) => !!e && (e.t === 'var' ? e.nom === n : e.t === 'champ' ? lit(e.base, n) : e.t === 'idx' ? e.base.nom === n || lit(e.i, n) || lit(e.j, n) :
      [e.g, e.d, e.e, ...(e.args || []), ...(e.items || []).flat()].some(x => x && lit(x, n)));
    const recu = (a, q) => q && q.adr && q.modifie && a.t !== 'appel';
    // entier = true : l'objet entier est remplacé (pas seulement une case ou un champ)
    const ecrit = (l, n, entier) => {
      const c = x => entier ? x.t === 'var' && x.nom === n : racine(x) === n;
      return l.some(s => s.t === 'aff' ? c(s.c) : s.t === 'lire' ? s.cibles.some(c) : s.t === 'lireF' ? s.cibles.some(c) || !entier && s.f.nom === n :
        s.t === 'ouvrir' || !entier && ['ecrireF', 'fermer'].includes(s.t) ? s.f.nom === n :
        s.t === 'pour' && s.v === n || s.t === 'proc' && fcts.has(s.appel.nom) && s.appel.args.some((a, i) => { const q = fcts.get(s.appel.nom).params[i]; return recu(a, q) && ['var', 'idx', 'champ'].includes(a.t) && (entier ? q.remplace && c(a) : c(a)); }) ||
        [s.corps, s.sinon && s.sinon.corps, ...(s.cas || []).map(c => c.corps)].some(b => b && ecrit(b, n, entier)));
    };
    const mods = modules.filter(m => m.genre !== 'ALGO');
    for (let k = 0; k <= mods.length; k++) for (const m of mods) for (const q of m.params) { q.modifie = ecrit(m.corps, q.nom); q.remplace = ecrit(m.corps, q.nom, true); }
    // première action sur n : 'lu', 'ecrit' ou null (dans le doute : 'lu')
    const premiere = (l, n) => { for (const s of l) { const r = action(s, n); if (r) return r; } return null; };
    const branches = (l, n, complet) => { const r = l.map(b => premiere(b, n)); return r.includes('lu') ? 'lu' : complet && r.every(x => x === 'ecrit') ? 'ecrit' : r.some(Boolean) ? 'lu' : null; };
    function action(s, n) {
      switch (s.t) {
        case 'ecrire': return s.args.some(a => lit(a, n)) ? 'lu' : null;
        case 'aff': return lit(s.e, n) || s.c.t !== 'var' && lit(s.c, n) ? 'lu' : s.c.nom === n ? 'ecrit' : null;
        case 'lire': for (const c of s.cibles) { if (c.t !== 'var' && lit(c, n)) return 'lu'; if (c.nom === n) return 'ecrit'; } return null;
        case 'ouvrir': return lit(s.chemin, n) ? 'lu' : s.f.nom === n ? 'ecrit' : null;
        case 'fermer': return s.f.nom === n ? 'lu' : null;
        case 'ecrireF': return s.f.nom === n || lit(s.e, n) ? 'lu' : null;
        case 'lireF': if (s.f.nom === n) return 'lu'; for (const c of s.cibles) { if (c.t !== 'var' && lit(c, n)) return 'lu'; if (c.nom === n) return 'ecrit'; } return null;
        case 'retourner': return lit(s.e, n) ? 'lu' : null;
        case 'si': return s.cas.some(c => lit(c.cond, n)) ? 'lu' : branches([...s.cas.map(c => c.corps), ...(s.sinon ? [s.sinon.corps] : [])], n, !!s.sinon);
        case 'selon': return lit(s.e, n) ? 'lu' : branches([...s.cas.map(c => c.corps), ...(s.sinon ? [s.sinon.corps] : [])], n, !!s.sinon);
        case 'repeter': return premiere(s.corps, n) || (lit(s.cond, n) ? 'lu' : null);
        case 'tq': return lit(s.cond, n) || premiere(s.corps, n) ? 'lu' : null;
        case 'pour': return lit(s.deb, n) || lit(s.fin, n) || s.v === n || premiere(s.corps, n) ? 'lu' : null;
        case 'proc': {
          const f = fcts.get(s.appel.nom); let r = null;
          s.appel.args.forEach((a, i) => { if (lit(a, n)) r = r !== 'lu' && a.t === 'var' && f && recu(a, f.params[i]) && f.params[i].sortie ? 'ecrit' : 'lu'; });
          return r;
        }
      }
      return null;
    }
    for (let k = 0; k <= mods.length; k++) for (const m of mods) for (const q of m.params) q.sortie = q.adr && q.modifie && premiere(m.corps, q.nom) === 'ecrit';
    return premiere;
  }
  // Le paramètre @ est rendu par return ; tableau, champ et fichier ouvert changent déjà par référence
  const rendu = (f, q) => { const v = f.env.get(q.nom); return !!q.adr && q.modifie && v.k !== 'tableau' && (!(estRec(v.k) || v.champs || v.k === 'fichier') || q.remplace); };

  function analyser(modules, choix, types) {
    const problemes = [], fcts = new Map();
    const signaler = (gravite, message, ligne) => {
      if (!problemes.some(q => q.message === message && q.ligne === ligne)) problemes.push({ gravite, message, ligne });
    };
    for (const m of modules) if (m.genre !== 'ALGO') {
      if (fcts.has(m.nom)) signaler('erreur', `Le module « ${m.nom} » est défini deux fois.`, m.ligne);
      if (PREDEF[sansAccent(m.nom)] || FICHIERS[sansAccent(m.nom)]) signaler('erreur', `« ${m.nom} » est déjà une fonction prédéfinie : choisis un autre nom.`, m.ligne);
      fcts.set(m.nom, m);
    }
    for (const m of modules) {
      m.types = types; m.env = new Map(); m.defs = new Map(); m.fixes = new Set();
      for (const q of m.params) {
        m.defs.set(q.nom, 'param'); m.env.set(q.nom, q.type ? { ...q.type } : {});
        if (q.type) m.fixes.add(q.nom);
      }
    }
    const premiere = passages(modules, fcts), parAdresse = rendu;
    let final = false, m;
    // Constantes : rangées là où elles servent. Utilisée dans le programme principal -> TDOG (visible partout) ;
    // utilisée seulement dans des modules -> TDOL de chacun d'eux ; pas encore utilisée -> programme principal
    const principal = modules.find(x => x.genre === 'ALGO');
    for (const x of modules) x.constantes = new Map();
    const utilise = (x, nom) => { let r = false; visite(x.corps, o => { if (o.t === 'var' && o.nom === nom || o.t === 'pour' && o.v === nom) r = true; }); return r; };
    const placer = (x, nom, cle, c) => {
      if (x.defs.has(nom)) return;
      x.constantes.set(nom, c.e); x.defs.set(nom, 'constante'); x.fixes.add(nom); x.env.set(nom, { k: c.k, cst: texteConstante(choix[cle].cst), cle, choisi: true });
    };
    for (const cle of Object.keys(choix).sort((a, b) => a.startsWith('|') - b.startsWith('|'))) { // propres à un module d'abord
      if (choix[cle].cst === undefined) continue;
      const i = cle.indexOf('|'), nom = cle.slice(i + 1), x = modules.find(q => cleModule(q) === cle.slice(0, i));
      if (!x) continue;
      const c = lireConstante(choix[cle].cst);
      if (c.erreur) signaler('erreur', `Constante « ${nom} » : ${c.erreur}`, x.ligne);
      if (fcts.has(nom)) signaler('erreur', `« ${nom} » est le nom d'un module, pas d'une constante.`, x.ligne);
      const ici = x === principal && !utilise(x, nom) ? modules.filter(q => q !== principal && !q.defs.has(nom) && utilise(q, nom)) : [];
      for (const q of ici.length ? ici : [x]) placer(q, nom, cle, c);
    }
    const constante = nom => m.defs.get(nom) === 'constante' || !m.defs.has(nom) && principal.constantes.has(nom);
    const figee = (nom, ligne) => { if (!constante(nom)) return false; if (final) signaler('erreur', `« ${nom} » est une constante : on ne peut pas changer sa valeur dans l'algorithme.`, ligne); return true; };
    const vue = nom => {
      if (!m.env.has(nom) && constante(nom)) return principal.env.get(nom);
      if (!m.env.has(nom)) m.env.set(nom, {});
      const v = m.env.get(nom), c = choix[cleModule(m) + '|' + nom];
      if (c && !v.choisi && m.defs.get(nom) !== 'param') {
        const t = c.type && types.get(sansAccent(c.type));
        if (t) { poser(v, t); v.choisi = true; m.fixes.add(nom); }
        else if (c.k === 'fichier_texte') { Object.assign(v, { k: 'fichier', texte: true, de: 'chaine', choisi: true }); m.fixes.add(nom); }
        else if (c.k && c.k !== 'tableau') { v.k = c.k; v.choisi = true; m.fixes.add(nom); }
      }
      return v;
    };
    const poser = (v, t) => t.genre === 'enregistrement' ? Object.assign(v, { k: 'rec:' + t.nom }) : t.genre === 'fichier' || t.k === 'fichier' ? Object.assign(v, { k: 'fichier', de: t.de, texte: t.texte, type: t.nom || t.type }) : Object.assign(v, { k: 'tableau', de: t.de, n: t.n, m: t.m, dim: t.dim, type: t.nom || t.type });
    // Une ou deux dimensions ?
    function dimension(e, v) {
      const d = e.j ? 2 : 1, nom = e.base.nom;
      v.ligne = v.ligne || e.ligne;
      if (!v.dim) v.dim = d;
      else if (final && v.dim !== d) signaler('erreur', v.dim === 2 ? `« ${nom} » est une matrice : écris ${nom}[ligne, colonne].` : `« ${nom} » est un tableau à une dimension : écris ${nom}[i].`, e.ligne);
    }
    // fort : vraie affectation ; sinon simple indice d'utilisation
    function fusion(obj, champ, k, fort, nom, ligne, fixe) {
      if (!k) return;
      const a = obj[champ];
      if (!a) { obj[champ] = k; return; }
      if (a === k || !fort) return;
      if (a === 'reel' && k === 'entier' || a === 'chaine' && k === 'caractere') return;
      if (!fixe && (a === 'entier' && k === 'reel' || a === 'caractere' && k === 'chaine')) { obj[champ] = k; return; }
      if (final) signaler('attention', `« ${nom} » est de type ${nomK(a)} mais reçoit une valeur de type ${nomK(k)}.`, ligne);
    }
    function indice(e, k) {
      if (!k) return;
      if (e.t === 'var') fusion(vue(e.nom), 'k', k, false);
      else if (e.t === 'champ') { const b = vue(racine(e)); if (b.champs && !b.champs.get(e.champ)) b.champs.set(e.champ, k); }
      else if (e.t === 'idx') { const b = vue(e.base.nom); if (b.k === 'tableau' && k !== 'tableau') fusion(b, 'de', k, false); }
      else if (e.t === 'bin' && (e.op === '+' || '-*'.includes(e.op) && estNum(k)) || e.t === 'neg') for (const x of [e.g, e.d, e.e]) if (x && k !== 'reel') indice(x, k);
    }
    function utiliser(nom, ligne) {
      if (!final || m.defs.has(nom) || constante(nom) || vue(nom).k === 'tableau') return;
      const proche = [...m.defs.keys()].find(x => sansAccent(x) === sansAccent(nom));
      signaler('erreur', proche ? `« ${nom} » n'existe pas. Voulais-tu écrire « ${proche} » ? (majuscules et accents comptent)` :
        `« ${nom} » est utilisé sans avoir reçu de valeur` + (m.genre === 'ALGO' ? '.' : ` dans le module « ${m.nom} ».`), ligne);
      const p = problemes[problemes.length - 1]; if (!proche && p.ligne === ligne && p.message.startsWith(`« ${nom} » est utilisé`)) p.cst = nom;
    }
    // e.nom ou T[i].nom : rend le type du champ
    function champ(e, k, ecriture) {
      const b = e.base, nom = racine(e), v = vue(nom); let kb;
      if (b.t === 'idx') {
        for (const x of [b.i, b.j]) if (x) { typer(x); indice(x, 'entier'); }
        if (!v.k) v.k = 'tableau';
        if (v.k !== 'tableau') { if (final) signaler('erreur', `« ${nom} » n'est pas un tableau.`, e.ligne); return; }
        dimension(b, v); kb = v.de;
        if (ecriture && !m.defs.has(nom)) m.defs.set(nom, 'indice');
      } else {
        if (ecriture) { if (!m.defs.has(nom)) m.defs.set(nom, 'champ'); v.init = true; } else utiliser(nom, e.ligne);
        kb = v.k;
      }
      const r = estRec(kb) && types.get(sansAccent(kb.slice(4)));
      if (kb && !r) { if (final) signaler('erreur', `« ${nom}${b.t === 'idx' ? '[…]' : ''} » est de type ${nomK(kb)} : ce n'est pas un enregistrement, il n'a pas de champ « ${e.champ} ».`, e.ligne); return; }
      if (!r) {
        v.ligne = v.ligne || e.ligne; v.champs = v.champs || new Map();
        const o = { k: v.champs.get(e.champ) }; fusion(o, 'k', k, true, `${nom}.${e.champ}`, e.ligne);
        v.champs.set(e.champ, o.k); return o.k;
      }
      const t = r.champs.get(e.champ);
      if (!t) {
        const p = [...r.champs.keys()].map(c => [distance(compact(c), compact(e.champ)), c]).sort((x, y) => x[0] - y[0])[0];
        if (final) signaler('erreur', `« ${r.nom} » n'a pas de champ « ${e.champ} ». ` + (p[0] < 2 ? `Voulais-tu écrire « ${p[1]} » ?` : `Ses champs : ${[...r.champs.keys()].join(', ')}.`), e.ligne);
        return;
      }
      if (ecriture) fusion({ k: t }, 'k', k, true, `${nom}.${e.champ}`, e.ligne, true);
      return t;
    }
    function fichier(e) { // objet fichier déjà ouvert
      const v = vue(e.nom);
      if (final && !m.defs.has(e.nom)) signaler('erreur', `Le fichier « ${e.nom} » n'est pas ouvert : écris d'abord Ouvrir("nom_du_fichier", ${e.nom}, "mode").`, e.ligne);
      if (!v.k) v.k = 'fichier';
      else if (final && v.k !== 'fichier') signaler('erreur', `« ${e.nom} » est de type ${nomK(v.k)}, pas un fichier.`, e.ligne);
      return v;
    }
    function cible(e, k) {
      if (figee(racine(e), e.ligne)) return;
      if (e.t === 'champ') { champ(e, k, true); return; }
      if (e.t === 'var') {
        if (fcts.has(e.nom) && final) signaler('erreur', `« ${e.nom} » est le nom d'un module, pas d'un objet.`, e.ligne);
        const v = vue(e.nom); if (!m.defs.has(e.nom)) m.defs.set(e.nom, 'entier');
        fusion(v, 'k', k, true, e.nom, e.ligne, m.fixes.has(e.nom));
      } else {
        const v = vue(e.base.nom);
        for (const x of [e.i, e.j]) if (x) { typer(x); indice(x, 'entier'); }
        if (!m.defs.has(e.base.nom)) m.defs.set(e.base.nom, 'indice');
        if (!v.k) v.k = 'tableau';
        if (v.k === 'tableau') dimension(e, v);
        if (v.k === 'tableau') fusion(v, 'de', k, true, e.base.nom + '[…]', e.ligne, m.fixes.has(e.base.nom) && !!v.de);
        else if (final) signaler('erreur', `On ne peut pas modifier « ${e.base.nom}[…] » : ce n'est pas un tableau.`, e.ligne);
      }
    }
    function voisin(nom) {
      const c = compact(nom), l = [...[...fcts.keys()], ...new Set(Object.values(PREDEF).map(f => f.n)), ...Object.values(FICHIERS)]
        .map(x => [distance(c, compact(x)), x]).sort((a, b) => a[0] - b[0])[0];
      return l && l[0] <= Math.max(1, Math.floor(c.length / 4)) ? ` Voulais-tu écrire « ${l[1]} » ?` : '';
    }
    function appel(e, commeProc) {
      const f = fcts.get(e.nom), sort = (a, i) => f && f.params[i] && parAdresse(f, f.params[i]) && f.params[i].sortie && ['var', 'idx', 'champ'].includes(a.t);
      const cf = !f && sansAccent(e.nom);
      if (cf === 'fin_fichier') {
        if (e.args.length !== 1 || e.args[0].t !== 'var') { if (final) signaler('erreur', 'Écris : Fin_fichier(f).', e.ligne); }
        else { fichier(e.args[0]); if (final && !e.ok) signaler('erreur', `Utilise Fin_fichier ainsi : « Tant que NON Fin_fichier(${e.args[0].nom}) Faire », et commence la boucle par une lecture dans « ${e.args[0].nom} ».`, e.ligne); }
        return 'booleen';
      }
      if (FICHIERS[cf]) { if (final) signaler('erreur', `« ${e.nom} » s'écrit seul sur sa ligne.`, e.ligne); return; }
      if (f) e.args.forEach((a, i) => { // enregistrement rempli par le module : il doit exister avant l'appel
        const q = f.params[i], t = q && f.env.get(q.nom);
        if (q && q.adr && q.modifie && !q.sortie && a.t === 'var' && (estRec(t.k) || t.champs)) { if (!m.defs.has(a.nom)) m.defs.set(a.nom, 'champ'); vue(a.nom).init = true; }
      });
      const ts = e.args.map((a, i) => { if (!sort(a, i)) return typer(a); const k = f.env.get(f.params[i].nom).k; cible(a, k); return k; }), pre = !f && PREDEF[sansAccent(e.nom)];
      if (!f && !pre) { if (final) signaler('erreur', `Le module ou la fonction « ${e.nom} » n'existe pas.` + voisin(e.nom), e.ligne); return; }
      const attendu = f ? f.params.length : pre.a.length;
      if (e.args.length !== attendu) {
        if (final) signaler('erreur', `« ${e.nom} » attend ${attendu} paramètre(s), tu en donnes ${e.args.length}.`, e.ligne);
        return f ? resultat(f) : undefined;
      }
      if (pre) {
        if (commeProc && final) signaler('erreur', `« ${e.nom} » renvoie un résultat : affecte-le à un objet ou affiche-le.`, e.ligne);
        const longTab = pre === PREDEF.long && ts[0] === 'tableau';
        e.args.forEach((a, i) => {
          const w = pre.a[i];
          indice(a, w === num ? 'entier' : w === 'caractere' ? 'caractere' : w);
          const mauvais = ts[i] && !longTab && (w === num || w === ent ? !estNum(ts[i]) : !estTxt(ts[i]));
          if (mauvais && final) signaler('erreur', `« ${pre.n} » attend ${w === num || w === ent ? 'un nombre' : 'un texte'}, pas un objet de type ${nomK(ts[i])}.`, e.ligne);
        });
        return pre.r === '=' ? ts[0] : pre.r;
      }
      if (final && commeProc && f.genre === 'FONCTION') signaler('attention', `Le résultat de la fonction « ${f.nom} » n'est pas utilisé.`, e.ligne);
      if (final && !commeProc && f.genre === 'PROCEDURE') signaler('erreur', `« ${f.nom} » est une procédure : elle ne renvoie pas de résultat.`, e.ligne);
      e.args.forEach((a, i) => {
        const q = f.params[i], t = f.env.get(q.nom);
        indice(a, t.k);
        if (!t.k && ts[i]) t.k = ts[i];
        if (q.adr && !['var', 'idx', 'champ'].includes(a.t)) final && signaler('erreur', `« @${q.nom} » reçoit une adresse : donne un objet à « ${f.nom} », pas une valeur.`, e.ligne);
        else if (parAdresse(f, q)) {
          if (!q.sortie && figee(racine(a), e.ligne)) return;
          if (!q.sortie) { if (a.t === 'var') fusion(vue(a.nom), 'k', t.k, true, a.nom, e.ligne, m.fixes.has(a.nom)); else cible(a, t.k); }
          if (final && e.args.some((b, j) => j !== i && parAdresse(f, f.params[j]) && b.t === 'var' && b.nom === a.nom)) signaler('erreur', `« ${a.nom} » est donné deux fois par adresse à « ${f.nom} ».`, e.ligne);
        }
        if (t.k === 'fichier' && a.t === 'var') {
          const v = vue(a.nom);
          if (v.k === 'fichier') {
            v.ligne = v.ligne || a.ligne;
            for (const c of ['texte', 'type', 'de']) { if (v[c] === undefined || v[c] === null) v[c] = t[c]; if (t[c] === undefined || t[c] === null) t[c] = v[c]; }
            if (final && (!!t.texte !== !!v.texte || t.type && v.type && t.type !== v.type)) signaler('attention', `« ${a.nom} » n'a pas le type de fichier attendu par « ${f.nom} ».`, e.ligne);
          }
        }
        if (t.k === 'tableau' && a.t === 'var') {
          const v = vue(a.nom);
          if (v.k === 'tableau') {
            v.ligne = v.ligne || a.ligne;
            if (t.type && !v.type) { poser(v, t); m.fixes.add(a.nom); }
            else if (v.type && !t.type && !t.inline) poser(t, v);
            else if (final && t.type && v.type && t.type !== v.type) signaler('attention', `« ${a.nom} » est de type ${v.type}, mais « ${f.nom} » attend ${t.type}.`, e.ligne);
            if (!v.de) v.de = t.de; if (!t.de) t.de = v.de;
            if (!v.dim) v.dim = t.dim; if (!t.dim) t.dim = v.dim;
          }
        }
      });
      return resultat(f);
    }
    const resultat = f => f.retour ? f.retour.k : f.deduit;
    function typer(e) {
      switch (e.t) {
        case 'num': return e.v.includes('.') ? 'reel' : 'entier';
        case 'str': return e.v.length === 1 ? 'caractere' : 'chaine';
        case 'bool': return 'booleen';
        case 'var': utiliser(e.nom, e.ligne); return vue(e.nom).k;
        case 'idx': {
          for (const x of [e.i, e.j]) if (x) { typer(x); indice(x, 'entier'); }
          const v = vue(e.base.nom);
          if (!v.k && e.j) v.k = 'tableau';
          utiliser(e.base.nom, e.ligne);
          if (v.k === 'tableau') dimension(e, v);
          else if (final && e.j && v.k) signaler('erreur', `« ${e.base.nom} » n'est pas une matrice.`, e.ligne);
          if (!v.k && m.defs.get(e.base.nom) === 'entier') v.k = 'chaine';
          return v.k === 'tableau' ? v.de : estTxt(v.k) ? 'caractere' : undefined;
        }
        case 'champ': return champ(e);
        case 'neg': indice(e.e, 'entier'); return typer(e.e);
        case 'non': typer(e.e); indice(e.e, 'booleen'); return 'booleen';
        case 'dans': {
          let k; typer(e.e);
          for (const it of e.items) for (const x of it) k = k || typer(x);
          indice(e.e, k); return 'booleen';
        }
        case 'cmp': {
          const a = typer(e.g), b = typer(e.d);
          indice(e.g, b); indice(e.d, a);
          if (final && (estRec(a) || estRec(b))) signaler('erreur', 'Deux enregistrements ne se comparent pas : compare un champ, par exemple e.nom = x.', e.ligne);
          else if (final && a && b && a !== b && !(estNum(a) && estNum(b)) && !(estTxt(a) && estTxt(b)))
            signaler('erreur', `Comparaison impossible entre ${nomK(a)} et ${nomK(b)}.`, e.ligne);
          return 'booleen';
        }
        case 'bin': {
          const a = typer(e.g), b = typer(e.d);
          if (e.op === 'ET' || e.op === 'OU') { indice(e.g, 'booleen'); indice(e.d, 'booleen'); return 'booleen'; }
          if (e.op === '+') {
            indice(e.g, b === 'caractere' ? 'chaine' : b); indice(e.d, a === 'caractere' ? 'chaine' : a);
            if (estTxt(a) && estTxt(b)) return 'chaine';
            if (final && a && b && estTxt(a) !== estTxt(b)) signaler('erreur', 'On ne peut pas additionner un texte et un nombre : utilise Convch(…) pour convertir le nombre.', e.ligne);
            if (estTxt(a) || estTxt(b)) return 'chaine';
          } else if (e.op === '*' && (estTxt(a) || estTxt(b))) { // "ab" * 3 : répétition
            const [autre, x] = estTxt(a) ? [b, e.d] : [a, e.g];
            if (final && autre && autre !== 'entier') signaler('erreur', 'Une chaîne se multiplie seulement par un entier : "ab" * 3 donne "ababab".', e.ligne);
            indice(x, 'entier'); return 'chaine';
          } else {
            indice(e.g, 'entier'); indice(e.d, 'entier');
            if (final && [a, b].some(k => k && !estNum(k))) signaler('erreur', `L'opération « ${e.op} » a besoin de deux nombres.`, e.ligne);
          }
          if (e.op === '/') return 'reel';
          if (e.op === 'DIV' || e.op === 'MOD') return 'entier';
          return a === 'reel' || b === 'reel' ? 'reel' : a && b ? 'entier' : a || b;
        }
        case 'appel': return appel(e, false);
      }
    }
    const condition = e => {
      const k = typer(e); indice(e, 'booleen');
      if (final && k && k !== 'booleen') signaler('erreur', 'Une condition doit être vraie ou fausse, par exemple « x > 0 ».', e.ligne);
    };
    function corps(l) {
      for (const s of l) switch (s.t) {
        case 'ecrire':
          s.types = s.args.map(typer);
          if (final && s.types.some(estRec)) signaler('erreur', 'Un enregistrement ne s\'affiche pas en une fois : écris ses champs, par exemple Ecrire(e.nom, e.moyenne).', s.ligne);
          break;
        case 'ouvrir': {
          const k = typer(s.chemin), v = vue(s.f.nom), texte = !s.mode.includes('b'); indice(s.chemin, 'chaine');
          if (final && k && !estTxt(k)) signaler('erreur', 'Le nom du fichier est un texte, par exemple "eleves.txt".', s.ligne);
          if (!m.defs.has(s.f.nom)) m.defs.set(s.f.nom, 'entier');
          v.ligne = v.ligne || s.ligne; if (!v.k) v.k = 'fichier';
          if (v.k === 'fichier' && v.texte === undefined) { v.texte = texte; if (texte) v.de = 'chaine'; }
          if (final && v.k !== 'fichier') signaler('erreur', `« ${s.f.nom} » est de type ${nomK(v.k)}, pas un fichier : change son type dans le TDO.`, s.ligne);
          else if (final && !!v.texte !== texte) signaler('erreur', v.texte ? `« ${s.f.nom} » est un fichier texte : son mode est "r", "w" ou "a".` : `« ${s.f.nom} » est un fichier de données : son mode est "rb", "wb" ou "ab".`, s.ligne);
          break;
        }
        case 'fermer': fichier(s.f); break;
        case 'lireF': {
          const v = fichier(s.f);
          for (const c of s.cibles) {
            cible(c, v.texte ? 'chaine' : v.de); if (!v.texte && !v.de) fusion(v, 'de', cleType(m, c), false);
            if (final && v.texte && !estTxt(cleType(m, c))) signaler('erreur', `Un fichier texte donne une chaîne : lis-la dans une chaîne, puis convertis-la avec Valeur(…).`, s.ligne);
          }
          if (final && s.parLigne && !v.texte) signaler('erreur', `« Lire_ligne » est réservé aux fichiers texte : écris Lire(${s.f.nom}, x).`, s.ligne);
          if (final && !s.parLigne && v.texte && s.cibles.length > 1) signaler('erreur', `Lire(${s.f.nom}, ch) lit tout le fichier texte dans un seul objet. Pour une ligne : Lire_ligne(${s.f.nom}, ch).`, s.ligne);
          s.texte = v.texte; break;
        }
        case 'ecrireF': {
          const v = fichier(s.f), k = s.e ? typer(s.e) : 'chaine';
          if (v.texte) {
            if (s.e) indice(s.e, 'chaine');
            if (final && k && !estTxt(k)) signaler('erreur', estRec(k) ? 'Dans un fichier texte, on écrit des chaînes : écris les champs un par un.' : 'Dans un fichier texte, on écrit une chaîne : utilise Convch(…) pour convertir le nombre.', s.ligne);
          } else {
            fusion(v, 'de', k, true, s.f.nom, s.ligne, !!v.type);
            if (final && s.nl) signaler('erreur', `Un fichier de données n'a pas de lignes : écris Ecrire(${s.f.nom}, x).`, s.ligne);
          }
          s.texte = v.texte; break;
        }
        case 'lire':
          for (const c of s.cibles) {
            cible(c);
            if (final && estRec(cleType(m, c))) signaler('erreur', 'Un enregistrement se lit champ par champ, par exemple Lire(e.nom).', s.ligne);
            else if (final && !cleType(m, c) && !vue(racine(c)).champs) signaler('attention', `Précise le type de « ${racine(c)} » dans le TDO : je ne peux pas le deviner.`, s.ligne);
          }
          break;
        case 'aff': {
          const k = typer(s.e); cible(s.c, k); s.k = k;
          if (!k) indice(s.e, cleType(m, s.c));
          break;
        }
        case 'si': s.cas.forEach(c => { condition(c.cond); corps(c.corps); }); if (s.sinon) corps(s.sinon.corps); break;
        case 'selon': {
          let k; typer(s.e);
          for (const c of s.cas) { for (const it of c.items) for (const x of it) k = k || typer(x); corps(c.corps); }
          indice(s.e, k); if (s.sinon) corps(s.sinon.corps); break;
        }
        case 'pour':
          for (const x of [s.deb, s.fin]) { const k = typer(x); indice(x, 'entier'); if (final && k && k !== 'entier') signaler('erreur', 'Les bornes du « Pour » doivent être des entiers.', s.ligne); }
          cible({ t: 'var', nom: s.v, ligne: s.ligne }, 'entier'); corps(s.corps); break;
        case 'tq': {
          // Tant que NON Fin_fichier(f) [ET …] Faire, avec une lecture de f en premier
          const et = e => e.t === 'bin' && e.op === 'ET' ? [...et(e.g), ...et(e.d)] : [e], c = et(s.cond), p = s.corps[0];
          const ff = c.filter(e => e.t === 'non' && e.e.t === 'appel' && !fcts.has(e.e.nom) && sansAccent(e.e.nom) === 'fin_fichier' && e.e.args.length === 1);
          if (ff.length === 1 && p && p.t === 'lireF' && p.f.nom === ff[0].e.args[0].nom && (p.parLigne || !vue(p.f.nom).texte)) {
            ff[0].e.ok = true; s.ff = { cond: c, ici: ff[0], texte: vue(p.f.nom).texte };
            if (final && s.ff.texte && p.cibles[0].t === 'var' && premiere(l.slice(l.indexOf(s) + 1), p.cibles[0].nom) === 'lu')
              signaler('attention', `Après la boucle, « ${p.cibles[0].nom} » est vide en Python : garde la ligne utile dans un autre objet.`, s.ligne);
          }
        } // suite commune
        condition(s.cond); corps(s.corps); break;
        case 'repeter': corps(s.corps); condition(s.cond); break;
        case 'retourner':
          { const k = typer(s.e); if (m.retour) indice(s.e, m.retour.k);
            if (k && (!m.deduit || m.deduit === 'entier' && k === 'reel' || m.deduit === 'caractere' && k === 'chaine')) m.deduit = k;
            if (final && m.genre !== 'FONCTION') signaler('erreur', '« Retourner » est réservé aux fonctions.', s.ligne);
            else if (final && k && m.retour && k !== m.retour.k && !(estNum(k) && m.retour.k === 'reel') && !(estTxt(k) && m.retour.k === 'chaine'))
              signaler('attention', `« ${m.nom} » doit retourner ${nomK(m.retour.k)}, pas ${nomK(k)}.`, s.ligne); }
          break;
        case 'proc': appel(s.appel, true); break;
      }
    }
    // Un tableau sans type choisi prend le seul type du TDNT qui lui convient
    function attribuer() {
      const conv = (v, t) => !v.de || v.de === t.de || v.de === 'entier' && t.de === 'reel' || v.de === 'caractere' && t.de === 'chaine';
      for (m of modules) for (const [nom, v] of m.env) {
        if (v.champs && (!v.k || v.k === 'tableau' && !v.de)) { // type d'enregistrement reconnu par ses champs
          const c = [...types.values()].filter(t => t.genre === 'enregistrement' && [...v.champs.keys()].every(x => t.champs.has(x)));
          const s = c.length ? c : [...types.values()].filter(t => t.genre === 'enregistrement' && [...v.champs.keys()].some(x => t.champs.has(x))); // un champ mal écrit
          if (s.length === 1) v[v.k ? 'de' : 'k'] = 'rec:' + s[0].nom;
        }
        if (v.k === 'fichier' && !v.texte && !v.type) {
          const c = [...types.values()].filter(t => t.genre === 'fichier' && !t.texte && conv(v, t)), e = c.filter(t => t.de === v.de), t = e.length === 1 ? e[0] : c.length === 1 ? c[0] : null;
          if (t) { poser(v, t); m.fixes.add(nom); }
        }
        if (v.k !== 'tableau' || v.type || v.inline) continue;
        const c = [...types.values()].filter(t => t.dim === (v.dim || 1) && (!v.de || v.de === t.de || v.de === 'entier' && t.de === 'reel' || v.de === 'caractere' && t.de === 'chaine'));
        const exacts = c.filter(t => t.de === v.de), t = exacts.length === 1 ? exacts[0] : !exacts.length && c.length === 1 ? c[0] : null;
        if (t) { poser(v, t); m.fixes.add(nom); }
      }
    }
    for (let tour = 0; tour < 9; tour++) { final = tour === 8; if (tour > 3 && tour < 8) attribuer(); for (m of modules) corps(m.corps); }
    for (m of modules) for (const [nom, v] of m.env) if (v.champs && !estRec(v.k === 'tableau' ? v.de : v.k)) {
      if (v.k && v.k !== 'tableau') continue;
      const c = [...types.values()].filter(t => t.genre === 'enregistrement' && [...v.champs.keys()].every(x => t.champs.has(x))), quoi = v.k ? `« ${nom} » contient des enregistrements` : `« ${nom} » est un enregistrement`;
      problemes.push(c.length ? { gravite: 'erreur', ligne: v.ligne, message: `${quoi} : choisis son type dans le TDO (${c.map(t => t.nom).join(' ou ')}).` }
        : { gravite: 'erreur', ligne: v.ligne, tdnt: { genre: 'enregistrement', champs: [...v.champs].map(([x, k]) => [x, k || 'chaine']) }, message: `${quoi} : déclare d'abord son type dans le TDNT, avec ${v.champs.size > 1 ? 'les champs' : 'le champ'} ${[...v.champs.keys()].join(', ')}.` });
    } else if (v.k === 'fichier' && !v.texte && !v.type && m.defs.has(nom) && m.defs.get(nom) !== 'param') {
      const c = [...types.values()].filter(t => t.genre === 'fichier' && !t.texte);
      if (!v.de && !c.length) problemes.push({ gravite: 'erreur', ligne: v.ligne || m.ligne, message: `Je ne connais pas le type des éléments de « ${nom} » : déclare un type dans le TDNT, par exemple Fiche = Fichier de Entier.` });
      else problemes.push({ gravite: 'erreur', ligne: v.ligne || m.ligne, tdnt: !c.some(t => t.de === v.de) && v.de && { genre: 'fichier', de: v.de },
        message: `« ${nom} » est un fichier de données : ` + (c.some(t => t.de === v.de) || !v.de ? `choisis son type dans le TDO (${c.map(t => t.nom).join(' ou ')}).` : `déclare d'abord un type dans le TDNT, par exemple Fiche = Fichier de ${nomK(v.de)}.`) });
    }
    for (m of modules) { // fichier jamais fermé, ligne lue comparée avec son retour à la ligne
      const ouverts = new Map(), suivis = new Set(), lignes = new Set(), changes = new Set(), comp = [];
      visite(m.corps, o => {
        if (o.t === 'ouvrir') ouverts.set(o.f.nom, o.ligne); else if (o.t === 'fermer') suivis.add(o.f.nom);
        else if (o.t === 'appel' && fcts.has(o.nom)) for (const a of o.args) { if (a.t === 'var') suivis.add(a.nom); }
        else if (o.t === 'lireF' && o.parLigne && o.cibles[0].t === 'var') lignes.add(o.cibles[0].nom);
        else if (o.t === 'aff' && o.c.t === 'var') changes.add(o.c.nom);
        else if (o.t === 'cmp' && (o.op === '=' || o.op === '≠')) for (const [a, b] of [[o.g, o.d], [o.d, o.g]]) if (a.t === 'var' && !(b.t === 'str' && b.v === '')) comp.push([a.nom, o.ligne]);
      });
      for (const [f, l] of ouverts) if (!suivis.has(f) && m.defs.get(f) !== 'param') signaler('attention', `Le fichier « ${f} » n'est jamais fermé : ajoute Fermer(${f}).`, l);
      for (const [n, l] of comp) if (lignes.has(n) && !changes.has(n)) signaler('conseil', `« ${n} » garde le retour à la ligne lu dans le fichier. Enlève-le avant de comparer : ${n} ← Sous_chaine(${n}, 0, Long(${n}) - 1).`, l);
    }
    for (m of modules) for (const [nom, v] of m.env) if (v.k === 'tableau' && !v.type && !(v.champs && !v.de)) {
      const q = m.params.find(x => x.nom === nom), quoi = v.dim === 2 ? 'une matrice' : 'un tableau', dims = v.dim === 2 ? '10 * 10' : '20';
      const c = [...types.values()].filter(t => t.dim === (v.dim || 1) && (!estRec(v.de) || t.de === v.de));
      if (q) { if (v.inline) signaler('attention', `Déclare plutôt le type de « ${nom} » dans le TDNT, puis écris son nom dans l'entête, par exemple ${nom} : ${v.dim === 2 ? 'Mat' : 'Tab'}.`, m.ligne); }
      else if (m.defs.get(nom) !== 'entier') problemes.push({ gravite: 'erreur', ligne: v.ligne || m.ligne, tdnt: !c.length && { genre: 'tableau', dim: v.dim || 1, de: v.de || 'entier' },
        message: c.length ? `« ${nom} » est ${quoi} : choisis son type dans le TDO (${c.map(t => t.nom).join(' ou ')}).` : `« ${nom} » est ${quoi} : déclare d'abord un type dans le TDNT, par exemple ${v.dim === 2 ? 'Mat' : 'Tab'} = Tableau de ${dims} ${v.de ? nomK(v.de) : 'Entier'}.` });
    }
    const lu = (l, n) => l.some(s => s.t === 'lire' && s.cibles.some(c => c.nom === n) || [s.corps, s.sinon && s.sinon.corps, ...(s.cas || []).map(c => c.corps)].some(b => b && lu(b, n)));
    const contient = l => l.some(s => s.t === 'retourner' || [s.corps, s.sinon && s.sinon.corps, ...(s.cas || []).map(c => c.corps)].some(x => x && contient(x)));
    for (m of modules) {
      for (const q of m.params) {
        const vq = m.env.get(q.nom), tab = vq.k === 'tableau' || estRec(vq.k);
        if (vq.k === 'fichier' && !(q.adr && m.genre === 'FONCTION' && q.remplace)) continue; // lire ou écrire avance dans le fichier : @ accepté, jamais imposé
        if (q.adr && !q.modifie) problemes.push({ gravite: 'conseil', ligne: m.ligne, adr: { nom: q.nom, mettre: false }, message: `Pas besoin de « @ » pour « ${q.nom} » : « ${m.nom} » ne change pas sa valeur.` });
        else if (q.adr && m.genre === 'FONCTION' && !tab) signaler('erreur', `Une fonction retourne un seul résultat : enlève le « @ » de « ${q.nom} », ou écris une procédure.`, m.ligne);
        else if (!q.adr && (tab && q.modifie || lu(m.corps, q.nom))) problemes.push({ gravite: 'conseil', ligne: m.ligne, adr: { nom: q.nom, mettre: true }, message: `« ${m.nom} » change « ${q.nom} » : ajoute « @ » pour que le programme appelant reçoive la nouvelle valeur.` });
      }
      if (m.genre === 'FONCTION' && !contient(m.corps)) signaler('erreur', `La fonction « ${m.nom} » ne contient aucun « Retourner ».`, m.ligne);
    }
    problemes.sort((a, b) => a.ligne - b.ligne);
    return problemes;
  }
  function cleType(m, c) {
    if (c.t === 'champ') {
      const kb = cleType(m, c.base), v = m.env.get(racine(c)) || {}, t = estRec(kb) && m.types.get(sansAccent(kb.slice(4)));
      return t ? t.champs.get(c.champ) : v.champs && v.champs.get(c.champ);
    }
    const v = m.env.get(c.t === 'idx' ? c.base.nom : c.nom) || {};
    return c.t === 'idx' ? (v.k === 'tableau' ? v.de : null) : v.k;
  }

  // ---------- Génération Python ----------
  // executable = true : même programme, avec saisie asynchrone et bouton Arrêter
  // pas = true : en plus, une pause _p / _c avant chaque instruction (exécution pas à pas)
  function generer(modules, executable, pas) {
    const lignes = [], carte = [], aussi = {}, imports = new Set(), fcts = new Map(modules.filter(m => m.genre !== 'ALGO').map(m => [m.nom, m]));
    let m, niv = 0, boucles = 0; // boucles : lectures de fichier imbriquées
    const INIT = { reel: 'float()', booleen: 'bool()', chaine: 'str()', caractere: 'str()' };
    const vide = k => estRec(k) ? `dict(${[...m.types.get(sansAccent(k.slice(4))).champs].map(([c, t]) => `${c}=${INIT[t] || 'int()'}`).join(', ')})` : INIT[k] || 'int()';
    const PICKLE = 'from pickle import load, dump';
    const out = (s, l) => { lignes.push('    '.repeat(niv) + s); carte.push(l || 0); };
    const PREC = { OU: 1, ET: 2, '+': 5, '-': 5, '*': 6, '/': 6, DIV: 6, MOD: 6 };
    const texte = v => JSON.stringify(v.replace(/\\n/g, '\n').replace(/\\t/g, '\t')); // "\n" = retour à la ligne
    const OPS = { OU: 'or', ET: 'and', DIV: '//', MOD: '%', '=': '==', '≠': '!=', '≤': '<=', '≥': '>=' };
    const x = (e, min) => { const [s, p] = ex(e); return p < (min || 0) ? `(${s})` : s; };
    function dans(e, items) {
      const simples = items.filter(i => i.length === 1), parts = [];
      for (const i of items) if (i.length === 2) parts.push([`${x(i[0], 5)} <= ${x(e, 5)} <= ${x(i[1], 5)}`, 4]);
      if (simples.length === 1) parts.push([`${x(e, 5)} == ${x(simples[0][0], 5)}`, 4]);
      else if (simples.length) parts.push([`${x(e, 5)} in [${simples.map(i => x(i[0])).join(', ')}]`, 4]);
      return parts.length === 1 ? parts[0] : [parts.map(q => q[0]).join(' or '), 1];
    }
    function ex(e) {
      switch (e.t) {
        case 'num': return [e.v.replace(/^0+(?=\d)/, ''), 9];
        case 'str': return [texte(e.v), 9];
        case 'bool': return [e.v ? 'True' : 'False', 9];
        case 'var': return [e.nom, 9];
        case 'idx': return [`${e.base.nom}[${x(e.i)}]` + (e.j ? `[${x(e.j)}]` : ''), 9];
        case 'champ': return [`${x(e.base)}["${e.champ}"]`, 9];
        case 'neg': return ['-' + x(e.e, 7), 7];
        case 'non': return ['not ' + x(e.e, 3), 3];
        case 'dans': return dans(e.e, e.items);
        case 'cmp': return [`${x(e.g, 5)} ${OPS[e.op] || e.op} ${x(e.d, 5)}`, 4];
        case 'bin': { const q = PREC[e.op]; return [`${x(e.g, q)} ${OPS[e.op] || e.op} ${x(e.d, q + 1)}`, q]; }
        case 'appel': {
          if (fcts.has(e.nom)) { const f = fcts.get(e.nom), s = `${e.nom}(${e.args.filter((a, i) => !(rendu(f, f.params[i]) && f.params[i].sortie)).map(a => x(a)).join(', ')})`; return executable ? [`(await ${s})`, 9] : [s, 9]; }
          if (sansAccent(e.nom) === 'fin_fichier') return [`_fin(${x(e.args[0])})`, 9];
          const f = PREDEF[sansAccent(e.nom)];
          if (f.imp) imports.add(f.imp);
          return [f.py(...e.args.map((a, i) => x(a, f.prim && (i === 0 || f === PREDEF.pos && i === 1) ? 9 : 0))), f.prec || 9];
        }
      }
    }
    const fin1 = (e, s) => { // borne incluse -> borne exclue
      if (e.t === 'num') return String(Number(e.v) + s);
      if (e.t === 'bin' && e.d.t === 'num' && (e.op === (s > 0 ? '-' : '+')) && e.d.v === '1') return x(e.g);
      if (e.t === 'bin' && e.d.t === 'num' && /^\d+$/.test(e.d.v) && (e.op === '+' || e.op === '-')) { // n - 2 + 1 -> n - 1
        const k = (e.op === '+' ? 1 : -1) * e.d.v + s; return x({ ...e, op: k > 0 ? '+' : '-', d: { ...e.d, v: String(Math.abs(k)) } });
      }
      return s > 0 ? `${x(e, 5)} + 1` : `${x(e, 5)} - 1`;
    };
    const pause = l => { if (pas) out(`await _p(${l})`, l); };
    const cond = (e, l) => pas ? `await _c(${l}, ${x(e)})` : x(e);
    function suite(l) {
      for (let i = 0; i < l.length; i++) {
        const s = l[i], t = l[i + 1];
        // Ecrire suivi de Lire -> un seul input("message")
        const colle = t && s.t === 'ecrire' && !s.nl && s.args.length && t.t === 'lire';
        if (colle && executable) instr({ ...s, reste: s.reste || '' });
        else if (colle) { instr(t, invite(s)); aussi[lignes.length - t.cibles.length] = s.ligne; i++; }
        else instr(s);
      }
    }
    // Message de input() : même texte que print, avec ses espaces entre les éléments
    function invite(s) {
      const parts = [];
      s.args.forEach((e, i) => {
        const txt = e.t === 'str' ? e.v : null, prec = parts[parts.length - 1];
        if (txt !== null) { const v = (i ? ' ' : '') + txt; if (prec && prec.txt !== undefined) prec.txt += v; else parts.push({ txt: v }); return; }
        if (i) { if (prec.txt !== undefined) prec.txt += ' '; else parts.push({ txt: ' ' }); }
        parts.push({ code: estTxt(s.types[i]) ? (s.args.length > 1 ? x(e, 5) : x(e)) : `str(${x(e)})` });
      });
      if (s.reste) { const d = parts[parts.length - 1]; if (d.txt !== undefined) d.txt += s.reste; else parts.push({ txt: s.reste }); }
      return parts.map(q => q.code || texte(q.txt)).join(' + ');
    }
    function bloc(l, tic, ligne) {
      niv++;
      if (tic && executable) out('await _t()');
      if (ligne) pause(ligne);
      if (!l.length) out('pass'); else suite(l);
      niv--;
    }
    function instr(s, message) {
      const l = s.ligne;
      if (['ecrire', 'lire', 'aff', 'selon', 'retourner', 'proc', 'ouvrir', 'fermer', 'lireF', 'ecrireF'].includes(s.t)) pause(l);
      switch (s.t) {
        case 'ecrire': {
          const a = s.args.map(e => x(e));
          if (s.reste !== null) a.push(`end=${texte(s.reste)}`);
          else if (!s.nl && REGLAGES.ecrireSansRetour) a.push('end=""');
          return out(`print(${a.join(', ')})`, l);
        }
        case 'lire':
          return s.cibles.forEach((c, i) => {
            const k = cleType(m, c), lu = executable ? 'await _lire()' : `input(${!i && message || ''})`;
            out(`${x(c)} = ${k === 'entier' ? `int(${lu})` : k === 'reel' ? `float(${lu})` : k === 'booleen' ? `${executable ? '(await _lire())' : lu} == "True"` : lu}`, l);
          });
        case 'aff': {
          let v = x(s.e);
          if (s.e.t === 'appel' && !fcts.has(s.e.nom) && sansAccent(s.e.nom) === 'valeur' && cleType(m, s.c) === 'reel') v = v.replace(/^int/, 'float');
          if (estRec(s.k) && ['var', 'idx'].includes(s.e.t)) v += '.copy()'; // sinon les deux noms désigneraient le même enregistrement
          return out(`${x(s.c)} = ${v}`, l);
        }
        case 'si':
          s.cas.forEach((c, i) => { out(`${i ? 'elif' : 'if'} ${cond(c.cond, c.ligne)}:`, c.ligne); bloc(c.corps); });
          if (s.sinon) { out('else:', s.sinon.ligne); bloc(s.sinon.corps); }
          return;
        case 'selon': {
          // valeurs simples -> case 2 | 3 ; intervalle -> case _ if 4 <= x <= 6
          const v = s.e.t === 'var' ? '_' : '_v', sujet = s.e.t === 'var' ? s.e : { t: 'var', nom: '_v' };
          const simple = e => e.t === 'num' || e.t === 'str' || e.t === 'neg' && e.e.t === 'num' || e.t === 'bool' && s.e.t !== 'idx';
          out(`match ${x(s.e)}:`, l); niv++;
          for (const c of s.cas) {
            const direct = c.items.every(i => i.length === 1 && simple(i[0]));
            out(direct ? `case ${c.items.map(i => x(i[0])).join(' | ')}:` : `case ${v} if ${dans(sujet, c.items)[0]}:`, c.ligne);
            bloc(c.corps);
          }
          if (s.sinon) { out('case _:', s.sinon.ligne); bloc(s.sinon.corps); }
          niv--; return;
        }
        case 'pour': {
          const f = fin1(s.fin, s.pas > 0 ? 1 : -1), d = x(s.deb);
          out(`for ${s.v} in range(${s.pas !== 1 ? `${d}, ${f}, ${s.pas}` : d === '0' ? f : `${d}, ${f}`}):`, l);
          return bloc(s.corps, true, l);
        }
        case 'ouvrir': return out(`${x(s.f)} = open(${s.chemin.t === 'str' ? JSON.stringify(s.chemin.v) : x(s.chemin)}, "${s.mode}")`, l);
        case 'fermer': return out(`${x(s.f)}.close()`, l);
        case 'lireF':
          if (!s.texte && !executable) imports.add(PICKLE);
          return s.cibles.forEach(c => out(`${x(c)} = ${s.texte ? `${x(s.f)}.${s.parLigne ? 'readline' : 'read'}()` : `load(${x(s.f)})`}`, l));
        case 'ecrireF':
          if (!s.texte && !executable) imports.add(PICKLE);
          return out(!s.texte ? `dump(${x(s.e)}, ${x(s.f)})` : `${x(s.f)}.write(${[s.e && !(s.nl && s.e.t === 'str' && !s.e.v) ? x(s.e, s.nl ? 5 : 0) : '', s.nl ? '"\\n"' : ''].filter(Boolean).join(' + ')})`, l);
        case 'tq':
          if (s.ff && !executable) return jusquaFin(s, l);
          out(`while ${cond(s.cond, l)}:`, l); return bloc(s.corps, true);
        case 'repeter':
          // Le corps est écrit une fois avant la boucle : Répéter s'exécute toujours au moins une fois
          suite(s.corps);
          out(`while not (${cond(s.cond, s.ligneFin)}):`, s.ligneFin);
          return bloc(s.corps, true);
        case 'retourner': return out(`return ${x(s.e)}`, l);
        case 'proc': {
          const f = fcts.get(s.appel.nom), r = s.appel.args.filter((a, i) => rendu(f, f.params[i])).map(a => x(a));
          if (r.length) return out(`${r.join(', ')} = ${x(s.appel)}`, l); // n = saisir()
          return out(x(s.appel).replace(/^\((await .*)\)$/, '$1'), l);
        }
      }
    }
    // Python n'a pas de Fin_fichier : formes du document officiel d'implémentation
    function jusquaFin(s, l) {
      const p = s.corps[0], suitB = s.corps.slice(1), c = x(p.cibles[0]);
      if (s.ff.texte && s.ff.cond.length === 1) { // ligne vide = fin du fichier texte
        instr(p); out(`while ${c} != "":`, l);
        niv++; suite(suitB); instr(p); niv--; return;
      }
      const fini = 'fin_fichier' + (boucles ? boucles + 1 : ''); boucles++;
      out(`${fini} = False`, l);
      out(`while ${s.ff.cond.map(e => e === s.ff.ici ? 'not ' + fini : x(e, 2)).join(' and ')}:`, l); niv++;
      if (s.ff.texte) {
        instr(p); out(`if ${c} == "":`, l); niv++; out(`${fini} = True`, l); niv--; out('else:', l); bloc(suitB);
      } else {
        out('try:', l); bloc(s.corps); out('except EOFError:', l); niv++; out(`${fini} = True`, l); niv--;
      }
      niv--; boucles--;
    }
    m = modules.find(q => q.genre === 'ALGO');
    for (const [nom, e] of m.constantes) out(`${nom} = ${x(e)}`, 0);
    if (m.constantes.size) out('');
    for (m of [...modules.filter(q => q.genre !== 'ALGO'), ...modules.filter(q => q.genre === 'ALGO')]) {
      const fn = m.genre !== 'ALGO';
      if (fn) { out(`${executable ? 'async ' : ''}def ${m.nom}(${m.params.filter(q => !(rendu(m, q) && q.sortie)).map(q => q.nom).join(', ')}):`, m.ligne); niv++; }
      let rien = true;
      if (fn) for (const [nom, e] of m.constantes) { out(`${nom} = ${x(e)}`, m.ligne); rien = false; }
      for (const [nom, v] of m.env) if (v.k === 'tableau' && !['param', 'entier'].includes(m.defs.get(nom))) {
        imports.add('from numpy import array');
        const init = vide(v.de);
        if (estRec(v.de)) { // une boucle, pas « * n » : chaque case a son propre enregistrement
          out(`${nom} = array([${v.m ? `[${init} for j in range(${v.m})]` : init} for i in range(${v.n})])`, m.ligne); rien = false; continue;
        }
        out(`${nom} = array(${v.m ? `[[${init}] * ${v.m}]` : `[${init}]`} * ${v.n}${init === 'str()' ? ', dtype=object' : ''})`, m.ligne);
        rien = false;
      } else if (estRec(v.k) && v.init && m.defs.get(nom) !== 'param') { out(`${nom} = ${vide(v.k)}`, m.ligne); rien = false; }
      suite(m.corps);
      if (m.genre !== 'FONCTION') pause(m.ligneFin);
      const rendus = fn ? m.params.filter(q => rendu(m, q)).map(q => q.nom) : [];
      if (rendus.length) out(`return ${rendus.join(', ')}`, m.ligneFin);
      if (fn && !m.corps.length && rien && !pas) out('pass', m.ligne);
      if (fn) { niv = 0; out(''); }
    }
    const tete = [...imports].sort(); if (tete.length) tete.push('');
    return { code: [...tete, ...lignes].join('\n') + '\n', carte: [...tete.map(() => 0), ...carte], aussi: [...tete.map(() => 0), ...lignes.map((_, i) => aussi[i] || 0)], numpy: imports.has('from numpy import array') };
  }

  /* choix : { "module|objet": { k } ou { type } } = types choisis dans le TDO ("" = programme principal)
     tdnt : lignes « Nom = Tableau de … » */
  function traduire(source, choix, tdnt) {
    const { types, etat } = lireTdnt(tdnt);
    let modules;
    try { modules = parser(source, types); } catch (e) {
      if (!(e instanceof ErreurAlgo)) throw e;
      return { ok: false, problemes: [{ gravite: 'erreur', message: e.message, ligne: e.ligne, algo: e.algo }], tdo: null, tdnt: etat, python: null };
    }
    const problemes = analyser(modules, choix || {}, types);
    const tdo = modules.map(m => ({
      module: cleModule(m), titre: m.genre === 'ALGO' ? 'Programme principal' : m.nom,
      tableau: modules.length === 1 ? 'TDO' : m.genre === 'ALGO' ? 'TDOG' : 'TDOL',
      objets: [...[...m.env].filter(([n, v]) => m.defs.has(n) || v.k === 'tableau').map(([nom, v]) => ({
        nom, cst: v.cst, cle: v.cle, k: estRec(v.k) ? 'enregistrement' : v.k === 'fichier' && v.texte && !v.type ? 'fichier_texte' : v.k || null, de: v.de || null, n: v.n || null, m: v.m || null, dim: v.dim || 1, type: estRec(v.k) ? v.k.slice(4) : v.type || null,
        param: m.defs.get(nom) === 'param', adr: (m.params.find(q => q.nom === nom) || {}).adr, choisi: !!v.choisi
      })), ...(m.genre === 'ALGO' ? modules.filter(f => f.genre !== 'ALGO').map(f => ({ nom: f.nom, module: f.genre === 'FONCTION' ? 'Fonction' : 'Procédure' })) : [])]
    }));
    const ok = !problemes.some(q => q.gravite === 'erreur');
    return { ok, problemes, tdo, tdnt: etat, python: ok ? generer(modules, false) : null, exec: ok ? generer(modules, true) : null, pas: ok ? generer(modules, true, true) : null };
  }

  // Types déduits des modules écrits sans types : { nom: { params: [type], retour } }
  function deduire(source, choix, tdnt) {
    const { types } = lireTdnt(tdnt), modules = parser(source, types, true), r = {};
    analyser(modules, choix || {}, types);
    const nomType = v => v.type || TYPES[v.k] || (estRec(v.k) ? v.k.slice(4) : v.k === 'fichier' && v.texte ? 'Fichier texte' : null);
    for (const m of modules) if (m.genre !== 'ALGO') r[m.nom] = { params: m.params.map(q => nomType(m.env.get(q.nom))), retour: TYPES[m.deduit] || (estRec(m.deduit) ? m.deduit.slice(4) : null) };
    return r;
  }

  const api = { traduire, deduire, lireTdnt, proposerType, lireConstante, texteConstante, estReserve: n => RESERVES.has(n), estRec, FICHIERS, typeSimple, estMotCle, sansAccent, compact, distance, TYPES, PREDEF, REGLAGES, ErreurAlgo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Traducteur = api;
})(typeof self !== 'undefined' ? self : this);

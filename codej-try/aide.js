/* Bande d'aide : rôle et syntaxe des mots de l'algorithme, propositions pour un mot incomplet ou faux */
(function (root) {
  'use strict';
  const T = typeof module !== 'undefined' && module.exports ? require('./traducteur.js') : root.Traducteur;
  // m : mot, re : écriture sans accent, s : syntaxe, r : rôle, x : exemple, f : fonction, py : mots Python qui mènent à ce mot
  const MOTS = [
    { m: 'Algorithme', s: 'Algorithme Nom', r: 'Première ligne : donne le nom du programme, en un seul mot.' },
    { m: 'Début', re: 'debut', s: 'Début … Fin', r: 'Commence le traitement.' },
    { m: 'Fin', s: 'Début … Fin', r: 'Termine le programme ou le module.' },
    { m: 'Ecrire', re: 'ecrire', s: 'Ecrire("Message", Objet)', r: 'Affiche, puis va à la ligne. Pour rester sur la ligne : Ecrire(x, " ") ou Ecrire(x, end="-").', f: 1, py: 'print afficher' },
    { m: 'Ecrire_nl', re: 'ecrire_nl', s: 'Ecrire_nl("Message", Objet)', r: 'Affiche, puis va à la ligne (comme Ecrire).', f: 1 },
    { m: 'Lire', s: 'Lire(Objet)   ou   Lire(f, Objet)', r: 'Demande une valeur au clavier, ou la lit dans le fichier f.', f: 1, py: 'input saisir' },
    { m: 'Si', s: 'Si Condition Alors … Sinon … FinSi', r: 'Exécute un traitement seulement si la condition est vraie.', py: 'if' },
    { m: 'Alors', s: 'Si Condition Alors', r: 'Se place après la condition du Si.', py: 'then' },
    { m: 'Sinon', s: 'Si Condition Alors … Sinon … FinSi', r: 'Traitement si la condition est fausse.', py: 'else' },
    { m: 'Sinon Si', re: 'sinon[ _]*si', s: 'Sinon Si Condition Alors', r: 'Teste une autre condition si la précédente est fausse.', py: 'elif' },
    { m: 'FinSi', re: 'fin[ _]*si', s: 'Si Condition Alors … FinSi', r: 'Ferme le Si.', py: 'endif' },
    { m: 'Selon', s: 'Selon x · 1, 2 : … · 3..5 : … · Sinon … · Fin Selon', r: 'Choisit un traitement selon la valeur du sélecteur.', py: 'match switch case' },
    { m: 'Fin Selon', re: 'fin[ _]*selon', s: 'Selon … Fin Selon', r: 'Ferme le Selon.' },
    { m: 'Pour', s: 'Pour i de Début à Fin [Pas = p] Faire … Fin Pour', r: 'Répète un nombre connu de fois. La valeur finale est comprise.', py: 'for' },
    { m: 'Pas', re: 'pas(?=\\s*=)', s: 'Pour i de 10 à 0 [Pas = -2] Faire', r: 'Avance du compteur à chaque tour (1 par défaut).', py: 'step' },
    { m: 'Fin Pour', re: 'fin[ _]*pour', s: 'Pour … Faire … Fin Pour', r: 'Ferme le Pour.' },
    { m: 'Tant que', re: 'tant[ _]*que', s: 'Tant que Condition Faire … Fin Tant que', r: 'Répète tant que la condition est vraie. Teste avant.', py: 'while' },
    { m: 'Fin Tant que', re: 'fin[ _]*(?:tant[ _]*que|tq)', s: 'Tant que … Faire … Fin Tant que', r: 'Ferme le Tant que.' },
    { m: 'Faire', s: 'Pour … Faire   ou   Tant que … Faire', r: 'Se place à la fin de la ligne de la boucle.', py: 'do' },
    { m: 'Répéter', re: 'repeter', s: "Répéter … Jusqu'à Condition", r: 'Répète jusqu\'à ce que la condition soit vraie. Au moins un passage.', py: 'repeat' },
    { m: "Jusqu'à", re: "jusqu['’ ]?a", s: "Répéter … Jusqu'à Condition", r: 'Condition d\'arrêt du Répéter.', py: 'until' },
    { m: 'Fonction', s: 'Fonction Nom(p1 : Type1, …) : Type_résultat', r: 'Module qui retourne un seul résultat.', py: 'def' },
    { m: 'Procédure', re: 'procedure', s: 'Procédure Nom(p1 : Type1, @p2 : Type2)', r: 'Module qui effectue un traitement. @ : passage par adresse.', py: 'def' },
    { m: 'Retourner', s: 'Retourner Résultat', r: 'Donne le résultat de la fonction.', py: 'return' },
    { m: 'ET', re: 'et', s: '(Condition1) ET (Condition2)', r: 'Vrai si les deux conditions sont vraies.', py: 'and' },
    { m: 'OU', re: 'ou', s: '(Condition1) OU (Condition2)', r: 'Vrai si au moins une condition est vraie.', py: 'or' },
    { m: 'NON', re: 'non', s: 'NON (Condition)', r: 'Inverse la condition.', py: 'not' },
    { m: 'DIV', re: 'div', s: 'a DIV b', r: 'Quotient de la division entière.', x: '7 DIV 2 donne 3' },
    { m: 'MOD', re: 'mod', s: 'a MOD b', r: 'Reste de la division entière.', x: '7 MOD 2 donne 1' },
    { m: 'Vrai', s: 'Vrai', r: 'Valeur booléenne.', py: 'true' }, { m: 'Faux', s: 'Faux', r: 'Valeur booléenne.', py: 'false' },
    { m: 'Abs', s: 'Abs(x)', r: 'Valeur absolue de x.', x: 'Abs(-7) donne 7', f: 1 },
    { m: 'Ent', s: 'Ent(x)', r: 'Partie entière de x.', x: 'Ent(7.8) donne 7', f: 1, py: 'int' },
    { m: 'Arrondi', s: 'Arrondi(x)', r: 'Entier le plus proche de x.', x: 'Arrondi(7.8) donne 8', f: 1, py: 'round' },
    { m: 'RacineCarré', re: 'racine(?:_?carree?)?', s: 'RacineCarré(x)', r: 'Racine carrée de x, avec x ≥ 0.', x: 'RacineCarré(25) donne 5.0', f: 1, py: 'sqrt' },
    { m: 'Aléa', re: 'alea', s: 'Aléa(vi, vf)', r: 'Entier au hasard entre vi et vf, bornes comprises.', x: 'Aléa(1, 6)', f: 1, py: 'randint random hasard' },
    { m: 'Ord', s: 'Ord(c)', r: 'Code ASCII du caractère c.', x: 'Ord("A") donne 65', f: 1 },
    { m: 'Chr', s: 'Chr(d)', r: 'Caractère dont le code ASCII est d.', x: 'Chr(65) donne "A"', f: 1 },
    { m: 'Long', s: 'Long(ch)', r: 'Nombre de caractères de la chaîne.', x: 'Long("Codej") donne 5', f: 1, py: 'len longueur' },
    { m: 'Pos', s: 'Pos(ch1, ch2)', r: 'Première position de ch1 dans ch2, -1 si absente.', x: 'Pos("d", "Codej") donne 2', f: 1, py: 'find' },
    { m: 'Convch', s: 'Convch(x)', r: 'Convertit un nombre en chaîne.', x: 'Convch(25) donne "25"', f: 1, py: 'str' },
    { m: 'Estnum', s: 'Estnum(ch)', r: 'Vrai si la chaîne peut devenir un nombre.', x: 'Estnum("12") donne Vrai', f: 1, py: 'isdecimal isdigit isnumeric' },
    { m: 'Valeur', s: 'Valeur(ch)', r: 'Convertit une chaîne en nombre.', x: 'Valeur("25") donne 25', f: 1, py: 'int float' },
    { m: 'Sous_chaîne', re: 'sous_chaine', s: 'Sous_chaîne(ch, d, f)', r: 'Partie de ch de la position d à f (f exclue).', x: 'Sous_chaîne("Bonjour", 0, 3) donne "Bon"', f: 1, py: 'substring' },
    { m: 'Effacer', s: 'Effacer(ch, d, f)', r: 'Chaîne sans les caractères de d à f (f exclue).', x: 'Effacer("Bonjour", 0, 3) donne "jour"', f: 1, py: 'delete' },
    { m: 'Majus', s: 'Majus(ch)', r: 'Chaîne en majuscules.', x: 'Majus("bac") donne "BAC"', f: 1, py: 'upper' },
    { m: 'Entier', s: 'n : Entier', r: 'Type des nombres sans virgule.', ty: 1 }, { m: 'Réel', re: 'reel', s: 'x : Réel', r: 'Type des nombres à virgule.', ty: 1 },
    { m: 'Booléen', re: 'booleen', s: 'ok : Booléen', r: 'Type qui vaut Vrai ou Faux.', ty: 1 }, { m: 'Caractère', re: 'caractere', s: 'c : Caractère', r: 'Type d\'un seul caractère.', ty: 1 },
    { m: 'Chaîne', re: 'chaine', s: 'ch : Chaîne', r: 'Type d\'un texte.', ty: 1 },
    { m: 'Ouvrir', s: 'Ouvrir("nom_du_fichier", f, "mode")', r: 'Ouvre un fichier. Texte : "r" lire, "w" créer, "a" ajouter. Données : "rb", "wb", "ab".', f: 1, py: 'open' },
    { m: 'Fermer', s: 'Fermer(f)', r: 'Ferme le fichier.', f: 1, py: 'close' },
    { m: 'Lire_ligne', re: 'lire_ligne', s: 'Lire_ligne(f, ch)', r: 'Lit une ligne d\'un fichier texte, avec son retour à la ligne.', f: 1, py: 'readline' },
    { m: 'Fin_fichier', re: 'fin_fichier', s: 'Tant que NON Fin_fichier(f) Faire', r: 'Vrai quand tout le fichier est lu.', f: 1, py: 'eof' },
    { m: 'Enregistrement', s: 'Eleve = Enregistrement … Fin', r: 'Regroupe des champs. Se déclare dans le TDNT. Un champ s\'écrit e.nom.', py: 'dict record' },
    { m: 'Fichier', s: 'Fiche = Fichier de Eleve', r: 'Fichier de données, déclaré dans le TDNT. Un fichier texte se choisit dans le TDO.', py: 'file' },
    { m: 'Constante', s: 'TDO : PI | Constante = 3.14', r: 'Objet dont la valeur ne change pas. Se déclare dans le TDO, jamais avec ←.', py: 'const' },
    { m: 'Tableau', s: 'Tab = Tableau de 20 Entier', r: 'Se déclare dans le TDNT, puis se choisit dans le TDO.', py: 'array list' }
  ];
  MOTS.push({ m: 'end', re: 'end(?=\\s*=)', s: 'Ecrire(x, end="-")', r: 'Texte affiché à la fin, à la place du retour à la ligne. Tout séparateur est accepté.' });
  const SYMB = {
    '←': ['Objet ← Expression', 'Affectation : l\'objet reçoit la valeur.'],
    '+': ['a + b', 'Nombres : somme. Chaînes : concaténation, "a" + "b" donne "ab".'],
    '-': ['a - b', 'Soustraction.'],
    '*': ['a * b', 'Nombres : multiplication. Chaîne : répétition, "a" * 3 donne "aaa".'],
    '/': ['a / b', 'Division réelle.'],
    '=': ['a = b', 'Comparaison : égal. Pour affecter, utilise ←.'], '≠': ['a ≠ b', 'Différent. Au clavier : <> ou !='],
    '<': ['a < b', 'Strictement inférieur.'], '>': ['a > b', 'Strictement supérieur.'],
    '≤': ['a ≤ b', 'Inférieur ou égal. Au clavier : <='], '≥': ['a ≥ b', 'Supérieur ou égal. Au clavier : >='],
    '∈': ['x ∈ [1..9]   ou   c ∈ {"a", "b"}', 'Vrai si la valeur est dans l\'intervalle ou l\'ensemble.'],
    '@': ['Procédure P(@T : Tab)', 'Passage par adresse : la procédure change la valeur de l\'objet du programme appelant.']
  };
  const C = MOTS.map(e => ({ ...e, exp: new RegExp('(?<![a-z0-9_])(?:' + (e.re || T.sansAccent(e.m)) + ')(?![a-z0-9_])', 'g'), cle: T.compact(e.m), py: (e.py || '').split(' ').filter(Boolean) }));
  const APPARTIENT = { m: '∈', cle: 'appartient', py: ['dans', 'in'], symbole: true };

  function dansTexte(l, col) {
    let q = null;
    for (let i = 0; i < col; i++) {
      const c = l[i];
      if (q) { if (c === q) q = null; }
      else if (c === '"' || c === "'" && !/[\p{L}\d_]/u.test(l[i - 1] || '')) q = c;
      else if (c === '#' || c === '/' && l[i + 1] === '/') return true;
    }
    return !!q;
  }
  const court = n => Math.max(1, Math.floor(n / 3));
  function proches(mot) {
    const k = T.compact(mot);
    if (k.length < 2) return [];
    return [...C, APPARTIENT].map(e => {
      let s = 99;
      if (e.cle === k) s = 0;
      else if (e.py.some(q => q === k || k.length > 3 && T.distance(k, q) === 1)) s = .5;
      else if (e.cle.startsWith(k)) s = 1;
      else if (k.length > 2 && e.cle.includes(k)) s = 2;
      else {
        const d = Math.min(T.distance(k, e.cle), k.length > 3 ? T.distance(k, e.cle.slice(0, k.length)) + .5 : 99);
        if (d <= court(k.length)) s = 2 + d;
      }
      return [s, e];
    }).filter(q => q[0] < 99).sort((a, b) => a[0] - b[0] || a[1].cle.length - b[1].cle.length).slice(0, 6).map(q => q[1]);
  }
  /* objets : Set des objets ; modules : Set ; types : Set des noms du TDNT */
  function analyser(ligne, col, o) {
    if (dansTexte(ligne, col)) return null;
    const n = T.sansAccent(ligne);
    let g = col, d = col; const L = /[\p{L}\d_]/u;
    while (g > 0 && L.test(ligne[g - 1])) g--;
    while (d < ligne.length && L.test(ligne[d])) d++;
    const mot = ligne.slice(g, d), appel = /^\s*\(/.test(ligne.slice(d));
    if (mot && ligne[g - 1] === '.') return { genre: 'champ', mot };
    if (mot && o.objets.has(mot) && !appel) return { genre: 'objet', mot };
    if (mot && o.modules.has(mot)) return { genre: 'module', mot };
    if (mot && o.types.has(mot)) return { genre: 'type', mot };
    let trouve = null;
    for (const e of C) {
      e.exp.lastIndex = 0; let m;
      while ((m = e.exp.exec(n))) {
        if (m.index <= col && col <= m.index + m[0].length && (!trouve || m[0].length > trouve.len) && !dansTexte(ligne, m.index)) trouve = { e, len: m[0].length };
        if (!m[0]) break;
      }
    }
    if (trouve) return { genre: 'mot', e: trouve.e };
    if (!mot || /^\d/.test(mot)) { const s = SYMB[ligne[col - 1]] ? ligne[col - 1] : SYMB[ligne[col]] ? ligne[col] : null; if (s) return { genre: 'symbole', mot: s, s: SYMB[s][0], r: SYMB[s][1] };
      // entre les parenthèses d'une fonction : rappel de sa syntaxe
      let p = 0; for (let i = col - 1; i >= 0; i--) { if (ligne[i] === ')') p++; else if (ligne[i] === '(' && p-- === 0) { const w = /([\p{L}\d_]+)\s*$/u.exec(ligne.slice(0, i)), k = w && T.sansAccent(w[1]); const e = k && C.find(c => c.f && new RegExp('^(?:' + (c.re || T.sansAccent(c.m)) + ')$').test(k)); return e ? { genre: 'mot', e } : null; } }
      return null; }
    if (/^\d/.test(mot) || /^(de|à|a|pas)$/i.test(mot)) return null;
    const p = proches(mot);
    return p.length ? { genre: 'propositions', mot, liste: p, debut: g, fin: d, appel } : { genre: 'objet', mot };
  }
  // Objets visibles dans le texte, même si l'algorithme contient encore des erreurs
  function objets(src) {
    const r = new Set(), W = '[\\p{L}_][\\p{L}\\d_]*';
    for (const m of src.matchAll(new RegExp(`(${W})\\s*(?:\\[[^\\]\\n]*\\]\\s*)?(?:\\.${W}\\s*)?←`, 'gu'))) r.add(m[1]);
    for (const m of src.matchAll(/(?<![\p{L}\d_])lire\s*\(([^)\n]*)\)/giu)) for (const x of m[1].split(',')) { const k = new RegExp(`^\\s*(${W})`, 'u').exec(x); if (k) r.add(k[1]); }
    for (const m of src.matchAll(new RegExp(`(?<![\\p{L}\\d_])pour\\s+(${W})\\s+de`, 'giu'))) r.add(m[1]);
    for (const m of src.matchAll(/(?:fonction|proc[ée]dure)\s+[\p{L}\d_]+\s*\(([^)\n]*)\)/giu)) for (const x of m[1].split(',')) { const k = new RegExp(`^\\s*@?\\s*(${W})`, 'u').exec(x); if (k) r.add(k[1]); }
    for (const m of src.matchAll(new RegExp(`(?<![\\p{L}\\d_])ouvrir\\s*\\([^\\n]*?,\\s*(${W})\\s*,`, 'giu'))) r.add(m[1]);
    for (const m of src.matchAll(new RegExp(`(?<![\\p{L}\\d_])lire(?:_ligne)?\\s*\\(\\s*${W}\\s*,\\s*(${W})`, 'giu'))) r.add(m[1]);
    return r;
  }
  const modules = src => new Set([...src.matchAll(/(?:fonction|proc[ée]dure)\s+([\p{L}\d_]+)\s*\(/giu)].map(m => m[1]));
  const api = { analyser, objets, modules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Aide = api;
})(typeof self !== 'undefined' ? self : this);

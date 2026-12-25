/* Correction automatique : lance le programme de l'élève sur chaque test et compare avec le résultat attendu.
   Test : { e: valeurs saisies, n: nombres attendus, t: textes attendus, r: affichage attendu }.
   Seul l'affichage qui suit la dernière saisie est comparé ; les libellés de l'élève sont libres. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const T = node ? require('./traducteur.js') : root.Traducteur, X = node ? require('./executeur.js') : root.Executeur;
  const reglages = { limite: 6000 }; // millisecondes par test
  const lettre = /[\p{L}\p{N}]/u, libelle = v => /[:=]\s*$/.test(v) || !lettre.test(v);

  // Ce que la solution du professeur affiche : nombres et textes, sans les libellés (« Somme = »)
  function attendu(sorties) {
    return { n: sorties.filter(s => s[0]).map(s => Number(s[1])), t: sorties.filter(s => !s[0] && !libelle(s[1])).map(s => s[1].trim()) };
  }
  const egal = (a, b) => a === b || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  const memes = (a, b) => a.length === b.length && a.every((x, i) => egal(x, b[i]));
  function nombres(att, eus, saisies, liste) {
    if (memes(att, eus)) return true;
    if (liste || att.length > 2 || eus.length <= att.length) return false;
    // Valeurs saisies rappelées dans la phrase : « La somme de 1 à 5 est 15 »
    const reste = [...eus];
    for (let i = att.length - 1, k = reste.length - 1; i >= 0; i--, k--) {
      while (k >= 0 && !egal(reste[k], att[i])) k--;
      if (k < 0) return false; reste.splice(k, 1);
    }
    if (att.some(a => saisies.some(s => egal(a, s)))) return memes(reste, saisies);
    return reste.every(x => x === 1 || saisies.some(s => egal(s, x)));
  }
  const motif = t => [...t.replace(/\s+/g, '')].map(c => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('\\s*');
  const trouve = (t, dans) => new RegExp(`(?<![\\p{L}\\p{N}])${motif(t)}(?![\\p{L}\\p{N}])`, 'u').test(dans);
  function textes(att, dans, ex, saisies) {
    const f = ex.verdicts ? s => T.sansAccent(s).toLowerCase() : s => s;
    dans = f(dans); att = att.map(f);
    if (att.length && !new RegExp('(?<![\\p{L}\\p{N}])' + att.map(motif).join(ex.liste ? '(?![\\p{L}\\p{N}])[^]*?(?<![\\p{L}\\p{N}])' : '[^\\p{L}\\p{N}]*?') + '(?![\\p{L}\\p{N}])', 'u').test(dans)) return false;
    if (ex.verdicts) for (const v of ex.verdicts.map(f)) if (!att.some(a => trouve(v, a)) && trouve(v, dans)) return false; // « Premier » et « Non premier »
    if (ex.liste) { // aucun mot saisi en trop
      const mots = [...new Set(saisies.filter(s => /\p{L}/u.test(s)).map(f))], compte = (m, s) => s.split(new RegExp(`(?<![\\p{L}\\p{N}])${motif(m)}(?![\\p{L}\\p{N}])`, 'u')).length - 1;
      if (mots.some(m => compte(m, dans) !== compte(m, att.join(' ')))) return false;
    }
    return true;
  }
  const lignes = s => s.split('\n').map(l => l.trimEnd()).join('\n').replace(/^\n+|\n+$/g, '');
  function juste(test, sorties, brut, ex) {
    if (ex.exact) return lignes(brut) === lignes(test.r);
    const saisies = test.e.map(Number).filter(x => !Number.isNaN(x)), lus = (brut.match(/(?<![\p{L}\d.])-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gu) || []).map(Number);
    const n = !test.n.length || nombres(test.n, sorties.filter(s => s[0]).map(s => Number(s[1])), saisies, ex.liste) || nombres(test.n, lus, saisies, ex.liste);
    return n && (textes(test.t, sorties.map(s => (s[0] ? ' ' : s[1])).join(' '), ex, test.e) || textes(test.t, brut, ex, test.e));
  }

  // Exécute avec des saisies toutes prêtes ; arret() vient du bouton Arrêter
  async function passer(pyodide, exec, saisies, arret) {
    let brut = '', sorties = [], i = 0, manque = false, total = 0, trace = ''; const debut = Date.now();
    let long = false;
    const r = await X.executer(pyodide, exec, {
      ecrire(t) { brut += t; trace += t; total += t.length; return total < 100000; },
      noter(j) { sorties.push(...JSON.parse(j)); },
      lire() {
        if (i >= saisies.length) { manque = true; return Promise.resolve(X.STOP); }
        brut = ''; sorties = []; trace += saisies[i] + '\n'; return Promise.resolve(saisies[i++]);
      },
      arret() { long = long || Date.now() - debut > reglages.limite; return long || !!(arret && arret()); }
    });
    return { ...r, brut, sorties, lus: i, manque, long, trace };
  }
  async function verifier(pyodide, exec, test, ex, arret) {
    const r = await passer(pyodide, exec, test.e, arret), obtenu = lignes(r.brut);
    const non = (raison, ligne) => ({ ok: false, raison, ligne, obtenu });
    if (r.manque) return non(test.e.length ? `Ton programme demande plus de ${test.e.length} valeur${test.e.length > 1 ? 's' : ''} : vérifie tes Lire et tes boucles.` : 'Cet exercice ne demande aucune saisie : enlève le Lire.');
    if (r.long) return non("Le programme ne s'arrête pas : vérifie la condition de ta boucle.");
    if (r.fin === 'arret') return { arret: true };
    if (r.fin === 'erreur') return non(r.message, r.ligne);
    if (juste(test, r.sorties, r.brut, ex)) return { ok: true, obtenu };
    if (r.lus < test.e.length) return non(`Ton programme lit seulement ${r.lus} valeur${r.lus > 1 ? 's' : ''} sur ${test.e.length}.`);
    return non(obtenu ? 'Résultat faux.' : "Ton programme n'affiche aucun résultat.");
  }

  // Ce que l'énoncé impose (une boucle Répéter, une fonction…) : renvoie la liste des phrases non respectées
  const REGLES = {
    pour: ['une boucle Pour', /^\s*pour(?![a-z0-9_])/m], 'tant que': ['une boucle Tant que', /^\s*tant[ _]*que(?![a-z0-9_])/m],
    repeter: ["une boucle Répéter … Jusqu'à", /^\s*repeter/m], selon: ['une structure Selon', /^\s*selon(?![a-z0-9_])/m],
    fonction: ['une fonction', /^\s*fonction(?![a-z0-9_])/m], procedure: ['une procédure', /^\s*procedure(?![a-z0-9_])/m],
    adresse: ['un passage par adresse (@)', /^\s*procedure.*@/m]
  };
  function regles(source, choix, ex) {
    const s = T.sansAccent(source.replace(/(\/\/|#).*/g, '').replace(/"[^"\n]*"/g, '""')).toLowerCase();
    return (ex.exige || []).filter(r => {
      if (r === 'constante') return !Object.values(choix).some(c => c.cst !== undefined);
      if (r === 'recursif') return !s.split(/^(?=\s*(?:fonction|procedure)\s)/m).some(b => { const m = /^\s*(?:fonction|procedure)\s+([a-z0-9_]+)/.exec(b); return m && new RegExp(`(?<![a-z0-9_])${m[1]}\\s*\\(`).test(b.slice(m[0].length)); });
      return !REGLES[r][1].test(s);
    }).map(r => 'Cet exercice demande ' + (r === 'constante' ? 'une constante déclarée dans le TDO.' : r === 'recursif' ? "un module récursif, qui s'appelle lui-même." : REGLES[r][0] + '.'));
  }
  const api = { reglages, attendu, juste, passer, verifier, regles, lignes };
  if (node) module.exports = api; else root.Correction = api;
})(typeof self !== 'undefined' ? self : this);

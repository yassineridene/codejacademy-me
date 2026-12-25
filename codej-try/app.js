(function () {
  'use strict';
  const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
  // Empreinte de pyodide.js : un fichier modifié est refusé. À refaire si la version change.
  const EMPREINTE = 'sha384-0Tw0jFeRF+UzB1HbzjzDi5ZNMyMclQPHmYkEquv9V+lAj/rZBHxu1c35Uq28kDPo';
  const $ = id => document.getElementById(id), T = Traducteur, src = $('source'), py = $('source-py'), CLE = 'codej-editeur-v1';
  const el = (t, props, ...enf) => { const e = Object.assign(document.createElement(t), props); e.append(...enf); return e; };
  let choix = {}, tdnt = [], res = null, minuteur, courante = 0; // courante : ligne en pause (pas à pas)
  let panne = null;      // erreur du dernier programme lancé, jusqu'à la prochaine modification
  let maitre = 'algo';   // côté modifié en dernier : 'algo' ou 'py'
  let erreurPy = null;   // erreur dans le Python tapé par l'élève
  let liens = [];        // liens[i] : lignes de l'algorithme pour la ligne Python i
  let dernierTdo = null, enCours = false, exercice = null; // exercice ouvert

  // Question ou message au milieu de l'écran : rend le texte saisi, true, ou null si l'élève annule
  function demander({ titre, accent, texte, oui = "J'ai compris", non = 'Annuler', efface }) {
    const d = $('demande');
    $('dem-titre').replaceChildren(titre + ' ', el('span', { className: 'accent', textContent: accent })); $('dem-texte').textContent = texte;
    $('dem-oui').textContent = oui; $('dem-oui').classList.toggle('efface', !!efface); $('dem-non').textContent = non; $('dem-non').hidden = !non;
    d.showModal(); $(efface ? 'dem-non' : 'dem-oui').focus();
    return new Promise(ok => {
      let r = false;
      $('dem-form').onsubmit = e => { e.preventDefault(); r = true; d.close(); };
      $('dem-non').onclick = () => d.close(); d.onclose = () => ok(r);
    });
  }

  // ---------- Coloration ----------
  const RE_ALGO = /(\/\/.*|#.*)|("[^"\n]*"?|“[^”\n]*”?|«[^»\n]*»?|(?<![\p{L}])'[^'\n]*')|(jusqu['’ ]?[aà](?![\p{L}\d_])|(?<![\p{L}\d_])(?:algorithme|d[ée]but|fin[ _]?(?:si|pour|tant[ _]?que|selon)|fin|sinon|si|alors|selon|pour|faire|tant[ _]?que|r[ée]p[ée]ter|fonction|proc[ée]dure|retourner|et|ou|non|vrai|faux|div|mod|[ée]crire_nl|[ée]crire|lire)(?![\p{L}\d_]))|((?<![\p{L}\d_])\d+(?:\.\d+)?)|([\p{L}_][\p{L}\d_]*(?=\s*\())/giu;
  const RE_PY = /(#.*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|((?<![\p{L}\d_])(?:def|return|match|case|if|elif|else|for|while|in|and|or|not|break|pass|try|except|from|import|True|False)(?![\p{L}\d_]))|((?<![\p{L}\d_])\d+(?:\.\d+)?)|([\p{L}_][\p{L}\d_]*(?=\())/gu;
  function colorer(cible, texte, re) {
    const f = document.createDocumentFragment(); let d = 0;
    for (const m of texte.matchAll(re)) {
      f.append(texte.slice(d, m.index), el('span', { className: ['c', 's', 'k', 'n', 'f'][m.slice(1).findIndex(x => x !== undefined)], textContent: m[0] }));
      d = m.index + m[0].length;
    }
    f.append(texte.slice(d)); cible.replaceChildren(f);
  }
  const numLigne = t => t.value.slice(0, t.selectionStart).split('\n').length;
  function defiler() {
    $('couleurs').scrollTop = $('numeros').scrollTop = src.scrollTop; $('couleurs').scrollLeft = src.scrollLeft;
    $('fautes').style.transform = `translateY(${-src.scrollTop}px)`;
    $('courante').style.top = 8 + (courante - 1) * 22 - src.scrollTop + 'px';
  }
  function defilerPy() { $('python').scrollTop = $('numeros-py').scrollTop = py.scrollTop; $('python').scrollLeft = py.scrollLeft; }
  // Surligne les lignes Python qui correspondent à la ligne d'algorithme du curseur
  function lier() {
    const surPy = !courante && document.activeElement === py, l = courante || (surPy ? numLigne(py) : numLigne(src));
    [...$('python').children].forEach((d, i) => d.classList.toggle('lie', surPy ? i === l - 1 : (liens[i] || []).includes(l)));
  }
  function aller(l, t = src) {
    const x = t.value.split('\n'), d = x.slice(0, l - 1).join('\n').length + (l > 1 ? 1 : 0);
    t.focus(); t.setSelectionRange(d, d + (x[l - 1] || '').length);
    t.scrollTop = Math.max(0, (l - 4) * 22); lier();
  }
  function numeros(id, texte, graves) {
    $(id).replaceChildren(...texte.split('\n').map((_, i) => el('div', { textContent: i + 1, className: graves[i + 1] || '' })), el('div', { style: 'height:40px' }));
  }

  // ---------- Affichage ----------
  function peindre() {
    colorer($('couleurs'), src.value + '\n\n', RE_ALGO);
    const g = {};
    if (res) for (const p of res.problemes) if (p.gravite !== 'conseil' && g[p.ligne] !== 'erreur') g[p.ligne] = p.gravite;
    if (panne) g[panne.ligne] = 'erreur';
    $('fautes').replaceChildren(...Object.keys(g).map(l => el('div', { className: g[l], style: `top:${10 + (l - 1) * 22}px` })));
    numeros('numeros', src.value, g);
    if (res) for (const p of res.problemes) if (p.gravite === 'conseil') { const d = $('numeros').children[p.ligne - 1]; d.classList.add('conseil'); d.title = d.title ? d.title + '\n' + p.message : p.message; }
    defiler();
  }
  function peindrePy() {
    $('python').replaceChildren(...py.value.split('\n').map((t, i) => { const d = el('div', { className: erreurPy && erreurPy.ligne === i + 1 ? 'faute' : '' }); colorer(d, t, RE_PY); return d; }));
    numeros('numeros-py', py.value, erreurPy ? { [erreurPy.ligne]: 'erreur' } : {});
    defilerPy(); lier();
  }
  function montrer() {
    peindre(); peindrePy();
    const occupe = enCours, algoFaux = maitre === 'algo' && !res.ok && !!src.value.trim();
    src.readOnly = occupe || !!erreurPy; py.readOnly = occupe || algoFaux;
    document.querySelector('.algo').classList.toggle('ancien', !!erreurPy);
    document.querySelector('.python').classList.toggle('ancien', algoFaux);
    $('copier').disabled = algoFaux;
    const zp = $('problemes-py'); zp.hidden = !erreurPy && !algoFaux;
    zp.replaceChildren(...(erreurPy ? [ligneProbleme({ gravite: 'erreur', ...erreurPy }, py, ['Annuler mes changements Python', () => { maitre = 'algo'; traduire(); }])]
      : algoFaux ? [el('p', { className: 'info', textContent: "Le Python se mettra à jour quand l'algorithme sera corrigé." })] : []));
    $('problemes').replaceChildren(...(erreurPy ? [el('p', { className: 'info', textContent: "Corrige d'abord l'erreur dans le Python : l'algorithme suivra." })]
      : panne ? [ligneProbleme(panne, src)] : res.problemes.length ? res.problemes.map(p => ligneProbleme(p, src, p.algo ? ['Corriger', () => renommer(p)] : p.tdnt ? ['Déclarer ce type', () => ajouterType(p.tdnt)] : p.cst ? ['Constante ?', () => { $('cst-nom').value = p.cst; $('cst-valeur').focus(); $('nouvelle-cst').scrollIntoView({ block: 'nearest' }); }] : p.adr && [p.adr.mettre ? 'Ajouter @' : 'Enlever @', () => adresse(p)]))
        : [el('p', { textContent: 'Algorithme correct.' })]));
    if (res.tdo) { dernierTdo = res.tdo; tdo(); }
    if (res.ok && !erreurPy && $('message').textContent.startsWith("Corrige d'abord")) message(''); // c'est corrigé
    etatTdnt(); aide();
  }
  function ligneProbleme(p, zone, action) {
    const b = el('button', { className: p.gravite });
    if (p.gravite === 'conseil') b.textContent = `💡 Ligne ${p.ligne} : ${p.message}`;
    else b.append(el('b', { textContent: `Ligne ${p.ligne}` }), el('span', { className: 'cache', textContent: ' : ' }), el('span', { textContent: p.message }));
    b.onclick = () => aller(p.ligne, zone);
    if (!action) return b;
    const f = el('button', { className: 'faire', textContent: action[0] }); f.onclick = action[1];
    return el('div', { className: 'avec-bouton ' + p.gravite }, b, f);
  }
  // Au clic sur Exécuter ou Vérifier : amène l'élève à l'erreur qui bloque
  function montrerErreur() {
    const z = $(erreurPy ? 'problemes-py' : 'problemes'), s = z.closest('section');
    z.scrollTop = 0; s.classList.remove('secoue'); void s.offsetWidth; s.classList.add('secoue');
    z.scrollIntoView({ block: 'nearest' });
  }
  function renommer(p) { // nom de l'algorithme en un seul mot
    const l = src.value.split('\n');
    l[p.ligne - 1] = l[p.ligne - 1].replace(/^(\s*\S+\s+).*?(\s*(?:\/\/.*|#.*)?)$/, (_, a, b) => a + p.algo + b);
    src.value = l.join('\n'); maitre = 'algo'; traduire();
  }
  function adresse(p) { // ajoute ou enlève le @ d'un paramètre dans l'entête
    const l = src.value.split('\n'), n = p.adr.nom;
    l[p.ligne - 1] = l[p.ligne - 1].replace(new RegExp(`([(,]\\s*)@?\\s*(${n})(?![\\p{L}\\d_])`, 'u'), `$1${p.adr.mettre ? '@' : ''}$2`);
    src.value = l.join('\n'); maitre = 'algo'; traduire();
  }
  function garder() { if (exercice) { garderExercice(); return; } try { localStorage.setItem(CLE, JSON.stringify({ code: src.value, choix, tdnt })); } catch (e) { /* stockage bloqué */ } }

  // ---------- Traductions ----------
  function traduire() { // algorithme -> Python
    clearTimeout(minuteur); minuteur = 0; panne = null;
    res = T.traduire(src.value, choix, tdnt);
    if (maitre === 'algo') {
      erreurPy = null;
      if (res.ok) { py.value = res.python.code.trimEnd(); liens = res.python.carte.map((l, i) => [l, res.python.aussi[i]].filter(Boolean)); }
      else if (!src.value.trim()) { py.value = ''; liens = []; }
    }
    garder(); montrer();
  }
  function convertir() { // Python -> algorithme
    clearTimeout(minuteur); minuteur = 0; panne = null;
    const r = PythonVersAlgo.convertir(py.value, { algo: src.value, choix, tdnt, tdo: dernierTdo });
    if (r.ok) {
      erreurPy = null; src.value = r.algo; choix = r.choix; liens = r.liens;
      if (r.tdnt.join('\n') !== tdnt.join('\n')) { tdnt = r.tdnt; dessinerTdnt(); }
      res = T.traduire(src.value, choix, tdnt); garder();
    } else erreurPy = r.erreurs[0];
    montrer();
  }
  const actualiser = () => (maitre === 'py' ? convertir() : traduire());

  // ---------- TDNT ----------
  function dessinerTdnt() {
    $('tdnt').replaceChildren(...(tdnt.length ? tdnt.map((l, i) => {
      const enr = l.includes('\n'), c = el(enr ? 'textarea' : 'input', { value: l, id: 'tdnt:' + i, spellcheck: false, autocomplete: 'off' }), x = el('button', { textContent: 'Supprimer' });
      c.setAttribute('aria-label', 'Nouveau type ' + (i + 1));
      if (enr) c.rows = l.split('\n').length;
      const nomDe = v => (/^\s*([\p{L}_][\p{L}\d_]*)\s*=/u.exec(v) || [])[1];
      let avant = nomDe(l);
      c.oninput = () => {
        tdnt[i] = c.value;
        if (enr) c.rows = c.value.split('\n').length;
        const n = nomDe(c.value);
        if (n && avant && n !== avant) for (const k in choix) if (choix[k].type === avant) choix[k] = { type: n }; // type renommé
        if (n && avant && n !== avant && enr) tdnt.forEach((t, j) => { // Tab = Tableau de 20 Eleve suit le nouveau nom
          if (j === i || t.includes('\n')) return;
          const u = t.replace(new RegExp(`(\\s)${avant}\\s*$`, 'u'), '$1' + n); if (u !== t) { tdnt[j] = u; $('tdnt:' + j).value = u; }
        });
        if (n) avant = n;
        maitre = 'algo'; clearTimeout(minuteur); minuteur = setTimeout(traduire, 250);
      };
      x.onclick = () => { tdnt.splice(i, 1); maitre = 'algo'; dessinerTdnt(); traduire(); };
      return el('div', {}, el('div', { className: 'rang' }, c, x), el('p', { hidden: true }));
    }) : [el('p', { className: 'vide', textContent: 'Aucun type. Exemple : Tab = Tableau de 30 Entier' })]));
  }
  function etatTdnt() {
    [...$('tdnt').children].forEach((d, i) => {
      const e = res.tdnt[i], c = d.querySelector && d.querySelector('input'); if (!c || !e) return;
      c.classList.toggle('faux', !!e.erreur); const p = d.querySelector('p'); p.hidden = !e.erreur; p.textContent = e.erreur || '';
    });
  }
  function ajouterType(t) {
    tdnt.push(T.proposerType(t, tdnt));
    maitre = 'algo'; dessinerTdnt(); traduire();
    const c = $('tdnt:' + (tdnt.length - 1)); c.focus(); c.select();
  }
  $('plus-tab').onclick = () => ajouterType({ genre: 'tableau', dim: 1 }); $('plus-mat').onclick = () => ajouterType({ genre: 'tableau', dim: 2 });
  $('plus-enr').onclick = () => ajouterType({ genre: 'enregistrement' });

  // ---------- TDO, TDOG, TDOL ----------
  function tdo() {
    const actif = document.activeElement && document.activeElement.id, types = res.tdnt.filter(e => e.nom).map(e => e.nom);
    $('tdo').replaceChildren(...res.tdo.flatMap(m => {
      const objets = m.objets.filter(o => !o.param), lignes = objets.map(o => {
        const td = el('td');
        if (o.module) td.textContent = o.module;
        else if (o.cst !== undefined) { // comme les procédures : un texte, qu'on peut seulement supprimer
          const x = el('button', { textContent: 'Supprimer', disabled: enCours }); x.setAttribute('aria-label', 'Supprimer la constante ' + o.nom);
          x.onclick = () => { delete choix[o.cle]; maitre = 'algo'; traduire(); };
          td.className = 'constante'; td.append(el('span', { textContent: 'Constante = ' + o.cst }), x);
        }
        else {
          const cle = m.module + '|' + o.nom, compose = ['tableau', 'enregistrement'].includes(o.k), val = compose ? o.type || '' : o.k || '';
          const s = el('select', { id: 'type:' + cle, className: val ? '' : 'manque', disabled: enCours });
          s.setAttribute('aria-label', 'Type de ' + o.nom);
          if (!val) s.append(new Option(compose && !types.length ? "Déclare d'abord un type (TDNT)" : 'À préciser…', ''));
          s.append(...Object.entries(T.TYPES).map(([v, t]) => new Option(t, v)), ...types.map(t => new Option(t, 't:' + t)));
          s.value = compose && val ? 't:' + val : val;
          s.onchange = () => { if (s.value) choix[cle] = s.value.startsWith('t:') ? { type: s.value.slice(2) } : { k: s.value }; maitre = 'algo'; traduire(); };
          td.append(s);
        }
        return el('tr', {}, el('td', { textContent: o.nom }), td);
      });
      const quoi = { TDO: 'objets', TDOG: 'objets globaux, programme principal', TDOL: 'objets locaux de ' + m.titre }[m.tableau];
      return [el('h3', { textContent: m.tableau }, el('small', { textContent: quoi })), lignes.length ? el('table', {}, el('tr', {}, el('th', { textContent: 'Objet' }), el('th', { textContent: 'Type / Nature' })), ...lignes)
        : el('p', { className: 'vide', textContent: m.tableau === 'TDOL' ? 'Aucun objet local.' : 'Aucun objet.' })];
    }));
    if (actif && actif.startsWith('type:') && $(actif)) $(actif).focus();
  }
  $('nouvelle-cst').onsubmit = e => {
    e.preventDefault(); const n = $('cst-nom').value.trim(), v = $('cst-valeur').value, c = T.lireConstante(v);
    const faux = !/^[\p{L}_][\p{L}\d_]*$/u.test(n) || T.estMotCle(n) ? 'Choisis un nom correct, par exemple PI.' : T.estReserve(n) ? `« ${n} » est un mot réservé de Python : choisis un autre nom.` : choix['|' + n] && choix['|' + n].cst !== undefined ? `« ${n} » est déjà déclarée : supprime-la d'abord.` : c.erreur ? c.erreur[0].toUpperCase() + c.erreur.slice(1) : '';
    $('cst-erreur').textContent = faux; $('cst-erreur').hidden = !faux; if (faux) return;
    choix['|' + n] = { cst: T.texteConstante(v) }; $('cst-nom').value = $('cst-valeur').value = ''; maitre = 'algo'; traduire();
  };

  // ---------- Bande d'aide ----------
  let propose = null;
  function aide() {
    propose = null;
    const z = $('aide'), p = src.selectionStart, deb = src.value.lastIndexOf('\n', p - 1) + 1, f = src.value.indexOf('\n', p);
    const ligne = src.value.slice(deb, f < 0 ? undefined : f);
    const r = Aide.analyser(ligne, p - deb, { objets: new Set([...Aide.objets(src.value), ...Object.keys(choix).filter(k => choix[k].cst !== undefined).map(k => k.split('|')[1])]), modules: Aide.modules(src.value), types: new Set(T.lireTdnt(tdnt).etat.map(e => e.nom).filter(Boolean)) });
    if (!r) { z.replaceChildren(el('span', { className: 'exemple', textContent: 'Aide : place le curseur sur un mot pour voir son rôle et sa syntaxe.' })); return; }
    if (r.genre === 'champ') z.replaceChildren(el('code', { textContent: r.mot }), ' : Champ d\'un enregistrement');
    else if (r.genre === 'objet') z.replaceChildren(el('code', { textContent: r.mot }), ' : Objet');
    else if (r.genre === 'module') z.replaceChildren(el('code', { textContent: r.mot }), ' : Module (fonction ou procédure)');
    else if (r.genre === 'type') z.replaceChildren(el('code', { textContent: r.mot }), ' : Nouveau type, déclaré dans le TDNT');
    else if (r.genre === 'symbole') z.replaceChildren(el('code', { textContent: r.s }), el('div', { textContent: r.r }));
    else if (r.genre === 'mot') z.replaceChildren(el('code', { textContent: r.e.s }), el('div', {}, r.e.r, r.e.x ? el('span', { className: 'exemple', textContent: '  ' + r.e.x }) : ''));
    else {
      propose = { ...r, deb };
      z.replaceChildren('Tu cherches peut-être (Tab pour le premier) :', el('div', {}, ...r.liste.map(e => {
        const b = el('button', { textContent: e.symbole ? '∈  appartient à' : e.m });
        b.onmousedown = ev => ev.preventDefault(); b.onclick = () => completer(e, r, deb); return b;
      })));
    }
  }
  function completer(e, r, deb) {
    if (src.readOnly) return;
    const paren = e.f && !r.appel;
    src.focus(); src.setRangeText(e.m + (paren ? '()' : ''), deb + r.debut, deb + r.fin, 'end');
    if (paren) src.setSelectionRange(src.selectionStart - 1, src.selectionStart - 1);
    modifie();
  }

  // ---------- Saisie de l'algorithme ----------
  function inserer(t) { if (src.readOnly) return; src.focus(); src.setRangeText(t, src.selectionStart, src.selectionEnd, 'end'); modifie(); }
  function modifie() { maitre = 'algo'; res = null; peindre(); aide(); clearTimeout(minuteur); minuteur = setTimeout(traduire, 250); clearTimeout(doublon); doublon = setTimeout(() => { if (!src.readOnly && maitre === 'algo' && sansDoublon()) modifie(); }, 500); }
  let doublon = 0;
  const horsTexte = s => (s.replace(/\/\/.*|#.*/, '').match(/"/g) || []).length % 2 === 0;
  src.addEventListener('input', e => {
    const p = src.selectionStart, deb = src.value.lastIndexOf('\n', p - 1) + 1, avant = src.value.slice(deb, p);
    if (e.data === '-' && /^\s*[\p{L}_][\p{L}\d_]*\s*(\[[^\]]*\]\s*)?(\.[\p{L}_][\p{L}\d_]*\s*)?<-$/u.test(avant)) src.setRangeText('←', p - 2, p, 'end');
    const sym = { '>=': '≥', '<=': '≤', '!=': '≠', '<>': '≠', '=>': '≥', '=<': '≤' }[avant.slice(-2)];
    if (sym && e.data && e.data.length === 1 && horsTexte(avant)) src.setRangeText(sym, p - 2, p, 'end');
    modifie();
  });
  src.addEventListener('scroll', defiler); py.addEventListener('scroll', defilerPy);
  document.addEventListener('selectionchange', () => { const a = document.activeElement; if (a === src || a === py) lier(); if (a === src) aide(); });
  const OUVRE = /(alors|faire|sinon|d[ée]but|r[ée]p[ée]ter)\s*$/i, FERME = /^\s*(fin|sinon|jusqu)/i;
  // Recule une ligne « Fin… », « Sinon… » ou « Jusqu'à… » laissée au niveau du bloc qu'elle ferme
  function realigner() {
    const p = src.selectionStart, d = src.value.lastIndexOf('\n', p - 1) + 1, l = src.value.slice(d, p);
    if (!FERME.test(l) || !l.startsWith('    ')) return;
    const prec = src.value.slice(0, d).split('\n').filter(x => x.trim()).pop() || '', r = x => /^\s*/.exec(x)[0].length;
    if (OUVRE.test(prec) ? r(l) > r(prec) : r(l) >= r(prec)) src.setRangeText('', d, d + 4, 'preserve');
  }
  // Fermeture automatique : [ouverture, fermeture, texte ajouté]
  const BLOCS = [
    [/^debut$/, /^fin(\s+(fonction|procedure))?$/, 'Fin'], [/^si(?![a-z0-9_]).*[^a-z0-9_]alors$/, /^fin[ _]*si$/, 'FinSi'],
    [/^pour(?![a-z0-9_]).*[^a-z0-9_]faire$/, /^fin[ _]*pour$/, 'Fin Pour'], [/^tant[ _]*que(?![a-z0-9_]).*[^a-z0-9_]faire$/, /^fin[ _]*(tant[ _]*que|tq)$/, 'Fin Tant que'],
    [/^selon(?![a-z0-9_])\s*\S/, /^fin[ _]*selon$/, 'Fin Selon'], [/^repeter$/, /^jusqu['’ ]?a(?![a-z0-9_])/, "Jusqu'à "]
  ];
  const nette = l => T.sansAccent(l.replace(/(\/\/|#).*/, '')).trim(), retrait = l => /^\s*/.exec(l)[0].length;
  const compte = (L, re) => L.filter(l => re.test(nette(l))).length;
  function aFermer() { // texte de fermeture si la ligne du curseur ouvre un bloc qui n'est pas encore fermé
    const p = src.selectionStart, f = src.value.indexOf('\n', p);
    if (p !== src.selectionEnd || src.value.slice(p, f < 0 ? undefined : f).trim()) return null;
    const L = src.value.split('\n'), i = numLigne(src) - 1, b = BLOCS.find(q => q[0].test(nette(L[i])));
    if (!b || compte(L, b[0]) <= compte(L, b[1])) return null;
    for (let k = i + 1, n = 1; k < L.length; k++) { // un autre bloc est ouvert ailleurs, mais celui-ci est peut-être fermé
      if (!L[k].trim() || retrait(L[k]) > retrait(L[i])) continue;
      if (retrait(L[k]) < retrait(L[i])) break;
      if (b[0].test(nette(L[k]))) n++; else if (b[1].test(nette(L[k])) && !--n) return null;
    }
    return b[2];
  }
  // L'élève a tapé lui-même la fermeture : enlève celle qui avait été ajoutée juste après
  function sansDoublon() {
    const L = src.value.split('\n'), i = numLigne(src) - 1, b = BLOCS.find(q => q[1].test(nette(L[i])));
    let k = i + 1; while (k < L.length && !L[k].trim()) k++;
    if (!b || k >= L.length || !b[1].test(nette(L[k])) || compte(L, b[1]) <= compte(L, b[0])) return false;
    if (b[2].startsWith('Jusqu') && !/^jusqu['’ ]?a$/.test(nette(L[k]))) return false; // sa condition est déjà écrite
    const p = src.selectionStart; L[i] = ' '.repeat(retrait(L[k])) + L[i].trim(); const col = L.slice(0, i + 1).join('\n').length;
    L.splice(i + 1, k - i); src.value = L.join('\n'); src.setSelectionRange(Math.min(p, col), Math.min(p, col)); return true;
  }
  src.addEventListener('blur', () => { if (!src.readOnly && maitre === 'algo' && sansDoublon()) modifie(); });
  src.addEventListener('keydown', e => {
    if (src.readOnly) return;
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      if (propose && src.selectionStart === propose.deb + propose.fin) completer(propose.liste[0], propose, propose.deb); else inserer('    ');
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      e.preventDefault(); if (!sansDoublon()) realigner();
      const ferme = aFermer();
      const l = src.value.slice(src.value.lastIndexOf('\n', src.selectionStart - 1) + 1, src.selectionStart);
      const r = /^\s*/.exec(l)[0];
      inserer('\n' + r + (ferme || OUVRE.test(l) ? '    ' : ''));
      if (ferme) { const p = src.selectionStart; src.setRangeText('\n' + r + ferme, p, p, 'start'); src.setSelectionRange(p, p); modifie(); }
    }
  });

  // ---------- Saisie du Python ----------
  function modifiePy() { maitre = 'py'; erreurPy = null; peindrePy(); clearTimeout(minuteur); minuteur = setTimeout(convertir, 500); }
  py.addEventListener('input', modifiePy);
  py.addEventListener('keydown', e => {
    if (py.readOnly) return;
    const p = py.selectionStart, l = py.value.slice(py.value.lastIndexOf('\n', p - 1) + 1, p);
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); py.setRangeText('    ', p, py.selectionEnd, 'end'); modifiePy(); }
    else if (e.key === 'Backspace' && p === py.selectionEnd && l && !l.trim() && l.length % 4 === 0) { e.preventDefault(); py.setRangeText('', p - 4, p, 'end'); modifiePy(); }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      e.preventDefault(); py.setRangeText('\n' + /^\s*/.exec(l)[0] + (/:\s*$/.test(l) ? '    ' : ''), p, py.selectionEnd, 'end'); modifiePy();
      if ((numLigne(py) + 1) * 22 > py.scrollTop + py.clientHeight) py.scrollTop = 1e9;
    }
  });

  document.addEventListener('keydown', e => { if (e.key === 'F1') { e.preventDefault(); if (!document.querySelector('dialog[open]')) $('ouvrir-annexe').click(); } });
  document.addEventListener('keydown', e => { if (e.key === 'F10' && !document.querySelector('dialog[open]')) { e.preventDefault(); if (suivre) suivre(''); else if (!enCours) lancer(true); } });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !document.querySelector('dialog[open]')) { e.preventDefault(); lancer(false); } });
  for (const s of ['←', '≠', '≤', '≥', '∈']) { const b = el('button', { textContent: s, title: 'Insérer ' + s }); b.onclick = () => inserer(s); $('symboles').append(b); }
  EXEMPLES.forEach((x, i) => $('exemples').append(new Option(x.titre, i)));
  function charger(x) {
    src.value = x.code; choix = JSON.parse(JSON.stringify(x.choix || {})); tdnt = [...(x.tdnt || [])]; maitre = 'algo';
    src.setSelectionRange(0, 0); src.scrollTop = 0; dessinerTdnt(); traduire();
  }
  $('exemples').onchange = async e => {
    const x = EXEMPLES[e.target.value]; e.target.value = ''; if (x && exercice) quitter(); // le travail de l'exercice reste gardé
    const perso = src.value.trim() && !EXEMPLES.some(y => y.code === src.value);
    if (x && (!perso || await demander({ titre: 'Ouvrir cet', accent: 'exemple ?', texte: "L'exemple remplacera l'algorithme que tu as écrit.", oui: "Ouvrir l'exemple" }))) charger(x);
  };
  $('copier').onclick = async () => {
    try { await navigator.clipboard.writeText(py.value + '\n'); $('copier').textContent = 'Copié'; } catch (e) { $('copier').textContent = 'Copie refusée'; }
    setTimeout(() => { $('copier').textContent = 'Copier'; }, 1500);
  };

  // ---------- Exécution ----------
  let pyodide = null, stop = false, repondre = null, tampon = '', total = 0, trame = 0;
  function python() {
    if (!pyodide) pyodide = new Promise((ok, ko) => {
      document.head.append(el('script', { src: PYODIDE + 'pyodide.js', integrity: EMPREINTE, crossOrigin: 'anonymous', onload: ok, onerror: () => ko(new Error('reseau')) }));
    }).then(() => loadPyodide({ indexURL: PYODIDE })).catch(e => { pyodide = null; throw e; });
    return pyodide;
  }
  function vider() {
    cancelAnimationFrame(trame); trame = 0;
    if (tampon) { $('sortie').append(tampon); tampon = ''; $('console').scrollTop = 1e9; }
  }
  const message = (t, c) => { $('message').textContent = t; $('message').className = c || 'info'; $('console').scrollTop = 1e9; };
  try { localStorage.removeItem('codej-editeur-fichiers'); } catch (e) { /* les fichiers des programmes n'existent plus */ }

  let auto = null; // saisies d'un test rejoué pas à pas
  const hote = {
    ecrire(t) { tampon += t; total += t.length; if (!trame) trame = requestAnimationFrame(vider); return total < 100000; },
    lire() {
      vider();
      if (auto && auto.length) { const v = auto.shift(); $('sortie').append(el('span', { className: 'entree', textContent: v }), '\n'); return Promise.resolve(v); }
      $('saisie').hidden = false; $('valeur').value = ''; $('valeur').focus(); $('etat').textContent = 'En attente de ta saisie';
      return new Promise(r => { repondre = v => { repondre = null; $('saisie').hidden = true; $('etat').textContent = 'En cours…'; r(v); }; });
    },
    arret: () => stop,
    pas(ligne, condition, pile) {
      vider(); afficherPause(ligne, condition, JSON.parse(pile));
      return new Promise(r => { suivre = v => {
        suivre = null; $('suivant').disabled = $('continuer').disabled = true;
        if (v === Executeur.CONTINUER) finPause();
        r(v);
      }; });
    }
  };

  // ---------- Pas à pas ----------
  let suivre = null, avant = [];
  function valeur(v, ancien, connu) {
    if (v === undefined) return el('td', { className: 'neuf', textContent: '?' });
    if (v.rec) return el('td', {}, el('table', { className: 'grille' }, ...Object.entries(v.rec).map(([c, q]) => el('tr', {}, el('th', { textContent: c }), el('td', { className: ancien && ancien.rec && ancien.rec[c] !== q ? 'change' : '', textContent: q })))));
    if (!v.tab) return el('td', { className: connu && v !== ancien ? 'change' : '', textContent: v });
    const vieux = ancien && ancien.tab;
    if (v.tab[0] && v.tab[0].rec) return el('td', {}, el('table', { className: 'grille' }, el('tr', {}, el('th'), ...Object.keys(v.tab[0].rec).map(c => el('th', { textContent: c }))),
      ...v.tab.map((l, i) => el('tr', {}, el('th', { textContent: i }), ...Object.entries(l.rec).map(([c, q]) => el('td', { className: vieux && vieux[i].rec[c] !== q ? 'change' : '', textContent: q }))))));
    if (v.tab[0] && v.tab[0].tab) return el('td', {}, el('table', { className: 'grille' }, el('tr', {}, el('th'), ...v.tab[0].tab.map((_, j) => el('th', { textContent: j }))),
      ...v.tab.map((l, i) => el('tr', {}, el('th', { textContent: i }), ...l.tab.map((c, j) => el('td', { className: vieux && vieux[i].tab[j] !== c ? 'change' : '', textContent: c }))))));
    return el('td', {}, el('div', { className: 'cases' }, ...v.tab.map((c, i) =>
      el('span', { className: vieux && vieux[i] !== c ? 'change' : '' }, el('small', { textContent: i }), c))), v.n > v.tab.length ? '…' : '');
  }
  function afficherPause(ligne, condition, pile) {
    courante = ligne; $('courante').hidden = false; $('trace').hidden = false; $('panneau-tdo').hidden = true;
    const y = (ligne - 1) * 22;
    if (y < src.scrollTop || y > src.scrollTop + src.clientHeight - 50) src.scrollTop = Math.max(0, y - 66);
    defiler(); lier();
    const k = [...$('python').children].findIndex(d => d.classList.contains('lie')), h = k * 22;
    if (k >= 0 && (h < py.scrollTop || h > py.scrollTop + py.clientHeight - 50)) py.scrollTop = Math.max(0, h - 66);
    defilerPy();
    const fin = /^\s*fin(\s+(fonction|proc[ée]dure))?\s*$/i.test(src.value.split('\n')[ligne - 1].replace(/(\/\/|#).*/, ''));
    $('info').textContent = `Ligne ${ligne} : ` + (condition ? `la condition est ${condition}.` : fin ? 'fin du module, voici les valeurs finales.' : 'prête à être exécutée.');
    $('variables').replaceChildren(...pile.flatMap((f, i) => {
      const nom = f.nom === '<module>' ? '' : f.nom, m = res.tdo.find(q => q.module === nom);
      const vieux = avant[avant.length - pile.length + i], connu = vieux && vieux.nom === f.nom;
      const objets = m.objets.filter(o => !o.module);
      return [el('h3', { className: i ? 'appelant' : '', textContent: m.titre + (i ? ' (en attente)' : '') }), el('table', { className: i ? 'appelant' : '' }, ...objets.map(o =>
        el('tr', {}, el('td', { textContent: o.nom }), valeur(f.vars[o.nom], connu ? vieux.vars[o.nom] : undefined, connu))))];
    }));
    avant = pile;
    $('suivant').disabled = $('continuer').disabled = false; $('suivant').focus({ preventScroll: true }); $('etat').textContent = 'En pause';
  }
  function finPause() {
    courante = 0; $('courante').hidden = true; $('trace').hidden = true; $('panneau-tdo').hidden = false; lier();
  }
  $('suivant').onclick = () => { if (suivre) suivre(''); };
  $('continuer').onclick = () => { if (suivre) suivre(Executeur.CONTINUER); };

  $('saisie').onsubmit = e => {
    e.preventDefault(); if (!repondre) return;
    const v = $('valeur').value; $('sortie').append(el('span', { className: 'entree', textContent: v }), '\n'); repondre(v);
  };
  $('arreter').onclick = () => { stop = true; if (repondre) repondre(Executeur.STOP); if (suivre) suivre(Executeur.STOP); };
  function verrouiller(v) { // pendant l'exécution, le programme ne doit pas changer
    enCours = v; $('exemples').disabled = $('executer').disabled = $('pas').disabled = $('ouvrir-exercices').disabled = v; $('arreter').disabled = !v;
    for (const b of document.querySelectorAll('#symboles button, #panneau-tdo button, #panneau-tdo input, #panneau-tdo textarea, #panneau-tdo select, #ex-quitter, #exercice button:not(#ex-replier)')) b.disabled = v;
    montrer();
  }
  async function lancer(pas, saisies) {
    if (enCours) return;
    auto = saisies ? [...saisies] : null;
    if (minuteur || !res) actualiser();
    $('sortie').replaceChildren(); message(''); panne = null;
    if (erreurPy) { message("Corrige d'abord l'erreur signalée sous le Python.", 'erreur'); montrerErreur(); return; }
    if (!res.ok) { message("Corrige d'abord les erreurs signalées sous l'algorithme.", 'erreur'); montrerErreur(); return; }
    stop = false; tampon = ''; total = 0; avant = [];
    verrouiller(true); document.body.classList.toggle('pas', pas);
    const exec = pas ? res.pas : res.exec; let erreur = null;
    try {
      $('etat').textContent = 'Chargement de Python… (plus long la première fois)';
      const p = await python();
      if (stop) { message('Exécution arrêtée.'); return; }
      $('etat').textContent = 'En cours…';
      const r = await Executeur.executer(p, exec, hote); vider(); finPause();
      if (r.fin === 'erreur') { message((r.ligne ? `Ligne ${r.ligne} : ` : '') + r.message, 'erreur'); if (r.ligne) erreur = { gravite: 'erreur', ligne: r.ligne, message: r.message }; }
      else message(r.fin === 'ok' ? 'Programme terminé.' : 'Exécution arrêtée.');
    } catch (e) {
      vider(); console.error(e);
      message("Python n'a pas pu être chargé ou lancé. Vérifie ta connexion Internet puis réessaie.", 'erreur');
    } finally {
      finPause(); $('etat').textContent = ''; document.body.classList.remove('pas'); verrouiller(false);
      if (erreur) { panne = erreur; montrer(); aller(erreur.ligne); }
    }
  }
  $('executer').onclick = () => lancer(false);
  $('pas').onclick = () => lancer(true);

  // ---------- Exercices corrigés automatiquement ----------
  const CLE_X = 'codej-exercices-v1', X = EXERCICES, ESSAIS = 5, INDICES = [1, 3]; // essais ratés avant la correction, avant chaque indice
  let suivi = { classe: '', chapitre: '', ouvert: '', faits: {} };
  try { suivi = { ...suivi, ...JSON.parse(localStorage.getItem(CLE_X) || '{}') }; } catch (e) { /* rien */ }
  function garderSuivi() { try { localStorage.setItem(CLE_X, JSON.stringify(suivi)); } catch (e) { /* stockage bloqué */ } }
  const depart = x => `Algorithme ${x.nom}\nDébut\n    \nFin\n`;
  function garderExercice() {
    const f = suivi.faits[exercice.id] || {};
    if (!f.code && src.value === depart(exercice)) return; // ouvert sans rien écrire
    suivi.faits[exercice.id] = { ...f, code: src.value, choix, tdnt }; garderSuivi();
  }
  const etatDe = x => { const f = suivi.faits[x.id]; return !f ? ['', 'À faire'] : f.vu ? ['commence', 'Avec correction'] : f.reussi ? ['reussi', 'Réussi'] : ['commence', 'Commencé']; };
  function dessinerListe() {
    const cl = $('ex-classe');
    if (!X.classes[suivi.classe]) suivi.classe = Object.keys(X.classes)[0];
    cl.replaceChildren(...Object.entries(X.classes).map(([v, t]) => new Option(t, v))); cl.value = suivi.classe;
    const miens = X.liste.filter(x => x.cl.includes(suivi.classe)), chap = Object.keys(X.chapitres).filter(c => miens.some(x => x.ch == c));
    if (!chap.includes(suivi.chapitre)) suivi.chapitre = chap[0];
    $('ex-chapitres').replaceChildren(...chap.map(c => {
      const l = miens.filter(x => x.ch == c), n = l.filter(x => etatDe(x)[0] === 'reussi').length, i = el('i'), b = el('button', { id: 'chap:' + c }, X.chapitres[c], el('small', { textContent: `${n}/${l.length}` }), i);
      i.style.setProperty('--fait', 100 * n / l.length + '%'); b.setAttribute('aria-current', c === suivi.chapitre);
      b.onclick = () => { suivi.chapitre = c; garderSuivi(); const y = $('ex-chapitres').scrollTop, g = $('ex-chapitres').scrollLeft; dessinerListe(); $('ex-chapitres').scrollTo(g, y); $('chap:' + c).focus({ preventScroll: true }); $('ex-liste').scrollTop = 0; };
      return b;
    }));
    $('ex-liste').replaceChildren(...miens.filter(x => x.ch == suivi.chapitre).map((x, i) => {
      const [c, t] = etatDe(x), n = el('span', { className: 'niveau', textContent: '★'.repeat(x.niv) }); n.append(el('b', { textContent: '★'.repeat(3 - x.niv) })); n.title = n.ariaLabel = `Niveau ${x.niv} sur 3`; n.setAttribute('role', 'img');
      const b = el('button', { className: c }, el('span', { className: 'num', textContent: i + 1 }), el('span', { textContent: x.titre }), n, el('span', { className: 'etat', textContent: t }));
      b.onclick = () => { $('liste-exercices').close(); ouvrir(x); }; return b;
    }));
  }
  $('ouvrir-exercices').onclick = () => { if (minuteur) actualiser(); dessinerListe(); $('liste-exercices').showModal(); $('chap:' + suivi.chapitre).scrollIntoView({ block: 'nearest', inline: 'center' }); };
  $('liste-fermer').onclick = () => $('liste-exercices').close();
  $('liste-exercices').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
  $('ex-classe').onchange = e => { suivi.classe = e.target.value; garderSuivi(); dessinerListe(); };
  function effacerConsole() { $('sortie').replaceChildren(); message(''); }
  function ouvrir(x) {
    if (minuteur) actualiser(); // garde d'abord le travail en cours
    exercice = x; suivi.ouvert = x.id; garderSuivi();
    $('exercice').hidden = $('ex-quitter').hidden = false; $('choix-exemples').hidden = true; replier(false);
    $('ex-titre').replaceChildren(x.titre, el('small', { textContent: X.chapitres[x.ch] }));
    $('ex-enonce').replaceChildren(...[el('p', { textContent: x.enonce }), x.donnees && el('p', { textContent: x.donnees }), el('div', { id: 'ex-indices' }, ...indices(x)), el('p', { className: 'doux', textContent: "Exemple d'exécution :" }), el('pre', { textContent: x.exemple })].filter(Boolean));
    $('ex-resultats').replaceChildren(el('p', { className: 'doux', textContent: `Écris ton algorithme, essaie-le avec Exécuter, puis clique sur Vérifier : ${x.tests.length} tests seront lancés. Tes phrases peuvent être différentes de l'exemple. Si tu te trompes, des indices t'aideront. La correction sera disponible après la réussite ou ${ESSAIS} essais.` }));
    const f = suivi.faits[x.id]; boutonCorrection(); effacerConsole(); charger(f && f.code ? f : { code: depart(x) });
    if (!f) { src.focus(); const p = src.value.indexOf('\n    \n') + 5; src.setSelectionRange(p, p); }
  }
  function quitter() {
    if (minuteur) actualiser();
    exercice = null; suivi.ouvert = ''; garderSuivi(); $('exercice').hidden = $('ex-quitter').hidden = true; $('choix-exemples').hidden = false; effacerConsole();
    let g = null; try { g = JSON.parse(localStorage.getItem(CLE)); } catch (e) { /* rien */ }
    charger(g && g.code ? g : EXEMPLES[0]);
  }
  function replier(v) { $('ex-corps').hidden = v; $('ex-replier').textContent = v ? "Voir l'énoncé" : 'Réduire'; $('ex-replier').setAttribute('aria-expanded', !v); }
  $('ex-replier').onclick = () => replier(!$('ex-corps').hidden);
  $('ex-quitter').onclick = quitter;
  $('ex-recommencer').onclick = async () => {
    if (!await demander({ titre: 'Recommencer', accent: "l'exercice ?", texte: 'Ta solution sera effacée et tes essais repartiront à zéro.', oui: 'Recommencer', efface: true })) return;
    clearTimeout(minuteur); minuteur = 0; delete suivi.faits[exercice.id]; garderSuivi(); src.value = depart(exercice); choix = {}; tdnt = []; maitre = 'algo'; ouvrir(exercice);
  };
  // Correction : après 5 essais différents, ou après la réussite. Ouverte avant la réussite, l'exercice reste « Avec correction » jusqu'à « Recommencer »
  function indices(x) { // indices débloqués par les essais ratés ; le dernier d'abord
    const f = suivi.faits[x.id] || {}, n = f.reussi ? 0 : INDICES.filter(k => (f.essais || 0) >= k).length;
    return x.indices.slice(0, n).map((t, i) => el('p', { className: 'indice' }, el('b', { textContent: `Indice ${i + 1}` }), t)).reverse();
  }
  function boutonCorrection() { const f = suivi.faits[exercice.id]; $('ex-correction').hidden = !(f && (f.reussi || f.essais >= ESSAIS)); }
  let corrections = null;
  const chargerCorrections = () => corrections || (corrections = new Promise((ok, ko) => document.head.append(el('script', { src: 'corrections.js', onload: ok, onerror: ko }))).catch(e => { corrections = null; throw e; }));
  $('ex-correction').onclick = async () => {
    const x = exercice, f = suivi.faits[x.id];
    if (!f.reussi && !f.vu && !await demander({ titre: 'Voir la', accent: 'correction ?', texte: "Tu n'as pas encore réussi cet exercice. Si tu ouvres la correction, il sera noté « Avec correction » et pas « Réussi ». Tu pourras le recommencer ensuite.", oui: 'Voir la correction', non: 'Continuer à chercher' })) return;
    let c;
    try { await chargerCorrections(); c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(CORRECTIONS[x.id]), o => o.charCodeAt(0)))); } catch (e) { console.error(e); await demander({ titre: 'Correction', accent: 'indisponible', texte: "Elle n'a pas pu être chargée. Vérifie ta connexion Internet puis réessaie.", non: '' }); return; }
    if (!f.reussi) { suivi.faits[x.id].vu = true; garderSuivi(); }
    const r = T.traduire(c.code, c.choix, c.tdnt), bloc = (titre, texte, re) => { const p = el('pre'); colorer(p, texte.trimEnd(), re); return el('div', {}, el('h3', { textContent: titre }), p); };
    const table = (titre, tetes, lignes) => [el('h3', { textContent: titre }), el('table', {}, el('tr', {}, ...tetes.map(t => el('th', { textContent: t }))), ...lignes.map(l => el('tr', {}, ...l.map(t => el('td', { textContent: t })))))];
    $('cor-titre').replaceChildren(x.titre + ' : ', el('span', { className: 'accent', textContent: 'la correction' }));
    $('cor-corps').replaceChildren(bloc('Ta solution', src.value, RE_ALGO), bloc('Correction', c.code, RE_ALGO), bloc('Correction en Python', r.python.code, RE_PY),
      el('div', {}, ...(c.tdnt.length ? table('TDNT', ['Nouveau type'], c.tdnt.map(t => [t])) : []), ...r.tdo.flatMap(m => {
        const o = m.objets.filter(q => !q.param); return o.length ? table(m.tableau + (m.tableau === 'TDOL' ? ' : ' + m.titre : ''), ['Objet', 'Type / Nature'], o.map(q => [q.nom, q.module || (q.cst !== undefined ? 'Constante = ' + q.cst : q.type || T.TYPES[q.k] || (T.estRec(q.k) ? q.k.slice(4) : q.k))])) : [];
      })), el('p', { className: 'doux', textContent: "Il existe souvent plusieurs bonnes solutions. Si la tienne réussit tous les tests, elle est correcte aussi." }));
    $('correction').showModal(); $('cor-corps').scrollTop = 0;
  };
  $('cor-fermer').onclick = () => $('correction').close();
  $('correction').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close(); };
  const phrase = (t, c) => el('p', { className: c, textContent: t });
  $('verifier').onclick = async () => {
    if (enCours) return;
    if (minuteur || !res) actualiser();
    const x = exercice, z = $('ex-resultats'); replier(false);
    if (erreurPy || !res.ok) { z.replaceChildren(phrase(erreurPy ? "Corrige d'abord l'erreur signalée sous le Python." : "Corrige d'abord les erreurs signalées sous l'algorithme.", 'faux')); montrerErreur(); return; }
    const oublis = Correction.regles(src.value, choix, x), lignes = []; let bons = 0, arrete = false;
    stop = false; verrouiller(true);
    try {
      z.replaceChildren(phrase('Chargement de Python… (plus long la première fois)', 'doux'));
      const p = await python();
      for (let i = 0; i < x.tests.length && !arrete; i++) {
        z.replaceChildren(phrase(`Test ${i + 1} sur ${x.tests.length}…`, 'doux'));
        const r = stop ? { arret: true } : await Correction.verifier(p, res.exec, x.tests[i], x, () => stop);
        if (r.arret) arrete = true; else { bons += r.ok; lignes.push([x.tests[i], r]); }
      }
      if (arrete) { z.replaceChildren(phrase('Vérification arrêtée.', 'doux')); return; }
      const reussi = bons === x.tests.length && !oublis.length, vu = (suivi.faits[x.id] || {}).vu;
      if (src.value !== depart(x)) {
        const f = suivi.faits[x.id] || {}, essai = JSON.stringify([src.value.replace(/\s+/g, ' ').trim(), choix, tdnt]); // vérifier deux fois la même chose ne compte qu'une fois
        suivi.faits[x.id] = { ...f, code: src.value, choix, tdnt, essais: (f.essais || 0) + (essai !== f.essai), essai }; if (reussi && !vu) suivi.faits[x.id].reussi = true;
        garderSuivi(); boutonCorrection(); $('ex-indices').replaceChildren(...indices(x)); $('ex-enonce').scrollTop = 0;
      }
      const faux = lignes.findIndex(([, r]) => !r.ok), rejouer = faux >= 0 && el('button', { textContent: `Suivre le test ${faux + 1} pas à pas` });
      if (rejouer) rejouer.onclick = () => lancer(true, x.tests[faux].e);
      z.replaceChildren(...[
        el('div', { className: 'bilan ' + (reussi ? 'gagne' : bons === x.tests.length ? 'presque' : 'perdu') }, phrase(reussi ? `Exercice réussi : ${bons} tests sur ${bons}.` : bons === x.tests.length ? 'Les résultats sont justes, mais il manque quelque chose.' : `${bons} test${bons > 1 ? 's' : ''} réussi${bons > 1 ? 's' : ''} sur ${x.tests.length}.`, reussi ? 'juste' : 'faux'), el('div', { className: 'jauge', ariaHidden: 'true' }, ...lignes.map(([, r]) => el('i', { className: r.ok ? 'ok' : '' }))), rejouer || ''),
        ...oublis.map(t => phrase(t, 'faux')), !reussi && !vu && phrase(((n = (suivi.faits[x.id] || {}).essais || 0) => !n ? 'Écris ta solution avant de vérifier.' : n >= ESSAIS ? 'Tu peux maintenant voir la correction.' : `Essai ${n} sur ${ESSAIS} : lis l'indice sous l'énoncé. ${n < INDICES[1] ? 'Un autre viendra' : 'La correction sera disponible'} après l'essai ${n < INDICES[1] ? INDICES[1] : ESSAIS}.`)(), 'doux'), reussi && vu && phrase('Tu as ouvert la correction. Pour obtenir « Réussi », clique sur Recommencer et refais l\'exercice sans aide.', 'doux'),
        el('table', {}, el('tr', {}, ...['Test', 'Valeurs saisies', 'Résultat attendu', 'Ton résultat'].map(t => el('th', { textContent: t }))),
          ...lignes.map(([t, r], i) => el('tr', { className: r.ok ? '' : 'rate' }, el('td', { textContent: `${i + 1} ${r.ok ? '✓' : '✗'}` }), el('td', { textContent: t.e.join('  ') || 'aucune' }), el('td', { textContent: t.r }),
            el('td', {}, r.obtenu && (r.ok || r.raison === 'Résultat faux.') ? r.obtenu : '', r.ok || r.raison === 'Résultat faux.' ? '' : el('em', { textContent: (r.ligne ? `Ligne ${r.ligne} : ` : '') + r.raison })))))
      ].filter(Boolean));
    } catch (e) {
      console.error(e); z.replaceChildren(phrase("Python n'a pas pu être chargé. Vérifie ta connexion Internet puis réessaie.", 'faux'));
    } finally { verrouiller(false); }
  };

  // ---------- Annexe : toutes les syntaxes, à l'adresse #annexe ----------
  let fiches = null, annexeOuverteIci = false; // fiches : [bloc affiché, textes de recherche, lignes de tableau]
  const cle = t => T.sansAccent(t.replace(/’/g, "'")).toLowerCase();
  function dessinerAnnexe() {
    const code = (titre, texte, re, classe) => { const p = el('pre'); if (re) colorer(p, texte, re); else p.textContent = texte; return el('div', { className: classe || '' }, el('h5', { textContent: titre }), p); };
    const table = (tetes, lignes, classe) => el('table', { className: classe || '' }, el('thead', {}, el('tr', {}, ...tetes.map(t => el('th', { textContent: t })))), el('tbody', {}, ...lignes));
    const cellule = (titre, t, re) => { const d = el('td'); d.dataset.titre = titre; if (re) { const c = el('code'); colorer(c, t, re); d.append(c); } else d.textContent = t; return d; };
    fiches = [];
    $('ann-corps').replaceChildren(...Annexe.PAGES.map(p => el('section', { id: 'ann:' + p.id }, el('h3', { textContent: p.t }), ...p.blocs.map(b => {
      const python = b.x ? Annexe.python(b.x) : '', lignes = (b.f || []).map(l => {
        const [ex, imp] = Annexe.ligneFonction(l), H = Annexe.FCT, py = cellule(H[4], ex, RE_PY); if (imp) py.append(el('small', { textContent: imp }));
        return { tr: el('tr', {}, cellule(H[0], l[0], RE_ALGO), cellule(H[1], l[1]), cellule(H[2], l[2], RE_ALGO), cellule(H[3], l[3]), py), exact: cle(l[0]), fort: cle(l[0] + ' ' + l[1]), faible: cle(l.join(' ') + ' ' + ex + ' ' + (imp || '')) };
      });
      const e = el('article', {}, el('h4', { textContent: b.t }), ...[b.d && el('p', { textContent: b.d }), b.s && code('Syntaxe', b.s, RE_ALGO, 'syntaxe'),
        b.f && table(Annexe.FCT, lignes.map(l => l.tr), 'fonctions'), b.tb && table(b.tb[0], b.tb[1].map(l => el('tr', {}, ...l.map((t, i) => cellule(b.tb[0][i], t))))),
        b.x && el('div', { className: 'duo' }, code('Exemple', b.x.c, RE_ALGO), code('En Python', python, RE_PY)), b.x && b.x.a && code('Affichage', b.x.a, null, 'affichage'),
        b.n && el('ul', {}, ...b.n.map(t => el('li', { textContent: t })))].filter(Boolean));
      const fort = cle([p.t, b.t, b.k || ''].join(' ')); fiches.push({ e, lignes, exact: fort, fort, faible: cle([b.d, b.s, ...(b.n || []), ...(b.tb ? b.tb.flat(2) : []), b.x ? b.x.c : '', python].join(' ')) });
      return e;
    }))), el('p', { id: 'ann-rien', hidden: true }));
    $('ann-sommaire').replaceChildren(...Annexe.PAGES.map(p => { const b = el('button', { textContent: p.t, id: 'som:' + p.id }); b.onclick = () => { $('ann-mot').value = ''; chercher(); $('ann:' + p.id).scrollIntoView(); situer(p.id); }; return b; }));
    situer(Annexe.PAGES[0].id);
  }
  function situer(id) { for (const b of $('ann-sommaire').children) { const v = b.id === 'som:' + id; if (v && b.getAttribute('aria-current') !== 'true' && innerWidth <= 800) $('ann-sommaire').scrollLeft = b.offsetLeft - 12; b.setAttribute('aria-current', v); } }
  // On montre d'abord les titres et les noms qui ont ce mot exact, sinon ceux qui commencent ainsi, sinon tout ce qui en parle
  function chercher() {
    const q = cle($('ann-mot').value).split(/\s+/).filter(Boolean).map(m => { const debut = /^[a-z0-9]/.test(m) ? '(?<![a-z0-9])' : '', r = debut + m.replace(/[^a-z0-9]/g, '\\$&'); return { exact: new RegExp(r + (/[a-z0-9]$/.test(m) ? '[sx]?(?![a-z0-9])' : '')), fort: new RegExp(r), faible: new RegExp(r) }; });
    let n = 0;
    for (const niveau of ['exact', 'fort', 'faible']) {
      const dans = t => q.every(r => r[niveau].test(t)); n = 0;
      for (const f of fiches) {
        const tout = dans(f[niveau]), l = f.lignes.filter(x => { const v = tout || dans(x[niveau]); x.tr.hidden = !v; return v; }).length;
        f.e.hidden = !tout && !l; n += f.lignes.length ? l : +tout;
      }
      if (n) break;
    }
    for (const s of $('ann-corps').querySelectorAll('section')) s.hidden = !s.querySelector('article:not([hidden])');
    $('ann-rien').hidden = !!n; $('ann-rien').textContent = `Aucune syntaxe pour « ${$('ann-mot').value.trim()} ». Essaie un autre mot, par exemple boucle, chaîne ou tableau.`;
    $('ann-nombre').textContent = !q.length || !n ? '' : n > 1 ? n + ' résultats' : '1 résultat'; $('ann-corps').scrollTop = 0; $('ann-sommaire').classList.toggle('cherche', !!q.length);
  }
  function annexe() { // l'adresse décide : le bouton Retour du navigateur ferme la page
    const d = $('annexe'); if (location.hash !== '#annexe') { if (d.open) d.close(); return; }
    if (!fiches) dessinerAnnexe();
    if (!d.open) d.showModal();
    $(matchMedia('(hover: hover)').matches ? 'ann-mot' : 'ann-corps').focus();
  }
  $('ouvrir-annexe').onclick = () => { annexeOuverteIci = true; location.hash = 'annexe'; };
  $('ann-fermer').onclick = () => $('annexe').close();
  $('annexe').onclose = () => { if (location.hash === '#annexe') { if (annexeOuverteIci) history.back(); else history.replaceState(null, '', location.pathname + location.search); } annexeOuverteIci = false; };
  $('ann-mot').oninput = chercher;
  $('ann-corps').addEventListener('scroll', () => { if ($('ann-mot').value.trim()) return; const h = $('ann-corps').getBoundingClientRect().top + 90, s = [...$('ann-corps').querySelectorAll('section')].filter(x => x.getBoundingClientRect().top < h).pop(); if (s) situer(s.id.slice(4)); });
  addEventListener('hashchange', annexe);

  let garde = null;
  try { garde = JSON.parse(localStorage.getItem(CLE)); } catch (e) { /* rien */ }
  const reprise = X.liste.find(x => x.id === suivi.ouvert);
  if (reprise) ouvrir(reprise); else charger(garde && garde.code ? garde : EXEMPLES[0]);
  annexe();
  python().catch(() => {}); // préchargement ; en cas d'échec, nouvel essai au clic sur Exécuter
})();

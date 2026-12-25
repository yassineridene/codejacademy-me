/* Exécution du Python traduit, avec Pyodide. hote = { ecrire(txt)->bool, lire()->Promise<string>, arret()->bool,
   pas(ligne, condition, pile)->Promise<string> } ; pas ne sert qu'à l'exécution pas à pas */
/* pile = [{ nom, vars }], module en cours d'abord */
(function (root) {
  'use strict';
  const STOP = '\u0000stop', CONTINUER = '\u0000continuer';
  const PY = `
import ast, asyncio, inspect, io, json, numbers, os, pickle, re, sys, time
class _Arret(BaseException): pass
class _Trop(BaseException): pass
class _Charge(pickle.Unpickler):
    def find_class(self, module, nom):
        raise pickle.UnpicklingError("contenu refusé")
def _load(f):
    return _Charge(f).load()
def _simple(v):
    if hasattr(v, "tolist"):
        v = v.tolist()
    if isinstance(v, dict):
        return {k: _simple(e) for k, e in v.items()}
    if isinstance(v, list):
        return [_simple(e) for e in v]
    return v
def _dump(v, f):
    pickle.dump(_simple(v), f)
def _texte(v): # 12.0 reste 12.0 à l'affichage
    return str(v) if isinstance(v, float) else v
def _contenu(donnees):
    f, r = io.BytesIO(donnees), []
    try:
        while len(r) < 200:
            v = _simple(_load(f))
            r.append({k: _texte(e) for k, e in v.items()} if isinstance(v, dict) else _texte(v))
    except EOFError:
        return json.dumps(r)
    except Exception:
        return ""
    return json.dumps(r)
def _fin(f):
    p = f.tell()
    c = f.read(1)
    f.seek(p)
    return not c
async def _executer(src, hote):
    ouverts = []
    def _open(nom, mode="r"):
        nom = re.split(r"[\\\\/]", str(nom))[-1]
        f = open("/fichiers/" + nom, mode) if "b" in mode else open("/fichiers/" + nom, mode, encoding="utf-8")
        ouverts.append(f)
        return f
    etat = [0, time.perf_counter()]
    noter = getattr(hote, "noter", None) # correction automatique : nombre ou texte ?
    def _print(*a, sep=" ", end="\\n"):
        if noter:
            noter(json.dumps([[isinstance(v, numbers.Number) and not isinstance(v, bool), str(v)] for v in a]))
        if not hote.ecrire(sep.join(map(str, a)) + end):
            raise _Trop()
    async def _lire():
        s = await hote.lire()
        if s == "\\0stop":
            raise _Arret()
        return s
    async def _t():
        etat[0] += 1
        if etat[0] & 127 == 0 and time.perf_counter() - etat[1] > 0.03:
            await asyncio.sleep(0)
            etat[1] = time.perf_counter()
            if hote.arret():
                raise _Arret()
    def _valeur(v):
        if hasattr(v, "tolist"):
            v = v.tolist()
        if isinstance(v, list):
            return {"tab": [_valeur(e) for e in v[:100]], "n": len(v)}
        if isinstance(v, dict):
            return {"rec": {k: _valeur(e) for k, e in v.items()}}
        if isinstance(v, io.IOBase):
            return "fermé" if v.closed else "ouvert, mode " + v.mode
        if isinstance(v, bool):
            return "Vrai" if v else "Faux"
        if isinstance(v, str):
            return '"' + v[:300] + '"'
        try:
            return str(v)[:300]
        except ValueError:
            return "(nombre très grand)"
    async def _arreter_sur(ligne, condition, f):
        if len(etat) > 2:
            return
        pile = []
        while f and len(pile) < 12:
            if f.f_code.co_filename == "<algo>":
                pile.append({"nom": f.f_code.co_name, "vars": {k: _valeur(v) for k, v in dict(f.f_locals).items()
                    if not k.startswith("__") and (hasattr(v, "tolist") or isinstance(v, (int, float, str, dict, io.IOBase)))}})
            f = f.f_back
        r = await hote.pas(ligne, condition, json.dumps(pile))
        if r == "\\0stop":
            raise _Arret()
        if r == "\\0continuer":
            etat.append(True)
    async def _p(ligne):
        await _arreter_sur(ligne, "", sys._getframe(1))
    async def _c(ligne, v):
        await _arreter_sur(ligne, "vraie" if v else "fausse", sys._getframe(1))
        return v
    g = {"__name__": "__main__", "print": _print, "_lire": _lire, "_t": _t, "_p": _p, "_c": _c,
         "open": _open, "load": _load, "dump": _dump, "_fin": _fin}
    try:
        r = eval(compile(src, "<algo>", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT), g)
        if inspect.iscoroutine(r):
            await r
        return json.dumps(["ok", "", 0])
    except BaseException as e:
        tb, ligne = e.__traceback__, 0
        while tb:
            if tb.tb_frame.f_code.co_filename == "<algo>":
                ligne = tb.tb_lineno
            tb = tb.tb_next
        return json.dumps([type(e).__name__, str(e), ligne])
    finally:
        for f in ouverts:
            f.close()
_executer
`;
  function expliquer(type, msg) {
    if (type === 'ZeroDivisionError') return 'Division par zéro : vérifie le diviseur avant de diviser.';
    if (type === 'IndexError') return "Indice en dehors du tableau ou de la chaîne. Les indices commencent à 0 et s'arrêtent à la taille - 1.";
    if (type === 'ValueError' && /for int/.test(msg)) return `Un entier était attendu, mais le texte reçu est ${msg.split(': ').pop()}.`;
    if (type === 'ValueError' && /to float/.test(msg)) return `Un nombre était attendu, mais le texte reçu est ${msg.split(': ').pop()}.`;
    if (type === 'ValueError' && /math domain|nonnegative/.test(msg)) return "Racine carrée d'un nombre négatif : c'est impossible.";
    if (type === 'ValueError' && /empty range/.test(msg)) return 'Aléa(a, b) : a doit être inférieur ou égal à b.';
    if (type === 'FileNotFoundError') return `Le fichier ${(/'\/fichiers\/(.*)'$/.exec(msg) || [])[1] || ''} n'existe pas. Crée-le d'abord avec le mode "w" ou "wb", ou ajoute-le dans « Fichiers ».`;
    if (type === 'IsADirectoryError') return 'Donne un nom au fichier, par exemple "notes.txt".';
    if (type === 'UnsupportedOperation') return /writ/.test(msg) ? 'Ce fichier est ouvert en lecture : on ne peut pas écrire dedans.' : 'Ce fichier est ouvert en écriture : on ne peut pas le lire.';
    if (type === 'EOFError') return "Lecture après la fin du fichier : teste « Tant que NON Fin_fichier(f) » avant de lire.";
    if (type === 'UnpicklingError' || type === 'UnicodeDecodeError') return "Le contenu de ce fichier n'a pas le format attendu : fichier texte et fichier de données ne se lisent pas de la même façon.";
    if (type === 'ValueError' && /closed file/.test(msg)) return 'Ce fichier est fermé : ouvre-le avant de lire ou d\'écrire.';
    if (type === 'NameError' || type === 'UnboundLocalError') return `Un objet est utilisé avant d'avoir reçu une valeur : ${(/'(.+?)'/.exec(msg) || [])[1] || ''}.`;
    if (type === 'RecursionError') return "La fonction s'appelle elle-même sans jamais s'arrêter : vérifie le cas d'arrêt.";
    if (type === 'TypeError') return 'Les types ne vont pas ensemble : vérifie le TDO. (Python : ' + msg + ')';
    if (type === '_Trop') return "Trop d'affichage : la boucle ne s'arrête peut-être jamais.";
    return `${type} : ${msg}`;
  }
  async function executer(pyodide, exec, hote) {
    if (exec.numpy) await pyodide.loadPackage('numpy', { messageCallback() {} });
    const f = pyodide.runPython(PY), FS = pyodide.FS, dossier = '/fichiers', F = hote.fichiers || new Map();
    if (!FS.analyzePath(dossier).exists) FS.mkdir(dossier);
    const noms = () => FS.readdir(dossier).filter(n => n !== '.' && n !== '..');
    for (const n of noms()) FS.unlink(dossier + '/' + n);
    for (const [n, d] of F) FS.writeFile(dossier + '/' + n, d);
    try {
      const [type, msg, l] = JSON.parse(await f(exec.code, hote));
      if (type === 'ok') return { fin: 'ok' };
      if (type === '_Arret') return { fin: 'arret' };
      return { fin: 'erreur', message: expliquer(type, msg), ligne: exec.carte[l - 1] || 0 };
    } finally { f.destroy(); F.clear(); for (const n of noms()) F.set(n, FS.readFile(dossier + '/' + n)); }
  }
  // Éléments d'un fichier de données, ou null si son format est inconnu
  function contenu(pyodide, donnees) {
    pyodide.runPython(PY); const f = pyodide.globals.get('_contenu'), d = pyodide.toPy(donnees);
    try { const r = f(d); return r ? JSON.parse(r) : null; } finally { f.destroy(); d.destroy(); }
  }
  const api = { executer, contenu, STOP, CONTINUER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Executeur = api;
})(typeof self !== 'undefined' ? self : this);

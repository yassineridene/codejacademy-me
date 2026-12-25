/* Exécution du Python traduit, avec Pyodide. hote = { ecrire(txt)->bool, lire()->Promise<string>, arret()->bool,
   pas(ligne, condition, pile)->Promise<string> } ; pas ne sert qu'à l'exécution pas à pas */
/* pile = [{ nom, vars }], module en cours d'abord */
(function (root) {
  'use strict';
  const STOP = '\u0000stop', CONTINUER = '\u0000continuer';
  const PY = `
import ast, asyncio, builtins, inspect, json, numbers, sys, time
class _Arret(BaseException): pass
class _Trop(BaseException): pass
# Seulement ce que produit le traducteur : ni fichiers, ni Internet, ni accès à la page.
def _importer(nom, *a):
    if nom not in ("math", "random", "numpy"):
        raise ImportError(nom)
    return __import__(nom, *a)
_PERMIS = {n: getattr(builtins, n) for n in ("abs", "bool", "chr", "dict", "float", "int", "len", "object", "ord", "range", "round", "str")}
_PERMIS["__import__"] = _importer
class _Refus(Exception): pass
# Dernier contrôle avant l'exécution, même si le traducteur laissait passer quelque chose.
def _controler(src):
    arbre = ast.parse(src, "<algo>")
    for n in ast.walk(arbre):
        if isinstance(n, ast.Attribute) and n.attr not in ("find", "isdecimal", "upper", "copy") \
           or isinstance(n, ast.ImportFrom) and (n.module, [a.name for a in n.names]) not in (("math", ["sqrt"]), ("random", ["randint"]), ("numpy", ["array"])) \
           or isinstance(n, (ast.Import, ast.ClassDef, ast.Lambda, ast.MatchClass, ast.Try, ast.With, ast.Global, ast.Nonlocal)):
            raise _Refus()
    return arbre
async def _executer(src, hote):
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
                    if not k.startswith("__") and (hasattr(v, "tolist") or isinstance(v, (int, float, str, dict)))}})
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
    g = {"__name__": "__main__", "__builtins__": _PERMIS, "print": _print, "_lire": _lire, "_t": _t, "_p": _p, "_c": _c}
    try:
        r = eval(compile(_controler(src), "<algo>", "exec", flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT), g)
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
_executer
`;
  function expliquer(type, msg) {
    if (type === 'ZeroDivisionError') return 'Division par zéro : vérifie le diviseur avant de diviser.';
    if (type === 'IndexError') return "Indice en dehors du tableau ou de la chaîne. Les indices commencent à 0 et s'arrêtent à la taille - 1.";
    if (type === 'ValueError' && /for int/.test(msg)) return `Un entier était attendu, mais le texte reçu est ${msg.split(': ').pop()}.`;
    if (type === 'ValueError' && /to float/.test(msg)) return `Un nombre était attendu, mais le texte reçu est ${msg.split(': ').pop()}.`;
    if (type === 'ValueError' && /math domain|nonnegative/.test(msg)) return "Racine carrée d'un nombre négatif : c'est impossible.";
    if (type === 'ValueError' && /empty range/.test(msg)) return 'Aléa(a, b) : a doit être inférieur ou égal à b.';
    if (type === 'NameError' || type === 'UnboundLocalError') return `Un objet est utilisé avant d'avoir reçu une valeur : ${(/'(.+?)'/.exec(msg) || [])[1] || ''}.`;
    if (type === 'RecursionError') return "La fonction s'appelle elle-même sans jamais s'arrêter : vérifie le cas d'arrêt.";
    if (type === 'TypeError') return 'Les types ne vont pas ensemble : vérifie le TDO. (Python : ' + msg + ')';
    if (type === '_Refus') return "Ce programme contient une instruction qui n'est pas autorisée dans Codej Try.";
    if (type === '_Trop') return "Trop d'affichage : la boucle ne s'arrête peut-être jamais.";
    return `${type} : ${msg}`;
  }
  async function executer(pyodide, exec, hote) {
    if (exec.numpy) await pyodide.loadPackage('numpy', { messageCallback() {} });
    const f = pyodide.runPython(PY);
    try {
      const [type, msg, l] = JSON.parse(await f(exec.code, hote));
      if (type === 'ok') return { fin: 'ok' };
      if (type === '_Arret') return { fin: 'arret' };
      return { fin: 'erreur', message: expliquer(type, msg), ligne: exec.carte[l - 1] || 0 };
    } finally { f.destroy(); }
  }
  const api = { executer, STOP, CONTINUER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Executeur = api;
})(typeof self !== 'undefined' ? self : this);

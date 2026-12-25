(function (root) {
  const E = [
    { titre: 'Moyenne et mention', code: `Algorithme Moyenne
Début
    Ecrire("Note de contrôle : ")
    Lire(nc)
    Ecrire("Note de synthèse : ")
    Lire(ns)
    moy ← (nc + 2 * ns) / 3
    Ecrire("Moyenne =", moy)
    Si moy ≥ 16 Alors
        Ecrire("Très bien")
    Sinon Si moy ≥ 10 Alors
        Ecrire("Admis")
    Sinon
        Ecrire("Refusé")
    FinSi
Fin
`, choix: { '|nc': { k: 'reel' }, '|ns': { k: 'reel' } } },
    { titre: 'Nombre mystère', code: `Algorithme Mystere
Début
    secret ← Aléa(1, 100)
    essais ← 0
    Répéter
        Ecrire("Ta proposition : ")
        Lire(x)
        essais ← essais + 1
        Si x < secret Alors
            Ecrire("Plus grand")
        Sinon Si x > secret Alors
            Ecrire("Plus petit")
        FinSi
    Jusqu'à x = secret
    Ecrire("Bravo ! Trouvé en", essais, "essais")
Fin
` },
    { titre: "Maximum d'un tableau", code: `Algorithme Maximum
Début
    Saisir(n)
    Remplir(T, n)
    Ecrire("Le maximum est", Max_tab(T, n))
Fin

Procédure Saisir(@n : Entier)
Début
    Répéter
        Ecrire("Taille (2 à 20) : ")
        Lire(n)
    Jusqu'à n ∈ [2..20]
Fin

Procédure Remplir(@T : Tab, n : Entier)
Début
    Pour i de 0 à n-1 Faire
        T[i] ← Aléa(1, 50)
        Ecrire(T[i], " ")
    Fin Pour
    Ecrire_nl()
Fin

Fonction Max_tab(T : Tab, n : Entier) : Entier
Début
    m ← T[0]
    Pour i de 1 à n-1 Faire
        Si T[i] > m Alors
            m ← T[i]
        FinSi
    Fin Pour
    Retourner m
Fin
`, tdnt: ['Tab = Tableau de 20 Entier'] },
    { titre: 'Saison du mois (Selon)', code: `Algorithme Saison
Début
    Répéter
        Ecrire("Numéro du mois : ")
        Lire(mois)
    Jusqu'à mois ∈ [1..12]
    Selon mois
        12, 1, 2 : Ecrire("Hiver")
        3..5 : Ecrire("Printemps")
        6..8 : Ecrire("Eté")
        Sinon Ecrire("Automne")
    Fin Selon
Fin
` },
    { titre: 'Somme de la diagonale (matrice)', code: `Algorithme Diagonale
Début
    n ← 3
    Pour i de 0 à n-1 Faire
        Pour j de 0 à n-1 Faire
            M[i, j] ← Aléa(1, 9)
            Ecrire(M[i, j], " ")
        Fin Pour
        Ecrire_nl()
    Fin Pour
    s ← 0
    Pour i de 0 à n-1 Faire
        s ← s + M[i, i]
    Fin Pour
    Ecrire("-" * 15)
    Ecrire("Somme de la diagonale =", s)
Fin
`, tdnt: ['Mat = Tableau de 10 * 10 Entier'] },
    { titre: 'Mot palindrome', code: `Algorithme Palindrome
Début
    Ecrire("Donne un mot : ")
    Lire(mot)
    mot ← Majus(mot)
    inverse ← ""
    Pour i de Long(mot)-1 à 0 (pas = -1) Faire
        inverse ← inverse + mot[i]
    Fin Pour
    Si inverse = mot Alors
        Ecrire(mot, "est un palindrome")
    Sinon
        Ecrire(mot, "n'est pas un palindrome")
    FinSi
Fin
` },
    { titre: 'Élèves (tableau d\'enregistrements)', code: `Algorithme Classe
Début
    Saisir(n)
    Remplir(T, n)
    Afficher(T, n)
Fin

Procédure Saisir(@n : Entier)
Début
    Répéter
        Ecrire("Nombre d'élèves (1 à 30) : ")
        Lire(n)
    Jusqu'à n ∈ [1..30]
Fin

Procédure Remplir(@T : Tab, n : Entier)
Début
    Pour i de 0 à n-1 Faire
        Ecrire("Nom : ")
        Lire(T[i].nom)
        Ecrire("Moyenne : ")
        Lire(T[i].moyenne)
    Fin Pour
Fin

Procédure Afficher(T : Tab, n : Entier)
Début
    Pour i de 0 à n-1 Faire
        Si T[i].moyenne ≥ 10 Alors
            Ecrire(T[i].nom, "est admis avec", T[i].moyenne)
        FinSi
    Fin Pour
Fin
`, tdnt: ['Eleve = Enregistrement\n    nom : Chaîne\n    moyenne : Réel\nFin', 'Tab = Tableau de 30 Eleve'] },
    { titre: 'Fichier texte', code: `Algorithme Prenoms
Début
    Ouvrir("prenoms.txt", f, "w")
    Pour i de 1 à 3 Faire
        Ecrire("Prénom : ")
        Lire(p)
        Ecrire_nl(f, p)
    Fin Pour
    Fermer(f)
    nb ← 0
    Ouvrir("prenoms.txt", f, "r")
    Tant que NON Fin_fichier(f) Faire
        Lire_ligne(f, ch)
        ch ← Sous_chaine(ch, 0, Long(ch) - 1)
        Ecrire(Majus(ch))
        nb ← nb + 1
    Fin Tant que
    Fermer(f)
    Ecrire("Nombre de lignes :", nb)
Fin
` },
    { titre: 'Fichier d\'enregistrements', code: `Algorithme Admis
Début
    Remplir("eleves.dat", 3)
    Afficher("eleves.dat")
Fin

Procédure Remplir(nph : Chaîne, n : Entier)
Début
    Ouvrir(nph, f, "wb")
    Pour i de 1 à n Faire
        Ecrire("Nom : ")
        Lire(e.nom)
        Ecrire("Moyenne : ")
        Lire(e.moyenne)
        Ecrire(f, e)
    Fin Pour
    Fermer(f)
Fin

Procédure Afficher(nph : Chaîne)
Début
    Ouvrir(nph, f, "rb")
    Tant que NON Fin_fichier(f) Faire
        Lire(f, e)
        Si e.moyenne ≥ 10 Alors
            Ecrire(e.nom, "est admis")
        FinSi
    Fin Tant que
    Fermer(f)
Fin
`, tdnt: ['Eleve = Enregistrement\n    nom : Chaîne\n    moyenne : Réel\nFin', 'Fiche = Fichier de Eleve'] },
    { titre: 'Cercle (constante)', code: `Algorithme Cercle
Début
    Ecrire("Rayon : ")
    Lire(r)
    p ← 2 * PI * r
    s ← PI * r * r
    Ecrire("Périmètre =", p)
    Ecrire("Surface =", s)
Fin
`, choix: { '|PI': { cst: '3.14' }, '|r': { k: 'reel' } } }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.EXEMPLES = E;
})(typeof self !== 'undefined' ? self : this);

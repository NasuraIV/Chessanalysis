// Noms français des grandes familles d'ouvertures et plans à retenir pour les plus jouées.
export const FAM_FR = {
  "Italian Game": "Partie italienne", "Ruy Lopez": "Partie espagnole", "Sicilian Defense": "Défense sicilienne",
  "French Defense": "Défense française", "Caro-Kann Defense": "Défense Caro-Kann", "Scandinavian Defense": "Défense scandinave",
  "Queen's Gambit Declined": "Gambit Dame refusé", "Queen's Gambit Accepted": "Gambit Dame accepté", "Queen's Gambit": "Gambit Dame",
  "King's Indian Defense": "Défense est-indienne", "Slav Defense": "Défense slave", "Scotch Game": "Partie écossaise",
  "King's Pawn Game": "Début du pion roi", "Queen's Pawn Game": "Début du pion dame", "Four Knights Game": "Partie des quatre cavaliers",
  "Three Knights Opening": "Partie des trois cavaliers", "Petrov's Defense": "Défense Petrov", "Russian Game": "Défense russe",
  "Philidor Defense": "Défense Philidor", "King's Knight Opening": "Début du cavalier roi", "Vienna Game": "Partie viennoise",
  "King's Gambit": "Gambit du roi", "King's Gambit Accepted": "Gambit du roi accepté", "King's Gambit Declined": "Gambit du roi refusé",
  "English Opening": "Début anglais", "Pirc Defense": "Défense Pirc", "Alekhine Defense": "Défense Alekhine",
  "Modern Defense": "Défense moderne", "Nimzo-Indian Defense": "Défense nimzo-indienne", "Dutch Defense": "Défense hollandaise",
  "Grünfeld Defense": "Défense Grünfeld", "Bishop's Opening": "Début du fou", "Center Game": "Partie du centre",
  "Ponziani Opening": "Partie Ponziani", "Englund Gambit": "Gambit Englund", "Owen Defense": "Défense Owen",
  "Nimzowitsch Defense": "Défense Nimzowitsch", "Zukertort Opening": "Début Zukertort", "Indian Defense": "Défense indienne",
  "London System": "Système de Londres", "Queen's Indian Defense": "Défense ouest-indienne", "Catalan Opening": "Partie catalane",
  "Benoni Defense": "Défense Benoni", "Bogo-Indian Defense": "Défense bogo-indienne", "Elephant Gambit": "Gambit de l'éléphant",
  "Latvian Gambit": "Gambit letton", "Danish Gambit": "Gambit danois", "Hungarian Opening": "Début hongrois",
  "Van't Kruijs Opening": "Début Van't Kruijs", "Mieses Opening": "Début Mieses", "Saragossa Opening": "Début de Saragosse",
  "Bird Opening": "Début Bird", "Polish Opening": "Début polonais", "Nimzo-Larsen Attack": "Attaque Nimzo-Larsen",
  "Reti Opening": "Début Réti", "Réti Opening": "Début Réti", "Trompowsky Attack": "Attaque Trompowsky", "Rat Defense": "Défense du rat",
  "Semi-Slav Defense": "Défense semi-slave", "Tarrasch Defense": "Défense Tarrasch", "Old Indian Defense": "Défense vieille-indienne",
  "Horwitz Defense": "Défense Horwitz", "St. George Defense": "Défense Saint-Georges", "Borg Defense": "Défense Borg",
  "Amar Opening": "Début Amar", "Grob Opening": "Début Grob", "Ware Defense": "Défense Ware", "Barnes Defense": "Défense Barnes",
  "Duras Gambit": "Gambit Duras", "Portuguese Opening": "Début portugais", "Kadas Opening": "Début Kadas",
  "Goldsmith Defense": "Défense Goldsmith", "Lion Defense": "Défense du lion", "Blackmar-Diemer Gambit": "Gambit Blackmar-Diemer",
  "Richter-Veresov Attack": "Attaque Richter-Veresov", "Colle System": "Système Colle", "Torre Attack": "Attaque Torre",
};
export const famFr = f => FAM_FR[f] || f;

// Ouvertures populaires pour apprendre, avec le plan à retenir
export const POPULAR = [
  { fam: "Italian Game", color: 'w', line: "e4 e5 Nf3 Nc6 Bc4", plan: [
    "Développe vite : Cf3, Fc4, roque, puis c3 et d3 (plan calme) ou c3 et d4 (plan central).",
    "Le fou c4 vise f7, le point faible des Noirs : surveille les idées Cg5 et Dh5 quand f7 n'est défendu que par le roi.",
    "Dans le plan lent, la manœuvre Cbd2-f1-g3 et la poussée a4 donnent de l'espace.",
    "Contre 3…Cf6 (défense des deux cavaliers), 4.d3 est simple et solide ; 4.Cg5 mène à des complications." ] },
  { fam: "Ruy Lopez", color: 'w', line: "e4 e5 Nf3 Nc6 Bb5", plan: [
    "Le fou b5 attaque le cavalier qui défend e5 : la pression sur e5 dure toute la partie.",
    "Plan type : roque, Te1, c3 puis d4 pour bâtir un centre de pions fort.",
    "Contre 3…a6, recule 4.Fa4 (le fou reviendra en c2) ; l'échange 4.Fxc6 donne une meilleure structure de pions en finale.",
    "Ne prends pas trop vite en e5 si ton pion e4 devient faible : défends-le d'abord (Te1, d3)." ] },
  { fam: "Scotch Game", color: 'w', line: "e4 e5 Nf3 Nc6 d4", plan: [
    "3.d4 ouvre le centre tout de suite : après 3…exd4 4.Cxd4 tu as plus d'espace.",
    "Développement actif : Cc3, Fe2 ou Fd3, roque, puis f4 ou Dd2 selon la position.",
    "Contre 4…Fc5, défends le cavalier d4 avec Fe3 ou joue 5.Cxc6 suivi de Dd2/Fd3." ] },
  { fam: "London System", color: 'w', line: "d4 d5 Bf4", plan: [
    "Même schéma contre presque tout : d4, Ff4, e3, Cf3, c3, Fd3, Cbd2, roque.",
    "Le fou f4 sort avant e3 pour ne pas être enfermé.",
    "Attention à …c5 et …Db6 qui visent b2 : prépare Db3 ou Dc1, ou défends avec Cbd2 et Db3.",
    "Plan d'attaque : Ce5, f4 puis Tf3-h3 contre le roque noir." ] },
  { fam: "Queen's Gambit", color: 'w', line: "d4 d5 c4", plan: [
    "2.c4 attaque le pion d5 pour gagner le contrôle du centre.",
    "Après 2…e6 (refusé) : Cc3, Fg5, e3, Cf3, Fd3 ; la colonne c ouverte est ton terrain de jeu.",
    "Après 2…dxc4 (accepté) : e3 ou e4 puis Fxc4, ne cours pas après le pion avec b3." ] },
  { fam: "Sicilian Defense", color: 'b', line: "e4 c5", plan: [
    "1…c5 crée un déséquilibre : tu échanges un pion de l'aile pour le pion d des Blancs et la colonne c s'ouvre.",
    "Plans types : …d6, …Cf6, …a6 (Najdorf) ou …e6 et …Cc6 (Taimanov) puis jeu sur l'aile dame (…b5, …Tc8).",
    "Contre l'Alapin 2.c3, joue 2…d5 ou 2…Cf6 ; contre 2.Cc3 et 3.f4 (Grand Prix), reste solide avec …Cc6, …g6, …Fg7." ] },
  { fam: "French Defense", color: 'b', line: "e4 e6 d4 d5", plan: [
    "Les Noirs attaquent e4 et acceptent une position un peu passive en échange d'une structure solide.",
    "La poussée …c5 attaque la base de la chaîne de pions blanche (d4) : c'est le plan principal.",
    "Le fou c8 est souvent enfermé : sors-le par …b6 et …Fa6, ou par …Fd7-e8-h5.",
    "Contre l'avance 3.e5 : …c5, …Cc6, …Db6 pour presser d4." ] },
  { fam: "Caro-Kann Defense", color: 'b', line: "e4 c6 d4 d5", plan: [
    "Une défense solide : le pion c6 soutient …d5 sans enfermer le fou c8.",
    "Sors le fou (…Ff5 ou …Fg4) avant de jouer …e6.",
    "Contre l'avance 3.e5 : 3…Ff5 puis …e6 et …c5 pour attaquer le centre.",
    "Ensuite : …Cd7, …Cgf6, roque ; …c5 ou …e5 libèrent ta position." ] },
  { fam: "Scandinavian Defense", color: 'b', line: "e4 d5 exd5 Qxd5 Nc3 Qa5", plan: [
    "1…d5 attaque tout de suite e4 : la partie devient vite claire.",
    "Après 2.exd5 Dxd5 3.Cc3, mets la dame en sécurité (…Da5 ou …Dd6).",
    "Puis développement simple : …Cf6, …c6, …Ff5 ou …Fg4, …e6, …Cbd7." ] },
  { fam: "Italian Game", color: 'b', line: "e4 e5 Nf3 Nc6 Bc4 Bc5", plan: [
    "Contre la partie italienne, 3…Fc5 (Giuoco Piano) est naturel : ton fou vise f2 comme le fou blanc vise f7.",
    "Ensuite : …Cf6, …d6, …O-O ; garde un œil sur les idées Cg5 contre f7.",
    "Si les Blancs jouent c3 et d4, prends en d4 et frappe e4 avec …Cxe4 ou …d5 au bon moment." ] },
  { fam: "Queen's Gambit Declined", color: 'b', line: "d4 d5 c4 e6", plan: [
    "2…e6 tient d5 solidement : c'est l'une des défenses les plus sûres.",
    "Développe : …Cf6, …Fe7, …O-O, …Cbd7, …c6 ; libère-toi ensuite avec …dxc4 puis …c5 ou …e5.",
    "Le fou c8 est le problème de cette ouverture : prépare …b6 et …Fb7, ou …dxc4 et …e5." ] },
  { fam: "Slav Defense", color: 'b', line: "d4 d5 c4 c6", plan: [
    "2…c6 défend d5 sans enfermer le fou c8.",
    "Plan : …Cf6, …dxc4 au bon moment puis …Ff5 ou …Fg4, …e6.",
    "Le pion c4 pris est difficile à garder : rends-le plutôt que d'affaiblir ta position avec …b5 sans soutien." ] },
  { fam: "King's Indian Defense", color: 'b', line: "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6", plan: [
    "Tu laisses les Blancs prendre le centre pour l'attaquer ensuite.",
    "Schéma : …Cf6, …g6, …Fg7, …O-O, …d6 puis …e5 (ou …c5).",
    "Quand le centre se bloque, attaque à l'aile roi avec …Ce8, …f5, …f4, …g5." ] },
];

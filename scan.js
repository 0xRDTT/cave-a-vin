/*
 * ============================================================
 *  Ma cave — le SCAN d'étiquette
 * ============================================================
 *
 * Comment ça marche (tout se passe dans le téléphone, gratuitement) :
 *  1. On prend une photo de l'étiquette (appareil photo du téléphone).
 *  2. On la prépare : taille raisonnable, dans le bon sens, noir et blanc,
 *     contraste étiré.
 *  3. Tesseract.js (un programme de lecture de texte, « OCR ») lit le texte
 *     de la photo. Il est téléchargé la première fois qu'on scanne
 *     (environ 3 Mo), puis gardé par le navigateur.
 *  4. On cherche dans ce texte : le millésime, l'appellation, le nom.
 *     Pour aider, on compare avec les vins déjà dans ta cave.
 *  5. Le formulaire « Ajouter » s'ouvre pré-rempli : tu corriges si besoin,
 *     puis tu valides. Rien n'est écrit dans le Sheet avant.
 *
 * Ce fichier utilise des outils de app.js : simplifier(), ANNEE, donnees,
 * formAjouter(), ouvrirAction(), echapper().
 */


// ---- 1. Les appellations connues ---------------------------------

/*
 * Liste des appellations les plus courantes. Celles de ta cave sont
 * ajoutées automatiquement. Tu peux en ajouter ici, entre guillemets.
 */
const APPELLATIONS_COURANTES = [
  // Bordeaux
  "Pauillac", "Saint-Julien", "Moulis", "Saint-Estèphe", "Margaux", "Moulis-en-Médoc", "Listrac-Médoc",
  "Haut-Médoc", "Médoc", "Pessac-Léognan", "Graves", "Sauternes", "Barsac", "Saint-Émilion Grand Cru",
  "Saint-Émilion", "Pomerol", "Lalande-de-Pomerol", "Fronsac", "Canon-Fronsac", "Montagne-Saint-Émilion",
  "Lussac-Saint-Émilion", "Puisseguin-Saint-Émilion", "Castillon Côtes de Bordeaux", "Blaye Côtes de Bordeaux",
  "Côtes de Bourg", "Entre-Deux-Mers", "Bordeaux Supérieur", "Bordeaux",
  // Bourgogne
  "Chablis", "Gevrey-Chambertin", "Morey-Saint-Denis", "Chambolle-Musigny", "Vougeot", "Vosne-Romanée",
  "Nuits-Saint-Georges", "Aloxe-Corton", "Corton", "Savigny-lès-Beaune", "Beaune", "Pommard", "Volnay",
  "Meursault", "Puligny-Montrachet", "Chassagne-Montrachet", "Santenay", "Mercurey", "Givry", "Rully",
  "Pouilly-Fuissé", "Saint-Véran", "Mâcon", "Marsannay", "Fixin", "Bourgogne",
  // Beaujolais
  "Morgon", "Moulin-à-Vent", "Fleurie", "Brouilly", "Côte de Brouilly", "Juliénas", "Chiroubles",
  "Saint-Amour", "Chénas", "Régnié", "Beaujolais",
  // Rhône
  "Côte-Rôtie", "Condrieu", "Saint-Joseph", "Crozes-Hermitage", "Hermitage", "Cornas", "Saint-Péray",
  "Châteauneuf-du-Pape", "Gigondas", "Vacqueyras", "Rasteau", "Cairanne", "Lirac", "Tavel", "Vinsobres",
  "Côtes du Rhône Villages", "Côtes du Rhône", "Ventoux", "Luberon", "Costières de Nîmes",
  // Loire
  "Sancerre", "Pouilly-Fumé", "Menetou-Salon", "Quincy", "Reuilly", "Vouvray", "Montlouis-sur-Loire",
  "Chinon", "Bourgueil", "Saint-Nicolas-de-Bourgueil", "Saumur-Champigny", "Saumur", "Savennières",
  "Anjou", "Coteaux du Layon", "Muscadet",
  // Sud-Ouest, Languedoc, Provence, autres
  "Cahors", "Madiran", "Jurançon", "Bergerac", "Pécharmant", "Monbazillac", "Gaillac", "Fronton",
  "Côtes de Gascogne", "Irouléguy", "Pic Saint-Loup", "Faugères", "Saint-Chinian", "Minervois",
  "Corbières", "Fitou", "Terrasses du Larzac", "Languedoc", "Collioure", "Banyuls", "Maury",
  "Côtes du Roussillon Villages", "Côtes du Roussillon", "Bandol", "Cassis", "Palette",
  "Côtes de Provence", "Coteaux d'Aix-en-Provence", "Les Baux-de-Provence", "Patrimonio", "Ajaccio",
  "Corse", "Alsace Grand Cru", "Alsace", "Champagne", "Crémant de Bourgogne", "Crémant de Loire",
  "Crémant d'Alsace", "Arbois", "Côtes du Jura", "Château-Chalon", "Savoie", "Vin de France"
];

// Appellations « larges » : on ne les garde que si on ne trouve rien de plus précis
// (« Bordeaux » est écrit sur presque toutes les étiquettes bordelaises).
const APPELLATIONS_LARGES = ["Bordeaux", "Médoc", "Bourgogne", "Beaujolais", "Languedoc", "Alsace", "Vin de France", "Corse", "Savoie"];


// ---- 2. Analyse du texte lu (la partie « intelligente ») -----------

/*
 * Le lecteur de texte fait des fautes : « BISTO » au lieu de « BISTON »,
 * « GRPELLATION » au lieu de « APPELLATION »... On compare donc les mots
 * « à peu près », avec la distance de Levenshtein : le nombre de lettres
 * à changer, ajouter ou enlever pour passer d'un mot à l'autre.
 * « bisto » -> « biston » : 1 lettre à ajouter, distance 1.
 */
function distance(a, b) {
  // Tableau de calcul classique, ligne par ligne.
  let avant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      ligne.push(Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + cout));
    }
    avant = ligne;
  }
  return avant[b.length];
}

/**
 * Combien de fautes on tolère selon la longueur du mot cherché.
 * « strict » (pour les appellations, très nombreuses) : moins de tolérance,
 * sinon un bout de texte mal lu ressemble vite à « Mâcon » ou « Cassis ».
 */
function tolerance(longueur, strict) {
  if (longueur < (strict ? 7 : 5)) return 0;
  if (longueur < (strict ? 10 : 9)) return 1;
  if (longueur < 15) return 2;
  return 3;
}

/** Les mots du texte lu, simplifiés : « CHÂTEAU » -> « chateau ». */
function motsDuTexte(texte) {
  return texte.split(/[^\p{L}\p{N}]+/u).map(simplifierScan).filter((m) => m.length >= 2);
}

/**
 * Le texte lu contient-il « cible » (déjà simplifiée), à quelques fautes près ?
 * On essaie chaque mot, et aussi 2 à 4 mots collés (« saint » + « emilion »).
 * Renvoie le nombre de fautes (0 = parfait) ou -1 si absent.
 */
function chercherApprox(mots, cible, strict) {
  const max = tolerance(cible.length, strict);
  let meilleur = -1;
  for (let i = 0; i < mots.length; i++) {
    let morceau = "";
    for (let n = 0; n < 4 && i + n < mots.length; n++) {
      morceau += mots[i + n];
      if (morceau.length > cible.length + max) break;
      if (Math.abs(morceau.length - cible.length) > max) continue;
      const d = distance(morceau, cible);
      if (d <= max && (meilleur === -1 || d < meilleur)) meilleur = d;
    }
  }
  return meilleur;
}

// Mots trop courants pour reconnaître un vin (on ne s'en sert pas pour le nom).
const MOTS_COMMUNS = ["chateau", "domaine", "clos", "grand", "saint", "cru", "classe", "cuvee",
  "vieilles", "vignes", "reserve", "blanc", "rouge", "rose", "haut", "bordeaux", "superieur",
  "les", "des", "del", "mas", "maison", "famille", "premier", "second", "vin"];

/**
 * Reçoit le texte brut lu sur la photo et la liste des vins de la cave.
 * Renvoie { nom, annee, appellation, garde, remarques: [...] }.
 *
 * Cette fonction ne touche pas à la page : on peut la tester seule.
 */
function analyserTexteEtiquette(texte, vinsConnus) {
  const remarques = [];
  const lignes = texte.split("\n").map((l) => l.trim()).filter((l) => l.length > 1);
  const mots = motsDuTexte(texte);

  // -- Millésime : un nombre de 4 chiffres entre 1950 et cette année.
  //    On ignore « depuis 1855 », « fondé en 1902 », « since 1890 »...
  //    Priorité à une année seule sur sa ligne, puis à la plus récente.
  const annees = [];
  lignes.forEach((ligne) => {
    const regexAnnee = /(?:\b(depuis|since|fond[ée]e?|founded|cr[ée]{1,2}e?|est\.?)(?:\s+en)?\s+)?\b(19[5-9]\d|20\d\d)\b/gi;
    let m;
    while ((m = regexAnnee.exec(ligne)) !== null) {
      const annee = Number(m[2]);
      if (annee > ANNEE) continue;   // dans le futur : ce n'est pas un millésime
      if (m[1]) continue;            // « depuis 1855 » : date de fondation
      const seule = ligne.replace(/[^\p{L}\p{N}]/gu, "") === m[2];
      annees.push({ annee, seule });
    }
  });
  annees.sort((x, y) => (y.seule - x.seule) || (y.annee - x.annee));
  const annee = annees.length ? String(annees[0].annee) : "";
  const differentes = [...new Set(annees.map((x) => x.annee))];
  if (differentes.length > 1) remarques.push("Plusieurs années lues (" + differentes.join(", ") + ") : vérifie le millésime.");
  if (!annee) remarques.push("Millésime non lu (souvent sur la collerette ou la contre-étiquette).");

  // -- Appellation.
  const appellation = trouverAppellation(texte, mots, vinsConnus);

  // -- Nom : d'abord un vin déjà dans ta cave (même orthographe = quantités
  //    regroupées dans le Sheet). On compare les mots « rares » de chaque nom
  //    (« biston », « brillette ») avec les mots lus, à quelques fautes près.
  let nom = "";
  let vinConnu = null;
  let meilleurScore = 0;
  const dejaVus = new Set();
  vinsConnus.forEach((v) => {
    if (dejaVus.has(v.nom)) return;
    dejaVus.add(v.nom);
    const motsNom = String(v.nom).split(/[^\p{L}\p{N}]+/u).map(simplifierScan)
      .filter((x) => x.length >= 5 && !MOTS_COMMUNS.includes(x));
    let score = 0;
    motsNom.forEach((x) => { if (chercherApprox(mots, x) >= 0) score += x.length; });
    if (score >= 5 && score > meilleurScore) { meilleurScore = score; vinConnu = v; }
  });

  if (vinConnu) {
    nom = vinConnu.nom;
    remarques.push("Reconnu dans ta cave : " + vinConnu.nom + ".");
  } else {
    // Sinon : une ligne « Château / Domaine / Clos... » (même mal lue : « IMTEAU »).
    const motsNom = /(ch[aâ]teau|[aâ]teau\b|\bdomaine\b|\bclos\b|\bmas\b|\bmaison\b|\bvignobles?\b)/i;
    const aEviter = /(bouteille|au ch[aâ]teau|propri[ée]t|r[ée]coltant|contr[oô]l|appellation|produ|www|\.fr|\.com)/i;
    const ligne = lignes.find((l) => motsNom.test(l) && !aEviter.test(l));
    if (ligne) nom = joliNom(ligne.replace(/\S*[AÂaâ]TEAU\b/i, "Château"));
    if (!nom) remarques.push("Nom non trouvé : tape-le.");
    else remarques.push("Nom deviné, à vérifier.");
  }

  // -- Garde : on ne l'invente pas. On reprend celle du même vin dans ta cave,
  //    sinon la plus fréquente pour cette appellation dans ta cave.
  let garde = "";
  if (vinConnu && vinConnu.garde) {
    garde = vinConnu.garde;
  } else if (appellation) {
    const gardes = vinsConnus
      .filter((v) => v.garde && simplifierScan(v.appellation) === simplifierScan(appellation))
      .map((v) => v.garde);
    garde = plusFrequent(gardes);
    if (garde) remarques.push("Garde reprise de tes autres " + appellation + " : à vérifier.");
  }

  return { nom, annee, appellation, garde, remarques };
}

/** Cherche l'appellation dans le texte, à quelques fautes près. */
function trouverAppellation(texte, mots, vinsConnus) {
  // Toutes les appellations connues : la liste ci-dessus + celles de ta cave.
  // On garde l'orthographe de ta cave quand elle existe.
  const connues = {};
  APPELLATIONS_COURANTES.forEach((a) => { connues[simplifierScan(a)] = a; });
  vinsConnus.forEach((v) => { if (v.appellation) connues[simplifierScan(v.appellation)] = v.appellation; });

  // On note chaque appellation trouvée : les précises avant les larges,
  // puis celles lues sans faute, puis les plus longues.
  let meilleure = "";
  let meilleurScore = -1;
  Object.keys(connues).forEach((s) => {
    if (s.length < 4) return;
    let fautes = chercherApprox(mots, s, true);
    // « SAINT- » est souvent mal lu (lettres décorées) : on essaie aussi sans.
    if (fautes < 0 && /^saint./.test(s) && s.length >= 11) {
      fautes = chercherApprox(mots, s.slice(5), true);
      if (fautes >= 0) fautes += 1;
    }
    if (fautes < 0) return;
    const large = APPELLATIONS_LARGES.some((a) => simplifierScan(a) === s);
    const score = (large ? 0 : 1000) - fautes * 100 + s.length;
    if (score > meilleurScore) { meilleurScore = score; meilleure = connues[s]; }
  });
  return meilleure;
}

/**
 * Note la qualité d'une lecture : nombre de mots « d'étiquette » reconnus
 * (appellation, contrôlée, château...) et de vrais mots. Sert à trouver
 * dans quel sens la photo a été prise.
 */
function noterLecture(texte) {
  const vocabulaire = ["appellation", "controlee", "protegee", "chateau", "bouteille", "grand", "cru",
    "france", "bordeaux", "proprietaire", "recolte", "domaine", "produit", "product", "vin", "mis",
    "superieur", "classe", "vigneron", "contains", "sulfites", "saint", "famille"];
  let note = 0;
  motsDuTexte(texte).forEach((m) => {
    if (m.length >= 3 && /^[a-z]+$/.test(m)) note += 1;
    if (vocabulaire.some((v) => chercherApprox([m], v) >= 0)) note += 5;
  });
  return note;
}

/** Comme simplifier() de app.js, mais sans retirer « château » au début. */
function simplifierScan(texte) {
  return String(texte || "").toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** « CHATEAU  LYNCH-BAGES » -> « Château Lynch-Bages ». */
function joliNom(texte) {
  return texte
    .replace(/[^\p{L}\p{N}' -]/gu, " ")   // retire les symboles parasites de la lecture
    .replace(/\s+/g, " ").trim()
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (tout, avant, lettre) => avant + lettre.toUpperCase())
    .replace(/^Chateau\b/, "Château")
    .replace(/\b(De|Du|Des|La|Le|Les|Et|En|Sur|Lès)\b/g, (mot, x, position) => (position === 0 ? mot : mot.toLowerCase()));
}

/** La valeur la plus fréquente d'une liste (ou "" si vide). */
function plusFrequent(liste) {
  const comptes = {};
  liste.forEach((x) => { comptes[x] = (comptes[x] || 0) + 1; });
  return Object.keys(comptes).sort((a, b) => comptes[b] - comptes[a])[0] || "";
}


// ---- 3. Photo et lecture (la partie navigateur) --------------------

/** Charge Tesseract.js la première fois (inutile de le charger si on ne scanne pas). */
function chargerTesseract() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, echec) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js";
    script.onload = ok;
    script.onerror = () => echec(new Error("Impossible de charger le lecteur de texte (pas de réseau ?)"));
    document.head.appendChild(script);
  });
}

/**
 * Prépare la photo pour la lecture : on la réduit (« taille » pixels de
 * côté maximum), on la tourne de « angle » degrés (0, 90, 180 ou 270) et,
 * si « gris » est vrai, on la passe en noir et blanc avec plus de contraste.
 * Renvoie un « canvas » (une image dessinée dans la page, invisible).
 */
function preparerPhoto(image, taille, angle, gris) {
  const echelle = Math.min(1, taille / Math.max(image.width, image.height));
  const l = Math.round(image.width * echelle);
  const h = Math.round(image.height * echelle);
  const couche = angle === 90 || angle === 270;   // tournée d'un quart : largeur et hauteur s'échangent
  const canvas = document.createElement("canvas");
  canvas.width = couche ? h : l;
  canvas.height = couche ? l : h;
  const ctx = canvas.getContext("2d");
  if (gris) ctx.filter = "grayscale(1)";
  // On se place au centre, on tourne, puis on dessine l'image centrée.
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(angle * Math.PI / 180);
  ctx.drawImage(image, -l / 2, -h / 2, l, h);
  if (gris) etirerContraste(canvas);
  return canvas;
}

/**
 * Étire le contraste : le gris le plus sombre de la photo devient noir,
 * le plus clair devient blanc (on ignore les 1 % les plus extrêmes).
 * Aide beaucoup sur les étiquettes crème ou texturées.
 */
function etirerContraste(canvas) {
  const ctx = canvas.getContext("2d");
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;   // R, V, B, transparence, R, V, B, ... (déjà en gris : R = V = B)

  // 1. Combien de pixels pour chaque niveau de gris (0 à 255) ?
  const compte = new Array(256).fill(0);
  for (let i = 0; i < px.length; i += 4) compte[px[i]]++;

  // 2. Le niveau sous lequel il y a 1 % des pixels, et celui au-dessus duquel il y en a 1 %.
  const seuil = (px.length / 4) * 0.01;
  let bas = 0, haut = 255, cumul = 0;
  while (bas < 255 && (cumul += compte[bas]) < seuil) bas++;
  cumul = 0;
  while (haut > 0 && (cumul += compte[haut]) < seuil) haut--;
  if (haut <= bas) return;

  // 3. On étale [bas, haut] sur [0, 255].
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, Math.round((px[i] - bas) * 255 / (haut - bas))));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

/** Ouvre l'appareil photo ; quand la photo est prise, lance la lecture. */
function lancerScan() {
  // Un champ « fichier » invisible : capture="environment" ouvre directement
  // l'appareil photo arrière sur téléphone (sur PC : choix d'un fichier).
  const champ = document.createElement("input");
  champ.type = "file";
  champ.accept = "image/*";
  champ.capture = "environment";
  champ.onchange = () => { if (champ.files[0]) lireEtiquette(champ.files[0]); };
  champ.click();
}

/**
 * Lit la photo et ouvre le formulaire « Ajouter » pré-rempli.
 *  Étape 1 : on lit une petite version de la photo dans les 4 sens, et on
 *            garde le sens qui donne le plus de vrais mots (les étiquettes
 *            sont souvent photographiées bouteille couchée).
 *  Étape 2 : dans ce sens, on relit en grand, de 3 façons différentes
 *            (le lecteur rate des mots différents à chaque fois), et on
 *            analyse tout le texte obtenu.
 */
async function lireEtiquette(fichier) {
  ouvrirAction(`
    <h2>📷 Lecture de l'étiquette…</h2>
    <p id="scan-etat" class="discret">Préparation de la photo…</p>
    <div class="piste-scan"><div id="scan-barre"></div></div>
    <p class="discret">Compte 10 à 30 secondes.</p>
    <div class="boutons"><button type="button" class="btn-fermer">Annuler</button></div>`);
  let annule = false;
  $("#action .btn-fermer").onclick = () => { annule = true; $("#action").close(); };
  const etat = (texte, progression) => {
    if ($("#scan-etat")) $("#scan-etat").textContent = texte;
    if ($("#scan-barre")) $("#scan-barre").style.width = Math.round(progression * 100) + "%";
  };

  let worker;
  try {
    const image = await createImageBitmap(fichier);
    etat("Chargement du lecteur (la première fois, ~3 Mo)…", 0.05);
    await chargerTesseract();
    worker = await Tesseract.createWorker("fra");   // "fra" = lecture en français (accents)

    // Étape 1 : dans quel sens est l'étiquette ?
    // Mode 11 = « texte épars » : cherche des mots partout, idéal pour une étiquette.
    await worker.setParameters({ tessedit_pageseg_mode: "11" });
    let meilleurAngle = 0;
    let meilleureNote = -1;
    const angles = [0, 90, 270, 180];
    for (let i = 0; i < angles.length; i++) {
      if (annule) return;
      etat("Recherche du sens de l'étiquette…", 0.1 + i * 0.1);
      const lu = await worker.recognize(preparerPhoto(image, 1400, angles[i], true));
      const note = noterLecture(lu.data.text);
      if (note > meilleureNote) { meilleureNote = note; meilleurAngle = angles[i]; }
    }

    // Étape 2 : lecture détaillée dans le bon sens.
    const essais = [
      { mode: "3", gris: true },    // mode 3 = page « normale »
      { mode: "11", gris: true },
      { mode: "11", gris: false }
    ];
    let texte = "";
    for (let i = 0; i < essais.length; i++) {
      if (annule) return;
      etat("Lecture du texte (" + (i + 1) + "/3)…", 0.5 + i * 0.15);
      await worker.setParameters({ tessedit_pageseg_mode: essais[i].mode });
      const lu = await worker.recognize(preparerPhoto(image, 2600, meilleurAngle, essais[i].gris));
      texte += lu.data.text + "\n";
    }
    if (annule) return;

    const trouve = analyserTexteEtiquette(texte, donnees.vins);
    formAjouter(Object.assign(trouve, { texteLu: texte }));
  } catch (err) {
    if (annule) return;
    etat("Échec : " + err.message, 0);
  } finally {
    if (worker) worker.terminate();
  }
}

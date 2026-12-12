/*
 * ============================================================
 *  Ma cave — le SCAN d'étiquette
 * ============================================================
 *
 * Comment ça marche (tout se passe dans le téléphone, gratuitement) :
 *  1. On prend une photo de l'étiquette (appareil photo du téléphone).
 *  2. On la prépare : taille raisonnable, noir et blanc, plus de contraste.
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
  "Pauillac", "Saint-Julien", "Saint-Estèphe", "Margaux", "Moulis-en-Médoc", "Listrac-Médoc",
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
const APPELLATIONS_LARGES = ["Bordeaux", "Bourgogne", "Beaujolais", "Languedoc", "Alsace", "Vin de France", "Corse", "Savoie"];


// ---- 2. Analyse du texte lu (la partie « intelligente ») -----------

/**
 * Reçoit le texte brut lu sur la photo et la liste des vins de la cave.
 * Renvoie { nom, annee, appellation, garde, remarques: [...] }.
 *
 * Cette fonction ne touche pas à la page : on peut la tester seule.
 */
function analyserTexteEtiquette(texte, vinsConnus) {
  const remarques = [];
  const lignes = texte.split("\n").map((l) => l.trim()).filter((l) => l.length > 1);
  const texteSimple = simplifierScan(texte);

  // -- Millésime : un nombre de 4 chiffres entre 1950 et cette année.
  //    On ignore « depuis 1855 », « fondé en 1902 », « since 1890 »...
  const annees = [];
  const regexAnnee = /(?:\b(depuis|since|fond[ée]e?|founded|cr[ée]{1,2}e?|est\.?)(?:\s+en)?\s+)?\b(19[5-9]\d|20\d\d)\b/gi;
  let m;
  while ((m = regexAnnee.exec(texte)) !== null) {
    const annee = Number(m[2]);
    if (annee > ANNEE) continue;   // dans le futur : ce n'est pas un millésime
    if (m[1]) continue;            // « depuis 1855 » : date de fondation
    if (!annees.includes(annee)) annees.push(annee);
  }
  const annee = annees.length ? String(annees[0]) : "";
  if (annees.length > 1) remarques.push("Plusieurs années lues (" + annees.join(", ") + ") : vérifie le millésime.");
  if (!annee) remarques.push("Millésime non lu (souvent sur la collerette ou la contre-étiquette).");

  // -- Appellation.
  const appellation = trouverAppellation(texte, texteSimple, vinsConnus);

  // -- Nom : d'abord un vin déjà dans ta cave (même orthographe = quantités
  //    regroupées dans le Sheet), sinon une ligne « Château / Domaine / Clos... ».
  let nom = "";
  let vinConnu = null;
  vinsConnus.forEach((v) => {
    const s = simplifierScan(v.nom).replace(/^chateau/, "");
    if (s.length >= 5 && texteSimple.includes(s) && (!vinConnu || s.length > simplifierScan(vinConnu.nom).length)) {
      vinConnu = v;
    }
  });
  if (vinConnu) {
    nom = vinConnu.nom;
    remarques.push("Reconnu dans ta cave : " + vinConnu.nom + ".");
  } else {
    const motsNom = /\b(ch[aâ]teau|chateau|domaine|clos|mas|maison|vignobles?|ch\.)\b/i;
    const aEviter = /(bouteille|propri[ée]taire|r[ée]coltant|contr[oô]l|appellation|produit|product|www|\.fr|\.com)/i;
    const ligne = lignes.find((l) => motsNom.test(l) && !aEviter.test(l));
    if (ligne) nom = joliNom(ligne);
    else {
      // Faute de mieux : la plus longue ligne écrite en MAJUSCULES.
      const majuscules = lignes
        .filter((l) => l.replace(/[^A-ZÀ-Ý]/g, "").length >= 4 && l === l.toUpperCase() && !aEviter.test(l) && !/\d/.test(l))
        .sort((a, b) => b.length - a.length);
      if (majuscules.length) nom = joliNom(majuscules[0]);
    }
    if (!nom) remarques.push("Nom non trouvé : tape-le.");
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

/** Cherche l'appellation dans le texte. */
function trouverAppellation(texte, texteSimple, vinsConnus) {
  // Toutes les appellations connues : la liste ci-dessus + celles de ta cave.
  // On garde l'orthographe de ta cave quand elle existe.
  const connues = {};
  APPELLATIONS_COURANTES.forEach((a) => { connues[simplifierScan(a)] = a; });
  vinsConnus.forEach((v) => { if (v.appellation) connues[simplifierScan(v.appellation)] = v.appellation; });

  // 1. La mention officielle : « Appellation Pauillac Contrôlée ».
  const officielle = texte.replace(/\n/g, " ")
    .match(/appellation\s+(.{3,40}?)\s+(contr[oô0]l[ée]e|prot[ée]g[ée]e)/i);
  if (officielle) {
    const s = simplifierScan(officielle[1]);
    if (connues[s]) return connues[s];
    // Pas dans la liste : on garde le texte lu, joliment écrit.
    if (s.length >= 4) return joliNom(officielle[1]);
  }

  // 2. Sinon : l'appellation connue trouvée dans le texte, la plus précise.
  let meilleure = "";
  let meilleurScore = 0;
  Object.keys(connues).forEach((s) => {
    if (s.length < 4 || !texteSimple.includes(s)) return;
    const large = APPELLATIONS_LARGES.some((a) => simplifierScan(a) === s);
    const score = s.length + (large ? 0 : 100);
    if (score > meilleurScore) { meilleurScore = score; meilleure = connues[s]; }
  });
  return meilleure;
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
 * Prépare la photo pour la lecture : on la redimensionne (environ 2000 pixels
 * de large maximum), on la passe en gris et on augmente le contraste.
 * Renvoie un « canvas » (une image dessinée dans la page, invisible).
 */
async function preparerPhoto(fichier) {
  const image = await createImageBitmap(fichier);
  const echelle = Math.min(1, 2000 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * echelle);
  canvas.height = Math.round(image.height * echelle);
  const ctx = canvas.getContext("2d");
  ctx.filter = "grayscale(1) contrast(1.6)";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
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

/** Lit la photo et ouvre le formulaire « Ajouter » pré-rempli. */
async function lireEtiquette(fichier) {
  ouvrirAction(`
    <h2>📷 Lecture de l'étiquette…</h2>
    <p id="scan-etat" class="discret">Préparation de la photo…</p>
    <div class="piste-scan"><div id="scan-barre"></div></div>
    <div class="boutons"><button type="button" class="btn-fermer">Annuler</button></div>`);
  let annule = false;
  $("#action .btn-fermer").onclick = () => { annule = true; $("#action").close(); };
  const etat = (texte, progression) => {
    if ($("#scan-etat")) $("#scan-etat").textContent = texte;
    if ($("#scan-barre") && progression != null) $("#scan-barre").style.width = Math.round(progression * 100) + "%";
  };

  let worker;
  try {
    const canvas = await preparerPhoto(fichier);
    etat("Chargement du lecteur (la première fois, ~3 Mo)…", 0.05);
    await chargerTesseract();
    // "fra" = lecture en français (accents). logger : suivre l'avancement.
    worker = await Tesseract.createWorker("fra", 1, {
      logger: (info) => { if (info.status === "recognizing text") etat("Lecture du texte…", info.progress); }
    });
    const resultat = await worker.recognize(canvas);
    if (annule) return;

    const texte = resultat.data.text || "";
    const trouve = analyserTexteEtiquette(texte, donnees.vins);
    formAjouter(Object.assign(trouve, { texteLu: texte }));
  } catch (err) {
    if (annule) return;
    etat("Échec : " + err.message, 0);
  } finally {
    if (worker) worker.terminate();
  }
}

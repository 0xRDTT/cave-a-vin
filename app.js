/*
 * ============================================================
 *  Ma cave — le code de l'application (lecture seule)
 * ============================================================
 *
 * Fonctionnement général :
 *  1. Au démarrage, on affiche tout de suite la dernière liste
 *     gardée sur l'appareil (pratique sans réseau).
 *  2. On demande la liste à jour à l'API (Apps Script).
 *  3. On affiche : la cave (avec recherche et filtres), les alertes,
 *     les stats et la feuille Notes.
 *
 * Tout le code est « à plat » : des fonctions simples, appelées
 * les unes après les autres. Pas de framework.
 */

// ---- Raccourcis -------------------------------------------------

// $("#id") renvoie l'élément de la page qui a cet id.
const $ = (selecteur) => document.querySelector(selecteur);

// L'année en cours, pour les alertes de garde.
const ANNEE = new Date().getFullYear();

// Les données reçues de l'API : { vins: [...], classement: [...], notes: [...] }
let donnees = null;


// ---- Réglages gardés sur l'appareil -----------------------------

/*
 * localStorage = un petit espace de stockage du navigateur, propre à
 * cet appareil. On y garde l'adresse de l'API, la clé, et la dernière
 * liste reçue. try/catch : si le navigateur refuse, l'app marche quand même.
 */
function lireStockage(nom) {
  try { return localStorage.getItem(nom); } catch (e) { return null; }
}
function ecrireStockage(nom, valeur) {
  try { localStorage.setItem(nom, valeur); } catch (e) { /* tant pis */ }
}


// ---- Chargement des données -------------------------------------

/** Demande la liste à jour à l'API et l'affiche. */
async function charger() {
  const url = lireStockage("apiUrl");
  const cle = lireStockage("apiCle");

  // Pas encore réglé : on ouvre la fenêtre des réglages.
  if (!url || !cle) {
    afficherBandeau("Renseigne l'adresse de l'API et ta clé pour commencer.");
    ouvrirReglages();
    return;
  }

  $("#resume").textContent = "Mise à jour…";
  try {
    // fetch() envoie la requête et attend la réponse.
    const reponse = await fetch(url + "?cle=" + encodeURIComponent(cle));
    const json = await reponse.json();
    if (!json.ok) throw new Error(json.erreur || "Réponse invalide");

    donnees = json;
    ecrireStockage("derniereLecture", JSON.stringify(json)); // pour le mode hors ligne
    cacherBandeau();
    toutAfficher();
  } catch (erreur) {
    // Réseau absent, mauvaise clé... on garde ce qu'on avait.
    afficherBandeau("Impossible de joindre le Sheet (" + erreur.message + "). Affichage de la dernière liste connue.");
    if (donnees) toutAfficher();
    else $("#resume").textContent = "Aucune donnée";
  }
}

/** Au démarrage : affiche la dernière liste gardée, s'il y en a une. */
function chargerDepuisAppareil() {
  const texte = lireStockage("derniereLecture");
  if (!texte) return;
  try {
    donnees = JSON.parse(texte);
    toutAfficher();
  } catch (e) { /* donnée abîmée : on ignore */ }
}


// ---- Petits calculs sur un vin ----------------------------------

/**
 * Statut de garde, même règle que le tableau de bord :
 *  - "depasse" : l'année de fin de garde est passée
 *  - "bientot" : il reste 2 ans ou moins
 *  - ""        : pas d'alerte (ou garde inconnue)
 */
function statutGarde(vin) {
  if (!vin.finGarde) return "";
  if (ANNEE > vin.finGarde) return "depasse";
  if (ANNEE >= vin.finGarde - 2) return "bientot";
  return "";
}

/**
 * Met un texte sous une forme simple pour comparer des noms :
 * "Château Biston-Brillette" et "Chateau Biston Brillette" -> "bistonbrillette".
 */
function simplifier(texte) {
  return String(texte)
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // sans accents
    .replace(/[^a-z0-9]/g, "")                        // sans espaces ni ponctuation
    .replace(/^chateau/, "");                         // « Château » au début ne compte pas
}

/** Cherche le vin dans la feuille Classement. Renvoie la ligne trouvée, ou null. */
function trouverClassement(vin) {
  const nom = simplifier(vin.nom);
  return (donnees.classement || []).find((c) => simplifier(c.nom) === nom) || null;
}

/**
 * Petit nom du classement pour le badge, par exemple « 1855 · 2nd vin ».
 * On regarde d'abord le texte du classement, puis la famille (le titre de
 * section de ta feuille Classement).
 */
function nomCourtClassement(c) {
  const texte = (c.classement + " " + (c.famille || "")).toLowerCase();
  let nom;
  if (c.classement.toLowerCase().includes("cru bourgeois")) nom = "Cru Bourgeois";
  else if (texte.includes("1855")) nom = "1855";
  else if (texte.includes("saint-émilion") || texte.includes("saint-emilion")) nom = "St-Émilion";
  else if (texte.includes("graves")) nom = "Graves";
  else if (texte.includes("bourgeois")) nom = "Cru Bourgeois";
  else nom = "classé";
  if (texte.includes("second vin")) nom += " · 2nd vin";
  return nom;
}

/** Nom de classe CSS pour la couleur d'une cave : "Pessac" -> "cave-pessac". */
function classeCave(cave) {
  return "cave-" + simplifier(cave);
}

/** Protège un texte avant de l'insérer dans la page (évite d'interpréter du HTML). */
function echapper(texte) {
  return String(texte ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}


// ---- Affichage ---------------------------------------------------

/** Met à jour tous les onglets d'un coup. */
function toutAfficher() {
  const total = donnees.vins.reduce((somme, v) => somme + v.quantite, 0);
  const date = new Date(donnees.lecture).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  $("#resume").textContent = total + " bouteilles · lu le " + date;

  remplirFiltreRegions();
  afficherListe();
  afficherAlertes();
  afficherStats();
  afficherNotes();
}

/** Remplit la liste déroulante des régions avec celles présentes dans la cave. */
function remplirFiltreRegions() {
  const select = $("#filtre-region");
  const choixActuel = select.value;
  const regions = [...new Set(donnees.vins.map((v) => v.region))].sort((a, b) => a.localeCompare(b));
  select.innerHTML = '<option value="">Toutes régions</option>' +
    regions.map((r) => `<option>${echapper(r)}</option>`).join("");
  select.value = choixActuel;
}

/** Fabrique le HTML d'une ligne de vin (utilisé par la liste et les alertes). */
function htmlVin(vin) {
  const statut = statutGarde(vin);
  const classe = trouverClassement(vin);
  let badges = `<span class="badge ${classeCave(vin.cave)}">${echapper(vin.cave)}</span>`;
  if (classe) badges += `<span class="badge classe">★ ${echapper(nomCourtClassement(classe))}</span>`;
  if (statut === "bientot") badges += `<span class="badge bientot">à boire avant ${vin.finGarde}</span>`;
  if (statut === "depasse") badges += `<span class="badge depasse">garde dépassée (${vin.finGarde})</span>`;
  if (vin.deplacement) badges += `<span class="badge deplacer">à déplacer : ${echapper(vin.deplacement)}</span>`;

  return `
    <li class="vin ${classeCave(vin.cave)}" data-cave="${echapper(vin.cave)}" data-ligne="${vin.ligne}">
      <div class="qte">${vin.quantite}</div>
      <div class="infos">
        <div class="nom">${echapper(vin.nom)} ${vin.annee ? "· " + echapper(vin.annee) : ""}</div>
        <div class="sous">${echapper(vin.appellation || "Sans appellation")} · ${echapper(vin.region)}</div>
        <div class="badges">${badges}</div>
      </div>
    </li>`;
}

/** Onglet Cave : applique recherche, filtres et tri, puis affiche. */
function afficherListe() {
  if (!donnees) return;
  const texte = simplifier($("#recherche").value);
  const cave = $("#filtre-cave").value;
  const region = $("#filtre-region").value;
  const tri = $("#tri").value;

  // 1. Filtrer
  let vins = donnees.vins.filter((v) => v.quantite > 0);
  if (cave) vins = vins.filter((v) => v.cave === cave);
  if (region) vins = vins.filter((v) => v.region === region);
  if (texte) {
    vins = vins.filter((v) =>
      simplifier(v.nom + v.appellation + v.region + v.notes + v.annee).includes(texte));
  }

  // 2. Trier
  const parNom = (a, b) => a.nom.localeCompare(b.nom);
  if (tri === "nom") vins.sort(parNom);
  if (tri === "annee") vins.sort((a, b) => (Number(a.annee) || 9999) - (Number(b.annee) || 9999) || parNom(a, b));
  if (tri === "garde") vins.sort((a, b) => (a.finGarde || 9999) - (b.finGarde || 9999) || parNom(a, b));
  if (tri === "quantite") vins.sort((a, b) => b.quantite - a.quantite || parNom(a, b));
  if (tri === "classe") {
    // Les classés d'abord, regroupés par classement, puis les autres par nom.
    const cleClasse = (v) => { const c = trouverClassement(v); return c ? "0" + nomCourtClassement(c) : "1"; };
    vins.sort((a, b) => cleClasse(a).localeCompare(cleClasse(b)) || parNom(a, b));
  }

  // 3. Afficher
  const bouteilles = vins.reduce((s, v) => s + v.quantite, 0);
  $("#compte").textContent = vins.length + " vins · " + bouteilles + " bouteilles";
  $("#liste").innerHTML = vins.map(htmlVin).join("") || '<p class="discret">Aucun vin ne correspond.</p>';
}

/** Onglet Alertes : les vins à boire bientôt, les plus urgents d'abord. */
function afficherAlertes() {
  const vins = donnees.vins
    .filter((v) => v.quantite > 0 && statutGarde(v) !== "")
    .sort((a, b) => a.finGarde - b.finGarde || a.nom.localeCompare(b.nom));

  $("#liste-alertes").innerHTML = vins.map(htmlVin).join("") || '<p class="discret">Rien d\'urgent.</p>';

  // Le petit chiffre rouge sur l'onglet.
  const pastille = $("#nb-alertes");
  pastille.textContent = vins.length;
  pastille.hidden = vins.length === 0;
}

/** Additionne les bouteilles par une propriété (cave, region, annee...). */
function totauxPar(propriete) {
  const totaux = {};
  donnees.vins.forEach((v) => {
    const cle = String(v[propriete] || "Non renseigné");
    totaux[cle] = (totaux[cle] || 0) + v.quantite;
  });
  return Object.entries(totaux); // [["Bordeaux", 141], ["Loire", 1], ...]
}

/** Bouteilles par classement (badge court), les plus nombreuses d'abord. */
function totauxClassement() {
  const totaux = {};
  donnees.vins.forEach((v) => {
    const c = trouverClassement(v);
    if (!c || v.quantite === 0) return;
    const nom = nomCourtClassement(c);
    totaux[nom] = (totaux[nom] || 0) + v.quantite;
  });
  return Object.entries(totaux).sort((a, b) => b[1] - a[1]);
}

/** Fabrique un bloc de barres horizontales. */
function htmlBarres(titre, lignes) {
  const max = Math.max(...lignes.map((l) => l[1]), 1);
  const barres = lignes.map(([nom, val]) => `
    <div class="barre">
      <span>${echapper(nom)}</span>
      <div class="piste"><div class="rempli" style="width:${(val / max) * 100}%"></div></div>
      <span class="val">${val}</span>
    </div>`).join("");
  return `<div class="bloc"><h2>${titre}</h2>${barres}</div>`;
}

/** Onglet Stats : totaux par cave, région et année. */
function afficherStats() {
  const parCave = totauxPar("cave");
  const parRegion = totauxPar("region").sort((a, b) => b[1] - a[1]);
  const parAnnee = totauxPar("annee").sort((a, b) => (Number(a[0]) || 9999) - (Number(b[0]) || 9999));
  const total = donnees.vins.reduce((s, v) => s + v.quantite, 0);
  const nbClasses = donnees.vins.filter((v) => v.quantite > 0 && trouverClassement(v))
    .reduce((s, v) => s + v.quantite, 0);

  $("#stats").innerHTML = `
    <div class="bloc chiffres">
      ${parCave.map(([c, n]) => `<div><b>${n}</b>${echapper(c)}</div>`).join("")}
      <div><b>${total}</b>au total</div>
      <div><b>${nbClasses}</b>classées ★</div>
    </div>
    ${htmlBarres("Par région", parRegion)}
    ${htmlBarres("Par classement", totauxClassement())}
    ${htmlBarres("Par année", parAnnee)}`;
}

/**
 * Onglet Notes : la feuille Notes contient plusieurs blocs côte à côte
 * (colonne A : envies ; colonnes F à K : primeurs). On découpe la feuille
 * en blocs de colonnes séparés par des colonnes vides, puis on affiche
 * chaque bloc l'un sous l'autre (plus lisible sur téléphone).
 */
function afficherNotes() {
  const lignes = donnees.notes || [];
  if (lignes.length === 0) { $("#notes").innerHTML = '<p class="discret">La feuille Notes est vide.</p>'; return; }

  // 1. Quelles colonnes contiennent quelque chose ?
  const nbColonnes = Math.max(...lignes.map((l) => l.length));
  const remplie = [];
  for (let c = 0; c < nbColonnes; c++) {
    remplie.push(lignes.some((l) => String(l[c] || "").trim() !== ""));
  }

  // 2. Regrouper les colonnes remplies qui se suivent : [[0], [5,6,7,8,9,10]]
  const blocs = [];
  remplie.forEach((estRemplie, c) => {
    if (!estRemplie) return;
    const dernier = blocs[blocs.length - 1];
    if (dernier && dernier[dernier.length - 1] === c - 1) dernier.push(c);
    else blocs.push([c]);
  });

  // 3. Afficher chaque bloc : une ligne d'une seule cellule = du texte,
  //    plusieurs cellules = une ligne de tableau.
  $("#notes").innerHTML = blocs.map((colonnes) => {
    const contenu = lignes
      .map((l) => colonnes.map((c) => String(l[c] || "").trim()))
      .filter((cellules) => cellules.some((x) => x !== ""));
    const html = contenu.map((cellules) => {
      const pleines = cellules.filter((x) => x !== "");
      if (pleines.length === 1) return `<tr><td colspan="${colonnes.length}">${echapper(pleines[0])}</td></tr>`;
      return "<tr>" + cellules.map((x) => `<td>${echapper(x)}</td>`).join("") + "</tr>";
    }).join("");
    return `<div class="bloc table-defile"><table class="notes-table">${html}</table></div>`;
  }).join("");
}


// ---- Fiche détaillée d'un vin -----------------------------------

function ouvrirFiche(cave, ligne) {
  const vin = donnees.vins.find((v) => v.cave === cave && v.ligne === Number(ligne));
  if (!vin) return;
  const classe = trouverClassement(vin);
  const statut = statutGarde(vin);
  const garde = vin.finGarde
    ? `${echapper(vin.garde)} → jusqu'à ${vin.finGarde}${statut === "depasse" ? " (dépassée)" : ""}`
    : echapper(vin.garde || "Non renseignée");
  // Une note qui commence par http devient un lien cliquable.
  const notes = /^https?:\/\//.test(vin.notes)
    ? `<a href="${echapper(vin.notes)}" target="_blank" rel="noopener">Ouvrir le lien</a>`
    : echapper(vin.notes || "—");

  $("#fiche").innerHTML = `
    <h2>${echapper(vin.nom)}</h2>
    <dl>
      <dt>Millésime</dt><dd>${echapper(vin.annee || "—")}</dd>
      <dt>Quantité</dt><dd>${vin.quantite}</dd>
      <dt>Cave</dt><dd>${echapper(vin.cave)} (ligne ${vin.ligne})</dd>
      <dt>Appellation</dt><dd>${echapper(vin.appellation || "—")}</dd>
      <dt>Région</dt><dd>${echapper(vin.region)}</dd>
      <dt>Garde</dt><dd>${garde}</dd>
      ${classe ? `<dt>Classement</dt><dd>★ ${echapper(classe.classement)}${
        classe.famille ? `<br><span class="discret">${echapper(classe.famille)}${classe.sousFamille ? " · " + echapper(classe.sousFamille) : ""}</span>` : ""}</dd>` : ""}
      ${vin.deplacement ? `<dt>À déplacer</dt><dd>${echapper(vin.deplacement)}</dd>` : ""}
      <dt>Notes</dt><dd>${notes}</dd>
    </dl>
    <form method="dialog" class="boutons"><button class="principal">Fermer</button></form>`;
  $("#fiche").showModal();
}


// ---- Réglages ------------------------------------------------------

function ouvrirReglages() {
  $("#champ-url").value = lireStockage("apiUrl") || "";
  $("#champ-cle").value = lireStockage("apiCle") || "";
  $("#reglages").showModal();
}

// « Enregistrer » (bouton ou touche Entrée) : on vérifie, on garde, on recharge.
$("#form-reglages").addEventListener("submit", (e) => {
  const url = $("#champ-url").value.trim();
  const cle = $("#champ-cle").value.trim();

  // Piège classique : mettre l'adresse de l'app GitHub au lieu de celle de Google.
  if (!url.startsWith("https://script.google.com/") || !url.endsWith("/exec")) {
    e.preventDefault(); // la fenêtre reste ouverte
    $("#erreur-reglages").textContent =
      "L'adresse doit commencer par https://script.google.com/ et finir par /exec (sans ?cle=…).";
    $("#erreur-reglages").hidden = false;
    return;
  }

  $("#erreur-reglages").hidden = true;
  ecrireStockage("apiUrl", url);
  ecrireStockage("apiCle", cle);
  charger();
});

// « Annuler » : on ferme sans rien changer.
$("#btn-annuler").addEventListener("click", () => $("#reglages").close());


// ---- Bandeau d'information ---------------------------------------

function afficherBandeau(message) { $("#bandeau").textContent = message; $("#bandeau").hidden = false; }
function cacherBandeau() { $("#bandeau").hidden = true; }


// ---- Onglets -------------------------------------------------------

document.querySelectorAll(".onglets button").forEach((bouton) => {
  bouton.addEventListener("click", () => {
    const nom = bouton.dataset.onglet;
    document.querySelectorAll(".onglets button").forEach((b) => b.classList.toggle("actif", b === bouton));
    document.querySelectorAll(".onglet").forEach((s) => { s.hidden = s.id !== "onglet-" + nom; });
    window.scrollTo(0, 0);
  });
});


// ---- Branchements (on relie les boutons aux fonctions) -----------

$("#recherche").addEventListener("input", afficherListe);
$("#filtre-cave").addEventListener("change", afficherListe);
$("#filtre-region").addEventListener("change", afficherListe);
$("#tri").addEventListener("change", afficherListe);
$("#btn-rafraichir").addEventListener("click", charger);
$("#btn-reglages").addEventListener("click", ouvrirReglages);

// Un clic sur un vin (dans la liste ou les alertes) ouvre sa fiche.
document.addEventListener("click", (e) => {
  const ligne = e.target.closest(".vin");
  if (ligne) ouvrirFiche(ligne.dataset.cave, ligne.dataset.ligne);
});


// ---- Démarrage -----------------------------------------------------

// Enregistre le service worker (pour l'installation et le hors ligne).
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* pas grave */ });
}

chargerDepuisAppareil(); // affichage immédiat de la dernière liste connue
charger();               // puis mise à jour depuis le Sheet

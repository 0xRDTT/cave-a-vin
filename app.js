/*
 * ============================================================
 *  Ma cave — le code de l'application
 * ============================================================
 *
 * Fonctionnement général :
 *  1. Au démarrage, on affiche tout de suite la dernière liste
 *     gardée sur l'appareil (pratique sans réseau).
 *  2. On demande la liste à jour à l'API (Apps Script).
 *  3. On affiche : la cave (avec recherche et filtres), les alertes,
 *     les stats et la feuille Notes.
 *  4. Le bouton « + » ouvre les actions (scanner, ajouter, retirer, déplacer),
 *     qui écrivent dans le Sheet via l'API (requête POST).
 *     Le scan d'étiquette est dans le fichier scan.js.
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
  majPastilleDeplacements();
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
  if (vin.deplacement) {
    const dep = lireDeplacement(vin.deplacement);
    badges += `<span class="badge deplacer">🚚 à déplacer${dep.code ? " · " + echapper(dep.code) : ""}</span>`;
  }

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
      [v.nom, v.appellation, v.region, v.notes, v.annee].some((champ) => simplifier(champ).includes(texte)));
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
      ${vin.deplacement ? `<dt>À déplacer</dt><dd>🚚 ${texteDeplacement(vin)}</dd>` : ""}
      <dt>Notes</dt><dd>${notes}</dd>
    </dl>
    <div class="liens-cote">
      <span class="discret">Cote / prix :</span>
      ${liensCote(vin)}
    </div>
    <div class="boutons">
      <button type="button" id="f-deplacer">🚚 ${vin.deplacement ? "Modifier le déplacement" : "À déplacer"}</button>
      <button type="button" id="f-retirer">🍷 Retirer</button>
      <button type="button" id="f-fermer" class="principal">Fermer</button>
    </div>`;
  $("#fiche").showModal();
  // Les boutons de la fiche ouvrent directement l'action, pour ce vin.
  $("#f-fermer").onclick = () => $("#fiche").close();
  $("#f-retirer").onclick = () => { $("#fiche").close(); formRetirer(vin); };
  $("#f-deplacer").onclick = () => { $("#fiche").close(); formMarquer(vin); };
}


/**
 * Liens qui lancent la recherche du vin sur les sites de cote et de prix.
 * encodeURIComponent : transforme les espaces et accents pour une adresse web.
 *  - iDealwine et Cavissima ont une page de recherche directe.
 *  - Château Net n'en a pas qu'on puisse appeler par une adresse : on passe
 *    par une recherche Google limitée à leur site.
 */
function liensCote(vin) {
  const recherche = (vin.nom + " " + (vin.annee || "")).trim();
  const q = encodeURIComponent(recherche);
  const liens = [
    ["iDealwine", "https://www.idealwine.com/fr/acheter-du-vin/search-" + q],
    ["Cavissima", "https://www.cavissima.com/search?q=" + q],
    ["Château Net", "https://www.google.com/search?q=" + encodeURIComponent("site:chateaunet.com " + recherche)]
  ];
  return liens.map(([nom, url]) =>
    `<a href="${echapper(url)}" target="_blank" rel="noopener">${nom}</a>`).join("");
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


// ======================================================================
//  ACTIONS : ajouter, retirer, déplacer  (tout passe par le bouton « + »)
// ======================================================================

/**
 * Lit la colonne Déplacement : « x2 · D07 » -> { nombre: 2, code: "D07" }.
 * « x » seul (ancienne notation) -> nombre 0, qui veut dire « toutes ».
 */
function lireDeplacement(texte) {
  const t = String(texte || "");
  const nombre = t.match(/x\s*(\d+)/i);
  const code = t.match(/D\d+/);
  return { nombre: nombre ? Number(nombre[1]) : 0, code: code ? code[0] : "" };
}

/** L'autre cave : « Pessac » -> « Parigny ». */
function autreCave(cave) {
  return cave === "Pessac" ? "Parigny" : "Pessac";
}

/** Phrase lisible pour un déplacement : « 2 bouteilles vers Pessac · code D07 ». */
function texteDeplacement(vin) {
  const dep = lireDeplacement(vin.deplacement);
  const nb = dep.nombre || vin.quantite;
  return `${nb} bouteille${nb > 1 ? "s" : ""} vers ${autreCave(vin.cave)}` +
    (dep.code ? ` · code <span class="code">${echapper(dep.code)}</span>` : "");
}

/** Les vins marqués « à déplacer ». */
function vinsADeplacer() {
  return donnees ? donnees.vins.filter((v) => v.quantite > 0 && String(v.deplacement || "").trim() !== "") : [];
}

/** Affiche un petit message quelques secondes. */
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(toast.minuteur);
  toast.minuteur = setTimeout(() => { $("#toast").hidden = true; }, 4000);
}

/**
 * Envoie une action à l'API (requête POST) et met l'app à jour avec la réponse.
 * On envoie le JSON comme « texte simple » : c'est ce qu'Apps Script accepte
 * le mieux depuis un autre site.
 */
async function envoyer(action, infos) {
  const url = lireStockage("apiUrl");
  const cle = lireStockage("apiCle");
  let json;
  try {
    const reponse = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ cle: cle, action: action }, infos))
    });
    json = await reponse.json();
  } catch (e) {
    // « Failed to fetch » : pas de réseau, ou Google a renvoyé une page
    // d'erreur au lieu de la réponse de l'API (souvent : déploiement à refaire).
    throw new Error(navigator.onLine === false
      ? "Pas de réseau. Réessaie quand tu as du réseau."
      : "Le Sheet n'a pas répondu correctement. Appuie sur ⟳ puis réessaie. Si ça recommence : " +
        "Apps Script > Déployer > Gérer les déploiements > ✏️ > Nouvelle version > Déployer.");
  }
  if (!json.ok) throw new Error(json.erreur || "Erreur inconnue");

  // La réponse contient toute la cave à jour : on l'affiche directement.
  donnees = json;
  ecrireStockage("derniereLecture", JSON.stringify(json));
  toutAfficher();
  return json.message;
}

/**
 * Branche un formulaire : à l'envoi, on désactive le bouton, on appelle
 * fabriquerAction() pour obtenir { action, infos }, on envoie, on ferme.
 */
function brancherFormulaire(form, fabriquerAction) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = form.querySelector("button.principal");
    const erreur = form.querySelector(".erreur");
    bouton.disabled = true;
    bouton.textContent = "Enregistrement…";
    erreur.hidden = true;
    try {
      const { action, infos } = fabriquerAction(new FormData(form));
      const message = await envoyer(action, infos);
      $("#action").close();
      toast("✓ " + message);
    } catch (err) {
      erreur.textContent = err.message;
      erreur.hidden = false;
      bouton.disabled = false;
      bouton.textContent = "Réessayer";
    }
  });
  // « Annuler » ferme sans rien faire (type="button" : n'envoie pas le formulaire).
  form.querySelector(".btn-fermer").addEventListener("click", () => $("#action").close());
}

/** Remplit la fenêtre d'action et l'ouvre. */
function ouvrirAction(html) {
  $("#action").innerHTML = html;
  if (!$("#action").open) $("#action").showModal();
}

// Boutons de bas de formulaire, toujours les mêmes.
const BOUTONS_FORM = (texte) => `
  <p class="erreur" hidden></p>
  <div class="boutons">
    <button type="button" class="btn-fermer">Annuler</button>
    <button class="principal">${texte}</button>
  </div>`;


// ---- 1. Le menu --------------------------------------------------------

function ouvrirMenu() {
  if (!donnees) { toast("Charge d'abord ta cave (⟳)."); return; }
  const nb = vinsADeplacer().length;
  ouvrirAction(`
    <h2>Que veux-tu faire ?</h2>
    <div class="menu-actions">
      <button id="m-scanner">📷 Scanner une étiquette<small>Photo → formulaire pré-rempli</small></button>
      <button id="m-ajouter">➕ Ajouter une bouteille<small>Achat, cadeau reçu…</small></button>
      <button id="m-retirer">🍷 Retirer une bouteille<small>Bue ou offerte</small></button>
      <button id="m-deplacer">🚚 Déplacements à faire (${nb})<small>Valider ce que tu as emporté</small></button>
    </div>
    <div class="boutons"><button type="button" class="btn-fermer">Fermer</button></div>`);
  $("#m-scanner").onclick = () => lancerScan();   // dans scan.js
  $("#m-ajouter").onclick = () => formAjouter();
  $("#m-retirer").onclick = () => choisirVin("Retirer quelle bouteille ?", formRetirer);
  $("#m-deplacer").onclick = () => listeDeplacements();
  $("#action .btn-fermer").onclick = () => $("#action").close();
}


// ---- 2. Ajouter --------------------------------------------------------

/**
 * Formulaire d'ajout. « pre » (facultatif) contient les valeurs trouvées
 * par le scan : { nom, annee, appellation, garde, remarques, texteLu }.
 */
function formAjouter(pre) {
  pre = pre || {};
  // Suggestions : les noms et appellations déjà présents (évite les fautes de frappe).
  const unique = (liste) => [...new Set(liste.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $("#liste-noms").innerHTML = unique(donnees.vins.map((v) => v.nom)).map((n) => `<option value="${echapper(n)}">`).join("");
  $("#liste-appellations").innerHTML = unique(donnees.vins.map((v) => v.appellation)).map((n) => `<option value="${echapper(n)}">`).join("");

  ouvrirAction(`
    <h2>Ajouter une bouteille</h2>
    ${pre.texteLu != null ? htmlResultatScan(pre) : ""}
    <form class="actions-form">
      <label>Nom<input name="nom" list="liste-noms" required autocomplete="off" value="${echapper(pre.nom || "")}"></label>
      <div class="deux">
        <label>Année<input name="annee" inputmode="numeric" placeholder="2022" value="${echapper(pre.annee || "")}"></label>
        <label>Quantité<input name="quantite" type="number" min="1" value="1" required></label>
      </div>
      <label>Appellation<input name="appellation" list="liste-appellations" autocomplete="off" value="${echapper(pre.appellation || "")}"></label>
      <label>Potentiel de garde<input name="garde" placeholder="5-10 ans (facultatif)" value="${echapper(pre.garde || "")}"></label>
      <label>Notes<textarea name="notes" placeholder="Prix, où acheté, cadeau de…"></textarea></label>
      <label>Cave
        <select name="cave"><option>Parigny</option><option>Pessac</option></select>
      </label>
      <label class="case"><input type="checkbox" name="deplacer"> À déplacer vers l'autre cave</label>
      <label id="bloc-nb-dep" hidden>Combien à déplacer ?<input name="aDeplacer" type="number" min="1" value="1"></label>
      ${BOUTONS_FORM("Ajouter")}
    </form>`);

  const form = $("#action form");
  // La case « À déplacer » affiche ou cache le nombre.
  form.deplacer.addEventListener("change", () => {
    $("#bloc-nb-dep").hidden = !form.deplacer.checked;
    form.aDeplacer.value = form.quantite.value;
  });
  brancherFormulaire(form, (f) => ({
    action: "ajouter",
    infos: {
      nom: f.get("nom"), annee: f.get("annee").trim(), quantite: f.get("quantite"),
      appellation: f.get("appellation"), garde: f.get("garde"), notes: f.get("notes"),
      cave: f.get("cave"), aDeplacer: f.get("deplacer") ? f.get("aDeplacer") : 0
    }
  }));
}


/** Encadré au-dessus du formulaire après un scan : remarques + texte lu. */
function htmlResultatScan(pre) {
  const remarques = (pre.remarques || []).map((r) => `<li>${echapper(r)}</li>`).join("");
  return `
    <div class="scan-resultat">
      <b>📷 Lu sur l'étiquette : vérifie avant d'ajouter.</b>
      ${remarques ? `<ul>${remarques}</ul>` : ""}
      <details><summary>Texte lu</summary><pre>${echapper(pre.texteLu.trim() || "(rien de lisible)")}</pre></details>
      <button type="button" class="lien" onclick="lancerScan()">Reprendre une photo</button>
    </div>`;
}


// ---- 3. Choisir un vin (pour Retirer) ----------------------------------

/** Affiche une recherche + la liste des vins ; un clic appelle suite(vin). */
function choisirVin(titre, suite) {
  ouvrirAction(`
    <h2>${titre}</h2>
    <input id="recherche-choix" type="search" placeholder="Tape un nom, une année…" autocomplete="off">
    <ul id="liste-choix" class="liste liste-choix"></ul>
    <div class="boutons"><button type="button" class="btn-fermer">Annuler</button></div>`);
  $("#action .btn-fermer").onclick = () => $("#action").close();

  const afficher = () => {
    const texte = simplifier($("#recherche-choix").value);
    const vins = donnees.vins
      .filter((v) => v.quantite > 0 && [v.nom, v.annee, v.appellation].some((c) => simplifier(c).includes(texte)))
      .sort((a, b) => a.nom.localeCompare(b.nom));
    $("#liste-choix").innerHTML = vins.map(htmlVin).join("") || '<p class="discret">Aucun vin.</p>';
  };
  $("#recherche-choix").addEventListener("input", afficher);
  // stopPropagation : sinon le clic ouvrirait aussi la fiche du vin.
  $("#liste-choix").addEventListener("click", (e) => {
    const li = e.target.closest(".vin");
    if (!li) return;
    e.stopPropagation();
    suite(trouverVin(li.dataset.cave, li.dataset.ligne));
  });
  afficher();
}

/** Retrouve un vin à partir de sa cave et de son numéro de ligne. */
function trouverVin(cave, ligne) {
  return donnees.vins.find((v) => v.cave === cave && v.ligne === Number(ligne));
}

/** Ce qui identifie un vin pour l'API (elle vérifie que la ligne n'a pas bougé). */
function identite(vin) {
  return { cave: vin.cave, ligne: vin.ligne, nom: vin.nom, annee: vin.annee };
}


// ---- 4. Retirer --------------------------------------------------------

function formRetirer(vin) {
  ouvrirAction(`
    <h2>Retirer : ${echapper(vin.nom)} ${echapper(vin.annee || "")}</h2>
    <p class="discret">${echapper(vin.cave)} · ${vin.quantite} en cave</p>
    <form class="actions-form">
      <label>Combien ?<input name="quantite" type="number" min="1" max="${vin.quantite}" value="1" required></label>
      <div class="choix">
        <label><input type="radio" name="motif" value="bue" checked><span>🍷 Bue</span></label>
        <label><input type="radio" name="motif" value="offerte"><span>🎁 Offerte</span></label>
      </div>
      <div class="discret" style="margin-top:10px">Ton avis</div>
        <div class="choix">
          <label><input type="radio" name="avis" value="" checked><span>—</span></label>
          <label><input type="radio" name="avis" value="-"><span>-</span></label>
          <label><input type="radio" name="avis" value="/"><span>/</span></label>
          <label><input type="radio" name="avis" value="+"><span>+</span></label>
          <label><input type="radio" name="avis" value="++"><span>++</span></label>
        </div>
      <label>Note (facultatif)<textarea name="note" placeholder="Avec qui, l'occasion, ce que tu en as pensé…"></textarea></label>
      <label class="case"><input type="checkbox" name="archiver"> <span id="txt-archiver"></span></label>
      ${BOUTONS_FORM("Valider")}
    </form>`);

  const form = $("#action form");
  // Si on retire la dernière bouteille, l'ajout à Terminé est automatique.
  const majCase = () => {
    const toutes = Number(form.quantite.value) >= vin.quantite;
    form.archiver.checked = toutes ? true : form.archiver.checked;
    form.archiver.disabled = toutes;
    $("#txt-archiver").textContent = toutes
      ? "Dernière bouteille : ajoutée à Terminé et retirée de la cave"
      : "Garder un souvenir dans Terminé (facultatif)";
  };
  form.quantite.addEventListener("input", majCase);
  majCase();
  // Si tu écris une note ou donnes un avis, on coche « garder un souvenir »
  // (sinon la note serait perdue). Tu peux toujours décocher.
  const cocherSouvenir = () => { form.archiver.checked = true; };
  form.note.addEventListener("input", cocherSouvenir);
  form.querySelectorAll("[name=avis]").forEach((r) => r.addEventListener("change", cocherSouvenir));

  brancherFormulaire(form, (f) => ({
    action: "retirer",
    infos: Object.assign(identite(vin), {
      quantite: f.get("quantite"), motif: f.get("motif"), avis: f.get("avis"),
      note: f.get("note"), archiver: form.archiver.checked
    })
  }));
}


// ---- 5. Marquer à déplacer (depuis la fiche d'un vin) -------------------

function formMarquer(vin) {
  const dep = lireDeplacement(vin.deplacement);
  ouvrirAction(`
    <h2>À déplacer : ${echapper(vin.nom)} ${echapper(vin.annee || "")}</h2>
    <p class="discret">De ${echapper(vin.cave)} vers ${autreCave(vin.cave)} · ${vin.quantite} en cave</p>
    <form class="actions-form">
      <label>Combien à déplacer ? (0 = annuler)
        <input name="nombre" type="number" min="0" max="${vin.quantite}" value="${dep.nombre || vin.quantite}" required>
      </label>
      ${BOUTONS_FORM("Enregistrer")}
    </form>`);
  brancherFormulaire($("#action form"), (f) => ({
    action: "marquerADeplacer",
    infos: Object.assign(identite(vin), { nombre: f.get("nombre") })
  }));
}


// ---- 6. Déplacements à faire -------------------------------------------

function listeDeplacements() {
  const vins = vinsADeplacer().sort((a, b) => a.cave.localeCompare(b.cave) || a.nom.localeCompare(b.nom));
  const lignes = vins.map((v) => `
    <div class="ligne-dep">
      <div>
        <b>${echapper(v.nom)} ${echapper(v.annee || "")}</b><br>
        <span class="discret">${echapper(v.cave)} → ${texteDeplacement(v)}</span>
      </div>
      <button data-cave="${echapper(v.cave)}" data-ligne="${v.ligne}">Fait ✓</button>
    </div>`).join("");

  ouvrirAction(`
    <h2>Déplacements à faire</h2>
    ${lignes || '<p class="discret">Rien à déplacer. Pour en ajouter : ouvre la fiche d\'un vin > « À déplacer ».</p>'}
    <p class="erreur" hidden></p>
    <div class="boutons"><button type="button" class="btn-fermer">Fermer</button></div>`);
  $("#action .btn-fermer").onclick = () => $("#action").close();

  // « Fait ✓ » : on déplace tout de suite, puis on rafraîchit la liste.
  $("#action").querySelectorAll(".ligne-dep button").forEach((bouton) => {
    bouton.addEventListener("click", async () => {
      const vin = trouverVin(bouton.dataset.cave, bouton.dataset.ligne);
      bouton.disabled = true;
      bouton.textContent = "…";
      try {
        toast("✓ " + await envoyer("deplacementFait", identite(vin)));
        listeDeplacements(); // la liste se met à jour
      } catch (err) {
        const erreur = $("#action .erreur");
        erreur.textContent = err.message;
        erreur.hidden = false;
        bouton.disabled = false;
        bouton.textContent = "Fait ✓";
      }
    });
  });
}

/** Pastille sur le bouton « + » : nombre de déplacements en attente. */
function majPastilleDeplacements() {
  const nb = vinsADeplacer().length;
  $("#nb-deplacements").textContent = nb;
  $("#nb-deplacements").hidden = nb === 0;
}


// ---- Branchements (on relie les boutons aux fonctions) -----------

$("#recherche").addEventListener("input", afficherListe);
$("#filtre-cave").addEventListener("change", afficherListe);
$("#filtre-region").addEventListener("change", afficherListe);
$("#tri").addEventListener("change", afficherListe);
$("#btn-rafraichir").addEventListener("click", charger);
$("#btn-reglages").addEventListener("click", ouvrirReglages);
$("#btn-actions").addEventListener("click", ouvrirMenu);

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

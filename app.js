/*
 * app.js : les écrans du carnet.
 * Les calculs sont dans calculs.js ; les comptes et la base de données dans base.js.
 */
import * as Base from "./base.js";

{
  const C = window.Calculs;
  const $ = (id) => document.getElementById(id);

  let compte = null; // la personne connectée
  let envoisEnCours = 0; // changements faits ici et pas encore confirmés en ligne
  let carnet = null; // null tant que le carnet n'est pas arrivé

  /*
   * Toute modification passe par ici. L'écran change tout de suite ; base.js
   * envoie en ligne ce qui a changé, ou plus tard s'il n'y a pas de réseau.
   */
  function modifier(changement) {
    const avant = carnet;
    const apres = structuredClone(carnet);
    changement(apres);
    carnet = apres;
    if (!carnet.exemple) {
      envoisEnCours += 1; // avant l'affichage : ne jamais écrire « Enregistré » trop tôt
      Base.enregistrer(compte.uid, avant, apres)
        .catch((erreur) => {
          console.error(erreur);
          dire("Le dernier changement a été refusé par la base en ligne et n'est pas enregistré.", true);
        })
        .finally(() => {
          envoisEnCours -= 1;
          afficherEtat();
        });
    }
    afficher();
  }

  function nouvelId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  // ---------- Petits outils d'affichage ----------

  let minuterie;
  function dire(message, reste) {
    clearTimeout(minuterie);
    $("annonce").textContent = message;
    if (!reste) minuterie = setTimeout(() => ($("annonce").textContent = ""), 4000);
  }

  // textContent (et jamais innerHTML) : un nom de client reste du simple texte.
  function element(balise, classe, texte) {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }

  const argent = (valeur) => C.formaterMontant(valeur, carnet.reglages.devise);
  const jours = (n) => n + (n > 1 ? " jours" : " jour");
  const aujourdhui = () => C.dateLocale(new Date());
  const dateLisible = (date, options = { day: "numeric", month: "long", year: "numeric" }) => new Date(date + "T12:00:00").toLocaleDateString("fr-FR", options);

  function demander(titre, texte, oui, danger) {
    $("question-titre").textContent = titre;
    $("question-texte").textContent = texte;
    $("question-oui").textContent = oui;
    $("question-oui").className = danger ? "danger" : "principal";
    const fenetre = $("fenetre-question");
    fenetre.returnValue = "";
    fenetre.showModal();
    $("question-non").focus();
    return new Promise((repondre) => {
      fenetre.addEventListener("close", () => repondre(fenetre.returnValue === "oui"), { once: true });
    });
  }
  $("question-oui").addEventListener("click", () => $("fenetre-question").close("oui"));
  $("question-non").addEventListener("click", () => $("fenetre-question").close(""));

  // ---------- Les écrans ----------

  function clientOuvert() {
    const id = location.hash.startsWith("#client/") ? location.hash.slice(8) : null;
    return carnet.clients.find((c) => c.id === id);
  }

  const choix = { filtre: "tous", tri: "nom" };
  let resume = new Map(); // la situation de chaque client, voir C.resumer

  let compteConnu = false; // Firebase met un instant à dire si quelqu'un est connecté
  let envoiEnAttente = false;

  function afficherEtat() {
    $("etat-envoi").textContent =
      !carnet || carnet.exemple ? ""
      : !navigator.onLine ? "Hors ligne. Vos changements partiront au retour du réseau."
      : envoiEnAttente || envoisEnCours > 0 ? "Envoi en cours..."
      : "Enregistré en ligne";
  }

  function afficher() {
    const client = carnet && clientOuvert();
    const ancien = $("application").dataset.ecran;
    let ecran = "accueil";
    if (!compteConnu) ecran = "attente";
    else if (!compte && !carnet) ecran = "connexion";
    else if (!carnet) ecran = "attente";
    else if (!carnet.reglages.configure) ecran = "bienvenue";
    else if (location.hash === "#reglages") ecran = "reglages";
    else if (location.hash === "#suivi") ecran = "suivi";
    else if (client) ecran = "client";
    $("application").dataset.ecran = ecran;
    for (const lien of $("menu").children) {
      if (lien.dataset.pour.split(" ").includes(ecran)) lien.setAttribute("aria-current", "page");
      else lien.removeAttribute("aria-current");
    }
    if (ecran === "connexion" && ancien !== ecran) afficherConnexion();
    if (!carnet) return;
    resume = C.resumer(carnet, aujourdhui());
    afficherEtat();

    // Seulement en arrivant sur l'écran, pour ne pas effacer ce qui est en train d'être tapé.
    if ((ecran === "bienvenue" || ecran === "reglages") && ancien !== ecran) afficherReglages();
    if (ecran === "client") afficherClient(client);
    if (ecran !== "bienvenue") afficherAccueil();
  }

  // Une ligne de liste : pastille ronde, contenu, somme.
  function ligneListe(balise, pastille, contenu, somme) {
    const ligne = element(balise, "ligne");
    pastille.setAttribute("aria-hidden", "true");
    ligne.append(pastille, contenu, somme);
    const li = element("li");
    li.append(ligne);
    return { li, ligne };
  }

  // « Aïcha Koné » donne « AK ».
  function initiales(nom) {
    const mots = nom.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const lettres = mots.length > 1 ? [mots[0], mots[mots.length - 1]] : mots;
    return lettres.map((m) => [...m][0].toUpperCase()).join("");
  }

  function icone(nom) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + nom);
    svg.append(use);
    return svg;
  }

  // Remplit une jauge ; sans total, elle disparaît.
  function jauge(id, partie, total) {
    $(id).hidden = !(total > 0);
    $(id).firstElementChild.style.width = total > 0 ? Math.min(100, (100 * partie) / total) + "%" : "0";
  }

  function phraseSituation(s, date) {
    if (s.enRetard > 0) return "En retard de " + jours(C.joursEntre(s.echeance, date));
    if (s.echeance) return "À payer avant le " + dateLisible(s.echeance, { day: "numeric", month: "long" });
    if (s.solde > 0) {
      const age = C.joursEntre(s.depuis, date);
      return age === 0 ? "Doit depuis aujourd'hui" : "Doit depuis " + jours(age);
    }
    return s.solde < 0 ? "A payé d'avance" : "";
  }

  function ligneClient(client, date) {
    const s = resume.get(client.id);
    const contenu = element("span", "contenu", client.nom);
    const phrase = phraseSituation(s, date);
    if (phrase) contenu.append(element("small", s.enRetard > 0 ? "en-retard" : "", phrase));
    const somme = element(
      "span",
      "somme " + (s.solde > 0 ? "" : s.solde < 0 ? "regle" : "zero"),
      s.solde === 0 ? "À jour" : argent(Math.abs(s.solde))
    );
    const { li, ligne } = ligneListe("a", element("span", "pastille", initiales(client.nom)), contenu, somme);
    ligne.href = "#client/" + client.id;
    return { li, ligne };
  }

  function afficherAccueil() {
    const { clients, reglages } = carnet;
    const date = aujourdhui();
    const t = C.totaux(carnet, resume, date);
    $("nom-boutique").textContent = reglages.boutique || "Carnet de crédits";
    $("total-du").textContent = argent(t.du);
    $("resume-retard").classList.toggle("en-retard", t.enRetard > 0);
    $("resume-retard").textContent =
      t.enRetard > 0 ? "dont " + argent(t.enRetard) + " en retard"
      : t.debiteurs > 0 ? t.debiteurs + (t.debiteurs > 1 ? " clients, " : " client, ") + "aucun retard"
      : "Personne ne vous doit d'argent";
    jauge("jauge-retard", t.enRetard, t.du);
    $("bandeau-exemple").hidden = !carnet.exemple;
    for (const b of $("filtres").children) b.setAttribute("aria-pressed", String(b.dataset.filtre === choix.filtre));

    // La liste
    const ouvert = clientOuvert();
    const trouves = C.choisirClients(clients, resume, { recherche: $("recherche").value, ...choix });
    $("liste-clients").replaceChildren(
      ...trouves.map((client) => {
        const { li, ligne } = ligneClient(client, date);
        if (client === ouvert) ligne.setAttribute("aria-current", "page");
        return li;
      })
    );
    $("liste-vide").hidden = trouves.length > 0;
    $("liste-vide").textContent =
      clients.length === 0 ? "Le carnet est vide. Ajoutez votre premier client pour commencer."
      : $("recherche").value.trim() ? "Aucun client ne correspond à cette recherche."
      : choix.filtre === "retard" ? "Aucun client en retard."
      : "Aucun client ne vous doit d'argent.";

    // Le suivi
    const relances = C.choisirClients(clients, resume, { recherche: "", filtre: "retard", tri: "montant" })
      .sort((a, b) => resume.get(a.id).echeance.localeCompare(resume.get(b.id).echeance));
    $("repos-texte").textContent = relances.length
      ? "Les retards les plus anciens en premier."
      : clients.length
        ? "Aucun client n'est en retard."
        : "Les clients en retard apparaîtront ici.";
    $("liste-relances").replaceChildren(...relances.slice(0, 6).map((c) => ligneClient(c, date).li));
    $("titre-mois").textContent = "En " + dateLisible(date, { month: "long", year: "numeric" });
    const plusGrand = Math.max(t.creditsMois, t.encaisseMois);
    jauge("jauge-encaisse", t.encaisseMois, plusGrand);
    jauge("jauge-credits", t.creditsMois, plusGrand);
    $("credits-mois").textContent = argent(t.creditsMois);
    $("encaisse-mois").textContent = argent(t.encaisseMois);
  }

  function afficherClient(client) {
    const s = resume.get(client.id);
    const date = aujourdhui();
    $("client-nom").textContent = client.nom;
    if (client.telephone) {
      const lien = element("a", "", client.telephone);
      lien.href = "tel:" + client.telephone.replace(/[^\d+]/g, "");
      $("client-telephone").replaceChildren(lien);
    } else {
      $("client-telephone").textContent = "Pas de numéro";
    }
    $("client-etiquette").textContent = s.solde > 0 ? "Reste à payer" : s.solde < 0 ? "A payé d'avance" : "Tout est réglé";
    $("client-solde").textContent = argent(Math.abs(s.solde));
    $("client-retard").hidden = s.enRetard === 0;
    $("client-retard").textContent =
      s.enRetard > 0 ? argent(s.enRetard) + " en retard de " + jours(C.joursEntre(s.echeance, date)) : "";

    jauge("jauge-plafond", Math.max(0, s.solde), client.plafond);
    $("jauge-plafond").classList.toggle("depasse", client.plafond !== null && s.solde > client.plafond);

    const details = [];
    if (s.solde > 0 && s.enRetard === 0) details.push(phraseSituation(s, date) + ".");
    if (client.plafond !== null) {
      const libre = client.plafond - s.solde;
      details.push("Plafond : " + argent(client.plafond) + (libre >= 0 ? ", encore " + argent(libre) + " possible." : ", dépassé de " + argent(-libre) + "."));
    }
    if (client.dernierRappel) details.push("Dernier rappel préparé le " + dateLisible(client.dernierRappel) + ".");
    $("client-details").textContent = details.join(" ");

    const lignes = C.historique(carnet.operations, client.id);
    $("preparer-rappel").hidden = s.solde <= 0;
    $("imprimer-releve").hidden = lignes.length === 0;
    let moisPrecedent = "";
    $("historique").replaceChildren(
      ...lignes.flatMap((op) => {
        const credit = op.type === "credit";
        const quoi = credit ? "Crédit" : "Paiement";
        const pastille = element("span", "pastille " + op.type);
        pastille.append(icone(op.type));
        const contenu = element("span", "contenu", op.description || quoi);
        const jour = dateLisible(op.date, { day: "numeric", month: "long" });
        contenu.append(element("small", "", (op.description ? quoi + " du " : "Le ") + jour));
        if (op.echeance) contenu.append(element("small", "", "À payer avant le " + dateLisible(op.echeance)));
        const somme = element("span", "somme " + (credit ? "" : "regle"), (credit ? "+ " : "− ") + argent(op.montant));
        const { li, ligne } = ligneListe("button", pastille, contenu, somme);
        ligne.type = "button";
        ligne.title = "Modifier cette ligne";
        ligne.addEventListener("click", () => ouvrirOperation(op.type, op));

        // Un titre à chaque changement de mois
        const mois = dateLisible(op.date, { month: "long", year: "numeric" });
        if (mois === moisPrecedent) return [li];
        moisPrecedent = mois;
        return [element("li", "titre-mois", mois[0].toUpperCase() + mois.slice(1)), li];
      })
    );
    $("historique-vide").hidden = lignes.length > 0;
  }

  // ---------- Relevé à imprimer ou à enregistrer en PDF ----------

  $("imprimer-releve").addEventListener("click", () => {
    const client = clientOuvert();
    const s = resume.get(client.id);
    const entete = element("header");
    const gauche = element("div");
    gauche.append(element("h1", "", carnet.reglages.boutique || "Relevé de compte"));
    if (carnet.reglages.boutique) gauche.append(element("p", "", "Relevé de compte"));
    const droite = element("div");
    droite.append(element("p", "", client.nom), element("p", "", client.telephone), element("p", "", "Au " + dateLisible(aujourdhui())));
    entete.append(gauche, droite);

    const table = element("table");
    const titres = table.createTHead().insertRow();
    for (const [texte, classe] of [["Date"], ["Description"], ["Crédit", "nombre"], ["Paiement", "nombre"], ["Reste", "nombre"]]) {
      titres.append(element("th", classe, texte));
    }
    const corps = table.createTBody();
    for (const op of C.releve(carnet.operations, client.id)) {
      const credit = op.type === "credit";
      const detail = (op.description || (credit ? "Crédit" : "Paiement")) + (op.echeance ? " (à payer avant le " + dateLisible(op.echeance) + ")" : "");
      const r = corps.insertRow();
      r.append(
        element("td", "", dateLisible(op.date, { day: "2-digit", month: "2-digit", year: "numeric" })),
        element("td", "", detail),
        element("td", "nombre", credit ? argent(op.montant) : ""),
        element("td", "nombre", credit ? "" : argent(op.montant)),
        element("td", "nombre", argent(op.solde))
      );
    }
    const total = (s.solde < 0 ? "Avance du client : " : "Reste à payer : ") + argent(Math.abs(s.solde));
    $("releve").replaceChildren(entete, table, element("p", "somme-finale", total));

    // Le titre de la page devient le nom proposé pour le fichier PDF.
    const titre = document.title;
    document.title = "Relevé " + client.nom + " " + aujourdhui();
    window.addEventListener("afterprint", () => (document.title = titre), { once: true });
    window.print();
  });

  // ---------- Réglages ----------

  const formReglages = $("form-reglages");

  function remplirListe(liste, choix, premier) {
    if (premier) liste.add(new Option(premier, ""));
    for (const [code, texte] of choix) liste.add(new Option(texte, code));
  }
  remplirListe(
    formReglages.pays,
    Object.entries(C.PAYS).map(([code, p]) => [code, p.nom + " (+" + p.indicatif + ")"]),
    "Autre pays"
  );
  remplirListe(
    formReglages.devise,
    Object.entries(C.DEVISES).map(([code, d]) => [code, d.nom + " (" + d.symbole + ")"])
  );

  function afficherReglages() {
    const { reglages, exemple } = carnet;
    const premiereFois = !reglages.configure;
    $("reglages-titre").textContent = premiereFois ? "Votre carnet de crédits" : "Réglages";
    $("enregistrer-reglages").textContent = premiereFois ? "Ouvrir mon carnet" : "Enregistrer";
    $("reglages-intro").hidden = !premiereFois;
    $("section-compte").hidden = exemple;
    $("section-copies").hidden = premiereFois || exemple;
    $("section-effacer").hidden = premiereFois || exemple;
    if (compte) {
      const aVerifier = !compte.emailVerified;
      $("compte-email").textContent = "Connecté avec " + compte.email + "." +
        (aVerifier ? " Cette adresse n'est pas encore vérifiée. C'est là qu'arrivera le lien si vous oubliez votre mot de passe." : "");
      $("renvoyer-verification").hidden = !aVerifier;
    }
    formReglages.boutique.value = reglages.boutique;
    formReglages.pays.value = reglages.pays;
    formReglages.devise.value = reglages.devise;
    formReglages.querySelector(".erreur").textContent = "";
  }

  // Au premier lancement, le pays choisi propose sa devise.
  formReglages.pays.addEventListener("change", () => {
    const pays = C.PAYS[formReglages.pays.value];
    if (pays && !carnet.reglages.configure) formReglages.devise.value = pays.devise;
  });

  formReglages.addEventListener("submit", async (e) => {
    e.preventDefault();
    const boutique = formReglages.boutique.value.trim();
    const pays = formReglages.pays.value;
    const devise = formReglages.devise.value;
    const ancienne = carnet.reglages.devise;
    let change = {};

    if (devise !== ancienne && carnet.clients.length > 0) {
      change = C.changerDevise(carnet, devise);
      if (!change) {
        formReglages.querySelector(".erreur").textContent =
          "Cette devise ne peut pas contenir vos montants actuels (centimes ou montants trop grands).";
        return;
      }
      const ok = await demander(
        "Changer de devise ?",
        "Les montants ne sont pas convertis : seul le symbole change. 1 000 " +
          C.DEVISES[ancienne].symbole + " deviendra 1 000 " + C.DEVISES[devise].symbole + ".",
        "Changer la devise"
      );
      if (!ok) return;
    }
    modifier((c) => {
      Object.assign(c, change);
      c.reglages = { boutique, pays, devise, configure: true };
    });
    // Demande au navigateur de ne pas effacer le carnet pour gagner de la place.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    dire("Réglages enregistrés.");
    location.hash = "";
  });

  // ---------- Compte ----------

  const formConnexion = $("form-connexion");
  const erreurConnexion = formConnexion.querySelector(".erreur");
  let modeInscription = true;

  const MESSAGES = {
    "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
    "auth/wrong-password": "Mot de passe incorrect.",
    "auth/user-not-found": "E-mail ou mot de passe incorrect.",
    "auth/email-already-in-use": "Un compte existe déjà avec cet e-mail. Choisissez « J'ai déjà un compte ».",
    "auth/invalid-email": "Cette adresse e-mail n'est pas correcte.",
    "auth/weak-password": "Ce mot de passe est trop simple. Choisissez-en un plus long.",
    "auth/missing-password": "Écrivez votre mot de passe.",
    "auth/too-many-requests": "Trop d'essais. Attendez quelques minutes, puis recommencez.",
    "auth/network-request-failed": "Pas de connexion à Internet. Il en faut une pour cette étape.",
    "auth/popup-blocked": "Le navigateur a bloqué la fenêtre Google. Autorisez-la, puis recommencez.",
    "auth/user-disabled": "Ce compte a été désactivé.",
    "auth/user-mismatch": "Ce n'est pas le compte Google de ce carnet.",
    unavailable: "Pas de connexion à Internet. Il en faut une pour cette étape.",
  };
  function messageErreur(erreur) {
    if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(erreur.code)) return "";
    if (!MESSAGES[erreur.code]) console.error(erreur);
    return MESSAGES[erreur.code] || "Cela n'a pas fonctionné. Réessayez dans un instant.";
  }

  function afficherConnexion() {
    $("valider-connexion").textContent = modeInscription ? "Créer mon compte" : "Se connecter";
    $("changer-mode").textContent = modeInscription ? "J'ai déjà un compte" : "Créer un compte";
    $("aide-motdepasse").hidden = !modeInscription;
    $("mot-de-passe-oublie").hidden = modeInscription;
    formConnexion.motdepasse.autocomplete = modeInscription ? "new-password" : "current-password";
    erreurConnexion.textContent = "";
  }
  $("changer-mode").addEventListener("click", () => {
    modeInscription = !modeInscription;
    afficherConnexion();
  });

  // Lance une action de compte en désactivant les boutons pendant l'attente.
  async function essayer(action) {
    const boutons = $("ecran-connexion").querySelectorAll("button");
    erreurConnexion.textContent = "";
    for (const b of boutons) b.disabled = true;
    try {
      await action();
      return true;
    } catch (erreur) {
      erreurConnexion.textContent = messageErreur(erreur);
      return false;
    } finally {
      for (const b of boutons) b.disabled = !Base.pret && b.id !== "voir-exemple";
    }
  }

  formConnexion.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = formConnexion.email.value.trim();
    const motDePasse = formConnexion.motdepasse.value;
    if (await essayer(() => (modeInscription ? Base.creerCompte : Base.connexionEmail)(email, motDePasse))) formConnexion.reset();
  });
  $("connexion-google").addEventListener("click", () => essayer(Base.connexionGoogle));
  $("mot-de-passe-oublie").addEventListener("click", async () => {
    const email = formConnexion.email.value.trim();
    if (!email) {
      erreurConnexion.textContent = "Écrivez d'abord votre e-mail.";
      return;
    }
    if (await essayer(() => Base.motDePasseOublie(email))) {
      dire("Si un compte existe avec cet e-mail, un lien vient d'être envoyé. Regardez aussi dans les indésirables.", true);
    }
  });

  $("renvoyer-verification").addEventListener("click", async () => {
    try {
      await Base.envoyerVerification();
      dire("E-mail envoyé à " + compte.email + ". Regardez aussi dans les indésirables.");
    } catch (erreur) {
      dire(messageErreur(erreur));
    }
  });

  let enPartance = false; // vrai pendant une déconnexion ou une suppression de compte

  // On recharge la page : plus rien de l'ancien compte ne reste en mémoire.
  function repartir() {
    location.replace(location.pathname);
  }

  $("deconnexion").addEventListener("click", async () => {
    dire("Déconnexion...", true);
    enPartance = true;
    if (!(await Base.deconnecter())) {
      dire("");
      const ok = await demander(
        "Des changements ne sont pas encore en ligne",
        "Reconnectez-vous à Internet et attendez « Enregistré en ligne ». Si vous vous déconnectez maintenant, ces changements seront perdus.",
        "Se déconnecter et les perdre",
        true
      );
      if (!ok) {
        enPartance = false;
        return;
      }
      await Base.deconnecter({ forcer: true });
    }
    repartir();
  });

  $("supprimer-compte").addEventListener("click", async () => {
    const avecMotDePasse = Base.utiliseMotDePasse();
    $("question-motdepasse").hidden = !avecMotDePasse;
    const ok = await demander(
      "Supprimer votre compte ?",
      "Votre compte, vos " + carnet.clients.length + " client(s) et tous les montants seront effacés définitivement." +
        (avecMotDePasse ? "" : " Google va vous demander de confirmer."),
      "Supprimer mon compte",
      true
    );
    const motDePasse = $("question-motdepasse").querySelector("input").value;
    $("question-motdepasse").hidden = true;
    $("question-motdepasse").querySelector("input").value = "";
    if (!ok) return;
    dire("Suppression...", true);
    enPartance = true;
    try {
      await Base.supprimerCompte(motDePasse);
      repartir();
    } catch (erreur) {
      enPartance = false;
      dire((messageErreur(erreur) || "Confirmation annulée.") + " Le compte n'a pas été supprimé.", true);
    }
  });

  // ---------- Carnet d'exemple, effacer le carnet ----------

  $("voir-exemple").addEventListener("click", () => {
    carnet = C.carnetExemple(aujourdhui(), Date.now());
    location.hash = "";
    afficher();
  });
  $("quitter-exemple").addEventListener("click", () => {
    carnet = null;
    location.hash = "";
    afficher();
  });
  $("tout-effacer").addEventListener("click", async () => {
    const ok = await demander(
      "Effacer tout le carnet ?",
      carnet.clients.length + " client(s) et " + carnet.operations.length + " ligne(s) seront supprimés sur tous vos appareils. Sans copie, vous ne pourrez pas les retrouver.",
      "Tout effacer",
      true
    );
    if (!ok) return;
    modifier((c) => Object.assign(c, C.carnetVide()));
    location.hash = "";
  });

  // ---------- Copies du carnet ----------

  function telecharger(contenu, type, nom) {
    const lien = element("a");
    lien.href = URL.createObjectURL(new Blob([contenu], { type }));
    lien.download = nom;
    document.body.append(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
  }
  $("exporter").addEventListener("click", () => {
    telecharger(C.exporterTableau(carnet), "text/csv;charset=utf-8", "carnet-credits-" + aujourdhui() + ".csv");
    dire("Tableau téléchargé. Ouvrez-le avec Excel ou LibreOffice.");
  });
  $("telecharger-copie").addEventListener("click", () => {
    telecharger(JSON.stringify(carnet, null, 2), "application/json", "carnet-credits-" + aujourdhui() + ".json");
    dire("Copie téléchargée.");
  });

  $("fichier-restauration").addEventListener("change", async (e) => {
    const fichier = e.target.files[0];
    if (!fichier) return;
    let lu;
    try {
      lu = C.lireCarnet(await fichier.text());
    } catch (erreur) {
      dire(erreur.message + " Votre carnet actuel n'a pas changé.", true);
      return;
    } finally {
      e.target.value = ""; // permet de choisir deux fois le même fichier
    }
    const compter = (c) => c.clients.length + " client(s) et " + c.operations.length + " ligne(s)";
    const ok = await demander(
      "Remplacer le carnet ?",
      "Fichier choisi : " + compter(lu) + ".\nCarnet actuel : " + compter(carnet) + ".\n\nLe carnet actuel sera effacé et remplacé par celui du fichier, sur tous vos appareils.",
      "Remplacer",
      true
    );
    if (!ok) return;
    modifier((c) => {
      Object.assign(c, lu, { exemple: false });
      c.reglages.configure = true;
    });
    dire("Carnet remplacé.");
    location.hash = "";
  });

  // ---------- Fenêtre : client ----------

  const fenetreClient = $("fenetre-client");
  const formClient = fenetreClient.querySelector("form");
  let clientEnCours = null; // null : on ajoute un nouveau client

  function ouvrirClient(client) {
    clientEnCours = client || null;
    $("titre-client").textContent = client ? "Modifier le client" : "Nouveau client";
    formClient.nom.value = client ? client.nom : "";
    formClient.telephone.value = client ? client.telephone : "";
    formClient.plafond.value = client && client.plafond !== null ? C.montantPourSaisie(client.plafond, carnet.reglages.devise) : "";
    formClient.querySelector(".erreur").textContent = "";
    formClient.querySelector('[data-role="supprimer"]').hidden = !client;
    fenetreClient.showModal();
    formClient.nom.focus();
  }

  formClient.addEventListener("submit", (e) => {
    e.preventDefault();
    const nom = formClient.nom.value.trim();
    const telephone = formClient.telephone.value.trim();
    if (!nom) {
      formClient.querySelector(".erreur").textContent = "Écrivez le nom du client.";
      return;
    }
    const plafondTexte = formClient.plafond.value.trim();
    const plafond = plafondTexte ? C.lireMontant(plafondTexte, carnet.reglages.devise) : null;
    if (plafondTexte && plafond === null) {
      formClient.querySelector(".erreur").textContent = "Écrivez un plafond clair, par exemple 50000, ou laissez la case vide.";
      return;
    }
    const id = clientEnCours ? clientEnCours.id : nouvelId();
    modifier((c) => {
      const existant = c.clients.find((x) => x.id === id);
      if (existant) Object.assign(existant, { nom, telephone, plafond });
      else c.clients.push({ id, nom, telephone, plafond, dernierRappel: null });
    });
    fenetreClient.close();
    $("recherche").value = "";
    location.hash = "client/" + id;
  });

  formClient.querySelector('[data-role="supprimer"]').addEventListener("click", async () => {
    const { id, nom } = clientEnCours;
    const s = C.solde(carnet.operations, id);
    const ok = await demander(
      "Supprimer " + nom + " ?",
      (s > 0 ? "Ce client vous doit encore " + argent(s) + ". " : "") + "Son historique sera effacé définitivement.",
      "Supprimer",
      true
    );
    if (!ok) return;
    modifier((c) => {
      c.clients = c.clients.filter((x) => x.id !== id);
      c.operations = c.operations.filter((op) => op.clientId !== id);
    });
    fenetreClient.close();
    dire("Client supprimé.");
    location.hash = "";
  });

  // ---------- Fenêtre : crédit ou paiement ----------

  const fenetreOperation = $("fenetre-operation");
  const formOperation = fenetreOperation.querySelector("form");
  let operationEnCours = null; // { type, client, op } ; op vaut null pour une nouvelle ligne

  function ouvrirOperation(type, op) {
    const client = clientOuvert();
    operationEnCours = { type, client, op: op || null };
    const quoi = type === "credit" ? "crédit" : "paiement";
    $("titre-operation").textContent = (op ? "Modifier le " : "Nouveau ") + quoi + " : " + client.nom;
    $("libelle-montant").textContent = "Montant (" + C.DEVISES[carnet.reglages.devise].symbole + ")";
    formOperation.montant.value = op ? C.montantPourSaisie(op.montant, carnet.reglages.devise) : "";
    formOperation.date.max = aujourdhui();
    formOperation.date.value = op ? op.date : aujourdhui();
    $("bloc-echeance").hidden = type !== "credit";
    formOperation.echeance.value = (op && op.echeance) || "";
    formOperation.description.value = op ? op.description : "";
    formOperation.querySelector(".erreur").textContent = "";
    formOperation.querySelector('[data-role="supprimer"]').hidden = !op;
    apercuMontant();
    fenetreOperation.showModal();
    formOperation.montant.focus();
  }

  // Le solde du client si on enregistrait ce montant maintenant.
  function soldeApres(montant) {
    const { type, client, op } = operationEnCours;
    const autres = carnet.operations.filter((x) => !op || x.id !== op.id);
    return C.solde(autres, client.id) + (type === "credit" ? montant : -montant);
  }

  const depassePlafond = (apres) => {
    const { type, client } = operationEnCours;
    return type === "credit" && client.plafond !== null && apres > client.plafond;
  };

  function apercuMontant() {
    $("apercu-plafond").textContent = "";
    const montant = C.lireMontant(formOperation.montant.value, carnet.reglages.devise);
    if (montant === null) {
      $("apercu-montant").textContent = "";
      return;
    }
    const apres = soldeApres(montant);
    $("apercu-montant").textContent =
      argent(montant) + ". Ensuite, " +
      (apres > 0 ? "reste à payer : " + argent(apres) : apres < 0 ? "avance du client : " + argent(-apres) : "tout sera réglé") + ".";
    if (depassePlafond(apres)) $("apercu-plafond").textContent = "Plafond de " + argent(operationEnCours.client.plafond) + " dépassé.";
  }
  formOperation.montant.addEventListener("input", () => {
    formOperation.querySelector(".erreur").textContent = "";
    apercuMontant();
  });

  for (const b of formOperation.querySelectorAll("[data-delai]")) {
    b.addEventListener("click", () => {
      const depart = C.dateValide(formOperation.date.value) ? formOperation.date.value : aujourdhui();
      formOperation.echeance.value = b.dataset.delai ? C.ajouterJours(depart, Number(b.dataset.delai)) : "";
    });
  }

  formOperation.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { type, client, op } = operationEnCours;
    const erreur = formOperation.querySelector(".erreur");
    const montant = C.lireMontant(formOperation.montant.value, carnet.reglages.devise);
    const date = formOperation.date.value;
    const description = formOperation.description.value.trim();
    if (montant === null) {
      erreur.textContent = C.DEVISES[carnet.reglages.devise].decimales
        ? "Écrivez un montant clair, par exemple 1500 ou 12,50."
        : "Écrivez un montant entier, par exemple 1500.";
      return;
    }
    if (!C.dateValide(date) || date > aujourdhui()) {
      erreur.textContent = "Choisissez une date valide, aujourd'hui ou avant.";
      return;
    }
    const echeance = type === "credit" && formOperation.echeance.value ? formOperation.echeance.value : null;
    if (echeance !== null && (!C.dateValide(echeance) || echeance < date)) {
      erreur.textContent = "La date limite de paiement doit venir après la date du crédit.";
      return;
    }
    erreur.textContent = "";
    if (type === "paiement" && soldeApres(montant) < 0) {
      const ok = await demander(
        "Le client paie plus que sa dette ?",
        "Il aura une avance de " + argent(-soldeApres(montant)) + " dans votre carnet.",
        "Oui, enregistrer"
      );
      if (!ok) return;
    }
    if (depassePlafond(soldeApres(montant))) {
      const ok = await demander(
        "Dépasser le plafond ?",
        client.nom + " devra " + argent(soldeApres(montant)) + ", pour un plafond de " + argent(client.plafond) + ".",
        "Oui, enregistrer"
      );
      if (!ok) return;
    }
    modifier((c) => {
      const existante = op && c.operations.find((x) => x.id === op.id);
      if (existante) Object.assign(existante, { montant, date, echeance, description });
      else c.operations.push({ id: nouvelId(), clientId: client.id, type, montant, date, echeance, description, creeLe: Date.now() });
    });
    fenetreOperation.close();
    dire(type === "credit" ? "Crédit enregistré." : "Paiement enregistré.");
  });

  formOperation.querySelector('[data-role="supprimer"]').addEventListener("click", async () => {
    const { op } = operationEnCours;
    const ok = await demander(
      "Supprimer cette ligne ?",
      (op.type === "credit" ? "Crédit" : "Paiement") + " de " + argent(op.montant) + ". Le solde du client sera recalculé.",
      "Supprimer",
      true
    );
    if (!ok) return;
    modifier((c) => (c.operations = c.operations.filter((x) => x.id !== op.id)));
    fenetreOperation.close();
    dire("Ligne supprimée.");
  });

  // ---------- Fenêtre : rappel WhatsApp ----------

  const fenetreRappel = $("fenetre-rappel");
  const zoneMessage = fenetreRappel.querySelector("textarea");
  let numeroRappel = null;

  function majLienRappel() {
    $("ouvrir-whatsapp").href = C.lienWhatsApp(numeroRappel, zoneMessage.value);
  }

  $("preparer-rappel").addEventListener("click", () => {
    const client = clientOuvert();
    numeroRappel = C.numeroWhatsApp(client.telephone, carnet.reglages.pays);
    $("rappel-numero").textContent = numeroRappel
      ? "Numéro : +" + numeroRappel + ". Vérifiez qu'il est correct."
      : client.telephone
        ? "Ce numéro n'est pas complet. Choisissez votre pays dans les réglages, ou choisissez le contact dans WhatsApp."
        : "Ce client n'a pas de numéro. Vous choisirez le contact dans WhatsApp.";
    zoneMessage.value = C.messageRappel(client.nom, C.solde(carnet.operations, client.id), carnet);
    majLienRappel();
    fenetreRappel.showModal();
  });
  zoneMessage.addEventListener("input", majLienRappel);
  $("ouvrir-whatsapp").addEventListener("click", () => {
    const { id } = clientOuvert();
    fenetreRappel.close();
    // Après le clic, pour ne pas gêner l'ouverture de WhatsApp.
    setTimeout(() =>
      modifier((c) => {
        const client = c.clients.find((x) => x.id === id);
        if (client) client.dernierRappel = aujourdhui();
      })
    );
  });

  // ---------- Les boutons ----------

  for (const b of document.querySelectorAll('[data-role="fermer"]')) {
    b.addEventListener("click", () => b.closest("dialog").close());
  }
  $("ajouter-client").addEventListener("click", () => ouvrirClient());
  $("modifier-client").addEventListener("click", () => ouvrirClient(clientOuvert()));
  $("noter-credit").addEventListener("click", () => ouvrirOperation("credit"));
  $("noter-paiement").addEventListener("click", () => ouvrirOperation("paiement"));
  $("recherche").addEventListener("input", afficherAccueil);
  $("tri").value = choix.tri; // certains navigateurs remettent l'ancien choix après un rechargement
  $("tri").addEventListener("change", () => {
    choix.tri = $("tri").value;
    afficherAccueil();
  });
  $("filtres").addEventListener("click", (e) => {
    const { filtre } = e.target.dataset;
    if (!filtre) return;
    choix.filtre = filtre;
    afficherAccueil();
  });

  function fermerFenetres() {
    for (const d of document.querySelectorAll("dialog[open]")) d.close();
  }
  window.addEventListener("online", afficherEtat);
  window.addEventListener("offline", afficherEtat);
  window.addEventListener("hashchange", () => {
    fermerFenetres();
    afficher();
    window.scrollTo(0, 0);
  });

  // ---------- Démarrage ----------

  function carnetRecu(recu) {
    try {
      carnet = C.lireCarnet(JSON.stringify(recu));
    } catch (erreur) {
      console.error(erreur);
      $("texte-attente").textContent = "Votre carnet en ligne n'a pas pu être lu. Il n'a pas été modifié.";
      carnet = null;
    }
    afficher();
  }

  if (Base.pret) {
    Base.suivreCompte((personne) => {
      if (compte && !personne) {
        // Déconnexion faite dans un autre onglet ; sinon, le bouton s'en occupe.
        if (!enPartance) repartir();
        return;
      }
      compteConnu = true;
      compte = personne;
      carnet = null;
      afficher();
      if (!compte) return;
      Base.suivreCarnet(compte.uid, {
        quandCarnet: carnetRecu,
        quandEtat: ({ enAttente }) => {
          envoiEnAttente = enAttente;
          afficherEtat();
        },
        quandErreur: (erreur) => {
          console.error(erreur);
          dire("La base en ligne ne répond pas correctement. Rechargez la page.", true);
        },
      });
    });
  } else {
    compteConnu = true;
    afficher();
    $("form-connexion").querySelector(".erreur").textContent = "Les comptes ne sont pas encore ouverts.";
  }

  // Permet d'ouvrir l'outil sans Internet.
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

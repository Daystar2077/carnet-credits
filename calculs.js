/*
 * calculs.js : les calculs du carnet, sans aucun affichage.
 *
 * Les montants sont toujours rangés en nombres ENTIERS, dans la plus petite
 * unité de la devise : 12,50 € est rangé 1250. On évite ainsi les erreurs
 * d'arrondi des nombres à virgule (en JavaScript, 0.1 + 0.2 ne fait pas 0.3).
 */
(function (racine) {
  "use strict";

  const VERSION_DONNEES = 2; // 2 : échéances, plafonds, dernier rappel
  const MONTANT_MAX = 1e12;

  // decimales : nombre de chiffres après la virgule dans cette devise.
  const DEVISES = {
    XOF: { nom: "Franc CFA (Afrique de l'Ouest)", symbole: "FCFA", decimales: 0 },
    XAF: { nom: "Franc CFA (Afrique centrale)", symbole: "FCFA", decimales: 0 },
    EUR: { nom: "Euro", symbole: "€", decimales: 2 },
    CAD: { nom: "Dollar canadien", symbole: "$ CA", decimales: 2 },
    CDF: { nom: "Franc congolais", symbole: "FC", decimales: 2 },
    CHF: { nom: "Franc suisse", symbole: "CHF", decimales: 2 },
    DZD: { nom: "Dinar algérien", symbole: "DA", decimales: 2 },
    GNF: { nom: "Franc guinéen", symbole: "FG", decimales: 0 },
    HTG: { nom: "Gourde haïtienne", symbole: "G", decimales: 2 },
    MAD: { nom: "Dirham marocain", symbole: "DH", decimales: 2 },
    MGA: { nom: "Ariary malgache", symbole: "Ar", decimales: 0 },
    MRU: { nom: "Ouguiya mauritanien", symbole: "UM", decimales: 2 },
    TND: { nom: "Dinar tunisien", symbole: "DT", decimales: 3 },
    USD: { nom: "Dollar américain", symbole: "$", decimales: 2 },
  };

  // sansZero : le 0 du début disparaît quand on ajoute l'indicatif du pays.
  const PAYS = {
    DZ: { nom: "Algérie", indicatif: "213", devise: "DZD", sansZero: true },
    BE: { nom: "Belgique", indicatif: "32", devise: "EUR", sansZero: true },
    BJ: { nom: "Bénin", indicatif: "229", devise: "XOF" },
    BF: { nom: "Burkina Faso", indicatif: "226", devise: "XOF" },
    CM: { nom: "Cameroun", indicatif: "237", devise: "XAF" },
    CA: { nom: "Canada", indicatif: "1", devise: "CAD" },
    CF: { nom: "Centrafrique", indicatif: "236", devise: "XAF" },
    CG: { nom: "Congo-Brazzaville", indicatif: "242", devise: "XAF" },
    CD: { nom: "Congo-Kinshasa (RDC)", indicatif: "243", devise: "CDF", sansZero: true },
    CI: { nom: "Côte d'Ivoire", indicatif: "225", devise: "XOF" },
    FR: { nom: "France", indicatif: "33", devise: "EUR", sansZero: true },
    GA: { nom: "Gabon", indicatif: "241", devise: "XAF", sansZero: true },
    GN: { nom: "Guinée", indicatif: "224", devise: "GNF" },
    HT: { nom: "Haïti", indicatif: "509", devise: "HTG" },
    MG: { nom: "Madagascar", indicatif: "261", devise: "MGA", sansZero: true },
    ML: { nom: "Mali", indicatif: "223", devise: "XOF" },
    MA: { nom: "Maroc", indicatif: "212", devise: "MAD", sansZero: true },
    MR: { nom: "Mauritanie", indicatif: "222", devise: "MRU" },
    NE: { nom: "Niger", indicatif: "227", devise: "XOF" },
    SN: { nom: "Sénégal", indicatif: "221", devise: "XOF" },
    CH: { nom: "Suisse", indicatif: "41", devise: "CHF", sansZero: true },
    TD: { nom: "Tchad", indicatif: "235", devise: "XAF" },
    TG: { nom: "Togo", indicatif: "228", devise: "XOF" },
    TN: { nom: "Tunisie", indicatif: "216", devise: "TND" },
  };

  function carnetVide() {
    return {
      version: VERSION_DONNEES,
      reglages: { boutique: "", pays: "", devise: "XOF", configure: false },
      clients: [],
      operations: [],
      exemple: false,
    };
  }

  /*
   * Transforme ce que la personne a tapé en nombre entier.
   * Renvoie null si le montant n'est pas clair : mieux vaut redemander
   * que d'enregistrer une dette fausse.
   */
  function lireMontant(texte, codeDevise) {
    const decimales = DEVISES[codeDevise].decimales;
    const brut = String(texte).replace(/\s/g, "");
    let entier;
    let fraction = "";

    if (/^\d+$/.test(brut)) {
      entier = brut;
    } else if (decimales > 0 && new RegExp("^\\d+[.,]\\d{1," + decimales + "}$").test(brut)) {
      [entier, fraction] = brut.split(/[.,]/);
    } else if (decimales === 0 && /^[1-9]\d{0,2}(\.\d{3})+$|^[1-9]\d{0,2}(,\d{3})+$/.test(brut)) {
      entier = brut.replace(/[.,]/g, ""); // 1.500 FCFA veut dire 1 500 FCFA
    } else {
      return null;
    }

    const valeur = Number(entier + fraction.padEnd(decimales, "0"));
    return valeur > 0 && valeur <= MONTANT_MAX ? valeur : null;
  }

  function formaterMontant(valeur, codeDevise) {
    const { symbole, decimales } = DEVISES[codeDevise];
    const nombre = (valeur / 10 ** decimales).toLocaleString("fr-FR", {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    });
    return nombre + "\u00a0" + symbole;
  }

  // Le montant tel qu'on le remet dans une case à modifier (sans symbole).
  function montantPourSaisie(valeur, codeDevise) {
    const decimales = DEVISES[codeDevise].decimales;
    return (valeur / 10 ** decimales).toFixed(decimales).replace(".", ",");
  }

  // Positif : le client doit de l'argent. Négatif : il a payé d'avance.
  function solde(operations, clientId) {
    let total = 0;
    for (const op of operations) {
      if (op.clientId !== clientId) continue;
      total += op.type === "credit" ? op.montant : -op.montant;
    }
    return total;
  }

  const parDate = (a, b) => a.date.localeCompare(b.date) || a.creeLe - b.creeLe;

  /*
   * La situation de chaque client, calculée en une seule lecture du carnet.
   * Un paiement rembourse toujours le crédit le plus ancien d'abord : c'est
   * ainsi qu'on sait quels crédits restent impayés, et depuis quand.
   */
  function resumer(carnet, aujourdhui) {
    const parClient = new Map(carnet.clients.map((c) => [c.id, { credits: [], paye: 0, total: 0 }]));
    for (const op of carnet.operations) {
      const r = parClient.get(op.clientId);
      if (op.type === "credit") {
        r.credits.push(op);
        r.total += op.montant;
      } else {
        r.paye += op.montant;
      }
    }
    const resume = new Map();
    for (const [id, r] of parClient) {
      const situation = { solde: r.total - r.paye, enRetard: 0, echeance: null, depuis: null };
      let paye = r.paye;
      for (const credit of r.credits.sort(parDate)) {
        const reste = Math.max(0, credit.montant - paye);
        paye = Math.max(0, paye - credit.montant);
        if (reste === 0) continue;
        if (!situation.depuis) situation.depuis = credit.date;
        if (!credit.echeance) continue;
        if (!situation.echeance || credit.echeance < situation.echeance) situation.echeance = credit.echeance;
        if (credit.echeance < aujourdhui) situation.enRetard += reste;
      }
      resume.set(id, situation);
    }
    return resume;
  }

  // Une avance d'un client ne réduit pas ce que doivent les autres.
  function totaux(carnet, resume, aujourdhui) {
    const t = { du: 0, debiteurs: 0, enRetard: 0, retardataires: 0, creditsMois: 0, encaisseMois: 0 };
    for (const s of resume.values()) {
      if (s.solde > 0) {
        t.du += s.solde;
        t.debiteurs += 1;
      }
      if (s.enRetard > 0) {
        t.enRetard += s.enRetard;
        t.retardataires += 1;
      }
    }
    for (const op of carnet.operations) {
      if (op.date.slice(0, 7) !== aujourdhui.slice(0, 7)) continue;
      if (op.type === "credit") t.creditsMois += op.montant;
      else t.encaisseMois += op.montant;
    }
    return t;
  }

  // Le relevé : du plus ancien au plus récent, avec le solde après chaque ligne.
  function releve(operations, clientId) {
    let cumul = 0;
    return operations
      .filter((op) => op.clientId === clientId)
      .sort(parDate)
      .map((op) => {
        cumul += op.type === "credit" ? op.montant : -op.montant;
        return { ...op, solde: cumul };
      });
  }

  // Les plus récentes d'abord ; le même jour, la dernière notée d'abord.
  function historique(operations, clientId) {
    return operations
      .filter((op) => op.clientId === clientId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.creeLe - a.creeLe);
  }

  // « Aïcha » et « aicha » doivent se retrouver l'un l'autre.
  function simplifier(texte) {
    return texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  // filtre : "tous", "doivent" ou "retard". tri : "nom", "montant" ou "anciennete".
  function choisirClients(clients, resume, { recherche, filtre, tri }) {
    const mots = simplifier(recherche);
    const chiffres = recherche.replace(/\D/g, "");
    const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr");
    const tris = {
      nom: parNom,
      montant: (a, b) => resume.get(b.id).solde - resume.get(a.id).solde || parNom(a, b),
      anciennete: (a, b) =>
        (resume.get(a.id).depuis || "9999").localeCompare(resume.get(b.id).depuis || "9999") || parNom(a, b),
    };
    return clients
      .filter((c) => {
        const s = resume.get(c.id);
        if (filtre === "doivent" && s.solde <= 0) return false;
        if (filtre === "retard" && s.enRetard <= 0) return false;
        return (
          simplifier(c.nom).includes(mots) ||
          (chiffres !== "" && c.telephone.replace(/\D/g, "").includes(chiffres))
        );
      })
      .sort(tris[tri]);
  }

  /*
   * Changer de devise ne convertit pas : 1 500 FCFA devient 1 500 €.
   * Renvoie null si un montant perdrait ses centimes.
   */
  function changerDevise(carnet, nouvelle) {
    const ecart = DEVISES[nouvelle].decimales - DEVISES[carnet.reglages.devise].decimales;
    const changer = (v) => (ecart >= 0 ? v * 10 ** ecart : v / 10 ** -ecart);
    const operations = carnet.operations.map((op) => ({ ...op, montant: changer(op.montant) }));
    const clients = carnet.clients.map((c) => ({ ...c, plafond: c.plafond === null ? null : changer(c.plafond) }));
    const montants = operations.map((op) => op.montant).concat(clients.map((c) => c.plafond).filter((p) => p !== null));
    return montants.every((m) => Number.isInteger(m) && m <= MONTANT_MAX) ? { operations, clients } : null;
  }

  // Un tableau pour Excel ou LibreOffice : séparateur « ; » et virgule décimale.
  function exporterTableau(carnet) {
    const { devise } = carnet.reglages;
    const noms = new Map(carnet.clients.map((c) => [c.id, c]));
    const cellule = (texte) => {
      // L'apostrophe empêche un texte comme « =1+1 » d'être exécuté comme une formule.
      const sur = /^[=+\-@\t\r]/.test(texte) ? "'" + texte : texte;
      return /[";\r\n]/.test(sur) ? '"' + sur.replace(/"/g, '""') + '"' : sur;
    };
    const lignes = [["Date", "Client", "Téléphone", "Crédit (" + DEVISES[devise].symbole + ")", "Paiement (" + DEVISES[devise].symbole + ")", "À payer avant le", "Description"]];
    for (const op of [...carnet.operations].sort(parDate)) {
      const client = noms.get(op.clientId);
      const montant = montantPourSaisie(op.montant, devise);
      lignes.push([
        op.date, client.nom, client.telephone,
        op.type === "credit" ? montant : "", op.type === "paiement" ? montant : "",
        op.echeance || "", op.description,
      ]);
    }
    return "\ufeff" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n") + "\r\n";
  }

  // Le numéro au format attendu par WhatsApp : indicatif puis numéro, sans + ni espace.
  function numeroWhatsApp(telephone, codePays) {
    const texte = telephone.trim();
    let chiffres = texte.replace(/\D/g, "");
    if (texte.startsWith("+")) {
      // déjà international
    } else if (chiffres.startsWith("00")) {
      chiffres = chiffres.slice(2);
    } else {
      const pays = PAYS[codePays];
      if (!pays || chiffres === "") return null;
      if (pays.sansZero) chiffres = chiffres.replace(/^0/, "");
      chiffres = pays.indicatif + chiffres;
    }
    return /^[1-9]\d{7,14}$/.test(chiffres) ? chiffres : null;
  }

  function messageRappel(nom, montant, carnet) {
    const { boutique, devise } = carnet.reglages;
    const signature = boutique ? "\n" + boutique : "";
    return (
      "Bonjour " + nom + ",\n\n" +
      "Petit rappel : il reste " + formaterMontant(montant, devise) + " à régler sur votre compte. " +
      "Merci de passer quand vous pourrez.\n" + signature
    ).trim();
  }

  function lienWhatsApp(numero, message) {
    return "https://wa.me/" + (numero || "") + "?text=" + encodeURIComponent(message);
  }

  // La date du jour chez la personne, au format AAAA-MM-JJ.
  function dateLocale(d) {
    const deux = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate());
  }

  function dateValide(texte) {
    if (typeof texte !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texte)) return false;
    const d = new Date(texte + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === texte;
  }

  function ajouterJours(date, jours) {
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + jours);
    return d.toISOString().slice(0, 10);
  }

  function joursEntre(debut, fin) {
    return Math.round((Date.parse(fin + "T00:00:00Z") - Date.parse(debut + "T00:00:00Z")) / 864e5);
  }

  // Un carnet inventé, pour découvrir l'outil. Aucun numéro : on ne dérange personne.
  function carnetExemple(aujourdhui, maintenant) {
    const c = carnetVide();
    c.exemple = true;
    c.reglages = { boutique: "Boutique d'exemple", pays: "", devise: "XOF", configure: true };
    const clients = [
      ["Aïcha Koné", 50000], ["Ahmed Diallo", null], ["Fatou Sarr", 30000], ["Jean-Marc Adou", null],
      ["Mariam Traoré", null], ["Paul Mensah", null], ["Restaurant Le Baobab", 150000], ["Yao Kouassi", null],
    ];
    c.clients = clients.map(([nom, plafond], i) => ({ id: "ex" + i, nom, telephone: "", plafond, dernierRappel: null }));
    // client, type, montant, il y a N jours, délai de paiement (jours), description
    const lignes = [
      [0, "credit", 18000, 52, 30, "Sac de riz 25 kg"], [0, "paiement", 10000, 31, null, ""],
      [0, "credit", 6500, 12, 30, "Huile et sucre"], [1, "credit", 12500, 9, 15, "Ciment, 2 sacs"],
      [2, "credit", 24000, 40, 15, "Tissu pour cérémonie"], [2, "paiement", 5000, 20, null, "Mobile Money"],
      [3, "credit", 7000, 25, null, "Recharge et boissons"], [3, "paiement", 7000, 3, null, ""],
      [4, "credit", 3500, 2, 7, "Lait et pain"], [5, "credit", 15000, 18, 30, "Pièces de moto"],
      [5, "paiement", 6000, 5, null, "Espèces"], [6, "credit", 86000, 21, 14, "Boissons, 12 casiers"],
      [6, "paiement", 40000, 10, null, "Virement"], [6, "credit", 32000, 4, 14, "Boissons, 5 casiers"],
      [7, "paiement", 5000, 1, null, "Avance sur commande"],
    ];
    c.operations = lignes.map(([client, type, montant, age, delai, description], i) => {
      const date = ajouterJours(aujourdhui, -age);
      return {
        id: "op" + i, clientId: "ex" + client, type, montant, date, description,
        echeance: delai === null ? null : ajouterJours(date, delai), creeLe: maintenant - 1000 + i,
      };
    });
    return c;
  }

  /*
   * Vérifie un carnet lu dans un fichier.
   * Renvoie une copie propre, ou lance une erreur si quelque chose cloche :
   * on n'accepte jamais un carnet à moitié lisible.
   */
  function lireCarnet(texte) {
    const refuser = (raison) => {
      throw new Error(raison);
    };
    const estTexte = (v) => typeof v === "string";
    const estMoment = (v) => Number.isFinite(v) && v >= 0;
    let d;
    try {
      d = JSON.parse(texte);
    } catch {
      refuser("Ce fichier n'est pas une sauvegarde du carnet.");
    }
    if (!d || typeof d !== "object" || !d.reglages || !Array.isArray(d.clients) || !Array.isArray(d.operations)) {
      refuser("Ce fichier n'est pas une sauvegarde du carnet.");
    }
    if (d.version !== 1 && d.version !== VERSION_DONNEES) {
      refuser("Cette sauvegarde vient d'une version plus récente de l'outil.");
    }
    // La version 1 ne connaissait ni échéances, ni plafonds : on les laisse vides.
    const ouVide = (v) => (d.version === 1 ? null : v);
    const montantCorrect = (v) => Number.isInteger(v) && v > 0 && v <= MONTANT_MAX;
    const r = d.reglages;
    if (!estTexte(r.boutique) || !Object.hasOwn(DEVISES, r.devise) || !(r.pays === "" || Object.hasOwn(PAYS, r.pays))) {
      refuser("Les réglages de cette sauvegarde sont abîmés.");
    }
    const ids = new Set();
    const clients = d.clients.map((c) => {
      const correct =
        c && estTexte(c.id) && c.id && !ids.has(c.id) && estTexte(c.nom) && c.nom.trim() && estTexte(c.telephone) &&
        (ouVide(c.plafond) === null || montantCorrect(c.plafond)) &&
        (ouVide(c.dernierRappel) === null || dateValide(c.dernierRappel));
      if (!correct) refuser("Un client de cette sauvegarde est abîmé.");
      ids.add(c.id);
      return {
        id: c.id, nom: c.nom, telephone: c.telephone,
        plafond: ouVide(c.plafond), dernierRappel: ouVide(c.dernierRappel),
      };
    });
    const idsOperations = new Set();
    const operations = d.operations.map((o) => {
      const correcte =
        o && estTexte(o.id) && o.id && !idsOperations.has(o.id) && ids.has(o.clientId) &&
        (o.type === "credit" || o.type === "paiement") &&
        montantCorrect(o.montant) && dateValide(o.date) &&
        (ouVide(o.echeance) === null || dateValide(o.echeance)) && estTexte(o.description) && estMoment(o.creeLe);
      if (!correcte) refuser("Une ligne de cette sauvegarde est abîmée.");
      idsOperations.add(o.id);
      return {
        id: o.id, clientId: o.clientId, type: o.type, montant: o.montant,
        date: o.date, echeance: ouVide(o.echeance), description: o.description, creeLe: o.creeLe,
      };
    });
    return {
      version: VERSION_DONNEES,
      reglages: { boutique: r.boutique, pays: r.pays, devise: r.devise, configure: r.configure === true },
      clients,
      operations,
      exemple: d.exemple === true,
    };
  }

  const Calculs = {
    DEVISES, PAYS, carnetVide, carnetExemple, lireMontant, formaterMontant, montantPourSaisie, solde,
    resumer, totaux, releve, historique, choisirClients, changerDevise, exporterTableau, numeroWhatsApp,
    messageRappel, lienWhatsApp, dateLocale, dateValide, ajouterJours, joursEntre, lireCarnet,
  };

  // Dans le navigateur : window.Calculs. Dans les tests (Node.js) : require().
  if (typeof module !== "undefined" && module.exports) module.exports = Calculs;
  else racine.Calculs = Calculs;
})(typeof window !== "undefined" ? window : globalThis);

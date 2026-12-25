// Lancer avec : node --test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../calculs.js");

const propre = (s) => s.replace(/[\u00a0\u202f]/g, " ");
const op = (clientId, type, montant, extra) => ({
  id: Math.random().toString(36), clientId, type, montant, date: "2026-01-10", echeance: null, description: "", creeLe: 1, ...extra,
});
function exemple() {
  const c = C.carnetVide();
  c.clients = [{ id: "a", nom: "Aïcha Koné", telephone: "07 01 02 03 04", plafond: null, dernierRappel: null }, { id: "b", nom: "Paul", telephone: "", plafond: null, dernierRappel: null }];
  c.operations = [op("a", "credit", 5000), op("a", "paiement", 2000), op("b", "paiement", 700)];
  return c;
}

test("lire un montant en FCFA", () => {
  for (const s of ["1500", "1 500", "1\u202f500", "1.500", "1,500"]) assert.equal(C.lireMontant(s, "XOF"), 1500, s);
  for (const s of ["", "0", "-5", "abc", "12,5", "1.50", "0.500", "1e3", "1.500,000", "9999999999999"]) assert.equal(C.lireMontant(s, "XOF"), null, s);
});

test("lire un montant à virgule", () => {
  assert.equal(C.lireMontant("12,5", "EUR"), 1250);
  assert.equal(C.lireMontant("12.05", "EUR"), 1205);
  assert.equal(C.lireMontant("0,29", "EUR"), 29);
  assert.equal(C.lireMontant("1.500", "EUR"), null, "ambigu : 1,5 ou 1500 ?");
  assert.equal(C.lireMontant("1,500", "TND"), 1500);
});

test("un montant relu après affichage dans la case reste identique", () => {
  for (const d of Object.keys(C.DEVISES)) for (const v of [1, 29, 1999, 123456789]) assert.equal(C.lireMontant(C.montantPourSaisie(v, d), d), v, d);
});

test("afficher un montant", () => {
  assert.equal(propre(C.formaterMontant(1234567, "XOF")), "1 234 567 FCFA");
  assert.equal(propre(C.formaterMontant(1250, "EUR")), "12,50 €");
});

test("solde avec paiement partiel, et avance qui ne réduit pas le total", () => {
  const c = exemple();
  assert.equal(C.solde(c.operations, "a"), 3000);
  assert.equal(C.solde(c.operations, "b"), -700);
  const t = C.totaux(c, C.resumer(c, "2026-01-31"), "2026-01-31");
  assert.deepEqual(t, { du: 3000, debiteurs: 1, enRetard: 0, retardataires: 0, creditsMois: 5000, encaisseMois: 2700 });
  assert.equal(C.totaux(c, C.resumer(c, "2026-02-01"), "2026-02-01").creditsMois, 0);
});

test("historique du plus récent au plus ancien", () => {
  const l = [op("a", "credit", 1, { creeLe: 1 }), op("a", "credit", 2, { creeLe: 2 }), op("a", "credit", 3, { date: "2025-12-31", creeLe: 9 })];
  assert.deepEqual(C.historique(l, "a").map((o) => o.montant), [2, 1, 3]);
});

test("recherche, filtres et tris", () => {
  const c = exemple();
  c.operations.push(op("b", "credit", 9000, { date: "2025-12-01", echeance: "2025-12-15" }));
  const r = C.resumer(c, "2026-01-31");
  const ids = (o) => C.choisirClients(c.clients, r, { recherche: "", filtre: "tous", tri: "nom", ...o }).map((x) => x.id);
  assert.deepEqual(ids({ recherche: "aicha" }), ["a"]);
  assert.deepEqual(ids({ recherche: "0102" }), ["a"]);
  assert.deepEqual(ids({ recherche: "zzz" }), []);
  assert.deepEqual(ids({}), ["a", "b"]);
  assert.deepEqual(ids({ tri: "montant" }), ["b", "a"]);
  assert.deepEqual(ids({ tri: "anciennete" }), ["b", "a"]);
  assert.deepEqual(ids({ filtre: "retard" }), ["b"]);
});

test("un paiement rembourse d'abord le crédit le plus ancien", () => {
  const c = exemple();
  c.operations = [
    op("a", "credit", 3000, { date: "2026-02-01", echeance: "2026-02-20" }),
    op("a", "credit", 5000, { date: "2026-01-01", echeance: "2026-01-15" }),
    op("a", "paiement", 4000, { date: "2026-02-02" }),
  ];
  const le = (jour) => C.resumer(c, jour).get("a");
  assert.deepEqual(le("2026-02-10"), { solde: 4000, enRetard: 1000, echeance: "2026-01-15", depuis: "2026-01-01" });
  assert.equal(le("2026-01-15").enRetard, 0, "le jour même, on n'est pas en retard");
  assert.equal(le("2026-02-21").enRetard, 4000);
  c.operations.push(op("a", "paiement", 1000));
  assert.deepEqual(le("2026-02-10"), { solde: 3000, enRetard: 0, echeance: "2026-02-20", depuis: "2026-02-01" });
  c.operations.push(op("a", "paiement", 5000));
  assert.deepEqual(le("2026-12-31"), { solde: -2000, enRetard: 0, echeance: null, depuis: null });
});

test("relevé avec solde après chaque ligne", () => {
  const l = [op("a", "paiement", 200, { date: "2026-01-12" }), op("a", "credit", 500), op("b", "credit", 9)];
  assert.deepEqual(C.releve(l, "a").map((o) => o.solde), [500, 300]);
});

test("changer de devise garde le montant affiché", () => {
  const c = exemple();
  c.clients[0].plafond = 10000;
  const enEuros = C.changerDevise(c, "EUR");
  assert.equal(enEuros.operations[0].montant, 500000);
  assert.equal(enEuros.clients[0].plafond, 1000000);
  c.reglages.devise = "EUR";
  assert.equal(C.changerDevise(c, "XOF").operations[0].montant, 50);
  c.operations[0].montant = 1250;
  assert.equal(C.changerDevise(c, "XOF"), null);
});

test("export pour tableur", () => {
  const c = exemple();
  c.clients[0].nom = '=1+1; "x"';
  const lignes = C.exporterTableau(c).split("\r\n");
  assert.ok(lignes[0].startsWith("\ufeffDate;Client;"));
  assert.equal(lignes.length, 5);
  assert.equal(lignes[1], `2026-01-10;"'=1+1; ""x""";07 01 02 03 04;5000;;;`);
});

test("calculs sur les dates", () => {
  assert.equal(C.ajouterJours("2026-02-27", 2), "2026-03-01");
  assert.equal(C.joursEntre("2026-03-01", "2026-04-01"), 31);
});

test("une sauvegarde de la version 1 reste lisible", () => {
  const v1 = {
    version: 1, reglages: { boutique: "", pays: "CI", devise: "XOF", configure: true },
    clients: [{ id: "a", nom: "Awa", telephone: "" }],
    operations: [{ id: "o", clientId: "a", type: "credit", montant: 5000, date: "2026-01-10", description: "", creeLe: 1 }],
    derniereSauvegarde: null, modifieDepuisSauvegarde: true,
  };
  const c = C.lireCarnet(JSON.stringify(v1));
  assert.equal(c.version, 2);
  assert.equal(c.clients[0].plafond, null);
  assert.equal(c.operations[0].echeance, null);
  assert.equal(C.solde(c.operations, "a"), 5000);
  assert.deepEqual(C.lireCarnet(JSON.stringify(c)), c);
});

test("le carnet d'exemple est valide", () => {
  const c = C.carnetExemple("2026-03-15", 1e12);
  assert.deepEqual(C.lireCarnet(JSON.stringify(c)), c);
  assert.ok(C.totaux(c, C.resumer(c, "2026-03-15"), "2026-03-15").retardataires > 0);
});

test("numéro WhatsApp", () => {
  assert.equal(C.numeroWhatsApp("07 01 02 03 04", "CI"), "2250701020304");
  assert.equal(C.numeroWhatsApp("06 12 34 56 78", "FR"), "33612345678");
  assert.equal(C.numeroWhatsApp("+221 77 123 45 67", "FR"), "221771234567");
  assert.equal(C.numeroWhatsApp("00221771234567", ""), "221771234567");
  assert.equal(C.numeroWhatsApp("771234567", ""), null);
  assert.equal(C.numeroWhatsApp("", "SN"), null);
});

test("message et lien de rappel", () => {
  const c = exemple();
  c.reglages.boutique = "Chez Awa & Fils";
  const m = C.messageRappel("Aïcha", 3000, c);
  assert.match(propre(m), /3 000 FCFA/);
  assert.match(m, /Chez Awa & Fils$/);
  assert.equal(new URL(C.lienWhatsApp("22507", m)).searchParams.get("text"), m);
});

test("sauvegarde puis restauration à l'identique", () => {
  const c = exemple();
  assert.deepEqual(C.lireCarnet(JSON.stringify(c)), c);
});

test("les sauvegardes abîmées sont refusées", () => {
  const casse = (f) => { const c = exemple(); f(c); return JSON.stringify(c); };
  const mauvais = [
    "bonjour", "null", "[]", "{}",
    casse((c) => (c.version = 99)), casse((c) => (c.reglages.devise = "XXX")), casse((c) => (c.reglages.devise = "toString")),
    casse((c) => (c.operations[0].montant = "5000")), casse((c) => (c.operations[0].montant = -1)),
    casse((c) => (c.operations[0].clientId = "inconnu")), casse((c) => (c.operations[0].date = "2026-02-31")),
    casse((c) => (c.clients[1].id = "a")), casse((c) => (c.clients[0] = null)),
    casse((c) => (c.clients[0].plafond = -5)), casse((c) => (c.operations[0].echeance = "demain")),
  ];
  for (const m of mauvais) assert.throws(() => C.lireCarnet(m), Error, m.slice(0, 40));
});

test("dates", () => {
  assert.equal(C.dateLocale(new Date(2026, 0, 5, 0, 30)), "2026-01-05");
  assert.equal(C.dateValide("2026-02-29"), false);
  assert.equal(C.dateValide("2028-02-29"), true);
});

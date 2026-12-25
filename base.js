/*
 * base.js : les comptes et la base de données en ligne (Firebase).
 *
 * Rangement :
 *   carnets/{compte}                  les réglages du commerçant
 *   carnets/{compte}/clients/{client} un client, avec ses crédits et paiements
 *
 * Firebase garde aussi une copie sur l'appareil : sans Internet, on continue
 * à travailler, et les changements partent au retour du réseau.
 */
import * as F from "./firebase/firebase.js";
import { firebaseConfig, emulateur } from "./config.js";

export const pret = firebaseConfig !== null;

let auth, base;
if (pret) {
  const projet = F.initializeApp(firebaseConfig);
  auth = F.getAuth(projet);
  auth.languageCode = "fr"; // langue des e-mails envoyés par Firebase
  base = F.initializeFirestore(projet, {
    localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
  });
  if (emulateur) {
    F.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    F.connectFirestoreEmulator(base, "127.0.0.1", 8080);
  }
}

// ---------- Comptes ----------

export const suivreCompte = (quandChange) => F.onAuthStateChanged(auth, quandChange);
export const connexionGoogle = () => F.signInWithPopup(auth, new F.GoogleAuthProvider());
export const connexionEmail = (email, motDePasse) => F.signInWithEmailAndPassword(auth, email, motDePasse);
export const motDePasseOublie = (email) => F.sendPasswordResetEmail(auth, email);
export const envoyerVerification = () => F.sendEmailVerification(auth.currentUser);

export async function creerCompte(email, motDePasse) {
  await F.createUserWithEmailAndPassword(auth, email, motDePasse);
  // Le compte existe déjà : si l'e-mail ne part pas, on pourra le renvoyer des réglages.
  envoyerVerification().catch(() => {});
}

const utiliseMotDePasse = () => auth.currentUser.providerData.some((p) => p.providerId === "password");
export { utiliseMotDePasse };

// Vrai si tout est arrivé en ligne dans les 5 secondes.
function toutEstEnvoye() {
  return Promise.race([
    F.waitForPendingWrites(base).then(() => true),
    new Promise((fini) => setTimeout(() => fini(false), 5000)),
  ]);
}

// Efface la copie gardée sur l'appareil, utile sur un ordinateur partagé.
async function oublierAppareil() {
  await F.terminate(base);
  await F.clearIndexedDbPersistence(base).catch(() => {}); // refusé si un autre onglet est ouvert
}

export async function deconnecter({ forcer = false } = {}) {
  if (!forcer && !(await toutEstEnvoye())) return false;
  arreterSuivi();
  await F.signOut(auth);
  await oublierAppareil();
  return true;
}

// Firebase exige une connexion récente avant de supprimer un compte.
export async function supprimerCompte(motDePasse) {
  const compte = auth.currentUser;
  if (utiliseMotDePasse()) {
    await F.reauthenticateWithCredential(compte, F.EmailAuthProvider.credential(compte.email, motDePasse));
  } else {
    await F.reauthenticateWithPopup(compte, new F.GoogleAuthProvider());
  }
  const clients = await F.getDocsFromServer(refClients(compte.uid));
  arreterSuivi();
  await Promise.all(enLots([...clients.docs.map((d) => (lot) => lot.delete(d.ref)), (lot) => lot.delete(refCarnet(compte.uid))]));
  await F.deleteUser(compte);
  await oublierAppareil();
}

// ---------- Lire le carnet ----------

const refCarnet = (uid) => F.doc(base, "carnets", uid);
const refClients = (uid) => F.collection(base, "carnets", uid, "clients");
const refClient = (uid, id) => F.doc(base, "carnets", uid, "clients", id);

let abonnements = [];
function arreterSuivi() {
  for (const arreter of abonnements) arreter();
  abonnements = [];
}

/*
 * Suit le carnet en direct. Un changement fait sur le téléphone arrive ainsi
 * tout seul sur l'ordinateur.
 */
export function suivreCarnet(uid, { quandCarnet, quandEtat, quandErreur }) {
  arreterSuivi();
  let carnet = null;
  let clients = null;

  const envoyer = () => {
    if (!carnet || !clients) return;
    const donnees = carnet.data();
    quandCarnet({
      version: 2,
      reglages: donnees
        ? { ...donnees.reglages, configure: donnees.configure }
        : { boutique: "", pays: "", devise: "XOF", configure: false },
      clients: clients.docs.map((d) => {
        const { nom, telephone, plafond, dernierRappel } = d.data();
        return { id: d.id, nom, telephone, plafond, dernierRappel };
      }),
      operations: clients.docs.flatMap((d) =>
        Object.entries(d.data().operations).map(([id, op]) => ({ id, clientId: d.id, ...op }))
      ),
    });
  };
  const etat = () => {
    quandEtat({ enAttente: Boolean(carnet?.metadata.hasPendingWrites || clients?.metadata.hasPendingWrites) });
  };
  const options = { includeMetadataChanges: true };

  abonnements = [
    F.onSnapshot(refCarnet(uid), options, (lu) => {
      // Absent de la copie locale ne veut pas dire nouveau compte : on attend la réponse en ligne.
      if (!lu.exists() && lu.metadata.fromCache) return;
      const change = !carnet || JSON.stringify(carnet.data()) !== JSON.stringify(lu.data());
      carnet = lu;
      if (change) envoyer();
      etat();
    }, quandErreur),
    F.onSnapshot(refClients(uid), options, (lus) => {
      if (!clients && lus.empty && lus.metadata.fromCache && navigator.onLine) return;
      const change = !clients || lus.docChanges().length > 0;
      clients = lus;
      if (change) envoyer();
      etat();
    }, quandErreur),
  ];
}

// ---------- Enregistrer ----------

// Firebase limite la taille d'un envoi : on découpe en lots.
function enLots(ecritures) {
  const envois = [];
  for (let i = 0; i < ecritures.length; i += 400) {
    const lot = F.writeBatch(base);
    for (const ecrire of ecritures.slice(i, i + 400)) ecrire(lot);
    envois.push(lot.commit());
  }
  return envois;
}

const egaux = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function rangerParClient(carnet) {
  const fiches = new Map(
    carnet.clients.map(({ id, nom, telephone, plafond, dernierRappel }) => [id, { nom, telephone, plafond, dernierRappel, operations: {} }])
  );
  for (const { id, clientId, type, montant, date, echeance, description, creeLe } of carnet.operations) {
    fiches.get(clientId).operations[id] = { type, montant, date, echeance, description, creeLe };
  }
  return fiches;
}

/*
 * N'envoie que ce qui a changé entre deux états du carnet. Ainsi, deux
 * appareils peuvent noter chacun un paiement pour le même client sans
 * s'effacer l'un l'autre. La promesse se termine quand tout est en ligne.
 */
export function enregistrer(uid, avant, apres) {
  const ecritures = [];
  if (!egaux(avant.reglages, apres.reglages)) {
    const { boutique, pays, devise, configure } = apres.reglages;
    ecritures.push((lot) => lot.set(refCarnet(uid), { version: 2, configure, reglages: { boutique, pays, devise } }));
  }

  const anciennes = rangerParClient(avant);
  const nouvelles = rangerParClient(apres);
  for (const id of anciennes.keys()) {
    if (!nouvelles.has(id)) ecritures.push((lot) => lot.delete(refClient(uid, id)));
  }
  for (const [id, fiche] of nouvelles) {
    const ancienne = anciennes.get(id);
    if (!ancienne) {
      ecritures.push((lot) => lot.set(refClient(uid, id), fiche));
      continue;
    }
    const champs = []; // chemin, valeur, chemin, valeur...
    for (const nom of ["nom", "telephone", "plafond", "dernierRappel"]) {
      if (ancienne[nom] !== fiche[nom]) champs.push(new F.FieldPath(nom), fiche[nom]);
    }
    for (const op of new Set([...Object.keys(ancienne.operations), ...Object.keys(fiche.operations)])) {
      const valeur = fiche.operations[op];
      if (egaux(ancienne.operations[op], valeur)) continue;
      champs.push(new F.FieldPath("operations", op), valeur === undefined ? F.deleteField() : valeur);
    }
    if (champs.length) ecritures.push((lot) => lot.update(refClient(uid, id), ...champs));
  }
  return Promise.all(enLots(ecritures));
}

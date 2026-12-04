const crypto = require("crypto");
const path = require("path");
const { applicationDefault, getApps, initializeApp } = require("firebase-admin/app");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");

const CATEGORIES = ["botanica", "literatura", "tradicional"];
const CATEGORY_FIELDS = {
  botanica: "taxonomyTerms",
  literatura: "literatureTerms",
  tradicional: "traditionalTerms"
};
const MAX_TERMS_PER_CATEGORY = 3000;

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function tokenize(value) {
  return [...new Set(normalizeText(value).split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 1 && token.length <= 64))];
}

function canonicalNameId(value) {
  return crypto.createHash("sha256").update(normalizeText(value)).digest("hex");
}

function isPublicContribution(item) {
  return item.status === "Validado" && item.visibility === "publica" && item.consent?.status === "registrado";
}

function hasFirebaseCredentialSource() {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.K_SERVICE ||
    process.env.GAE_APPLICATION ||
    process.env.FUNCTION_TARGET ||
    process.env.FIREBASE_USE_ADC === "true"
  );
}

function initializeFirestore() {
  if (!getApps().length) {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
    initializeApp({
      ...(!process.env.FIRESTORE_EMULATOR_HOST ? { credential: applicationDefault() } : {}),
      ...(projectId ? { projectId } : {})
    });
  }
  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  return db;
}

function categoryTerms(terms, category) {
  const marker = `__category_${category}__`;
  return [...new Set([marker, ...terms])].slice(0, MAX_TERMS_PER_CATEGORY + 1);
}

function makeTaxonomyTerms(plant) {
  return tokenize([plant.scientificName, plant.family, plant.genus, ...(plant.commonNames || [])].filter(Boolean).join(" "));
}

function makeSearchIndexData(plant, publications = [], contributions = []) {
  const publicContributions = contributions.filter(isPublicContribution);
  const taxonomyTerms = categoryTerms(makeTaxonomyTerms(plant), "botanica");
  const literatureTerms = categoryTerms(tokenize([
    ...(plant.uses || []).flatMap((item) => [item.title, item.description, item.source]),
    ...publications.flatMap((item) => [item.title, item.description, item.doi, ...(item.authors || [])])
  ].filter(Boolean).join(" ")), "literatura");
  const traditionalTerms = categoryTerms(tokenize(publicContributions.map((item) => [
    item.title,
    item.report,
    item.preparation,
    item.attributionPublic ? item.community : ""
  ].filter(Boolean).join(" ")).join(" ")), "tradicional");

  return {
    speciesId: plant.id,
    taxonomyTerms,
    literatureTerms,
    traditionalTerms,
    allTerms: [...new Set([...taxonomyTerms, ...literatureTerms, ...traditionalTerms])],
    updatedAt: FieldValue.serverTimestamp()
  };
}

async function rebuildSearchIndex(db, plantId) {
  const plantRef = db.collection("plants").doc(plantId);
  const plantSnapshot = await plantRef.get();
  if (!plantSnapshot.exists) return;
  let publicationsSnapshot;
  let contributionsSnapshot;
  try {
    publicationsSnapshot = await plantRef.collection("publications").get();
  } catch (error) {
    throw error;
  }
  try {
    contributionsSnapshot = await plantRef.collection("contributions").where("publiclyVisible", "==", true).get();
  } catch (error) {
    throw error;
  }
  const plant = { id: plantSnapshot.id, ...plantSnapshot.data() };
  const publications = publicationsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const contributions = contributionsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  const publicCount = contributions.filter(isPublicContribution).length;
  const batch = db.batch();
  batch.set(db.collection("searchIndex").doc(plantId), makeSearchIndexData(plant, publications, contributions));
  batch.update(plantRef, { publicContributionCount: publicCount, updatedAt: FieldValue.serverTimestamp() });
  try {
    await batch.commit();
  } catch (error) {
    console.log("Firestore search index batch failed:", error.code || error.name || "unknown");
    throw error;
  }
}

async function findPlantSnapshot(db, id) {
  if (!id || id.includes("/")) return null;
  const direct = await db.collection("plants").doc(id).get();
  if (direct.exists) return direct;
  const bySlug = await db.collection("plants").where("slug", "==", id).limit(1).get();
  return bySlug.empty ? null : bySlug.docs[0];
}

async function loadPublicPlant(db, snapshot) {
  const plantRef = snapshot.ref;
  const [publicationsSnapshot, contributionsSnapshot] = await Promise.all([
    plantRef.collection("publications").orderBy("publishedAt", "desc").limit(50).get(),
    plantRef.collection("contributions").where("publiclyVisible", "==", true).limit(100).get()
  ]);
  const publications = publicationsSnapshot.docs
    .map((doc) => ({ _id: doc.id, ...doc.data() }))
    .sort((left, right) => (right.publishedAt?.toMillis?.() || 0) - (left.publishedAt?.toMillis?.() || 0));
  const contributions = contributionsSnapshot.docs
    .map((doc) => ({ _id: doc.id, ...doc.data() }))
    .filter(isPublicContribution)
    .sort((left, right) => (right.createdAt?.toMillis?.() || 0) - (left.createdAt?.toMillis?.() || 0))
    .map((item) => item.attributionPublic ? item : { ...item, community: "Fonte reservada" });

  return {
    _id: snapshot.id,
    ...snapshot.data(),
    literature: publications,
    traditionalContributions: contributions,
    publicContributionCount: Number(snapshot.data().publicContributionCount) || contributions.length
  };
}

module.exports = {
  CATEGORIES,
  CATEGORY_FIELDS,
  FieldValue,
  canonicalNameId,
  findPlantSnapshot,
  hasFirebaseCredentialSource,
  initializeFirestore,
  isPublicContribution,
  loadPublicPlant,
  makeSearchIndexData,
  makeTaxonomyTerms,
  normalizeText,
  rebuildSearchIndex,
  tokenize
};

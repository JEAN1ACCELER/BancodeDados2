const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: process.env.DOTENV_CONFIG_PATH || path.join(__dirname, "..", ".env") });
const {
  canonicalNameId,
  hasFirebaseCredentialSource,
  initializeFirestore,
  rebuildSearchIndex,
  normalizeText
} = require("../lib/firestore");

function stableDocumentId(value) {
  return require("crypto").createHash("sha256").update(String(value)).digest("hex");
}

async function addIfMissing(db, reference, data) {
  const current = await reference.get();
  if (current.exists) return false;
  try {
    await reference.create(data);
    return true;
  } catch (error) {
    if (error.code === 6 || error.code === "already-exists") return false;
    throw error;
  }
}

async function seed() {
  if (!hasFirebaseCredentialSource()) {
    throw Object.assign(new Error("Configure GOOGLE_APPLICATION_CREDENTIALS, FIRESTORE_EMULATOR_HOST ou FIREBASE_USE_ADC=true."), {
      code: "FIREBASE_CREDENTIALS_MISSING"
    });
  }
  const db = initializeFirestore();
  const samples = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "plants.json"), "utf8"));
  let addedSpecies = 0;
  let addedPublications = 0;
  let addedContributions = 0;
  let restrictedLegacyReports = 0;

  for (const sample of samples) {
    const scientificNameNormalized = normalizeText(sample.scientificName);
    const nameKey = canonicalNameId(scientificNameNormalized);
    const nameRef = db.collection("canonicalNames").doc(nameKey);
    let speciesId = sample.slug || nameKey;
    let plantRef = db.collection("plants").doc(speciesId);
    let created = false;

    const result = await db.runTransaction(async (transaction) => {
      const nameSnapshot = await transaction.get(nameRef);
      if (nameSnapshot.exists) {
        const registeredId = nameSnapshot.data().speciesId;
        const registeredPlant = await transaction.get(db.collection("plants").doc(registeredId));
        if (!registeredPlant.exists) throw new Error(`Registro canônico sem espécie correspondente: ${scientificNameNormalized}`);
        return { id: registeredId, created: false };
      }

      const plantSnapshot = await transaction.get(plantRef);
      if (plantSnapshot.exists && normalizeText(plantSnapshot.data().scientificName) !== scientificNameNormalized) {
        throw new Error(`ID de espécie ocupado por outro nome: ${speciesId}`);
      }
      if (!plantSnapshot.exists) {
        const { _id, literature, traditionalContributions, ...fields } = sample;
        transaction.create(plantRef, {
          ...fields,
          scientificNameNormalized,
          publicContributionCount: 0,
          archived: false,
          createdAt: new Date(),
          updatedAt: new Date()
        });
      }
      transaction.create(nameRef, { normalizedName: scientificNameNormalized, speciesId });
      return { id: speciesId, created: !plantSnapshot.exists };
    });

    speciesId = result.id;
    plantRef = db.collection("plants").doc(speciesId);
    created = result.created;
    if (created) addedSpecies += 1;

    for (const [index, publication] of (sample.literature || []).entries()) {
      const sourceReference = String(publication._id || `literature-${index}`);
      const publicationId = stableDocumentId(sourceReference);
      const publicationRef = plantRef.collection("publications").doc(publicationId);
      const { _id, ...fields } = publication;
      const inserted = await addIfMissing(db, publicationRef, {
        ...fields,
        sourceReference,
        sourceCategory: "literatura_cientifica",
        publishedAt: publication.year ? new Date(`${publication.year}-01-01T00:00:00Z`) : null,
        createdAt: new Date()
      });
      if (inserted) addedPublications += 1;
    }

    for (const [index, legacy] of (sample.traditionalContributions || []).entries()) {
      const sourceReference = String(legacy._id || `contribution-${index}`);
      const contributionRef = plantRef.collection("contributions").doc(stableDocumentId(sourceReference));
      const consentRecorded = legacy.consent?.status === "registrado";
      const approved = consentRecorded && legacy.status === "Validado" && legacy.visibility === "publica";
      const rejected = legacy.status === "Rejeitado";
      const { _id, ...fields } = legacy;
      const inserted = await addIfMissing(db, contributionRef, {
        ...fields,
        sourceReference,
        sourceCategory: "conhecimento_tradicional",
        status: approved ? "Validado" : rejected ? "Rejeitado" : "Pendente",
        visibility: approved ? "publica" : rejected ? "restrita" : "restrita_ate_aprovacao",
        publiclyVisible: approved,
        consent: legacy.consent || { status: "nao_verificado", scope: "" },
        attributionPublic: legacy.attributionPublic === true,
        reviewHistory: legacy.reviewHistory || [],
        createdAt: legacy.createdAt || new Date()
      });
      if (inserted) {
        if (approved || rejected) addedContributions += 1;
        else restrictedLegacyReports += 1;
      }
    }

    await rebuildSearchIndex(db, speciesId);
  }

  const totalSpecies = await db.collection("plants").count().get();
  const searchDocuments = await db.collection("searchIndex").count().get();

  console.log(JSON.stringify({
    firebaseProject: process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || "ADC project",
    speciesInDatabase: totalSpecies.data().count,
    speciesAdded: addedSpecies,
    publicationsAdded: addedPublications,
    contributionsAdded: addedContributions,
    legacyReportsKeptRestricted: restrictedLegacyReports,
    searchDocuments: searchDocuments.data().count
  }, null, 2));
}

seed().catch((error) => {
  console.log(JSON.stringify({
    seedError: error.code || error.name || "erro",
    message: String(error.message || "").split("\n")[0]
  }));
  process.exitCode = 1;
});

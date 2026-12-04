const path = require("path");
require("dotenv").config({ path: process.env.DOTENV_CONFIG_PATH || path.join(__dirname, ".env") });
const express = require("express");
const fs = require("fs");
const { getAuth } = require("firebase-admin/auth");
const {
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
  tokenize
} = require("./lib/firestore");

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const curatorEmails = new Set((process.env.CURATOR_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean));
const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || "not-configured";
const fallbackPath = path.join(__dirname, "data", "plants.json");

let db;
let firebaseConnected = false;
let plants = [];

function readFallback() {
  plants = JSON.parse(fs.readFileSync(fallbackPath, "utf8"));
}

async function requireCurator(req, res, next) {
  if (!firebaseConnected || !curatorEmails.size) {
    return res.status(503).json({ error: "Curadoria não configurada no servidor." });
  }
  const supplied = req.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!supplied) return res.status(401).json({ error: "Autenticação necessária." });
  try {
    const decoded = await getAuth().verifyIdToken(supplied);
    const email = String(decoded.email || "").trim().toLowerCase();
    if (!decoded.email_verified || !curatorEmails.has(email)) {
      return res.status(403).json({ error: "Acesso reservado à curadoria." });
    }
    req.curatorEmail = email;
    next();
  } catch {
    return res.status(401).json({ error: "Sessão inválida ou expirada. Entre novamente." });
  }
}

function publicFallbackPlant(plant) {
  const reports = (plant.traditionalContributions || [])
    .filter(isPublicContribution)
    .map((item) => item.attributionPublic ? item : { ...item, community: "Fonte reservada" });
  return {
    ...plant,
    _id: String(plant._id),
    traditionalContributions: reports,
    publicContributionCount: reports.length
  };
}

function publicPlantSnapshot(snapshot) {
  return { _id: snapshot.id, ...snapshot.data() };
}

async function findSearchResults(query, category) {
  const terms = tokenize(query);
  const searchField = category ? CATEGORY_FIELDS[category] : "allTerms";
  const marker = category ? `__category_${category}__` : null;
  const firstTerm = terms[0] || marker;
  if (!firstTerm) return [];

  const matches = await db.collection("searchIndex")
    .where(searchField, "array-contains", firstTerm)
    .limit(200)
    .get();

  return matches.docs.map((snapshot) => {
    const index = snapshot.data();
    const matchedCategories = CATEGORIES.filter((sourceCategory) => {
      if (category && category !== sourceCategory) return false;
      const indexedTerms = index[CATEGORY_FIELDS[sourceCategory]] || [];
      return terms.every((term) => indexedTerms.includes(term));
    });
    if (!matchedCategories.length) return null;
    const score = matchedCategories.reduce((total, sourceCategory) => total + (sourceCategory === "botanica" ? 5 : sourceCategory === "literatura" ? 3 : 2), 0);
    return { speciesId: index.speciesId || snapshot.id, matchedCategories, score };
  }).filter(Boolean).sort((left, right) => right.score - left.score).slice(0, 50);
}

async function listSpecies(query, category) {
  if (firebaseConnected) {
    if (!query && !category) {
      const snapshot = await db.collection("plants").limit(100).get();
      return snapshot.docs
        .filter((doc) => doc.data().archived !== true)
        .slice(0, 50)
        .map(publicPlantSnapshot);
    }
    const results = await findSearchResults(query, category);
    const species = await Promise.all(results.map(async (result) => {
      const snapshot = await db.collection("plants").doc(result.speciesId).get();
      if (!snapshot.exists || snapshot.data().archived === true) return null;
      return { ...publicPlantSnapshot(snapshot), searchMatches: result.matchedCategories };
    }));
    return species.filter(Boolean);
  }

  const needle = tokenize(query);
  return plants.map((plant) => {
    const publicPlant = publicFallbackPlant(plant);
    const fieldsByCategory = {
      botanica: [plant.scientificName, plant.family, plant.genus, ...(plant.commonNames || [])],
      literatura: [...(plant.uses || []).flatMap((item) => [item.title, item.description]), ...(plant.literature || []).flatMap((item) => [item.title, item.description, item.doi])],
      tradicional: publicPlant.traditionalContributions.flatMap((item) => [item.title, item.report, item.preparation, item.attributionPublic ? item.community : ""])
    };
    const matchedCategories = Object.entries(fieldsByCategory)
      .filter(([name, values]) => (!category || category === name) && values.some(Boolean) && (!needle.length || needle.every((term) => tokenize(values.join(" ")).includes(term))))
      .map(([name]) => name);
    return matchedCategories.length ? { ...publicPlant, searchMatches: matchedCategories } : null;
  }).filter(Boolean).slice(0, 50);
}

async function connect() {
  if (!hasFirebaseCredentialSource()) {
    readFallback();
    console.info("Credenciais Firebase não configuradas; modo demonstração ativo.");
    return;
  }
  try {
    db = initializeFirestore();
    await db.collection("_system").doc("health").get();
    firebaseConnected = true;
    console.log(`Cloud Firestore conectado: ${projectId}`);
  } catch (error) {
    firebaseConnected = false;
    readFallback();
    console.warn("Cloud Firestore indisponível; modo demonstração ativo.", error.code || error.name || "erro de conexão");
  }
}

app.get("/api/status", (_req, res) => {
  res.json({
    firebaseConnected,
    database: firebaseConnected ? projectId : "arquivo local",
    curatorConfigured: firebaseConnected && curatorEmails.size > 0,
    firebaseWebApiKey: process.env.FIREBASE_WEB_API_KEY || "",
    firebaseAppId: process.env.FIREBASE_WEB_APP_ID || "",
    firebaseAuthDomain: process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    curatorLoginProvider: process.env.CURATOR_LOGIN_PROVIDER || "google"
  });
});

app.get("/api/plants", async (req, res) => {
  const query = String(req.query.q || "").trim();
  const category = String(req.query.category || "").trim();
  if (category && !CATEGORIES.includes(category)) return res.status(400).json({ error: "Categoria de busca inválida." });
  try {
    res.json(await listSpecies(query, category));
  } catch (error) {
    console.error("Falha na consulta de espécies:", error.code || error.name);
    res.status(500).json({ error: "Falha ao consultar espécies." });
  }
});

app.get("/api/plants/:id", async (req, res) => {
  try {
    if (firebaseConnected) {
      const snapshot = await findPlantSnapshot(db, req.params.id);
      if (!snapshot || snapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      return res.json(await loadPublicPlant(db, snapshot));
    }
    const plant = plants.find((item) => item._id === req.params.id || item.slug === req.params.id);
    if (!plant) return res.status(404).json({ error: "Espécie não encontrada." });
    res.json(publicFallbackPlant(plant));
  } catch (error) {
    console.error("Falha ao buscar espécie:", error.code || error.name);
    res.status(500).json({ error: "Falha ao buscar espécie." });
  }
});

app.post("/api/plants", requireCurator, async (req, res) => {
  const scientificName = String(req.body.scientificName || "").trim();
  const family = String(req.body.family || "").trim();
  const commonNames = Array.isArray(req.body.commonNames)
    ? req.body.commonNames.map((name) => String(name).trim()).filter(Boolean)
    : String(req.body.commonNames || "").split(",").map((name) => name.trim()).filter(Boolean);
  if (!scientificName || !family || !commonNames.length) {
    return res.status(400).json({ error: "Nome científico, família e nomes populares são obrigatórios." });
  }
  const scientificNameNormalized = normalizeText(scientificName);
  const speciesId = canonicalNameId(scientificNameNormalized);
  const slug = scientificNameNormalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const plant = { scientificName, scientificNameNormalized, family, commonNames, slug, uses: [], publicContributionCount: 0, archived: false };

  try {
    if (firebaseConnected) {
      const plantRef = db.collection("plants").doc(speciesId);
      const nameRef = db.collection("canonicalNames").doc(speciesId);
      const searchRef = db.collection("searchIndex").doc(speciesId);
      const auditRef = db.collection("auditLogs").doc();
      await db.runTransaction(async (transaction) => {
        const [nameSnapshot, plantSnapshot] = await Promise.all([transaction.get(nameRef), transaction.get(plantRef)]);
        if (nameSnapshot.exists || plantSnapshot.exists) throw Object.assign(new Error("RN01: essa espécie já está cadastrada."), { statusCode: 409 });
        transaction.create(plantRef, { ...plant, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        transaction.create(nameRef, { normalizedName: scientificNameNormalized, speciesId });
        transaction.create(searchRef, makeSearchIndexData({ ...plant, id: speciesId }));
        transaction.create(auditRef, { action: "species.created", actor: "curator", speciesId, createdAt: FieldValue.serverTimestamp() });
      });
      return res.status(201).json({ _id: speciesId, ...plant });
    }

    if (plants.some((item) => normalizeText(item.scientificName) === scientificNameNormalized)) {
      return res.status(409).json({ error: "RN01: essa espécie já está cadastrada." });
    }
    const localPlant = { _id: speciesId, ...plant, traditionalContributions: [], literature: [] };
    plants.push(localPlant);
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.status(201).json(localPlant);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao cadastrar espécie:", error.code || error.name);
    res.status(500).json({ error: "Falha ao cadastrar espécie." });
  }
});

app.patch("/api/plants/:id", requireCurator, async (req, res) => {
  const updates = {};
  if (req.body.scientificName !== undefined) {
    updates.scientificName = String(req.body.scientificName).trim();
    updates.scientificNameNormalized = normalizeText(updates.scientificName);
    updates.slug = updates.scientificNameNormalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  if (req.body.family !== undefined) updates.family = String(req.body.family).trim();
  if (req.body.commonNames !== undefined) {
    updates.commonNames = Array.isArray(req.body.commonNames)
      ? req.body.commonNames.map((name) => String(name).trim()).filter(Boolean)
      : String(req.body.commonNames).split(",").map((name) => name.trim()).filter(Boolean);
  }
  if (!Object.keys(updates).length || Object.values(updates).some((value) => !value || (Array.isArray(value) && !value.length))) {
    return res.status(400).json({ error: "Informe pelo menos um campo válido para atualizar." });
  }
  try {
    if (firebaseConnected) {
      const snapshot = await findPlantSnapshot(db, req.params.id);
      if (!snapshot || snapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      const plantRef = snapshot.ref;
      const current = snapshot.data();
      const indexRef = db.collection("searchIndex").doc(snapshot.id);
      const nameChanged = Boolean(updates.scientificNameNormalized && updates.scientificNameNormalized !== current.scientificNameNormalized);
      const oldNameRef = db.collection("canonicalNames").doc(canonicalNameId(current.scientificNameNormalized || current.scientificName));
      const newNameRef = nameChanged ? db.collection("canonicalNames").doc(canonicalNameId(updates.scientificNameNormalized)) : oldNameRef;
      const auditRef = db.collection("auditLogs").doc();
      await db.runTransaction(async (transaction) => {
        const refs = [transaction.get(plantRef), transaction.get(indexRef), transaction.get(oldNameRef)];
        if (nameChanged) refs.push(transaction.get(newNameRef));
        const snapshots = await Promise.all(refs);
        const indexSnapshot = snapshots[1];
        const oldNameSnapshot = snapshots[2];
        const newNameSnapshot = nameChanged ? snapshots[3] : oldNameSnapshot;
        if (nameChanged && newNameSnapshot.exists && newNameSnapshot.data().speciesId !== snapshot.id) {
          throw Object.assign(new Error("RN01: essa espécie já está cadastrada."), { statusCode: 409 });
        }
        const merged = { ...current, ...updates };
        const priorIndex = indexSnapshot.exists ? indexSnapshot.data() : {};
        const taxonomyTerms = [...new Set(["__category_botanica__", ...makeTaxonomyTerms(merged)])].slice(0, 3001);
        const allTerms = [...new Set([...taxonomyTerms, ...(priorIndex.literatureTerms || []), ...(priorIndex.traditionalTerms || [])])];
        transaction.update(plantRef, { ...updates, updatedAt: FieldValue.serverTimestamp() });
        if (nameChanged) {
          if (oldNameSnapshot.exists && oldNameSnapshot.data().speciesId === snapshot.id) transaction.delete(oldNameRef);
          transaction.set(newNameRef, { normalizedName: updates.scientificNameNormalized, speciesId: snapshot.id });
        }
        transaction.set(indexRef, { taxonomyTerms, allTerms, speciesId: snapshot.id, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.create(auditRef, { action: "species.updated", actor: "curator", speciesId: snapshot.id, createdAt: FieldValue.serverTimestamp() });
      });
      return res.json({ _id: snapshot.id, ...current, ...updates });
    }

    const plant = plants.find((item) => item._id === req.params.id || item.slug === req.params.id);
    if (!plant) return res.status(404).json({ error: "Espécie não encontrada." });
    if (updates.scientificNameNormalized && plants.some((item) => item !== plant && normalizeText(item.scientificName) === updates.scientificNameNormalized)) {
      return res.status(409).json({ error: "RN01: essa espécie já está cadastrada." });
    }
    Object.assign(plant, updates);
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.json(publicFallbackPlant(plant));
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao atualizar espécie:", error.code || error.name);
    res.status(500).json({ error: "Falha ao atualizar espécie." });
  }
});

app.post("/api/plants/:id/publications", requireCurator, async (req, res) => {
  const title = String(req.body.title || "").trim();
  const description = String(req.body.description || "").trim();
  if (!title || !description) return res.status(400).json({ error: "Título e resumo da referência são obrigatórios." });
  const publication = {
    title,
    description,
    authors: Array.isArray(req.body.authors) ? req.body.authors.map(String) : [],
    doi: String(req.body.doi || "").trim(),
    sourceCategory: "literatura_cientifica",
    publishedAt: req.body.publishedAt ? new Date(req.body.publishedAt) : null
  };
  if (publication.publishedAt && Number.isNaN(publication.publishedAt.valueOf())) {
    return res.status(400).json({ error: "Data de publicação inválida." });
  }
  try {
    if (firebaseConnected) {
      const plantSnapshot = await findPlantSnapshot(db, req.params.id);
      if (!plantSnapshot || plantSnapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      const publicationRef = plantSnapshot.ref.collection("publications").doc();
      const indexRef = db.collection("searchIndex").doc(plantSnapshot.id);
      const auditRef = db.collection("auditLogs").doc();
      await db.runTransaction(async (transaction) => {
        const [currentPlant, currentIndex] = await Promise.all([transaction.get(plantSnapshot.ref), transaction.get(indexRef)]);
        if (!currentPlant.exists || currentPlant.data().archived === true) throw Object.assign(new Error("Espécie não encontrada."), { statusCode: 404 });
        const index = currentIndex.exists ? currentIndex.data() : makeSearchIndexData({ id: plantSnapshot.id, ...currentPlant.data() });
        const literatureTerms = [...new Set([...(index.literatureTerms || ["__category_literatura__"]), ...tokenize([title, description, publication.doi, ...publication.authors].join(" "))])].slice(0, 3001);
        const allTerms = [...new Set([...(index.taxonomyTerms || []), ...literatureTerms, ...(index.traditionalTerms || [])])];
        transaction.create(publicationRef, { ...publication, createdAt: FieldValue.serverTimestamp() });
        transaction.set(indexRef, { speciesId: plantSnapshot.id, literatureTerms, allTerms, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.create(auditRef, { action: "publication.created", actor: "curator", speciesId: plantSnapshot.id, publicationId: publicationRef.id, createdAt: FieldValue.serverTimestamp() });
      });
      return res.status(201).json({ ...publication, _id: publicationRef.id });
    }

    const plant = plants.find((item) => item._id === req.params.id || item.slug === req.params.id);
    if (!plant) return res.status(404).json({ error: "Espécie não encontrada." });
    plant.literature = plant.literature || [];
    const saved = { ...publication, _id: crypto.randomUUID() };
    plant.literature.push(saved);
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.status(201).json(saved);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao cadastrar referência:", error.code || error.name);
    res.status(500).json({ error: "Falha ao cadastrar referência." });
  }
});

app.post("/api/plants/:id/contributions", async (req, res) => {
  const title = String(req.body.title || "").trim();
  const report = String(req.body.report || "").trim();
  const community = String(req.body.community || "").trim();
  const preparation = String(req.body.preparation || "").trim();
  if (!title || !report || !community || req.body.consent !== true) {
    return res.status(400).json({ error: "Título, relato, origem e consentimento para registro são obrigatórios." });
  }
  const contribution = {
    title,
    report,
    community,
    preparation,
    sourceCategory: "conhecimento_tradicional",
    status: "Pendente",
    visibility: "restrita_ate_aprovacao",
    publiclyVisible: false,
    consent: { status: "registrado", scope: "catalogo_publico", recordedAt: new Date() },
    attributionPublic: req.body.attributionPublic === true,
    reviewHistory: []
  };
  try {
    if (firebaseConnected) {
      const plantSnapshot = await findPlantSnapshot(db, req.params.id);
      if (!plantSnapshot || plantSnapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      const contributionRef = plantSnapshot.ref.collection("contributions").doc();
      const auditRef = db.collection("auditLogs").doc();
      await db.runTransaction(async (transaction) => {
        const currentPlant = await transaction.get(plantSnapshot.ref);
        if (!currentPlant.exists || currentPlant.data().archived === true) throw Object.assign(new Error("Espécie não encontrada."), { statusCode: 404 });
        transaction.create(contributionRef, {
          ...contribution,
          speciesId: plantSnapshot.id,
          createdAt: FieldValue.serverTimestamp()
        });
        transaction.create(auditRef, { action: "contribution.submitted", actor: "community", speciesId: plantSnapshot.id, contributionId: contributionRef.id, createdAt: FieldValue.serverTimestamp() });
      });
      return res.status(201).json({ ...contribution, _id: contributionRef.id, speciesId: plantSnapshot.id });
    }

    const plant = plants.find((item) => item._id === req.params.id || item.slug === req.params.id);
    if (!plant) return res.status(404).json({ error: "Espécie não encontrada." });
    const saved = { ...contribution, _id: crypto.randomUUID(), createdAt: new Date() };
    plant.traditionalContributions = plant.traditionalContributions || [];
    plant.traditionalContributions.push(saved);
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.status(201).json(saved);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao enviar relato:", error.code || error.name);
    res.status(500).json({ error: "Falha ao enviar relato." });
  }
});

app.get("/api/curation/contributions", requireCurator, async (_req, res) => {
  try {
    if (firebaseConnected) {
      const pending = await db.collectionGroup("contributions").where("status", "==", "Pendente").limit(50).get();
      const entries = await Promise.all(pending.docs.map(async (doc) => {
        const contribution = doc.data();
        const plantRef = doc.ref.parent.parent;
        if (!plantRef || plantRef.parent.id !== "plants") return null;
        const plantSnapshot = await plantRef.get();
        if (!plantSnapshot.exists || plantSnapshot.data().archived === true) return null;
        return {
          plantId: plantSnapshot.id,
          scientificName: plantSnapshot.data().scientificName,
          contribution: { _id: doc.id, ...contribution }
        };
      }));
      return res.json(entries.filter(Boolean));
    }
    const pending = plants.flatMap((plant) => (plant.traditionalContributions || [])
      .filter((item) => item.status === "Pendente")
      .map((contribution) => ({ plantId: String(plant._id), scientificName: plant.scientificName, contribution })));
    res.json(pending.slice(0, 50));
  } catch (error) {
    console.error("Falha na fila de curadoria:", error.code || error.name);
    res.status(500).json({ error: "Falha ao consultar a fila de curadoria." });
  }
});

app.get("/api/curation/history", requireCurator, async (_req, res) => {
  try {
    if (firebaseConnected) {
      const snapshot = await db.collection("auditLogs")
        .where("action", "in", ["contribution.approved", "contribution.rejected"])
        .orderBy("createdAt", "desc")
        .limit(100)
        .get();
      const history = await Promise.all(snapshot.docs.map(async (doc) => {
        const audit = doc.data();
        const plantSnapshot = await db.collection("plants").doc(audit.speciesId).get();
        const plantRef = db.collection("plants").doc(audit.speciesId);
        const contributionSnapshot = audit.contributionId
          ? await plantRef.collection("contributions").doc(audit.contributionId).get()
          : null;
        const contribution = contributionSnapshot?.exists ? contributionSnapshot.data() : {};
        return {
          id: doc.id,
          speciesId: audit.speciesId,
          scientificName: plantSnapshot.exists ? plantSnapshot.data().scientificName : "Espécie arquivada",
          contributionId: audit.contributionId,
          title: contribution.title || "Relato indisponível",
          report: contribution.report || "",
          action: audit.action,
          status: audit.action === "contribution.approved" ? "Validado" : "Rejeitado",
          actor: audit.actorEmail || audit.actor || "Curador",
          reason: audit.reason || "",
          createdAt: audit.createdAt?.toDate?.() || null
        };
      }));
      return res.json(history);
    }

    const history = plants.flatMap((plant) => (plant.traditionalContributions || []).flatMap((contribution) =>
      (contribution.reviewHistory || []).map((review, index) => ({
        id: `${contribution._id}-${index}`,
        speciesId: plant._id,
        scientificName: plant.scientificName,
        contributionId: contribution._id,
        title: contribution.title,
        report: contribution.report,
        action: review.status === "Validado" ? "contribution.approved" : "contribution.rejected",
        status: review.status,
        actor: review.actorEmail || review.actor || "Curador",
        reason: review.reason || "",
        createdAt: review.createdAt || contribution.reviewedAt || null
      }))
    )).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 100);
    res.json(history);
  } catch (error) {
    console.error("Falha ao consultar histórico de curadoria:", error.code || error.name);
    res.status(500).json({ error: "Falha ao consultar o histórico." });
  }
});

app.get("/api/curation/archived-plants", requireCurator, async (_req, res) => {
  try {
    if (!firebaseConnected) return res.json([]);
    const snapshot = await db.collection("plants").where("archived", "==", true).limit(100).get();
    const archivedPlants = snapshot.docs.map((doc) => ({ _id: doc.id, ...doc.data() }));
    archivedPlants.sort((left, right) => String(left.scientificName || "").localeCompare(String(right.scientificName || ""), "pt-BR"));
    res.json(archivedPlants);
  } catch (error) {
    console.error("Falha ao consultar plantas arquivadas:", error.code || error.name);
    res.status(500).json({ error: "Falha ao consultar plantas arquivadas." });
  }
});

app.patch("/api/plants/:id/restore", requireCurator, async (req, res) => {
  try {
    if (!firebaseConnected) return res.status(503).json({ error: "A restauração exige conexão com o Firestore." });
    const snapshot = await findPlantSnapshot(db, req.params.id);
    if (!snapshot) return res.status(404).json({ error: "Espécie não encontrada." });
    if (snapshot.data().archived !== true) return res.status(409).json({ error: "Esta espécie não está arquivada." });

    const plantRef = snapshot.ref;
    const plant = { id: snapshot.id, ...snapshot.data() };
    const [publicationSnapshot, contributionSnapshot] = await Promise.all([
      plantRef.collection("publications").get(),
      plantRef.collection("contributions").where("publiclyVisible", "==", true).get()
    ]);
    const publications = publicationSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const contributions = contributionSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const searchIndex = makeSearchIndexData(plant, publications, contributions);
    const canonicalRef = db.collection("canonicalNames").doc(canonicalNameId(plant.scientificNameNormalized || plant.scientificName));
    const searchRef = db.collection("searchIndex").doc(snapshot.id);
    const auditRef = db.collection("auditLogs").doc();

    await db.runTransaction(async (transaction) => {
      const [currentPlant, canonicalName] = await Promise.all([transaction.get(plantRef), transaction.get(canonicalRef)]);
      if (!currentPlant.exists) throw Object.assign(new Error("Espécie não encontrada."), { statusCode: 404 });
      if (currentPlant.data().archived !== true) throw Object.assign(new Error("Esta espécie não está arquivada."), { statusCode: 409 });
      if (canonicalName.exists && canonicalName.data().speciesId !== snapshot.id) {
        throw Object.assign(new Error("O nome científico já está associado a outro registro."), { statusCode: 409 });
      }
      transaction.update(plantRef, { archived: false, archivedAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
      transaction.set(canonicalRef, { normalizedName: plant.scientificNameNormalized || normalizeText(plant.scientificName), speciesId: snapshot.id });
      transaction.set(searchRef, searchIndex);
      transaction.create(auditRef, { action: "species.restored", actor: "curator", actorEmail: req.curatorEmail || "", speciesId: snapshot.id, createdAt: FieldValue.serverTimestamp() });
    });
    res.json({ _id: snapshot.id, restored: true });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao restaurar espécie:", error.code || error.name);
    res.status(500).json({ error: "Falha ao restaurar espécie." });
  }
});

app.patch("/api/plants/:id/contributions/:contributionId", requireCurator, async (req, res) => {
  const { status, reason = "" } = req.body;
  if (!["Validado", "Rejeitado"].includes(status)) return res.status(400).json({ error: "Decisão de curadoria inválida." });
  if (status === "Rejeitado" && !String(reason).trim()) return res.status(400).json({ error: "Informe o motivo da rejeição." });
  const review = { actor: "curator", actorEmail: req.curatorEmail || "", status, reason: String(reason).trim() };
  try {
    if (firebaseConnected) {
      const plantSnapshot = await findPlantSnapshot(db, req.params.id);
      if (!plantSnapshot || plantSnapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      const contributionRef = plantSnapshot.ref.collection("contributions").doc(req.params.contributionId);
      const indexRef = db.collection("searchIndex").doc(plantSnapshot.id);
      const auditRef = db.collection("auditLogs").doc();
      let visibility = "restrita";
      await db.runTransaction(async (transaction) => {
        const [plantDoc, contributionDoc, indexDoc] = await Promise.all([
          transaction.get(plantSnapshot.ref),
          transaction.get(contributionRef),
          transaction.get(indexRef)
        ]);
        if (!plantDoc.exists || plantDoc.data().archived === true || !contributionDoc.exists) {
          throw Object.assign(new Error("Relato não encontrado."), { statusCode: 404 });
        }
        const current = contributionDoc.data();
        if (current.status !== "Pendente") throw Object.assign(new Error("Este relato já foi revisado."), { statusCode: 409 });
        if (status === "Validado" && current.consent?.status !== "registrado") {
          throw Object.assign(new Error("Este relato não pode ser publicado sem consentimento registrado."), { statusCode: 422 });
        }
        visibility = status === "Validado" ? "publica" : "restrita";
        const index = indexDoc.exists ? indexDoc.data() : makeSearchIndexData({ id: plantSnapshot.id, ...plantDoc.data() });
        const contributionTerms = status === "Validado"
          ? tokenize([current.title, current.report, current.preparation, current.attributionPublic ? current.community : ""].filter(Boolean).join(" "))
          : [];
        const traditionalTerms = status === "Validado"
          ? [...new Set([...(index.traditionalTerms || ["__category_tradicional__"]), ...contributionTerms])].slice(0, 3001)
          : index.traditionalTerms || ["__category_tradicional__"];
        const allTerms = [...new Set([...(index.taxonomyTerms || []), ...(index.literatureTerms || []), ...traditionalTerms])];
        transaction.update(contributionRef, {
          status,
          visibility,
          publiclyVisible: status === "Validado",
          reviewedAt: FieldValue.serverTimestamp(),
          reviewHistory: [...(current.reviewHistory || []), { ...review, createdAt: new Date() }]
        });
        if (status === "Validado") transaction.update(plantSnapshot.ref, { publicContributionCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
        transaction.set(indexRef, { speciesId: plantSnapshot.id, traditionalTerms, allTerms, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.create(auditRef, { action: `contribution.${status === "Validado" ? "approved" : "rejected"}`, actor: "curator", actorEmail: req.curatorEmail || "", speciesId: plantSnapshot.id, contributionId: contributionRef.id, reason: review.reason, createdAt: FieldValue.serverTimestamp() });
      });
      return res.json({ status, visibility });
    }

    const plant = plants.find((item) => item._id === req.params.id || item.slug === req.params.id);
    const contribution = plant?.traditionalContributions?.find((item) => item._id === req.params.contributionId);
    if (!contribution) return res.status(404).json({ error: "Relato não encontrado." });
    if (contribution.status !== "Pendente") return res.status(409).json({ error: "Este relato já foi revisado." });
    if (status === "Validado" && contribution.consent?.status !== "registrado") return res.status(422).json({ error: "Este relato não pode ser publicado sem consentimento registrado." });
    contribution.status = status;
    contribution.visibility = status === "Validado" ? "publica" : "restrita";
    contribution.publiclyVisible = status === "Validado";
    contribution.reviewedAt = new Date();
    contribution.reviewHistory = [...(contribution.reviewHistory || []), { ...review, createdAt: new Date() }];
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.json({ status, visibility: contribution.visibility });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao revisar relato:", error.code || error.name);
    res.status(500).json({ error: "Falha ao atualizar relato." });
  }
});

app.delete("/api/plants/:id", requireCurator, async (req, res) => {
  try {
    if (firebaseConnected) {
      const snapshot = await findPlantSnapshot(db, req.params.id);
      if (!snapshot || snapshot.data().archived === true) return res.status(404).json({ error: "Espécie não encontrada." });
      const searchRef = db.collection("searchIndex").doc(snapshot.id);
      const auditRef = db.collection("auditLogs").doc();
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(snapshot.ref);
        if (!current.exists || current.data().archived === true) throw Object.assign(new Error("Espécie não encontrada."), { statusCode: 404 });
        transaction.update(snapshot.ref, { archived: true, archivedAt: FieldValue.serverTimestamp() });
        transaction.delete(searchRef);
        transaction.create(auditRef, { action: "species.archived", actor: "curator", speciesId: snapshot.id, createdAt: FieldValue.serverTimestamp() });
      });
      return res.status(204).end();
    }
    const index = plants.findIndex((item) => item._id === req.params.id || item.slug === req.params.id);
    if (index < 0) return res.status(404).json({ error: "Espécie não encontrada." });
    plants.splice(index, 1);
    fs.writeFileSync(fallbackPath, JSON.stringify(plants, null, 2));
    res.status(204).end();
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error("Falha ao arquivar espécie:", error.code || error.name);
    res.status(500).json({ error: "Falha ao remover espécie." });
  }
});

connect().then(() => {
  app.listen(process.env.PORT || 3000, () => {
    console.log(`Pé de Ita em http://localhost:${process.env.PORT || 3000}`);
  });
});

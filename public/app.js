import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

const grid = document.querySelector("#plantGrid");
const searchInput = document.querySelector("#searchInput");
const catalogSearchInput = document.querySelector("#catalogSearchInput");
const mobileSearchInput = document.querySelector("#mobileSearchInput");
const searchCategory = document.querySelector("#searchCategory");
const resultCount = document.querySelector("#resultCount");
const dbStatus = document.querySelector("#dbStatus");
const pendingList = document.querySelector("#pendingList");
const historyList = document.querySelector("#reviewHistory");
const archivedList = document.querySelector("#archivedPlants");
let activeCurationView = "pending";
let curatorUser = null;
let curatorIdToken = "";
let auth = null;
let firebaseWebConfig = null;

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (curatorIdToken) headers.set("Authorization", `Bearer ${curatorIdToken}`);
  const response = await fetch(path, { ...options, headers });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Erro na operação.");
  return data;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

async function loadStatus() {
  try {
    const status = await api("/api/status");
    if (status.firebaseWebApiKey && !auth) {
      firebaseWebConfig = { apiKey: status.firebaseWebApiKey, authDomain: status.firebaseAuthDomain || `${status.database}.firebaseapp.com`, projectId: status.database };
      if (status.firebaseAppId) firebaseWebConfig.appId = status.firebaseAppId;
      auth = getAuth(initializeApp(firebaseWebConfig));
      onAuthStateChanged(auth, async (user) => {
        curatorUser = user;
        curatorIdToken = user ? await user.getIdToken() : "";
        document.querySelector("#curatorLogin").hidden = Boolean(user);
        document.querySelector("#newPlantButton").hidden = !user;
        document.querySelector("#curatorSession").hidden = !user;
        document.querySelector("#curatorIdentity").textContent = user?.email || "";
        if (user) {
          await loadPendingContributions();
          if (activeCurationView === "history") await loadReviewHistory();
          if (activeCurationView === "archived") await loadArchivedPlants();
        } else {
          pendingList.replaceChildren();
          historyList.replaceChildren();
          archivedList.replaceChildren();
        }
      });
    }
    dbStatus.classList.toggle("connected", status.firebaseConnected);
    dbStatus.innerHTML = `<span></span> ${status.firebaseConnected ? "Cloud Firestore conectado" : "Modo demonstração"}${status.curatorConfigured ? " · curadoria disponível" : " · curadoria não configurada"}`;
  } catch {
    dbStatus.innerHTML = "<span></span> API indisponível";
  }
}

async function loadPlants(query = "", category = "") {
  grid.innerHTML = '<p style="grid-column:1/-1;color:#6b756f">Carregando catálogo...</p>';
  try {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    const plants = await api(`/api/plants${params.size ? `?${params}` : ""}`);
    resultCount.textContent = `${plants.length} espécie${plants.length === 1 ? "" : "s"} encontrada${plants.length === 1 ? "" : "s"}`;
    document.querySelector("#heroSpeciesCount").textContent = plants.length;
    grid.innerHTML = plants.length ? plants.map((plant, index) => {
      const id = plant._id || plant.slug;
      const commonNames = (plant.commonNames || []).join(", ");
      const contributionCount = plant.publicContributionCount ?? plant.traditionalContributions?.length ?? 0;
      const family = plant.family || "Família não informada";
      const cardShape = ["feature", "compact", "tall", "wide"][index % 4];
      return `
        <article class="plant-card plant-card--${cardShape}" data-id="${escapeHtml(id)}" tabindex="0" aria-label="Ver ficha de ${escapeHtml(plant.scientificName)}">
          <div class="plant-card-art" aria-hidden="true"><span class="botanical-sprig"><i></i><i></i><i></i><i></i><b></b></span><span class="art-caption">HERBÁRIO · ${String(index + 1).padStart(2, "0")}</span></div>
          <div class="plant-body">
            <div class="plant-index"><span>${String(index + 1).padStart(2, "0")}</span><span>FICHA BOTÂNICA</span></div>
            <span class="plant-family">${escapeHtml(family)}</span>
            <h3>${escapeHtml(plant.scientificName)}</h3>
            <p class="plant-name-label">Nomes populares</p>
            <div class="common-names">${escapeHtml(commonNames || "Sem nomes populares cadastrados")}</div>
            <div class="card-footer">
              <span class="plant-record-count"><span aria-hidden="true">◉</span> ${contributionCount} relato${contributionCount === 1 ? "" : "s"} comunitário${contributionCount === 1 ? "" : "s"}</span>
              <strong>Explorar ficha <span aria-hidden="true">↗</span></strong>
            </div>
          </div>
        </article>`;
    }).join("") : '<p style="grid-column:1/-1">Nenhuma espécie encontrada.</p>';
  } catch (error) {
    grid.innerHTML = `<p style="grid-column:1/-1;color:#a23d35">${escapeHtml(error.message)}</p>`;
  }
}

async function openPlant(id) {
  try {
    const plant = await api(`/api/plants/${encodeURIComponent(id)}`);
    const literary = [
      ...(plant.uses || []).map((item) => ({ ...item, kind: "Literatura científica" })),
      ...(plant.literature || [])
    ];
    document.querySelector("#plantDetail").innerHTML = `
      <p class="detail-family">${escapeHtml(plant.family)}</p>
      <p class="detail-title">${escapeHtml(plant.scientificName)}</p>
      <p class="common-names">${escapeHtml((plant.commonNames || []).join(" · "))}</p>
      <div class="detail-actions">
        <button class="primary-button" id="contributeButton" type="button">Adicionar relato</button>
        ${curatorUser ? `<button class="outline-button" id="editPlantButton" type="button">Editar planta</button><button class="text-button" id="archivePlantButton" type="button">Arquivar</button>` : ""}
      </div>
      <div class="detail-section">
        <h3>Literatura científica</h3>
        ${literary.length ? literary.map((item) => `
          <div class="source-card">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.description || "")}</p>
          </div>`).join("") : '<p>Nenhuma referência cadastrada.</p>'}
      </div>
      <div class="detail-section">
        <h3>Conhecimento tradicional</h3>
        <div class="disclaimer" style="margin-bottom:10px">Informação para fins de registro cultural e informativo; não constitui orientação médica. Procure profissional de saúde qualificado.</div>
        ${(plant.traditionalContributions || []).length ? plant.traditionalContributions.map((item) => `
          <div class="source-card traditional">
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.report)}</p>
            ${item.preparation ? `<p><b>Preparo:</b> ${escapeHtml(item.preparation)}</p>` : ""}
            <p><b>Origem:</b> ${escapeHtml(item.community || "Fonte reservada")}</p>
            <span class="status-badge ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
          </div>`).join("") : '<p>Nenhum relato tradicional cadastrado.</p>'}
      </div>`;
    document.querySelector("#contributeButton").addEventListener("click", () => {
      document.querySelector("#contributionForm input[name=plantId]").value = id;
      document.querySelector("#contributionDialog").showModal();
    });
    document.querySelector("#editPlantButton")?.addEventListener("click", () => {
      const form = document.querySelector("#newPlantForm");
      form.reset();
      form.dataset.plantId = id;
      for (const field of ["scientificName", "family"]) form.elements[field].value = plant[field] || "";
      form.elements.commonNames.value = (plant.commonNames || []).join(", ");
      document.querySelector("#plantDialog").close();
      document.querySelector("#newPlantDialog").showModal();
    });
    document.querySelector("#archivePlantButton")?.addEventListener("click", async () => {
      if (!confirm(`Arquivar ${plant.scientificName}?`)) return;
      try {
        await api(`/api/plants/${encodeURIComponent(id)}`, { method: "DELETE" });
        document.querySelector("#plantDialog").close();
        await loadPlants(catalogSearchInput.value.trim(), searchCategory.value);
      } catch (error) { alert(error.message); }
    });
    document.querySelector("#plantDialog").showModal();
  } catch (error) {
    alert(error.message);
  }
}

grid.addEventListener("click", (event) => {
  const card = event.target.closest(".plant-card");
  if (card) openPlant(card.dataset.id);
});
grid.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const card = event.target.closest(".plant-card");
    if (card) openPlant(card.dataset.id);
  }
});

function runSearch(input = catalogSearchInput.value) {
  searchInput.value = input;
  catalogSearchInput.value = input;
  if (mobileSearchInput) mobileSearchInput.value = input;
  loadPlants(input.trim(), searchCategory.value);
  document.querySelector("#especies").scrollIntoView({ behavior: "smooth" });
}

document.querySelector("#globalSearchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  runSearch(searchInput.value);
});
document.querySelector("#catalogSearchButton").addEventListener("click", () => runSearch());
catalogSearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") runSearch();
});
searchCategory.addEventListener("change", () => loadPlants(catalogSearchInput.value.trim(), searchCategory.value));
searchInput.addEventListener("input", () => { catalogSearchInput.value = searchInput.value; });
catalogSearchInput.addEventListener("input", () => { searchInput.value = catalogSearchInput.value; });
document.querySelector("#mobileSearchForm").addEventListener("submit", (event) => {
  event.preventDefault();
  runSearch(mobileSearchInput.value);
  document.querySelector("#mobilePanel").classList.remove("open");
});
document.querySelector("#mobileMenuButton").addEventListener("click", (event) => {
  const panel = document.querySelector("#mobilePanel");
  const open = panel.classList.toggle("open");
  event.currentTarget.setAttribute("aria-expanded", String(open));
});
document.querySelector("#mobileCurationButton").addEventListener("click", () => {
  document.querySelector("#curationDialog").showModal();
  document.querySelector("#mobilePanel").classList.remove("open");
});

document.querySelector("#newPlantButton").addEventListener("click", () => {
  if (!curatorUser) return document.querySelector("#curationDialog").showModal();
  document.querySelector("#newPlantForm").reset();
  document.querySelector("#newPlantForm").dataset.mode = "create";
  document.querySelector("#curationDialog").close();
  document.querySelector("#newPlantDialog").showModal();
});
document.querySelector("#curatorLoginButton").addEventListener("click", async () => {
  const message = document.querySelector("#curationMessage");
  try {
    if (!auth) throw new Error("Configure FIREBASE_WEB_API_KEY e Firebase Authentication no projeto.");
    await signInWithPopup(auth, new GoogleAuthProvider());
    message.textContent = "";
  } catch (error) { message.textContent = error.message; }
});
document.querySelector("#curatorLogoutButton").addEventListener("click", () => signOut(auth));
document.querySelector("#openCurationButton").addEventListener("click", () => document.querySelector("#curationDialog").showModal());
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => document.querySelector(`#${button.dataset.close}`).close());
});

document.querySelector("#newPlantForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  try {
    const editingId = form.dataset.plantId;
    await api(editingId ? `/api/plants/${encodeURIComponent(editingId)}` : "/api/plants", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    document.querySelector("#newPlantDialog").close();
    form.reset();
    delete form.dataset.plantId;
    loadPlants();
  } catch (error) {
    document.querySelector("#plantFormError").textContent = error.message;
  }
});

document.querySelector("#contributionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  data.consent = data.consent === "true";
  data.attributionPublic = data.attributionPublic === "true";
  const plantId = data.plantId;
  delete data.plantId;
  try {
    await api(`/api/plants/${encodeURIComponent(plantId)}/contributions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
    });
    document.querySelector("#contributionDialog").close();
    form.reset();
    openPlant(plantId);
  } catch (error) {
    document.querySelector("#contributionFormError").textContent = error.message;
  }
});

async function loadPendingContributions() {
  const pending = await api("/api/curation/contributions");
  pendingList.innerHTML = pending.length ? pending.map(({ plantId, scientificName, contribution }) => `
    <article class="review-item" data-plant-id="${escapeHtml(plantId)}" data-contribution-id="${escapeHtml(contribution._id)}">
      <p class="eyebrow">${escapeHtml(scientificName)}</p>
      <h3>${escapeHtml(contribution.title)}</h3>
      <p>${escapeHtml(contribution.report)}</p>
      ${contribution.preparation ? `<p><b>Preparo:</b> ${escapeHtml(contribution.preparation)}</p>` : ""}
      <p><b>Origem para análise:</b> ${escapeHtml(contribution.community)}</p>
      <p><b>Consentimento:</b> ${escapeHtml(contribution.consent?.status || "não registrado")}</p>
      ${contribution.consent?.status === "registrado" ? "" : '<p class="form-error">A aprovação está indisponível porque o consentimento ainda não foi registrado. Confirme o consentimento com a pessoa responsável antes de publicar.</p>'}
      <label>Justificativa da decisão
        <textarea data-review-reason rows="2" placeholder="Obrigatória para rejeitar"></textarea>
      </label>
      <div class="review-actions">
        <button class="primary-button" data-review="Validado" type="button" ${contribution.consent?.status === "registrado" ? "" : "disabled"}>Aprovar e publicar</button>
        <button class="text-button" data-review="Rejeitado" type="button">Rejeitar</button>
      </div>
    </article>`).join("") : "<p>Nenhum relato pendente. A fila está em dia.</p>";
}

async function loadReviewHistory() {
  historyList.innerHTML = "<p>Carregando histórico…</p>";
  try {
    const entries = await api("/api/curation/history");
    historyList.innerHTML = entries.length ? entries.map((entry) => `
      <article class="review-history-item">
        <div class="history-heading"><span class="history-status ${entry.status === "Validado" ? "approved" : "rejected"}">${entry.status === "Validado" ? "Aprovado" : "Rejeitado"}</span><time>${entry.createdAt ? new Date(entry.createdAt._seconds ? entry.createdAt._seconds * 1000 : entry.createdAt).toLocaleString("pt-BR") : "Data indisponível"}</time></div>
        <p class="eyebrow">${escapeHtml(entry.scientificName)}</p>
        <h3>${escapeHtml(entry.title)}</h3>
        <p>${escapeHtml(entry.report)}</p>
        ${entry.reason ? `<p class="history-reason"><strong>Justificativa:</strong> ${escapeHtml(entry.reason)}</p>` : ""}
        <p class="history-actor">Decisão por ${escapeHtml(entry.actor || "Curador")}</p>
      </article>`).join("") : "<p>Nenhuma decisão registrada até o momento.</p>";
  } catch (error) {
    historyList.innerHTML = `<p class="form-error">${escapeHtml(error.message)}</p>`;
  }
}

async function loadArchivedPlants() {
  archivedList.innerHTML = "<p>Carregando plantas arquivadas…</p>";
  try {
    const plants = await api("/api/curation/archived-plants");
    archivedList.innerHTML = plants.length ? plants.map((plant) => `
      <article class="archived-plant-item" data-id="${escapeHtml(plant._id)}">
        <div><p class="eyebrow">${escapeHtml(plant.family || "Família não informada")}</p><h3>${escapeHtml(plant.scientificName)}</h3><p>${escapeHtml((plant.commonNames || []).join(", "))}</p></div>
        <button class="outline-button" type="button" data-restore>Restaurar ao catálogo</button>
      </article>`).join("") : "<p>Nenhuma planta arquivada.</p>";
  } catch (error) {
    archivedList.innerHTML = `<p class="form-error">${escapeHtml(error.message)}</p>`;
  }
}

document.querySelector("#pendingTab").addEventListener("click", () => setCurationView("pending"));
document.querySelector("#historyTab").addEventListener("click", () => setCurationView("history"));
document.querySelector("#archivedTab").addEventListener("click", () => setCurationView("archived"));
function setCurationView(view) {
  activeCurationView = view;
  pendingList.hidden = view !== "pending";
  historyList.hidden = view !== "history";
  archivedList.hidden = view !== "archived";
  for (const [id, tabView] of [["pendingTab", "pending"], ["historyTab", "history"], ["archivedTab", "archived"]]) {
    const tab = document.querySelector(`#${id}`);
    tab.classList.toggle("active", view === tabView);
    tab.setAttribute("aria-selected", String(view === tabView));
  }
  if (!curatorUser) return;
  if (view === "history") loadReviewHistory();
  else if (view === "archived") loadArchivedPlants();
  else loadPendingContributions();
}

archivedList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-restore]");
  if (!button) return;
  const item = button.closest(".archived-plant-item");
  const name = item.querySelector("h3").textContent;
  if (!confirm(`Restaurar ${name} ao catálogo?`)) return;
  button.disabled = true;
  try {
    await api(`/api/plants/${encodeURIComponent(item.dataset.id)}/restore`, { method: "PATCH" });
    document.querySelector("#curationMessage").textContent = `${name} foi restaurada ao catálogo.`;
    await loadArchivedPlants();
    await loadPlants(catalogSearchInput.value.trim(), searchCategory.value);
  } catch (error) {
    document.querySelector("#curationMessage").textContent = error.message;
    button.disabled = false;
  }
});

pendingList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-review]");
  if (!button) return;
  const item = button.closest(".review-item");
  const status = button.dataset.review;
  const reason = item.querySelector("[data-review-reason]").value.trim();
  if (status === "Rejeitado" && !reason) {
    document.querySelector("#curationMessage").textContent = "Escreva uma justificativa antes de rejeitar.";
    return;
  }
  try {
    await api(`/api/plants/${encodeURIComponent(item.dataset.plantId)}/contributions/${encodeURIComponent(item.dataset.contributionId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason })
    });
    document.querySelector("#curationMessage").textContent = "Decisão registrada.";
    await loadPendingContributions();
    await loadReviewHistory();
    await loadPlants(catalogSearchInput.value.trim(), searchCategory.value);
  } catch (error) {
    document.querySelector("#curationMessage").textContent = error.message;
  }
});

loadStatus();
loadPlants();

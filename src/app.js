import {
  atmosphereReady, authorizationStatus, firstIncompleteStep, isStepValid, maxCaption, maxPhotos,
  newDraft, noticeRevision, steps, toggleRisk, validationMessages,
} from "./domain.js";
import { loadSession, openStorage, saveSession } from "./storage.js";
import { bindSignature, compressPhoto } from "./signature.js";
import { makePermitPdf } from "./pdf.js";
import {
  atmosphereFields, button, emergencyView, equipmentRows, escape, field, icon, stepView,
} from "./view.js";
import { setupOffline } from "./offline.js";

const get = id => document.getElementById(id);
const modal = get("modal");
const modalContent = get("modal-content");
const standaloneQuery = matchMedia("(display-mode: standalone)");
const standalone = () => standaloneQuery.matches || navigator.standalone === true;
let draft = newDraft();
let step = 0;
let acknowledgement = 0;
let revision = 0;
let database;
let started = false;
let modalKind = "";
let modalDraft = {};
let saveQueue = Promise.resolve();
let pendingSaves = 0;
let saveProblem = "";
let conflict = false;
let locationGeneration = 0;
let gpsStatus = "Position sur demande. Saisissez l’adresse du site manuellement.";
let pdfResult;
let pdfBusy = false;
let requestedPdf = 0;
let photoBusy = false;
let photoUrls = [];
let boundPads = new Map();
let offlineReady = false;
let updateWaiting = false;
let storageAvailable = false;
let worker;

for (const element of document.querySelectorAll("[data-icon]")) {
  element.innerHTML = icon(element.dataset.icon);
}

function showModal(kind, title, body, actions = closeButton()) {
  modalKind = kind;
  modalContent.innerHTML = `<div class="modal-content"><h2 class="modal-title" id="modal-title" tabindex="-1">${title}</h2>
    ${body}${actions ? `<div class="modal-actions">${actions}</div>` : ""}</div>`;
  if (!modal.open) modal.showModal();
  get("modal-title").focus();
}

function closeButton(label = "Fermer") {
  return button(label, "close");
}

function closeModal() {
  if (modal.open) modal.close();
}

modal.addEventListener("close", () => {
  if (modal.open) return;
  modalKind = "";
  pdfBusy = false;
  requestedPdf += 1;
  releasePhotoUrls();
  releasePdf();
});

modal.addEventListener("cancel", event => {
  if (["notice-required", "update-active"].includes(modalKind)) event.preventDefault();
});

function releasePhotoUrls() {
  for (const url of photoUrls) URL.revokeObjectURL(url);
  photoUrls = [];
}

function releasePdf() {
  if (pdfResult) {
    // Safari can consume the blob URL after the modal closes.
    const { url } = pdfResult;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    pdfResult = undefined;
  }
}

function renderSaveStatus() {
  const state = get("save-state");
  state.toggleAttribute("data-error", Boolean(saveProblem));
  state.textContent = saveProblem ? "Brouillon non enregistré" : pendingSaves ? "Enregistrement…" : "Brouillon local";
  get("storage-warning").hidden = !saveProblem;
  get("storage-warning").textContent = saveProblem;
}

function renderOffline() {
  const element = get("offline-state");
  const ready = offlineReady && storageAvailable;
  element.dataset.ready = String(ready);
  element.textContent = ready
    ? "Prêt pour le mode hors connexion"
    : "Ouvrez l’app avec Internet pour préparer le mode hors connexion.";
  get("update-banner").hidden = !updateWaiting;
}

function queueSave() {
  if (!database || conflict) return Promise.resolve(false);
  const snapshot = { draft, step, acknowledgement };
  pendingSaves += 1;
  renderSaveStatus();
  const result = saveQueue.then(async () => {
    try {
      if (conflict) return false;
      revision = await saveSession(database, snapshot, revision);
      saveProblem = "";
      return true;
    } catch (error) {
      conflict = error.name === "DraftConflict";
      saveProblem = conflict
        ? "Un autre onglet a modifié ce permis. Les changements de cet onglet ne sont plus enregistrés. Terminez votre export ici ou rechargez pour retrouver le brouillon enregistré."
        : "Le brouillon n’a pas pu être enregistré. Réessayez ou exportez le permis avant de fermer l’app.";
      return false;
    } finally {
      pendingSaves -= 1;
      renderSaveStatus();
    }
  });
  saveQueue = result.catch(() => false);
  return result;
}

function updateDraft(change) {
  draft = { ...draft, ...change };
  return queueSave();
}

function clearValidation() {
  get("validation").hidden = true;
}

function showValidation(current) {
  const validation = get("validation");
  validation.textContent = validationMessages[current];
  validation.hidden = false;
  validation.focus();
}

function renderStep({ top = false } = {}) {
  for (const pad of boundPads.values()) pad.disconnect();
  boundPads.clear();
  const root = get("step-body");
  root.innerHTML = stepView(draft, step, gpsStatus);
  get("step-count").textContent = "Étape " + (step + 1) + " sur " + steps.length;
  get("progress").value = step + 1;
  get("next-button").textContent = step === steps.length - 1 ? "Finaliser le permis" : "Suivant";
  document.querySelector('[data-action="previous"]').disabled = step === 0;
  const numberOfPhotos = draft.photos.filter(photo => photo.step === step).length;
  get("photos-button").setAttribute("aria-label", numberOfPhotos ? "Photos, " + numberOfPhotos + " à cette étape" : "Photos");
  for (const canvas of root.querySelectorAll("[data-signature]")) {
    const key = canvas.dataset.signature;
    const hint = root.querySelector('[data-signed="' + key + '"]');
    const pad = bindSignature(canvas, draft[key], strokes => {
      updateDraft({ [key]: strokes });
      hint.textContent = strokes.length ? "Signature enregistrée" : "Signez dans le cadre";
      clearValidation();
    });
    boundPads.set(key, pad);
  }
  clearValidation();
  if (top) {
    window.scrollTo(0, 0);
    get("main").focus({ preventScroll: true });
  }
}

function changeStep(next) {
  step = next;
  queueSave();
  renderStep({ top: true });
}

function startPermit() {
  if (started) return;
  started = true;
  get("landing").hidden = true;
  get("workflow").hidden = false;
  get("step-nav").hidden = false;
  get("photos-button").hidden = false;
  renderStep({ top: true });
  renderSaveStatus();
  renderOffline();
  if (acknowledgement !== noticeRevision) showNotice(true);
}

function showNotice(required) {
  showModal(required ? "notice-required" : "notice", "Avant d’utiliser le permis", `<div class="stack">
    <p>FTIRA met gratuitement cette application à votre disposition pour vous aider à préparer un permis de pénétrer en espace confiné. Le document généré doit être adapté à la procédure de votre employeur et aux conditions réelles de l’intervention.</p>
    <p class="notice warning"><strong>Avant toute entrée en espace confiné, votre employeur doit vous avoir délivré le permis de pénétrer conformément à sa procédure.</strong></p>
    <p>Les recommandations R 447 (&sect; 6.1) et R 472 (&sect; 5) de la Cnam rappellent que l’employeur doit prévoir un permis de pénétrer pour toute intervention humaine en espace confiné.</p>
    <a href="https://www.inrs.fr/dms/inrs/PDF/r447/r447.pdf" target="_blank" rel="noopener noreferrer">Consulter la R 447 (&sect; 6.1)</a>
    <a href="https://www.ameli.fr/sites/default/files/Documents/31336/document/r472.pdf#page=5" target="_blank" rel="noopener noreferrer">Consulter la R 472 (&sect; 5)</a>
  </div>`, required ? button("J’ai compris", "acknowledge", "primary") : closeButton());
}

function showMenu() {
  showModal("menu", "Menu", `<div class="menu-list">
    ${started ? button("Nouveau permis", "new-prompt") : button("Ouvrir le permis", "start")}
    ${started ? button("Avertissement d’utilisation", "notice") : button("Installer sur mon iPhone", "install")}
    ${button("Confidentialité", "privacy")}
    ${button("Vérifier les mises à jour", "update-check")}
    <p class="hint" id="menu-status" role="status">Version ${__VERSION__} · Fabrice Damour © FTIRA</p>
  </div>`);
}

function showInstall() {
  showModal("install", "Installer sur mon iPhone", `<div class="stack">
    <ol><li>Ouvrez ce lien dans Safari.</li><li>Touchez <strong>Partager</strong>. Selon la disposition de Safari, l’action se trouve dans le menu de la page.</li>
    <li>Touchez <strong>Sur l’écran d’accueil</strong>.</li><li>Activez <strong>Ouvrir comme app web</strong> si l’option est proposée, puis touchez <strong>Ajouter</strong>.</li>
    <li>Ouvrez l’icône <strong>Permis FTIRA</strong> une première fois avec Internet. Attendez la mention <strong>Prêt pour le mode hors connexion</strong>.</li></ol>
    <p class="hint">Lancez l’app installée pour créer votre brouillon sur l’iPhone.</p>
  </div>`);
}

function showPrivacy() {
  showModal("privacy", "Confidentialité", `<div class="stack">
    <p>Les informations saisies, les coordonnées GPS, les signatures et les copies des photos sont enregistrées dans le stockage local de l’app. Elles ne sont pas envoyées à FTIRA.</p>
    <p>La localisation est demandée uniquement avec « Me localiser ». Le partage envoie le PDF et ses photos à la destination que vous choisissez.</p>
    <p>Pour effacer les données du brouillon, utilisez « Nouveau permis ». Les PDF déjà exportés restent dans leur emplacement. Effacer les données du site ou retirer l’app peut supprimer le brouillon.</p>
    <p>GitHub Pages héberge les fichiers de l’application. Un accès Internet permet de télécharger l’application, les mises à jour et de consulter les références externes.</p>
    <a href="mailto:fabrice@ftira.fr">fabrice@ftira.fr</a>
  </div>`);
}

function showEquipment() {
  modalDraft = { ...draft };
  showModal("equipment", "Valider les équipements", `<div class="stack">${equipmentRows(modalDraft)}</div>`,
    closeButton("Annuler") + button("Enregistrer les équipements", "equipment-confirm", "primary"));
}

function paintAtmosphere(focusKey) {
  get("atmosphere-fields").innerHTML = atmosphereFields(modalDraft);
  get("atmosphere-confirm").disabled = !atmosphereReady(modalDraft);
  if (focusKey) get("atmosphere-fields").querySelector('[name="' + focusKey + '"]:checked')?.focus();
}

function showAtmosphere() {
  modalDraft = { atmosphere1: draft.atmosphere1, atmosphere2: draft.atmosphere2, atmosphere2Time: draft.atmosphere2Time };
  showModal("atmosphere", "Contrôle d’atmosphère aux accès", '<div class="stack" id="atmosphere-fields"></div>',
    closeButton("Annuler") + button("Valider le contrôle", "atmosphere-confirm", "primary", 'id="atmosphere-confirm"'));
  paintAtmosphere();
}

function showPhotos() {
  releasePhotoUrls();
  const photos = draft.photos.filter(photo => photo.step === step);
  const allowPhotos = draft.photos.length < maxPhotos;
  const entries = photos.map((photo, index) => {
    const url = URL.createObjectURL(new Blob([photo.bytes], { type: "image/jpeg" }));
    photoUrls.push(url);
    return `<li class="photo-row">
      <button class="photo-open" type="button" data-action="photo-open" data-id="${photo.id}" aria-label="Voir la photo ${index + 1}"><img src="${url}" alt="" width="67" height="69"></button>
      <div class="stack">${field("caption", "Légende", photo.caption, { id: "caption-" + photo.id, max: maxCaption })}
      <button class="text-button danger" type="button" data-action="photo-remove" data-id="${photo.id}">Retirer la photo</button></div></li>`;
  }).join("");
  showModal("photos", "Photos · " + steps[step].title, `<div class="stack">
    <p>${draft.photos.length} photo${draft.photos.length === 1 ? "" : "s"} sur ${maxPhotos} pour ce permis. Les photos figurent en annexe du PDF.</p>
    <div class="row"><input hidden type="file" id="choose-photo" accept="image/*"><input hidden type="file" id="take-photo" accept="image/*" capture="environment">
    ${button("Prendre une photo", "photo-take", "secondary", allowPhotos ? "" : "disabled")}
    ${button("Photothèque", "photo-choose", "secondary", allowPhotos ? "" : "disabled")}</div>
    <p class="hint" id="photo-status" role="status"></p><ul class="photo-list">${entries}</ul>
  </div>`);
}

function showPhoto(id) {
  const photo = draft.photos.find(entry => entry.id === id);
  if (!photo) return;
  const url = URL.createObjectURL(new Blob([photo.bytes], { type: "image/jpeg" }));
  photoUrls.push(url);
  showModal("photo-detail", "Photo du permis", `<div class="stack"><img class="photo-detail" src="${url}" alt="${escape(photo.caption || "Photo du permis")}">
    ${photo.caption ? `<p>${escape(photo.caption)}</p>` : ""}</div>`, button("Retour aux photos", "photos"));
}

async function addPhoto(file) {
  if (!file || photoBusy || draft.photos.length >= maxPhotos) return;
  photoBusy = true;
  const selectedStep = step;
  const originalDraft = locationGeneration;
  get("photo-status").textContent = "Préparation de la photo…";
  try {
    const bytes = await (await compressPhoto(file)).arrayBuffer();
    if (locationGeneration !== originalDraft) return;
    await updateDraft({ photos: [...draft.photos, { id: crypto.randomUUID(), step: selectedStep, caption: "", bytes }] });
    if (started) renderStep();
    if (modal.open && modalKind === "photos") showPhotos();
  } catch (error) {
    console.warn("Import photo :", error.name, error.message);
    const status = get("photo-status");
    if (status) status.textContent = "Impossible d’ajouter cette image. Choisissez une autre photo ou une image JPEG.";
  } finally {
    photoBusy = false;
  }
}

function locate(buttonElement) {
  if (!navigator.geolocation) {
    get("gps-status").textContent = "Localisation indisponible. Saisissez l’adresse manuellement.";
    return;
  }
  const generation = locationGeneration;
  buttonElement.disabled = true;
  gpsStatus = "Localisation en cours…";
  get("gps-status").textContent = gpsStatus;
  const complete = message => {
    gpsStatus = message;
    if (get("gps-status")) get("gps-status").textContent = gpsStatus;
    if (get("locate-button")) get("locate-button").disabled = false;
  };
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (generation !== locationGeneration) return;
    const gpsLocation = coords.latitude.toFixed(6) + ", " + coords.longitude.toFixed(6);
    updateDraft({ gpsLocation });
    if (get("field-gpsLocation")) get("field-gpsLocation").value = gpsLocation;
    complete("Coordonnées enregistrées · précision estimée à " + Math.round(coords.accuracy) + " m.");
  }, error => {
    if (generation !== locationGeneration) return;
    complete(error.code === 1
      ? "Autorisation de localisation refusée. Saisissez l’adresse manuellement."
      : "Position indisponible. Saisissez l’adresse manuellement.");
  }, { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 });
}

async function preparePdf() {
  if (pdfBusy) return;
  const thisRequest = ++requestedPdf;
  pdfBusy = true;
  releasePdf();
  showModal("pdf", "Votre permis FTIRA", '<p role="status">Génération du PDF…</p>');
  try {
    const response = await fetch("./assets/permit-template.pdf");
    if (!response.ok) throw new Error("Modèle indisponible.");
    const blob = await makePermitPdf(draft, await response.arrayBuffer());
    if (!modal.open || modalKind !== "pdf" || requestedPdf !== thisRequest) return;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
    const name = "Permis_FTIRA_" + stamp + ".pdf";
    const file = new File([blob], name, { type: blob.type });
    const url = URL.createObjectURL(blob);
    pdfResult = { file, url, name };
    showModal("pdf", "Votre permis FTIRA", `<div class="print-sheet">
      <p>Le PDF est prêt. Sur iPhone, choisissez « Enregistrer dans Fichiers » depuis le menu de partage pour conserver une copie.</p>
      <a class="button secondary" href="${url}" target="_blank" rel="noopener">Aperçu du PDF</a>
      ${navigator.canShare?.({ files: [file] }) ? button("Partager ou enregistrer", "pdf-share", "primary") : ""}
      <a class="button ${navigator.canShare?.({ files: [file] }) ? "secondary" : "primary"}" href="${url}" download="${name}">Télécharger le PDF</a>
      <p class="hint" id="pdf-status" role="status"></p>
    </div>`);
  } catch (error) {
    if (modal.open && modalKind === "pdf" && requestedPdf === thisRequest) {
      const detail = error instanceof Error ? escape(error.message) : "";
      showModal("pdf", "PDF indisponible", '<p class="notice warning">Impossible de préparer le PDF. ' + detail + '</p>',
        closeButton() + button("Réessayer", "pdf-retry", "primary"));
    }
  } finally {
    if (requestedPdf === thisRequest) pdfBusy = false;
  }
}

function sharePdf() {
  if (!pdfResult || !navigator.share) return;
  navigator.share({ files: [pdfResult.file] }).catch(error => {
    if (error.name !== "AbortError" && get("pdf-status")) {
      get("pdf-status").textContent = "Partage indisponible. Téléchargez le PDF pour l’ouvrir dans Fichiers.";
    }
  });
}

async function resetPermit() {
  if (conflict) return;
  draft = newDraft();
  gpsStatus = "Position sur demande. Saisissez l’adresse du site manuellement.";
  locationGeneration += 1;
  step = 0;
  await queueSave();
  closeModal();
  if (started) renderStep({ top: true });
  else startPermit();
}

function setUpdateWait(waiting) {
  updateWaiting = waiting;
  renderOffline();
}

function promptUpdate() {
  if (!updateWaiting) return;
  showModal("update-prompt", "Mettre à jour le permis FTIRA",
    '<p>L’application va se rouvrir au même endroit après enregistrement du brouillon.</p>',
    closeButton("Plus tard") + button("Installer la mise à jour", "update-install", "primary"));
}

async function doUpdate() {
  if (started && !await queueSave()) {
    showModal("update-error", "Mise à jour différée", '<p class="notice warning">L’application doit pouvoir enregistrer le brouillon avant de redémarrer. Exportez votre permis avant de fermer l’app.</p>');
    return;
  }
  showModal("update-active", "Mise à jour en cours", '<p role="status">Réouverture de l’application…</p>', "");
  if (!worker.activate()) {
    showModal("update-error", "Mise à jour", "<p>La mise à jour n’est plus en attente. Revenez au permis ou vérifiez de nouveau.</p>");
    return;
  }
  setTimeout(() => {
    if (modalKind === "update-active") showModal("update-error", "Mise à jour", "<p>Le redémarrage prend plus de temps que prévu. Vous pouvez revenir au permis.</p>");
  }, 8_000);
}

const actions = {
  start: () => { closeModal(); startPermit(); },
  install: showInstall,
  menu: showMenu,
  notice: () => showNotice(false),
  privacy: showPrivacy,
  close: closeModal,
  acknowledge: () => { acknowledgement = noticeRevision; queueSave(); closeModal(); },
  previous: () => { if (step > 0) changeStep(step - 1); },
  next: () => {
    if (acknowledgement !== noticeRevision) { showNotice(true); return; }
    if (step < steps.length - 1) {
      if (isStepValid(draft, step)) changeStep(step + 1);
      else showValidation(step);
      return;
    }
    const incomplete = firstIncompleteStep(draft);
    if (incomplete === -1) { preparePdf(); return; }
    if (incomplete !== step) changeStep(incomplete);
    showValidation(incomplete);
  },
  "new-prompt": () => showModal("new", "Créer un nouveau permis ?", '<p>Le brouillon, les signatures et les photos du permis actuel seront effacés de l’app. Exportez le PDF si vous souhaitez le conserver.</p>',
    closeButton("Annuler") + button("Effacer et recommencer", "new-confirm", "primary", conflict ? "disabled" : "")),
  "new-confirm": resetPermit,
  emergency: () => showModal("emergency", "Informations à transmettre aux secours", emergencyView(draft)),
  equipment: showEquipment,
  "equipment-confirm": () => {
    const change = Object.fromEntries([...modalContent.querySelectorAll("[data-bool]")].map(input => [input.dataset.bool, input.checked]));
    updateDraft({ ...change, finalAuthorization: false });
    closeModal();
    renderStep();
  },
  atmosphere: showAtmosphere,
  "atmosphere-confirm": () => {
    if (!atmosphereReady(modalDraft)) return;
    updateDraft({ ...modalDraft, finalAuthorization: false });
    closeModal();
    renderStep();
  },
  photos: showPhotos,
  "photo-take": () => get("take-photo").click(),
  "photo-choose": () => get("choose-photo").click(),
  "photo-open": element => showPhoto(element.dataset.id),
  "photo-remove": element => showModal("photo-remove", "Retirer cette photo ?", "<p>Elle sera retirée du brouillon et du prochain PDF généré.</p>",
    button("Annuler", "photos") + button("Retirer", "photo-delete", "primary", 'data-id="' + element.dataset.id + '"')),
  "photo-delete": element => { updateDraft({ photos: draft.photos.filter(photo => photo.id !== element.dataset.id) }); renderStep(); showPhotos(); },
  locate,
  "signature-clear": element => boundPads.get(element.dataset.key)?.clear(),
  "pdf-retry": preparePdf,
  "pdf-share": sharePdf,
  "update-prompt": promptUpdate,
  "update-install": doUpdate,
  "update-check": async () => {
    const status = get("menu-status");
    status.textContent = "Vérification en cours…";
    status.textContent = await worker.checkUpdates();
    if (updateWaiting && modalKind === "menu") promptUpdate();
  },
};

document.addEventListener("click", event => {
  const buttonElement = event.target.closest("[data-action]");
  if (!buttonElement || buttonElement.disabled) return;
  actions[buttonElement.dataset.action]?.(buttonElement);
});

document.addEventListener("input", event => {
  const element = event.target;
  const { field: name } = element.dataset;
  if (!name) return;
  if (modal.open && modalKind === "atmosphere") {
    modalDraft[name] = element.value;
    get("atmosphere-confirm").disabled = !atmosphereReady(modalDraft);
    return;
  }
  if (modal.open && modalKind === "photos" && name === "caption") {
    const id = element.id.slice("caption-".length);
    updateDraft({ photos: draft.photos.map(photo => photo.id === id ? { ...photo, caption: element.value } : photo) });
    return;
  }
  const change = { [name]: element.value };
  if (name === "ventilationStartTime") change.finalAuthorization = false;
  updateDraft(change);
  clearValidation();
});

document.addEventListener("change", event => {
  const element = event.target;
  const { risk, bool, choice } = element.dataset;
  if (element.id === "choose-photo" || element.id === "take-photo") {
    const file = element.files[0];
    addPhoto(file).finally(() => { element.value = ""; });
  } else if (risk) {
    updateDraft(toggleRisk(draft, risk));
    renderStep();
    document.querySelector('[data-risk="' + risk + '"]')?.focus({ preventScroll: true });
  } else if (bool) {
    if (modal.open && modalKind === "equipment") {
      return;
    }
    if (bool === "finalAuthorization" && authorizationStatus(draft) !== "allowed") return;
    const change = { [bool]: element.checked };
    if (bool === "naturalAeration" && element.checked) change.mechanicalVentilation = false;
    if (bool === "mechanicalVentilation" && element.checked) change.naturalAeration = false;
    if (bool !== "finalAuthorization") change.finalAuthorization = false;
    updateDraft(change);
    if (step === 2) {
      renderStep();
      document.querySelector('[data-bool="' + bool + '"]')?.focus({ preventScroll: true });
    } else clearValidation();
  } else if (choice) {
    if (modal.open && modalKind === "atmosphere") {
      modalDraft[choice] = element.value;
      if (choice === "atmosphere1" && element.value === "normal") {
        modalDraft.atmosphere2 = "";
        modalDraft.atmosphere2Time = "";
      }
      paintAtmosphere(choice);
    } else {
      updateDraft({ [choice]: element.value === "true", finalAuthorization: false });
      renderStep();
      document.querySelector('[name="' + choice + '"]:checked')?.focus({ preventScroll: true });
    }
  }
});

async function initialize() {
  worker = setupOffline({
    onOfflineReady: ready => { offlineReady = ready; renderOffline(); },
    onUpdateWaiting: setUpdateWait,
  });
  try {
    database = await openStorage();
    const saved = await loadSession(database);
    if (saved) {
      draft = { ...draft, ...saved.draft };
      step = Number.isInteger(saved.step) && saved.step >= 0 && saved.step < steps.length ? saved.step : 0;
      revision = saved.revision;
      acknowledgement = saved.acknowledgement;
    }
    storageAvailable = true;
  } catch {
    saveProblem = "Le stockage local est indisponible. Vous pouvez préparer un permis, puis exporter son PDF avant de quitter.";
  }
  renderSaveStatus();
  renderOffline();
  if (standalone() || sessionStorageStarted()) startPermit();
  else get("landing").hidden = false;
  standaloneQuery.addEventListener("change", () => { if (standalone()) startPermit(); });
  if (navigator.storage?.persist && standalone()) navigator.storage.persist().catch(() => {});
}

function sessionStorageStarted() {
  try { return sessionStorage.getItem("ftira-started") === "yes"; }
  catch { return false; }
}

document.addEventListener("click", event => {
  if (event.target.closest('[data-action="start"]')) {
    try { sessionStorage.setItem("ftira-started", "yes"); }
    catch { /* IndexedDB is the source of truth for the draft. */ }
  }
});

initialize();

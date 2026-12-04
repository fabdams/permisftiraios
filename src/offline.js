export function setupOffline({ onOfflineReady, onUpdateWaiting }) {
  let registration;
  let explicitActivation = false;
  let lastCheck = -Infinity;

  if (!("serviceWorker" in navigator)) {
    return { async checkUpdates() { return "Mises à jour indisponibles dans ce navigateur."; }, activate: () => false };
  }

  const serviceWorker = navigator.serviceWorker;

  function inspectCache() {
    const controller = serviceWorker.controller;
    if (!controller) {
      onOfflineReady(false);
      return;
    }
    const channel = new MessageChannel();
    const timeout = setTimeout(() => {
      channel.port1.close();
      if (serviceWorker.controller === controller) onOfflineReady(false);
    }, 3_000);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      channel.port1.close();
      if (serviceWorker.controller === controller) onOfflineReady(event.data?.ready === true);
    };
    controller.postMessage({ type: "CHECK_CACHE" }, [channel.port2]);
  }

  function reportWaiting() {
    onUpdateWaiting(Boolean(registration?.waiting && serviceWorker.controller));
  }

  function trackInstall(worker) {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      reportWaiting();
      if (worker.state === "activated") inspectCache();
    });
  }

  const registering = serviceWorker.register("./service-worker.js", { updateViaCache: "none" }).then(result => {
    registration = result;
    registration.addEventListener("updatefound", () => trackInstall(registration.installing));
    trackInstall(registration.installing);
    reportWaiting();
    inspectCache();
    return result;
  }).catch(() => {
    onOfflineReady(false);
    return null;
  });

  serviceWorker.addEventListener("controllerchange", () => {
    if (explicitActivation) {
      location.reload();
      return;
    }
    reportWaiting();
    inspectCache();
  });

  async function checkUpdates() {
    const activeRegistration = await registering;
    if (!navigator.onLine) return "Connexion requise pour vérifier les mises à jour.";
    if (!activeRegistration) return "Impossible d’accéder aux mises à jour.";
    if (activeRegistration.waiting && serviceWorker.controller) {
      reportWaiting();
      return "Nouvelle version prête.";
    }
    try {
      await activeRegistration.update();
      if (activeRegistration.installing) return "Téléchargement de la nouvelle version. Un message s’affichera quand elle sera prête.";
      reportWaiting();
      return activeRegistration.waiting ? "Nouvelle version prête." : "L’application est à jour.";
    } catch {
      return "Vérification indisponible. Réessayez avec Internet.";
    }
  }

  function backgroundCheck() {
    if (document.visibilityState !== "visible") return;
    inspectCache();
    if (navigator.onLine && performance.now() - lastCheck > 60_000) {
      lastCheck = performance.now();
      checkUpdates();
    }
  }

  window.addEventListener("online", backgroundCheck);
  document.addEventListener("visibilitychange", backgroundCheck);
  window.addEventListener("pageshow", backgroundCheck);

  return {
    checkUpdates,
    activate() {
      if (!registration?.waiting) return false;
      explicitActivation = true;
      registration.waiting.postMessage({ type: "ACTIVATE" });
      return true;
    },
  };
}

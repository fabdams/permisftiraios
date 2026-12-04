const key = "session";

export function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ftira-permis-ios", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("permit");
      request.result.createObjectStore("photos", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Stockage bloqué par une autre fenêtre."));
  });
}

export function loadSession(database) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["permit", "photos"]);
    const state = transaction.objectStore("permit").get(key);
    const images = transaction.objectStore("photos").getAll();
    transaction.onabort = () => reject(transaction.error);
    transaction.oncomplete = () => {
      const session = state.result;
      if (session) {
        const imageById = new Map(images.result.map(({ id, bytes }) => [id, bytes]));
        session.draft.photos = session.draft.photos.map(photo => ({ ...photo, bytes: imageById.get(photo.id) }));
      }
      resolve(session);
    };
  });
}

export function saveSession(database, session, expectedRevision) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(["permit", "photos"], "readwrite");
    const store = transaction.objectStore("permit");
    const images = transaction.objectStore("photos");
    let conflict = false;
    const read = store.get(key);
    read.onsuccess = () => {
      if ((read.result?.revision ?? 0) !== expectedRevision) {
        conflict = true;
        transaction.abort();
        return;
      }
      const oldPhotos = new Set((read.result?.draft.photos ?? []).map(photo => photo.id));
      const photos = session.draft.photos.map(({ id, bytes, ...metadata }) => {
        if (!oldPhotos.delete(id)) images.put({ id, bytes });
        return { id, ...metadata };
      });
      for (const id of oldPhotos) images.delete(id);
      const draft = { ...session.draft, photos };
      store.put({ ...session, draft, revision: expectedRevision + 1 }, key);
    };
    transaction.oncomplete = () => resolve(expectedRevision + 1);
    transaction.onabort = () => {
      if (conflict) {
        const error = new Error("Un autre onglet a modifié ce permis.");
        error.name = "DraftConflict";
        reject(error);
      } else {
        reject(transaction.error ?? new Error("Enregistrement interrompu."));
      }
    };
  });
}

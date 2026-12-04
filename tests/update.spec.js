import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

test("une mise à jour incomplète conserve les fichiers actifs et le brouillon", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Simulation du réseau et de la mise à jour du service worker.");
  const assetTypes = {
    js: "application/javascript", html: "text/html", css: "text/css",
    webmanifest: "application/manifest+json", png: "image/png", jpg: "image/jpeg", pdf: "application/pdf",
  };
  let release = "initial";
  let deniedStyles = 0;
  const server = createServer(async (request, response) => {
    try {
      const file = new URL(request.url, "http://localhost").pathname.slice(1) || "index.html";
      const text = file === "service-worker.js";
      const value = await readFile(new URL("../dist/" + file, import.meta.url), text ? "utf8" : undefined);
      if (file === "styles.css" && release === "interrupted") {
        deniedStyles += 1;
        response.writeHead(503).end();
        return;
      }
      response.setHeader("Content-Type", assetTypes[file.split(".").at(-1)]);
      response.setHeader("Cache-Control", "no-store");
      response.end(text && release !== "initial" ? value.replace(/"(\d+\.\d+\.\d+-[a-f0-9]+)"/, '"$1-' + release + '"') : value);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));

  try {
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await page.getByRole("button", { name: "Ouvrir le permis" }).click();
    await page.getByRole("button", { name: "J’ai compris" }).click();
    await expect(page.getByText("Prêt pour le mode hors connexion")).toBeVisible();
    await page.getByLabel("Adresse du site").fill("Brouillon à conserver");
    await expect(page.getByText("Brouillon local")).toBeVisible();

    release = "interrupted";
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await expect.poll(() => deniedStyles).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return Boolean(registration.installing || registration.waiting);
    })).toBe(false);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByLabel("Adresse du site")).toHaveValue("Brouillon à conserver");
    await expect(page.getByText("Prêt pour le mode hors connexion")).toBeVisible();
    await context.setOffline(false);

    release = "ready";
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.getByRole("button", { name: "Mettre à jour", exact: true }).click();
    await expect(page.getByRole("button", { name: "Installer la mise à jour" })).toBeVisible();
    await page.getByRole("button", { name: "Installer la mise à jour" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByLabel("Adresse du site")).toHaveValue("Brouillon à conserver");
    await expect(page.getByText("Prêt pour le mode hors connexion")).toBeVisible();
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

// HOKAI Launcher : processus principal (fenêtre, connexion Steam, état du serveur, mises à jour)
const { app, BrowserWindow, ipcMain, shell, session } = require("electron");
const path = require("path");
const fs = require("fs");
const { autoUpdater } = require("electron-updater");

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
const FICHIER_SESSION = () => path.join(app.getPath("userData"), "session.json");

let fenetre = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (fenetre) { if (fenetre.isMinimized()) fenetre.restore(); fenetre.focus(); }
  });
}

function creerFenetre() {
  fenetre = new BrowserWindow({
    width: 1440, height: 810, minWidth: 1100, minHeight: 680,
    frame: false, backgroundColor: "#0b0812", show: false,
    icon: path.join(__dirname, "build", "icon.png"),
    title: "HOKAI Launcher",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  fenetre.setMenuBarVisibility(false);
  fenetre.loadFile(path.join(__dirname, "renderer", "index.html"));
  fenetre.once("ready-to-show", () => fenetre.show());

  // tout lien externe s'ouvre dans le navigateur ou dans Steam / Discord
  fenetre.webContents.setWindowOpenHandler(({ url }) => { ouvrirExterne(url); return { action: "deny" }; });
  fenetre.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file://")) { e.preventDefault(); ouvrirExterne(url); } });
}

function ouvrirExterne(url) {
  if (/^(https?|steam):\/\//i.test(url)) shell.openExternal(url);
}

// ------------------------------------------------------------------ fenêtre
ipcMain.on("fenetre", (_, action) => {
  if (!fenetre) return;
  if (action === "reduire") fenetre.minimize();
  else if (action === "agrandir") fenetre.isMaximized() ? fenetre.unmaximize() : fenetre.maximize();
  else if (action === "fermer") fenetre.close();
});
ipcMain.handle("config", () => ({
  serveur: CONFIG.serveur, discord: CONFIG.discord, collectionSteam: CONFIG.collectionSteam,
  candidaturesActives: !!CONFIG.webhookCandidatures, version: app.getVersion(),
}));
ipcMain.on("ouvrir", (_, url) => ouvrirExterne(url));
// Steam n'accepte qu'une adresse IP dans steam://connect : on resout d'abord le nom du serveur
ipcMain.on("jouer", async () => {
  let hote = CONFIG.serveur.hote;
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(hote)) {
    try { hote = (await require("dns").promises.lookup(hote, { family: 4 })).address; } catch {}
  }
  shell.openExternal(`steam://connect/${hote}:${CONFIG.serveur.port}`);
});

// ------------------------------------------------------------------ session (se souvenir)
ipcMain.handle("session:lire", () => {
  try { return JSON.parse(fs.readFileSync(FICHIER_SESSION(), "utf8")); } catch { return null; }
});
ipcMain.handle("session:oublier", async () => {
  try { fs.unlinkSync(FICHIER_SESSION()); } catch {}
  await session.fromPartition("persist:steam").clearStorageData();
  return true;
});

// ------------------------------------------------------------------ connexion Steam (OpenID)
// Steam vérifie lui-même l'identité : le launcher ne voit jamais le mot de passe.
const RETOUR = "https://hokai-launcher.invalid/retour-steam";

ipcMain.handle("steam:connexion", async (_, seSouvenir) => {
  const params = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": RETOUR,
    "openid.realm": "https://hokai-launcher.invalid/",
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });

  const reponse = await new Promise((resolve) => {
    const auth = new BrowserWindow({
      width: 900, height: 760, parent: fenetre, modal: true, show: false,
      backgroundColor: "#171a21", title: "Connexion Steam", autoHideMenuBar: true,
      webPreferences: { partition: "persist:steam", contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    let fini = false;
    const intercepter = (e, url) => {
      if (!url.startsWith(RETOUR)) return;
      e.preventDefault();
      fini = true;
      resolve(url);
      auth.close();
    };
    auth.webContents.on("will-redirect", intercepter);
    auth.webContents.on("will-navigate", intercepter);
    auth.webContents.setWindowOpenHandler(({ url }) => { ouvrirExterne(url); return { action: "deny" }; });
    auth.on("closed", () => { if (!fini) resolve(null); });
    auth.once("ready-to-show", () => auth.show());
    auth.loadURL("https://steamcommunity.com/openid/login?" + params.toString());
  });
  if (!reponse) return { ok: false, raison: "annule" };

  const retour = new URL(reponse).searchParams;
  if (retour.get("openid.mode") !== "id_res") return { ok: false, raison: "refuse" };

  // vérification auprès de Steam que la réponse est authentique
  const verif = new URLSearchParams();
  for (const [k, v] of retour) verif.set(k, v);
  verif.set("openid.mode", "check_authentication");
  const r = await fetch("https://steamcommunity.com/openid/login", {
    method: "POST", body: verif, headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  const texte = await r.text();
  const id = (retour.get("openid.claimed_id") || "").match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!/is_valid\s*:\s*true/.test(texte) || !id) return { ok: false, raison: "invalide" };

  const profil = await profilSteam(id[1]);
  if (seSouvenir) fs.writeFileSync(FICHIER_SESSION(), JSON.stringify(profil));
  else { try { fs.unlinkSync(FICHIER_SESSION()); } catch {} }
  return { ok: true, profil };
});

async function profilSteam(steamid) {
  const profil = { steamid, nom: "Joueur", avatar: null };
  try {
    const xml = await (await fetch(`https://steamcommunity.com/profiles/${steamid}/?xml=1`)).text();
    const nom = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/);
    const av = xml.match(/<avatarFull><!\[CDATA\[(https:[^\]]+)\]\]><\/avatarFull>/);
    if (nom) profil.nom = nom[1];
    if (av) profil.avatar = av[1];
  } catch {}
  return profil;
}
ipcMain.handle("steam:rafraichir", async (_, steamid) => {
  if (!/^\d{17}$/.test(String(steamid))) return null;
  return profilSteam(String(steamid));
});

// ------------------------------------------------------------------ état du serveur
ipcMain.handle("serveur:etat", async () => {
  try {
    const { GameDig } = await import("gamedig");
    const s = await GameDig.query({
      type: "garrysmod", host: CONFIG.serveur.hote, port: CONFIG.serveur.port,
      socketTimeout: 3000, attemptTimeout: 5000, maxRetries: 1,
    });
    return { enLigne: true, carte: s.map || null, joueurs: s.players?.length ?? 0, max: s.maxplayers ?? 128, ping: s.ping ?? null };
  } catch {
    return { enLigne: false, joueurs: 0, max: 128 };
  }
});

// ------------------------------------------------------------------ candidature (vers un salon Discord)
ipcMain.handle("candidature:envoyer", async (_, c) => {
  if (!CONFIG.webhookCandidatures) return { ok: false, raison: "non_configure" };
  const champ = (n, v) => ({ name: n, value: String(v || "—").slice(0, 1000), inline: false });
  const corps = {
    username: "HOKAI Launcher",
    embeds: [{
      title: `Candidature : ${String(c.poste || "?").slice(0, 60)}`,
      color: 0x8f45ff,
      fields: [
        champ("Joueur Steam", `${c.nomSteam} (${c.steamid})`),
        champ("Pseudo en jeu", c.pseudo), champ("Discord", c.discord), champ("Âge", c.age),
        champ("Disponibilités", c.dispo), champ("Expérience", c.experience), champ("Motivation", c.motivation),
      ],
      timestamp: new Date().toISOString(),
    }],
  };
  try {
    const r = await fetch(CONFIG.webhookCandidatures, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    return { ok: r.ok };
  } catch { return { ok: false, raison: "reseau" }; }
});

// ------------------------------------------------------------------ actus et patch notes (modifiables sans nouvelle version)
ipcMain.handle("actus", async () => {
  const local = JSON.parse(fs.readFileSync(path.join(__dirname, "contenu", "actus.json"), "utf8"));
  const { proprietaire, depot } = CONFIG.github;
  if (!proprietaire || proprietaire === "A_REMPLIR") return local;
  try {
    const r = await fetch(`https://raw.githubusercontent.com/${proprietaire}/${depot}/main/contenu/actus.json?t=${Date.now()}`);
    if (r.ok) return await r.json();
  } catch {}
  return local;
});
ipcMain.handle("wiki", () => fs.readFileSync(path.join(__dirname, "contenu", "wiki.html"), "utf8"));

// ------------------------------------------------------------------ mises à jour
function envoyer(canal, donnees) { if (fenetre && !fenetre.isDestroyed()) fenetre.webContents.send(canal, donnees); }

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.on("update-available", (i) => envoyer("maj", { etat: "disponible", version: i.version, notes: i.releaseNotes || null }));
autoUpdater.on("update-not-available", () => envoyer("maj", { etat: "a_jour" }));
autoUpdater.on("download-progress", (p) => envoyer("maj", { etat: "telechargement", pourcent: Math.round(p.percent) }));
autoUpdater.on("update-downloaded", (i) => envoyer("maj", { etat: "pret", version: i.version }));
autoUpdater.on("error", (e) => envoyer("maj", { etat: "erreur", message: String(e && e.message || e).slice(0, 200) }));

function verifierMaj() {
  if (!app.isPackaged) return;
  if (!CONFIG.github.proprietaire || CONFIG.github.proprietaire === "A_REMPLIR") return;   // dépôt pas encore configuré
  autoUpdater.checkForUpdates().catch(() => {});
}
ipcMain.on("maj:verifier", verifierMaj);
ipcMain.on("maj:telecharger", () => { autoUpdater.downloadUpdate().catch((e) => envoyer("maj", { etat: "erreur", message: String(e.message || e) })); });
ipcMain.on("maj:installer", () => autoUpdater.quitAndInstall(false, true));

app.whenReady().then(() => {
  creerFenetre();
  fenetre.webContents.once("did-finish-load", () => setTimeout(verifierMaj, 2500));
  setInterval(verifierMaj, 20 * 60 * 1000);   // revérifie toutes les 20 minutes
});
app.on("window-all-closed", () => app.quit());

// ------------------------------------------------------------------ aperçu (développement seulement)
// HOKAI_APERCU=dossier npm start  -> enregistre des captures de chaque page puis ferme
if (!app.isPackaged && process.env.HOKAI_APERCU) {
  app.whenReady().then(() => fenetre.webContents.once("did-finish-load", async () => {
    const dossier = process.env.HOKAI_APERCU;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const capture = async (nom) => { await pause(700); fenetre.webContents.invalidate(); await pause(700); fs.writeFileSync(path.join(dossier, nom + ".png"), (await fenetre.webContents.capturePage()).toPNG()); };
    const js = (code) => fenetre.webContents.executeJavaScript(code);
    await capture("01_connexion");
    await js(`entrer({ steamid: "76561198000000000", nom: "Choco", avatar: null })`);
    await pause(2500);
    await capture("02_accueil");
    for (const p of ["suivis", "reglement", "lore", "candidatures", "formulaire", "patchs", "tickets"]) { await js(`allerA("${p}")`); await capture("03_" + p); }
    await js(`document.querySelector("[data-regle]").click()`); await capture("04_lecture_regle");
    await js(`allerA("accueil"); etatMaj = { etat: "disponible", version: "1.0.1" }; appliquerMaj(); toast("Mise à jour 1.0.1 disponible", "Une nouvelle version du launcher est prête.", "Mettre à jour", () => {})`);
    await capture("05_maj");
    app.quit();
  }));
}

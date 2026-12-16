// Pont sécurisé entre l'interface et le processus principal
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hokai", {
  fenetre: (action) => ipcRenderer.send("fenetre", action),
  config: () => ipcRenderer.invoke("config"),
  ouvrir: (url) => ipcRenderer.send("ouvrir", url),
  jouer: () => ipcRenderer.send("jouer"),

  sessionLire: () => ipcRenderer.invoke("session:lire"),
  sessionOublier: () => ipcRenderer.invoke("session:oublier"),
  connexionSteam: (seSouvenir) => ipcRenderer.invoke("steam:connexion", seSouvenir),
  rafraichirProfil: (steamid) => ipcRenderer.invoke("steam:rafraichir", steamid),

  etatServeur: () => ipcRenderer.invoke("serveur:etat"),
  actus: () => ipcRenderer.invoke("actus"),
  wiki: () => ipcRenderer.invoke("wiki"),
  envoyerCandidature: (c) => ipcRenderer.invoke("candidature:envoyer", c),

  majVerifier: () => ipcRenderer.send("maj:verifier"),
  majTelecharger: () => ipcRenderer.send("maj:telecharger"),
  majInstaller: () => ipcRenderer.send("maj:installer"),
  surMaj: (fn) => ipcRenderer.on("maj", (_, d) => fn(d)),
});

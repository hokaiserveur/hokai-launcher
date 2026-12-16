// HOKAI Launcher : interface
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const H = window.hokai;

let CONFIG = {};
let profil = null;
let etatMaj = { etat: "inconnu" };
let pagePrecedente = "accueil";

// ------------------------------------------------------------------ fenêtre et liens
$$("[data-fenetre]").forEach((b) => b.addEventListener("click", () => H.fenetre(b.dataset.fenetre)));
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href^='http'], a[data-externe]");
  if (a) { e.preventDefault(); H.ouvrir(a.href); return; }
  if (e.target.closest("[data-discord]")) { H.ouvrir(CONFIG.discord); return; }
  const v = e.target.closest("[data-vers]");
  if (v) allerA(v.dataset.vers);
  if (!e.target.closest(".profil")) { $("#menu-reglages").hidden = true; $("#menu-notifs").hidden = true; }
});

// ------------------------------------------------------------------ navigation
function allerA(page) {
  const courante = $(".page.actif")?.dataset.pageId;
  if (courante && courante !== "lecture" && courante !== page) pagePrecedente = courante;
  $$(".page").forEach((p) => p.classList.toggle("actif", p.dataset.pageId === page));
  const nav = { formulaire: "candidatures", lecture: pagePrecedente }[page] || page;
  $$(".nav a").forEach((a) => a.classList.toggle("actif", a.dataset.page === nav));
}
$$(".nav a").forEach((a) => a.addEventListener("click", () => allerA(a.dataset.page)));
$("#lecture-retour").addEventListener("click", () => allerA(pagePrecedente));

function lire(html) {
  $("#lecture").innerHTML = html;
  allerA("lecture");
  $("[data-page-id='lecture']").scrollTop = 0;
}

// ------------------------------------------------------------------ connexion
async function demarrer() {
  CONFIG = await H.config();
  $$("[data-version]").forEach((e) => (e.textContent = `v${CONFIG.version} · FR`));
  const s = await H.sessionLire();
  if (s && s.steamid) {
    entrer(s);
    H.rafraichirProfil(s.steamid).then((p) => p && afficherProfil(p));
  }
}

$("#btn-steam").addEventListener("click", async () => {
  const b = $("#btn-steam");
  b.disabled = true;
  $("#connexion-erreur").textContent = "";
  try {
    const r = await H.connexionSteam($("#se-souvenir").checked);
    if (r.ok) entrer(r.profil);
    else if (r.raison !== "annule") $("#connexion-erreur").textContent = "La connexion Steam a échoué, réessaie.";
  } catch {
    $("#connexion-erreur").textContent = "Impossible de joindre Steam. Vérifie ta connexion internet.";
  }
  b.disabled = false;
});

function afficherProfil(p) {
  profil = p;
  $$("[data-nom]").forEach((e) => (e.textContent = p.nom));
  $$("[data-steamid]").forEach((e) => (e.textContent = p.steamid));
  $$("[data-avatar]").forEach((e) => { if (p.avatar) e.src = p.avatar; else e.src = "assets/icone.png"; });
}

function entrer(p) {
  afficherProfil(p);
  $("#ecran-connexion").hidden = true;
  $("#ecran-app").hidden = false;
  chargerContenu();
  rafraichirServeur();
  setInterval(rafraichirServeur, 30000);
  appliquerMaj();
}

$(".profil-steamid").addEventListener("click", () => {
  navigator.clipboard.writeText(profil?.steamid || "");
  const e = $(".profil-steamid"); const t = e.textContent;
  e.textContent = "copié !"; setTimeout(() => (e.textContent = t), 1200);
});

// réglages et notifications
$("#btn-reglages").addEventListener("click", () => { $("#menu-notifs").hidden = true; $("#menu-reglages").hidden = !$("#menu-reglages").hidden; });
$("#btn-cloche").addEventListener("click", () => { $("#menu-reglages").hidden = true; $("#menu-notifs").hidden = !$("#menu-notifs").hidden; });
$("#menu-reglages").addEventListener("click", async (e) => {
  const a = e.target.closest("[data-action]")?.dataset.action;
  if (a === "maj-verifier") { H.majVerifier(); toast("Mises à jour", "Vérification en cours…"); }
  if (a === "contenu") H.ouvrir(`steam://url/CommunityFilePage/${CONFIG.collectionSteam}`);
  if (a === "deconnexion") { await H.sessionOublier(); location.reload(); }
  $("#menu-reglages").hidden = true;
});
$("#notif-maj").addEventListener("click", () => { allerA("accueil"); boutonPrincipal(); });

// ------------------------------------------------------------------ état du serveur
async function rafraichirServeur() {
  const e = await H.etatServeur();
  const el = $("#etat-serveur");
  el.classList.toggle("en-ligne", e.enLigne);
  el.classList.toggle("hors-ligne", !e.enLigne);
  el.querySelector("span").innerHTML = e.enLigne
    ? `En ligne · <b>${e.joueurs}</b> / ${e.max} joueurs${e.carte ? " · " + echap(e.carte) : ""}`
    : "Serveur hors ligne ou injoignable";
}

// ------------------------------------------------------------------ bouton principal : Jouer / Mettre à jour
const btn = $("#btn-principal");
btn.addEventListener("click", boutonPrincipal);
function boutonPrincipal() {
  if (etatMaj.etat === "disponible" || etatMaj.etat === "erreur_tel") { H.majTelecharger(); etatMaj = { etat: "telechargement", pourcent: 0 }; appliquerMaj(); }
  else if (etatMaj.etat === "pret") H.majInstaller();
  else if (etatMaj.etat !== "telechargement") {
    H.jouer();
    $("[data-texte-principal]").textContent = "Lancement…";
    setTimeout(() => appliquerMaj(), 4000);
  }
}

H.surMaj((d) => {
  if (d.etat === "erreur") {
    // une erreur pendant le téléchargement se signale ; à la simple vérification, on reste discret
    if (etatMaj.etat === "telechargement") { etatMaj = { etat: "erreur_tel", version: etatMaj.version }; toast("Mise à jour", "Le téléchargement a échoué. Réessaie.", "Réessayer", boutonPrincipal); appliquerMaj(); }
    return;
  }
  const avant = etatMaj.etat;
  etatMaj = { ...etatMaj, ...d };
  appliquerMaj();
  if (d.etat === "disponible" && avant !== "disponible") toast(`Mise à jour ${d.version} disponible`, "Une nouvelle version du launcher est prête.", "Mettre à jour", () => { allerA("accueil"); boutonPrincipal(); });
  if (d.etat === "pret") toast("Mise à jour téléchargée", "Le launcher va redémarrer pour l'installer.", "Redémarrer", () => H.majInstaller());
  if (d.etat === "a_jour" && avant === "inconnu") return;
});

function appliquerMaj() {
  const t = $("[data-texte-principal]");
  const prog = $("#progression");
  btn.disabled = false;
  btn.classList.remove("maj");
  prog.hidden = true;
  const enAttente = ["disponible", "telechargement", "pret", "erreur_tel"].includes(etatMaj.etat);
  $("#point-cloche").hidden = !enAttente;
  $("#notifs-vide").hidden = enAttente;
  $("#notif-maj").hidden = !enAttente;
  if (etatMaj.etat === "disponible" || etatMaj.etat === "erreur_tel") {
    btn.classList.add("maj"); t.textContent = "Mettre à jour";
    $("#notif-maj").textContent = `Mise à jour ${etatMaj.version || ""} disponible`;
  } else if (etatMaj.etat === "telechargement") {
    btn.classList.add("maj"); btn.disabled = true; t.textContent = `Téléchargement ${etatMaj.pourcent || 0} %`;
    prog.hidden = false; prog.firstElementChild.style.width = (etatMaj.pourcent || 0) + "%";
    $("#notif-maj").textContent = "Téléchargement de la mise à jour…";
  } else if (etatMaj.etat === "pret") {
    btn.classList.add("maj"); t.textContent = "Redémarrer et installer";
    $("#notif-maj").textContent = "Mise à jour prête : redémarrer";
  } else {
    t.textContent = "Jouer";
  }
}

// ------------------------------------------------------------------ notification
let toastAction = null;
function toast(titre, texte, bouton, action) {
  $("#toast-titre").textContent = titre;
  $("#toast-texte").textContent = texte;
  $("#toast-btn").hidden = !bouton;
  $("#toast-btn").textContent = bouton || "";
  toastAction = action || null;
  const el = $("#toast");
  el.hidden = false;
  el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
  clearTimeout(toast.t);
  if (!bouton) toast.t = setTimeout(() => (el.hidden = true), 3500);
}
$("#toast-btn").addEventListener("click", () => { $("#toast").hidden = true; toastAction && toastAction(); });
$("#toast-x").addEventListener("click", () => ($("#toast").hidden = true));

// ------------------------------------------------------------------ contenu
const echap = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const REGLES = [
  { id: "wiki-regles", titre: "Roleplay", c: "#2f8fd8", k: "律" },
  { id: "wiki-lexique", titre: "Lexique RP", c: "#7b4dff", k: "辞" },
  { id: "wiki-grades", titre: "Grades", c: "#2aa876", k: "階" },
  { id: "wiki-capture", titre: "Capture de points", c: "#c2483f", k: "陣" },
  { id: "wiki-commandes", titre: "Commandes", c: "#3d6bf0", k: "令" },
  { id: "wiki-metiers", titre: "Métiers et factions", c: "#b07d1f", k: "職" },
  { id: "wiki-items", titre: "Items", c: "#a0459c", k: "具" },
  { id: "wiki-aide", titre: "Besoin d'aide", c: "#4a8f9c", k: "助" },
];

const LORES = [
  { titre: "L'histoire", c: "#c7a6ff", k: "史", wiki: "wiki-lore" },
  { titre: "Pourfendeurs", c: "#7fb0ff", k: "刃", html: `<h3>Pourfendeurs</h3><p>Formés à l'un des huit Souffles, ils protègent les villages et traquent ce qui se cache la nuit. Gravis les rangs jusqu'au titre de Pilier.</p><h4>Les grades</h4><p>Aspirant · Mizunoto · Kanoto · Tsuchinoto · Hinoto · Hinoe · Kinoe · Pilier</p>` },
  { titre: "Démons", c: "#ff5a6e", k: "鬼", html: `<h3>Démons</h3><p>Nés du sang, ils maîtrisent un pouvoir sanguinaire unique. Dévore, grandis, et peut-être qu'un jour une Lune te sera confiée.</p><h4>Les rangs</h4><p>Jeune démon · Rang E · Rang C · Rang A · Rang S · Rang Z · Lune Inférieure · Lune Supérieure</p>` },
  { titre: "Les Souffles", c: "#3fb6e8", k: "呼", html: `<h3>Les huit Souffles</h3><h4>Eau</h4><p>Fluide et adaptable, la voie la plus enseignée.</p><h4>Flamme</h4><p>Frontal, brûlant, sans retenue.</p><h4>Fleur</h4><p>Précis et gracieux, dérivé de l'Eau.</p><h4>Foudre</h4><p>Une seule frappe, plus vite que l'œil.</p><h4>Bête</h4><p>Instinctif, sauvage, imprévisible.</p><h4>Son</h4><p>Le rythme et l'explosion au service de la lame.</p><h4>Vent</h4><p>Tranchant et violent comme une rafale.</p><h4>Amour</h4><p>Souple, rapide, déroutant.</p>` },
  { titre: "Pouvoirs sanguinaires", c: "#b3001b", k: "血", html: `<h3>Pouvoirs sanguinaires</h3><h4>Flamme Rose</h4><p>Un feu qui ne réchauffe personne.</p><h4>Ballon</h4><p>Des projectiles qui ne s'arrêtent jamais.</p><h4>Flèche</h4><p>Contrôler les directions, piéger l'ennemi.</p><h4>Fil</h4><p>Des fils plus tranchants que l'acier.</p><h4>Soryu</h4><p>La puissance d'un dragon.</p><h4>Sang</h4><p>Le sang lui-même devient une arme.</p>` },
  { titre: "Lunes", c: "#e8d27a", k: "月", html: `<h3>Les Lunes</h3><p>Les démons les plus puissants reçoivent une Lune : six Lunes Inférieures et six Lunes Supérieures, douze places à conquérir.</p>` },
];

let WIKI = null;
function article(id) {
  const a = WIKI && WIKI.getElementById(id);
  if (!a) return "<p>Contenu indisponible.</p>";
  const c = a.cloneNode(true);
  c.querySelectorAll("script, iframe, form, button").forEach((x) => x.remove());
  c.querySelectorAll("[onclick], [onload]").forEach((x) => { x.removeAttribute("onclick"); x.removeAttribute("onload"); });
  c.querySelectorAll("a[href^='#']").forEach((x) => x.removeAttribute("href"));
  return c.innerHTML;
}

async function chargerContenu() {
  if (chargerContenu.fait) return;
  chargerContenu.fait = true;

  WIKI = new DOMParser().parseFromString(await H.wiki(), "text/html");

  // règlement
  const cr = $("#cartes-reglement");
  cr.innerHTML = REGLES.map((r, i) => `<button class="carte carte-num teinte" style="--c:${r.c}" data-regle="${r.id}"><span class="num">${i + 1}</span><h3>${r.titre}</h3><span class="kanji-ill">${r.k}</span></button>`).join("");
  cr.addEventListener("click", (e) => { const b = e.target.closest("[data-regle]"); if (b) lire(surligner(article(b.dataset.regle))); });
  $("#recherche-regle").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$("[data-regle]").forEach((b) => {
      const txt = (b.textContent + " " + (WIKI.getElementById(b.dataset.regle)?.textContent || "")).toLowerCase();
      b.hidden = q && !txt.includes(q);
    });
  });

  // lore
  const cl = $("#cartes-lore");
  cl.innerHTML = LORES.map((l, i) => `<button class="carte carte-num lore-carte" style="--c:${l.c}" data-lore="${i}"><span class="num">${i + 1}</span><h3>${l.titre}</h3><span class="kanji-ill">${l.k}</span></button>`).join("");
  cl.addEventListener("click", (e) => { const b = e.target.closest("[data-lore]"); if (!b) return; const l = LORES[b.dataset.lore]; lire(l.wiki ? article(l.wiki) : l.html); });

  // actus et patch notes
  const actus = await H.actus();
  $("[data-accroche]").textContent = actus.accroche || "";
  const kanjis = ["新", "志", "夜"];
  $("#cartes-accueil").innerHTML = (actus.cartes || []).slice(0, 3).map((c, i) => `
    <button class="carte carte-actu" data-vers="${echap(c.page)}"><h3>${echap(c.titre)}</h3>${c.grand ? `<span class="actu-grand">${grandTexte(c.grand)}</span>` : ""}<span class="kanji-ill">${kanjis[i]}</span></button>`).join("");
  const patchs = actus.patchs || [];
  $("#cartes-patchs").innerHTML = patchs.map((p, i) => `
    <div class="patch" data-patch="${i}">
      <div class="patch-vignette"><span>${i === 0 ? "NOUVEAU" : "DAILYPATCH"}</span><svg viewBox="0 0 24 24"><path d="M14.6 3.4l6 6-11.2 11.2-6-6z"/></svg></div>
      <div class="patch-tete"><h3>${echap(p.titre)}</h3><small><b>M.A.J</b> : ${echap(p.date)}</small></div>
      <p>${echap(p.resume)}</p>
    </div>`).join("");
  $("#cartes-patchs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-patch]"); if (!b) return;
    const p = patchs[b.dataset.patch];
    lire(`<h3>${echap(p.titre)} <small style="font-size:15px;color:var(--texte-3)">${echap(p.date)}</small></h3><p>${echap(p.resume)}</p><ul>${(p.details || []).map((d) => `<li>${echap(d)}</li>`).join("")}</ul>`);
  });
}
function grandTexte(t) {
  const m = String(t).match(/^(\S+)\s+(.*)$/);
  return m ? `<b>${echap(m[1])}</b>${echap(m[2])}` : echap(t);
}
function surligner(html) {
  const q = $("#recherche-regle").value.trim();
  if (q.length < 2) return html;
  const d = document.createElement("div");
  d.innerHTML = html;
  const marche = (n) => {
    if (n.nodeType === 3) {
      const i = n.data.toLowerCase().indexOf(q.toLowerCase());
      if (i >= 0) { const m = document.createElement("mark"); const r = n.splitText(i); r.splitText(q.length); m.textContent = r.data; r.replaceWith(m); }
    } else if (n.nodeType === 1 && n.tagName !== "MARK") [...n.childNodes].forEach(marche);
  };
  marche(d);
  return d.innerHTML;
}

// ------------------------------------------------------------------ candidature staff
$("#form-staff").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("#form-msg");
  if (!CONFIG.candidaturesActives) {
    msg.className = "form-msg ko";
    msg.textContent = "L'envoi depuis le launcher n'est pas encore activé : postule sur le Discord.";
    H.ouvrir(CONFIG.discord);
    return;
  }
  const f = new FormData(e.target);
  const c = Object.fromEntries(f.entries());
  c.steamid = profil?.steamid; c.nomSteam = profil?.nom;
  const b = e.target.querySelector("button[type=submit]");
  b.disabled = true; msg.className = "form-msg"; msg.textContent = "Envoi…";
  const r = await H.envoyerCandidature(c);
  b.disabled = false;
  if (r.ok) { msg.className = "form-msg ok"; msg.textContent = "Candidature envoyée ! L'équipe te répondra sur Discord."; e.target.reset(); }
  else { msg.className = "form-msg ko"; msg.textContent = "L'envoi a échoué, réessaie plus tard ou passe par le Discord."; }
});

demarrer();

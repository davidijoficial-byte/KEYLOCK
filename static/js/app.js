const $ = (id) => document.getElementById(id);
const profiles = { david: "David", jorge: "Jorge" };
let activeProfile = null;
let vaultItems = [];
let vaultKey = null;
let vaultSalt = null;

function showView(name) {
  ["home", "unlock", "vault"].forEach(id => $(id).classList.toggle("hidden", id !== name));
}
function bytesToBase64(bytes) {
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary);
}
function base64ToBytes(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
async function deriveKey(passphrase, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}
async function encryptVault() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(vaultItems));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey, plain);
  return bytesToBase64(new Uint8Array([...iv, ...new Uint8Array(encrypted)]));
}
async function decryptVault(ciphertext) {
  const bytes = base64ToBytes(ciphertext);
  const iv = bytes.slice(0, 12);
  const data = bytes.slice(12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, vaultKey, data);
  const parsed = JSON.parse(new TextDecoder().decode(plain));
  if (!Array.isArray(parsed)) throw new Error("Formato de bóveda no válido");
  return parsed;
}
async function persistVault() {
  const response = await fetch(`/api/vault/${activeProfile}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ salt: bytesToBase64(vaultSalt), ciphertext: await encryptVault() })
  });
  if (!response.ok) throw new Error("No se pudo guardar la bóveda");
}
async function openProfile(profile) {
  activeProfile = profile;
  $("unlock-title").textContent = "Hola, " + profiles[profile];
  $("unlock-error").textContent = "";
  $("master-password").value = "";
  $("unlock-submit").textContent = "Desbloquear bóveda →";
  showView("unlock");
  $("master-password").focus();
}
document.querySelectorAll("[data-profile]").forEach(button => button.addEventListener("click", () => openProfile(button.dataset.profile)));
$("back-home").addEventListener("click", () => showView("home"));
$("unlock-form").addEventListener("submit", async event => {
  event.preventDefault();
  const passphrase = $("master-password").value;
  if (passphrase.length < 12) {
    $("unlock-error").textContent = "Usa una frase maestra de al menos 12 caracteres.";
    return;
  }
  $("unlock-submit").disabled = true;
  $("unlock-error").textContent = "Preparando cifrado…";
  try {
    const response = await fetch(`/api/vault/${activeProfile}`);
    const data = await response.json();
    if (!data.exists) {
      vaultSalt = crypto.getRandomValues(new Uint8Array(16));
      vaultKey = await deriveKey(passphrase, vaultSalt);
      vaultItems = [];
      await persistVault();
    } else {
      vaultSalt = base64ToBytes(data.salt);
      vaultKey = await deriveKey(passphrase, vaultSalt);
      vaultItems = await decryptVault(data.ciphertext);
    }
    $("vault-title").textContent = "Bóveda de " + profiles[activeProfile];
    renderEntries();
    showView("vault");
  } catch (error) {
    $("unlock-error").textContent = "No se pudo desbloquear. Comprueba tu frase maestra.";
    vaultKey = null;
  } finally {
    $("unlock-submit").disabled = false;
  }
});
function renderEntries() {
  const query = $("search").value.trim().toLowerCase();
  const filtered = vaultItems.filter(item => [item.title, item.username, item.url].join(" ").toLowerCase().includes(query));
  $("entry-count").textContent = vaultItems.length;
  $("entries").innerHTML = "";
  $("empty-state").classList.toggle("hidden", vaultItems.length > 0);
  filtered.forEach((item, index) => {
    const realIndex = vaultItems.indexOf(item);
    const card = document.createElement("article");
    card.className = "entry";
    const icon = document.createElement("div"); icon.className = "entry-icon"; icon.textContent = (item.title || "?").slice(0,1).toUpperCase();
    const main = document.createElement("div"); main.className = "entry-main";
    const title = document.createElement("strong"); title.textContent = item.title;
    const sub = document.createElement("small"); sub.textContent = item.username || item.url || "Acceso guardado";
    main.append(title, sub);
    const actions = document.createElement("div"); actions.className = "entry-actions";
    const copy = document.createElement("button"); copy.type = "button"; copy.textContent = "Copiar";
    copy.addEventListener("click", async () => { try { await navigator.clipboard.writeText(item.password); copy.textContent = "✓"; setTimeout(() => copy.textContent = "Copiar", 1200); } catch { alert("No se pudo copiar. Comprueba los permisos del navegador."); } });
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", "Eliminar " + item.title);
    remove.addEventListener("click", async () => { if (confirm("¿Eliminar " + item.title + "?")) { vaultItems.splice(realIndex,1); await persistVault(); renderEntries(); } });
    actions.append(copy, remove); card.append(icon, main, actions); $("entries").append(card);
  });
}
$("search").addEventListener("input", renderEntries);
function showModal() { $("entry-modal").classList.remove("hidden"); $("entry-title").focus(); }
function hideModal() { $("entry-modal").classList.add("hidden"); $("entry-form").reset(); }
$("add-button").addEventListener("click", showModal);
$("empty-add").addEventListener("click", showModal);
$("close-modal").addEventListener("click", hideModal);
$("entry-modal").addEventListener("click", event => { if (event.target === $("entry-modal")) hideModal(); });
$("generate-password").addEventListener("click", () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_";
  const values = crypto.getRandomValues(new Uint32Array(24));
  $("entry-password").value = Array.from(values, value => chars[value % chars.length]).join("");
  $("entry-password").type = "text";
});
$("entry-form").addEventListener("submit", async event => {
  event.preventDefault();
  const item = {
    id: crypto.randomUUID(), title: $("entry-title").value.trim(),
    username: $("entry-username").value.trim(), password: $("entry-password").value,
    url: $("entry-url").value.trim(), notes: $("entry-notes").value.trim()
  };
  if (!item.title || !item.password) return;
  vaultItems.unshift(item);
  try { await persistVault(); hideModal(); renderEntries(); }
  catch { vaultItems.shift(); alert("No se pudo guardar. Inténtalo de nuevo."); }
});
$("lock-button").addEventListener("click", lockVault);
function lockVault() {
  vaultKey = null; vaultItems = []; vaultSalt = null; activeProfile = null;
  $("search").value = ""; showView("home");
}
document.addEventListener("visibilitychange", () => { if (document.hidden && vaultKey) lockVault(); });
showView("home");

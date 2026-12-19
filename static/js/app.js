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
const PASSWORD_SETS = {
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  numbers: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/|~"
};

function secureIndex(max) {
  // Rejection sampling avoids modulo bias when selecting characters.
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const values = new Uint32Array(1);
  let value;
  do {
    crypto.getRandomValues(values);
    value = values[0];
  } while (value >= limit);
  return value % max;
}

function generateSecurePassword(target = "modal") {
  const standalone = target === "standalone";
  const ids = standalone ? {
    length: "standalone-length",
    uppercase: "standalone-uppercase",
    lowercase: "standalone-lowercase",
    numbers: "standalone-numbers",
    symbols: "standalone-symbols",
    ambiguous: "standalone-ambiguous",
    output: "standalone-password",
    strength: "standalone-strength"
  } : {
    length: "password-length",
    uppercase: "use-uppercase",
    lowercase: "use-lowercase",
    numbers: "use-numbers",
    symbols: "use-symbols",
    ambiguous: "avoid-ambiguous",
    output: "entry-password",
    strength: "password-strength"
  };

  const length = Number($(ids.length).value);
  const selectedSets = [];
  if ($(ids.uppercase).checked) selectedSets.push(PASSWORD_SETS.uppercase);
  if ($(ids.lowercase).checked) selectedSets.push(PASSWORD_SETS.lowercase);
  if ($(ids.numbers).checked) selectedSets.push(PASSWORD_SETS.numbers);
  if ($(ids.symbols).checked) selectedSets.push(PASSWORD_SETS.symbols);

  if (!selectedSets.length) {
    $(ids.strength).textContent = "Selecciona al menos un tipo de carácter";
    return;
  }

  const ambiguous = "O0Il1";
  const sets = selectedSets.map(set =>
    $(ids.ambiguous).checked
      ? [...set].filter(char => !ambiguous.includes(char)).join("")
      : set
  ).filter(Boolean);

  if (!sets.length) {
    $(ids.strength).textContent = "No hay caracteres disponibles";
    return;
  }

  const allChars = sets.join("");
  const password = [];

  // Include at least one character from each selected group.
  for (const set of sets) password.push(set[secureIndex(set.length)]);
  while (password.length < length) {
    password.push(allChars[secureIndex(allChars.length)]);
  }

  // Fisher-Yates shuffle using the browser's cryptographic random source.
  for (let i = password.length - 1; i > 0; i--) {
    const j = secureIndex(i + 1);
    [password[i], password[j]] = [password[j], password[i]];
  }

  $(ids.output).value = password.join("");
  if (!standalone) $(ids.output).type = "text";

  const entropy = Math.floor(length * Math.log2(allChars.length));
  $(ids.strength).textContent = length + " caracteres · " + entropy + " bits aprox. de entropía";
}

$("generate-password").addEventListener("click", generateSecurePassword);
$("regenerate-password").addEventListener("click", generateSecurePassword);
$("password-length").addEventListener("input", () => {
  $("password-length-value").textContent = $("password-length").value + " caracteres";
});
$("open-generator").addEventListener("click", () => {
  $("standalone-generator").classList.remove("hidden");
  $("standalone-generator").scrollIntoView({ behavior: "smooth", block: "nearest" });
  if (!$("standalone-password").value) generateSecurePassword("standalone");
});
$("close-generator").addEventListener("click", () => {
  $("standalone-generator").classList.add("hidden");
});
$("standalone-length").addEventListener("input", () => {
  $("standalone-length-value").textContent = $("standalone-length").value + " caracteres";
});
$("standalone-regenerate").addEventListener("click", () => generateSecurePassword("standalone"));
$("copy-standalone-password").addEventListener("click", async () => {
  const value = $("standalone-password").value;
  if (!value) {
    generateSecurePassword("standalone");
    return;
  }
  try {
    await navigator.clipboard.writeText(value);
    $("copy-standalone-password").textContent = "Copiada ✓";
    setTimeout(() => $("copy-standalone-password").textContent = "Copiar", 1400);
  } catch {
    $("standalone-password").select();
    $("standalone-strength").textContent = "No se pudo copiar automáticamente. Mantén pulsado para copiar.";
  }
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
  $("search").value = ""; $("standalone-password").value = ""; $("standalone-generator").classList.add("hidden"); showView("home");
}
document.addEventListener("visibilitychange", () => { if (document.hidden && vaultKey) lockVault(); });
showView("home");

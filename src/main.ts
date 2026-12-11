import "./style.css";
import { titleScreenMarkup, MenuView, views } from "./ui/title";
import {
  DEFAULT_BINDINGS,
  ACTION_LABELS,
  Action,
  Bindings,
  bindable,
  readBindings,
  keyLabel,
  JumpBuffer,
} from "./input";
import {
  Game,
  DEFAULT_NAMES,
  STEP,
  Weapon,
  WEAPONS,
  ShotPlan,
  planShots,
  clamp,
} from "./game/simulation";
import { WEAPON_IDS, QUICK_DEFAULT, CATEGORIES } from "./game/weapons";
import { planMovement, executeMove, Route } from "./game/ai";
import { Banter, voiceLine, type VoiceLine } from "./banter";
import { GameScene } from "./render/scene";
import { wormArt } from "./render/art";
import { AudioBus } from "./audio";
import { BackgroundPlanner } from "./game/planner";
import { SAVE_KEY, encodeSave, decodeSave, Theme } from "./game/save";
import { registerGameTools } from "./webmcp";

import { svg } from "./ui/icons";
import { battlefieldMarkup } from "./ui/battle";
import { preview } from "./ui/preview";
import { Lobby } from "./ui/lobby";
import type { OnlineStatus } from "./online/client";

const root = document.querySelector<HTMLDivElement>("#app")!;
root.innerHTML = battlefieldMarkup + titleScreenMarkup();

const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const dialogs = ["pause", "help", "result", "arsenal"].map((s) =>
  el<HTMLDialogElement>(`${s}-dialog`),
);
const field = el("battlefield"),
  audio = new AudioBus();
let game = new Game(1 + Math.floor(Math.random() * 999999));
const scene = new GameScene(field, el("labels"));
for (const team of [0, 1])
  el<HTMLImageElement>(`portrait-${team}`).src = wormArt(team).toDataURL();

type MatchType = "solo" | "local" | "online";
let matchType: MatchType = "solo";
const isOnline = () => matchType === "online";
const isAiTurn = () => matchType === "solo" && game.active.team === 1;
const myTurn = () =>
  matchType === "local" || game.active.team === (isOnline() ? online.team : 0);
const currentPower = () =>
  charging ? clamp(0.15 + charge / 1.55, 0.15, 1) : power;
const touchMode = matchMedia("(pointer: coarse)");
const lobby = new Lobby({
  showWaiting: () => {
    showMenuView("waiting");
  },
  cancel: () => showMenuView("home"),
  solo: () => start(randomSeed(game.seed)),
  start: (match) => {
    matchType = "online";
    start(match.seed, match);
  },
  status: connectionChanged,
  notice: (message) => {
    if (game.phase === "over") el("rematch-note").textContent = message;
    else showToast(message);
  },
});
const online = lobby.client;

function connectionChanged(status: OnlineStatus, message: string) {
  const ended = status === "left" || status === "error";
  if (status !== "playing") cancelInput();
  if (status === "opponent-away" || status === "reconnecting")
    audio.stopScene();
  if (game.phase === "over") {
    el("rematch-note").textContent = status === "playing" ? "" : message;
    el<HTMLButtonElement>("rematch-button").disabled = !online.connected;
    if (ended) el("rematch-button").hidden = true;
    return;
  }
  if (ended) {
    returnToMenu();
    showMenuView("friends");
    el("friend-notice").textContent = message;
    return;
  }
  el("connection").hidden = status === "playing";
  el("connection").textContent = message;
}

const kinds = WEAPON_IDS;
let quickSlots = [...QUICK_DEFAULT];
function buildDock(): void {
  el("weapon-dock").innerHTML =
    quickSlots
      .map(
        (kind, i) =>
          `<button class="weapon" id="quick-${i}" data-weapon="${kind}" aria-label="${WEAPONS[kind].name}" aria-pressed="false" title="${WEAPONS[kind].hint}"><span class="key">${i + 1}</span><span class="stock" id="quick-stock-${i}"></span><img src="${scene.icons[kind]}" alt="" /><span class="weapon-name">${WEAPONS[kind].short}</span></button>`,
      )
      .join("") +
    `<button class="arsenal-button" id="arsenal-button" aria-label="Open arsenal" aria-controls="arsenal-dialog" aria-expanded="false" title="Full arsenal (${keyLabel(bindings.arsenal)})">${svg("kit")}<strong>ARSENAL</strong><small>${keyLabel(bindings.arsenal)} · ${kinds.length} ITEMS</small></button><button class="skip-button" id="skip-button" aria-label="End turn" title="End turn">${svg("skip")}<small>SKIP</small></button>`;
  quickSlots.forEach(
    (kind, i) => (el(`quick-${i}`).onclick = () => selectWeapon(kind)),
  );
  el("arsenal-button").onclick = openArsenal;
  el("skip-button").onclick = () => {
    if (canAct()) {
      if (isOnline()) online.skip();
      else game.endTurn();
      cancelInput();
    }
  };
}

const backgroundPlanner = new BackgroundPlanner();
let workerPending = false;
let bindings: Bindings = { ...DEFAULT_BINDINGS };
let bindingCapture: Action | null = null;
let theme: Theme = "garden";

let checkpointTurn = -1;
let running = false,
  paused = false,
  weapon: Weapon = "rocket",
  angle = -Math.PI / 4,
  power = 0.7,
  charging = false,
  charge = 0;
let target = { x: 360, y: 455 },
  pointerKnown = false,
  keys = new Set<string>(),
  dragging = false,
  dragX = 0,
  dragY = 0;
let accumulator = 0,
  lastTime = 0,
  lastHud = 0,
  lastTurn = -1;
let planner: Generator<ShotPlan, ShotPlan> | null = null,
  aiBest: ShotPlan | null = null,
  aiReady = false,
  aiAge = 0,
  aiAim = -Math.PI * 0.75;
let aiRoute: Route | null = null,
  aiRouteIndex = 0,
  aiRetreat: Route | null = null,
  aiRetreatIndex = 0;
let arsenalOpen = false,
  arsenalCategory = "All";
let banter = new Banter();
const jumpInput = new JumpBuffer();
let toastUntil = 0;
let menuView: MenuView = "home";
let helpReturn: "pause" | "game" = "game";
let resultShown = false,
  wasHidden = false;

function storeSettings(): void {
  try {
    localStorage.setItem(
      "burrow-settings-v1",
      JSON.stringify({
        muted: audio.muted,
        voices: audio.voicesEnabled,
        voiceVolume: audio.voiceVolume,
        voicePitch: audio.voicePitch,
        effectsVolume: audio.effectsVolume,
        musicVolume: audio.musicVolume,
        reduced: scene.reducedMotion,
        bindings,
      }),
    );
  } catch {
    /* Storage is optional for a local match. */
  }
}
scene.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
try {
  const saved = JSON.parse(localStorage.getItem("burrow-settings-v1") ?? "{}");
  bindings = readBindings(saved.bindings);
  audio.setMuted(saved.muted === true);
  audio.setVoices(saved.voices !== false);
  audio.setVoicePitch(saved.voicePitch);
  audio.setEffectsVolume(saved.effectsVolume);
  audio.setMusicVolume(saved.musicVolume);
  audio.setVoiceVolume(
    typeof saved.voiceVolume === "number" ? saved.voiceVolume : 0.7,
  );
  scene.reducedMotion =
    typeof saved.reduced === "boolean" ? saved.reduced : scene.reducedMotion;
} catch {}
function syncSettings(): void {
  el("sound-button").innerHTML = svg(audio.muted ? "muted" : "sound");
  el("sound-button").setAttribute(
    "aria-label",
    audio.muted ? "Enable sound" : "Mute sound",
  );
  el<HTMLInputElement>("sound-setting").checked = !audio.muted;
  el<HTMLInputElement>("voice-setting").checked = audio.voicesEnabled;
  el<HTMLInputElement>("voice-pitch").value = String(
    Math.round(audio.voicePitch * 100),
  );
  el("pitch-value").textContent = Math.round(audio.voicePitch * 100) + "%";
  el<HTMLInputElement>("voice-volume").value = String(
    Math.round(audio.voiceVolume * 100),
  );
  el<HTMLInputElement>("effects-volume").value = String(
    Math.round(audio.effectsVolume * 100),
  );
  el<HTMLInputElement>("music-volume").value = String(
    Math.round(audio.musicVolume * 100),
  );
  for (const id of ["test-steps", "test-pear"])
    el<HTMLButtonElement>(id).disabled = audio.muted || !audio.effectsVolume;
  el("title-sound").innerHTML = svg(audio.muted ? "muted" : "sound");
  el("title-sound").setAttribute(
    "aria-label",
    audio.muted ? "Enable sound" : "Mute sound",
  );
  document.documentElement.classList.toggle("reduced", scene.reducedMotion);
  el<HTMLButtonElement>("test-voice").disabled =
    audio.muted || !audio.voicesEnabled || !audio.voiceVolume;
  el("voice-note").textContent = audio.muted
    ? "Turn on sound to listen."
    : !audio.voicesEnabled
      ? "Voices off. Captions stay on."
      : !audio.voiceVolume
        ? "Raise the voice volume to listen."
        : "Preview the crew and their sound effects.";
  el<HTMLInputElement>("motion-setting").checked = scene.reducedMotion;
}
syncSettings();
// In a guest tab reached by link the first gesture may happen after play starts.
for (const event of ["pointerdown", "keydown"]) {
  window.addEventListener(
    event,
    () => {
      if (!audio.muted) audio.unlock();
    },
    { capture: true, once: true },
  );
}
// Use short audio cues only after a gesture and respect the master mute.
el("title-screen").addEventListener(
  "click",
  (event) => {
    const button = (event.target as Element).closest("button");
    if (!button || button.id === "title-sound" || button.id.startsWith("test-"))
      return;
    audio.menuCue(button.id === "menu-back" || button.id === "wait-cancel");
  },
  true,
);
el("menu-overlay").onclick = (event) => {
  if (event.target === el("menu-overlay")) showMenuView("home");
};
function closeDialogs(): void {
  dialogs.forEach((d) => d.close());
  arsenalOpen = false;
  el("arsenal-button")?.setAttribute("aria-expanded", "false");
}
function cancelInput(): void {
  if (isOnline()) online.stop();
  if (bindingCapture) {
    bindingCapture = null;
    renderBindings();
    el("binding-note").textContent =
      "Control change cancelled. Select a control to try again.";
  }
  keys.clear();
  jumpInput.clear();
  charging = false;
  charge = 0;
  dragging = false;
  accumulator = 0;
}
function updatePreview() {
  const seed = el<HTMLInputElement>("seed-input");
  if (seed.validity.valid)
    el("preview-name").textContent = preview(
      el<HTMLCanvasElement>("map-preview"),
      Number(seed.value),
      el<HTMLSelectElement>("theme-input").value as Theme,
    );
}

function showMenuView(view: MenuView): void {
  const previous = menuView;
  if (previous === "options") audio.stopScene();
  if (previous === "waiting" && view !== "waiting") lobby.leave();
  cancelInput();
  menuView = view;
  for (const name of views) el(`menu-${name}`).hidden = name !== view;
  el("menu-overlay").hidden = view === "home";
  el("menu-tools").hidden = view !== "home";
  el("menu-overlay").scrollTop = 0;
  if (view === "options") {
    el("menu-options-body").append(el("settings-content"));
    syncSettings();
  } else if (view === "help") {
    el("menu-help-body").append(el("help-content"));
  } else if (view === "play") updatePreview();
  else if (view === "friends") el("friend-notice").textContent = "";
  if (view === "home") {
    if (previous !== "home")
      el(
        {
          options: "options-button",
          play: "play-button",
          friends: "friends-button",
          help: "start-help",
          waiting: "quick-button",
        }[previous],
      ).focus({ preventScroll: true });
  } else {
    const heading = el(view === "help" ? "help-title" : `menu-${view}-title`);
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
function returnToMenu(): void {
  if (isOnline()) lobby.leave();
  matchType = "solo";
  running = false;
  paused = false;
  backgroundPlanner.cancel();
  workerPending = false;
  planner = null;
  cancelInput();
  audio.suspend();
  scene.stopSpeaking();
  closeDialogs();
  el("game-shell").hidden = true;
  el("game-shell").inert = true;
  el("title-screen").hidden = false;
  el("title-screen").inert = false;
  refreshContinue();
  showMenuView("home");
}
function pause(): void {
  if (!running || game.phase === "over") return;
  paused = true;
  cancelInput();
  audio.suspend();
  scene.stopSpeaking();
  syncSettings();
  closeDialogs();
  el("pause-settings").append(el("settings-content"));
  el<HTMLDialogElement>("pause-dialog").showModal();
}
function resume(): void {
  audio.stopScene();
  closeDialogs();
  paused = false;
  cancelInput();
  audio.unlock();
  field.querySelector("canvas")?.focus();
}
function showHelp(): void {
  if (!running) {
    showMenuView("help");
    return;
  }
  helpReturn = paused ? "pause" : "game";
  paused = true;
  cancelInput();
  audio.suspend();
  scene.stopSpeaking();
  closeDialogs();
  el("help-dialog-body").append(el("help-content"));
  el<HTMLDialogElement>("help-dialog").showModal();
}
function closeHelp(): void {
  if (!running) {
    showMenuView("home");
    return;
  }
  el<HTMLDialogElement>("help-dialog").close();
  if (helpReturn === "pause") el<HTMLDialogElement>("pause-dialog").showModal();
  else resume();
}
function showToast(text: string): void {
  el("toast").textContent = text;
  toastUntil = performance.now() + 2300;
  el("toast").classList.add("show");
}
function say({ actor, line, url }: VoiceLine): void {
  const worm = game.worms.find((w) => w.id === actor);
  if (!worm) return;
  const name = document.createElement("b");
  name.textContent = worm.name;
  el("banter").replaceChildren(name, document.createTextNode(" " + line));
  if (game.phase === "over")
    el("result-quip").textContent = worm.name + " · “" + line + "”";
  scene.speak(actor, line);
  audio.speak(line, actor, url);
}
function describeItem(kind: Weapon): void {
  const def = WEAPONS[kind];
  const stock = game.inventory[game.active.team][kind];
  const availability =
    stock === 0
      ? "Out of ammo"
      : kind === "medkit" && game.active.hp >= 100
        ? "Already at full health"
        : touchMode.matches
          ? "Tap to equip"
          : "Click or press Enter to equip";
  el("arsenal-detail").innerHTML =
    `<div class="detail-title"><img src="${scene.icons[kind]}" alt="" /><div><strong>${def.name}</strong><small>${availability}</small></div></div><span>${def.damage} <i>·</i> ${def.range}</span><p>${def.hint}</p>`;
}
function renderArsenal(): void {
  const query = el<HTMLInputElement>("arsenal-search")
    .value.trim()
    .toLowerCase();
  const visible = kinds.filter(
    (k) =>
      (arsenalCategory === "All" || WEAPONS[k].category === arsenalCategory) &&
      `${WEAPONS[k].name} ${WEAPONS[k].short} ${WEAPONS[k].hint}`
        .toLowerCase()
        .includes(query),
  );
  el("arsenal-count").textContent = `${visible.length} / ${kinds.length}`;
  el("arsenal-grid").innerHTML = visible.length
    ? CATEGORIES.map((category) => {
        const items = visible.filter((k) => WEAPONS[k].category === category);
        if (!items.length) return "";
        return `<section class="arsenal-group" aria-label="${category}"><h3>${category}</h3><div class="arsenal-row">${items
          .map((k) => {
            const def = WEAPONS[k],
              stock = game.inventory[game.active.team][k];
            const unavailable =
              stock === 0 || (k === "medkit" && game.active.hp >= 100);
            const slot = quickSlots.indexOf(k);
            return `<button class="arsenal-item ${k === weapon ? "selected" : ""}" data-item="${k}" aria-label="${def.name}, ${stock < 0 ? "unlimited" : stock} ammo${unavailable ? ", unavailable" : ""}" aria-disabled="${unavailable}" aria-pressed="${k === weapon}" style="--item-color:${def.color}">${slot >= 0 ? `<span class="item-key">${slot + 1}</span>` : ""}<span class="item-ammo">${stock < 0 ? "∞" : stock}</span><img src="${scene.icons[k]}" alt="" /><strong>${def.short}</strong></button>`;
          })
          .join("")}</div></section>`;
      }).join("")
    : '<p class="arsenal-empty">No matching equipment.<br>Try another name or category.</p>';
  if (visible.length)
    describeItem(visible.includes(weapon) ? weapon : visible[0]);
  else
    el("arsenal-detail").textContent =
      "Try another search, or choose All to browse the full kit.";
}
function openArsenal(): void {
  if (!canAct()) return;
  arsenalOpen = true;
  cancelInput();
  audio.suspend();
  scene.stopSpeaking();
  arsenalCategory = "All";
  el<HTMLSelectElement>("arsenal-category").value = "All";
  el<HTMLInputElement>("arsenal-search").value = "";
  renderArsenal();
  describeItem(weapon);
  el("arsenal-foot").textContent = isOnline()
    ? "Online match · the clock is running"
    : "Turn paused · pick an item to equip it";
  el<HTMLDialogElement>("arsenal-dialog").showModal();
  el("arsenal-button").setAttribute("aria-expanded", "true");
  el("arsenal-grid")
    .querySelector<HTMLButtonElement>(`[data-item="${weapon}"]`)
    ?.focus();
}
function closeArsenal(): void {
  el<HTMLDialogElement>("arsenal-dialog").close();
  arsenalOpen = false;
  el("arsenal-button").setAttribute("aria-expanded", "false");
  cancelInput();
  audio.unlock();
  gameCanvas.focus();
}
function randomSeed(previous: number): number {
  let seed = 1 + Math.floor(Math.random() * 999995);
  if (seed % 4 === previous % 4) seed++;
  return seed;
}
function start(
  seed = Number(el<HTMLInputElement>("seed-input").value),
  restored?: Game,
  mode: "skirmish" | "practice" = restored?.mode ?? "skirmish",
): void {
  if (!isOnline() && menuView === "waiting") lobby.leave();
  menuView = "home";
  aiRoute = aiRetreat = null;
  quickSlots = [...QUICK_DEFAULT];
  buildDock();
  el("connection").hidden = true;
  el("rematch-note").textContent = "";
  el("rematch-button").hidden = false;
  el<HTMLButtonElement>("rematch-button").disabled = false;
  for (const id of ["restart-button", "new-button", "result-new"])
    el(id).hidden = isOnline();
  el("pause-title").textContent = isOnline() ? "Game menu" : "Paused";
  el("menu-button").textContent = isOnline() ? "Leave room" : "Main menu";
  el("pause-button").setAttribute(
    "aria-label",
    isOnline() ? "Game menu" : "Pause game",
  );
  closeDialogs();
  backgroundPlanner.cancel();
  workerPending = false;
  planner = null;
  aiBest = null;
  aiReady = false;
  checkpointTurn = -1;
  theme = isOnline()
    ? "garden"
    : (el<HTMLSelectElement>("theme-input").value as Theme);
  scene.setTheme(theme);
  audio.stopScene();
  game =
    restored ??
    new Game(
      clamp(Math.floor(Number.isFinite(seed) ? seed : 41823), 1, 999999),
      {
        mode,
        teamSize: mode === "practice" ? 2 : 3,
        names: DEFAULT_NAMES.map((names, team) =>
          names
            .slice(0, 3)
            .map(
              (_, index) => el<HTMLInputElement>(`name-${team}-${index}`).value,
            ),
        ),
      },
    );
  if (!isOnline())
    for (const w of game.worms) {
      const input = el<HTMLInputElement>(
        `name-${w.team}-${w.id % game.teamSize}`,
      );
      if (input) input.value = w.name;
    }
  buildTeamBars();
  running = true;
  el("title-screen").hidden = true;
  el("title-screen").inert = true;
  el("game-shell").hidden = false;
  el("game-shell").inert = false;
  el("pause-settings").append(el("settings-content"));
  el("help-dialog-body").append(el("help-content"));
  paused = false;
  resultShown = false;
  el("result-quip").textContent = "";
  lastTurn = -1;
  banter = new Banter();
  weapon = "rocket";
  angle = -Math.PI / 4;
  power = 0.7;
  target = { x: game.active.x + 80, y: game.active.y - 10 };
  pointerKnown = false;
  cancelInput();
  overview = false;
  scene.reset();
  if (!navigator.userActivation || navigator.userActivation.hasBeenActive)
    audio.unlock();
  el("match-location").textContent = isOnline()
    ? `Room ${online.code} · The turn clock keeps running`
    : `${game.terrain.layout} · Map ${game.seed}`;
  if (!isOnline()) el<HTMLInputElement>("seed-input").value = String(game.seed);
  field.classList.add("playing");
  el("banter").classList.remove("show");
  el("banter").replaceChildren();
  el("toast").classList.remove("show");
  field.querySelector("canvas")?.focus();
  checkpoint();
  updateHud();
}
function selectWeapon(next: Weapon): void {
  if (!canAct()) return;
  gameCanvas.focus();
  audio.itemCue(next);
  weapon = next;
  charging = false;
  charge = 0;
  if (WEAPONS[next].mode === "place" && !pointerKnown)
    target = {
      x: game.active.x + game.active.facing * 74,
      y: game.active.y - 17,
    };
  updateHud();
}
function canAct(): boolean {
  return (
    running &&
    (!isOnline() || online.connected) &&
    !paused &&
    !arsenalOpen &&
    myTurn() &&
    game.active.hp > 0 &&
    game.phase === "aim"
  );
}
function beginCharge(): void {
  if (!canAct()) return;
  charging = true;
  charge = 0;
  audio.unlock();
}
function fire(): void {
  if (!charging) return;
  charging = false;
  if (!canAct()) return;
  const amount = charge < 0.09 ? power : clamp(0.15 + charge / 1.55, 0.15, 1);
  if (
    WEAPONS[weapon].mode === "place" &&
    !game.canPlace(weapon, target.x, target.y).valid
  ) {
    showToast(game.canPlace(weapon, target.x, target.y).reason);
    return;
  }
  if ((isOnline() ? online : game).attack(weapon, angle, amount, target)) {
    power = amount;
    cancelInput();
  } else showToast("That item is not available.");
}
function startAi(): void {
  backgroundPlanner.cancel();
  workerPending = false;
  planner = null;
  aiRoute = planMovement(game);
  aiRouteIndex = 0;
  aiRetreat = null;
  aiRetreatIndex = 0;
  aiBest = null;
  aiReady = false;
  aiAge = 0;
  aiAim = -Math.PI * 0.75;
}
function updateAi(dt: number): void {
  if (game.active.team !== 1 || game.phase !== "aim") return;
  if (aiRoute && aiRouteIndex < aiRoute.commands.length) return;
  if (!game.active.grounded) return;
  if (!planner && !aiReady && !workerPending) {
    workerPending = true;
    backgroundPlanner.start(
      game,
      (plan, done) => {
        aiBest = plan;
        aiReady = done;
        if (done) workerPending = false;
      },
      () => {
        workerPending = false;
        planner = planShots(game);
      },
    );
  }
  if (aiAge > 3 && workerPending && !aiBest) {
    backgroundPlanner.cancel();
    workerPending = false;
    planner = planShots(game);
  }
  aiAge += dt;
  if (planner && !aiReady) {
    const deadline = performance.now() + 4;
    while (performance.now() < deadline) {
      const item = planner.next();
      aiBest = item.value;
      if (item.done) {
        aiReady = true;
        planner = null;
        break;
      }
    }
  }
  if (aiBest) {
    const difference = Math.atan2(
      Math.sin(aiBest.angle - aiAim),
      Math.cos(aiBest.angle - aiAim),
    );
    aiAim += difference * Math.min(1, dt * 4);
  }
  if (aiBest && ((aiAge > 1.35 && aiReady) || aiAge > 5)) {
    backgroundPlanner.cancel();
    workerPending = false;
    planner = null;
    // Small fixed policy error; no trajectory correction or altered damage.
    const aimError = (game.random() - 0.5) * 0.018;
    const powerError = (game.random() - 0.5) * 0.012;
    const attacked = game.attack(
      aiBest.weapon,
      aiBest.angle + aimError,
      clamp(aiBest.power + powerError, 0.15, 1),
      aiBest.target,
    );
    if (attacked) {
      aiRetreat = planMovement(game, true);
      aiRetreatIndex = 0;
    } else game.endTurn();
  } else if (aiAge > 5.0) {
    backgroundPlanner.cancel();
    workerPending = false;
    game.endTurn();
    planner = null;
  }
}
function updateHud(): void {
  for (const w of game.worms) el(`hp-${w.id}`).style.width = `${w.hp}%`;
  [0, 1].forEach(
    (team) =>
      (el(`team-hp-${team}`).textContent = String(
        game.worms
          .filter((w) => w.team === team)
          .reduce((sum, w) => sum + w.hp, 0),
      )),
  );
  el("wind-arrow").textContent = game.wind < 0 ? "←" : "→";
  el("wind-value").textContent = String(Math.abs(game.wind));
  el("round-label").textContent =
    `${game.mode === "practice" ? "ATTEMPT" : "ROUND"} ${String(game.round).padStart(2, "0")}${game.mode !== "practice" && game.round > game.suddenDeathRound ? " · RISING WATER" : ""}`;
  const mine = myTurn();
  const banner = el("turn-banner");
  banner.hidden = !running || game.phase === "over";
  banner.classList.toggle("blue-turn", game.active.team === 1);
  const seconds = Math.ceil(
    (game.phase === "retreat" ? game.retreatTicks : game.turnTicks) / 60,
  );
  el("timer").classList.toggle("urgent", seconds <= 10);
  el("timer").textContent =
    game.mode === "practice" && game.phase === "aim"
      ? "∞"
      : game.phase === "settle"
        ? "··"
        : String(Math.max(0, seconds)).padStart(2, "0");
  el("turn-caption").textContent =
    game.phase === "retreat"
      ? "Retreat!"
      : game.phase === "settle"
        ? "Stand back!"
        : matchType === "local"
          ? game.active.team
            ? "Blue crew"
            : "Red crew"
          : mine
            ? "Your turn"
            : isOnline()
              ? "Rival’s turn"
              : "CPU turn";
  el("turn-detail").textContent = game.active.name;
  const remote = isOnline() && !mine;
  const shownPower = remote
    ? online.aim.power
    : isAiTurn()
      ? (aiBest?.power ?? 0.7)
      : currentPower();
  const shownAngle = remote ? online.aim.angle : isAiTurn() ? aiAim : angle;
  const shownWeapon = remote
    ? online.aim.weapon
    : isAiTurn()
      ? (aiBest?.weapon ?? "rocket")
      : weapon;
  quickSlots.forEach((k, i) => {
    const b = el<HTMLButtonElement>(`quick-${i}`);
    b.disabled =
      !canAct() ||
      game.inventory[game.active.team][k] === 0 ||
      (k === "medkit" && game.active.hp >= 100);
    b.classList.toggle("selected", k === shownWeapon);
    b.setAttribute("aria-pressed", String(k === shownWeapon));
    const count = game.inventory[running ? game.active.team : 0][k];
    el(`quick-stock-${i}`).textContent = count < 0 ? "∞" : String(count);
  });
  el<HTMLButtonElement>("arsenal-button").disabled = !canAct();
  el<HTMLButtonElement>("skip-button").disabled = !canAct();
  const mode = WEAPONS[shownWeapon].mode;
  const aiming = game.phase === "aim";
  el("aim-readout").classList.toggle("no-power", mode !== "lob" || !aiming);
  el("angle-readout").hidden = !aiming || ["place", "self"].includes(mode);
  el("angle-readout").textContent =
    `${Math.round((Math.asin(-Math.sin(shownAngle)) * 180) / Math.PI)}°`;
  el("power-value").textContent = `${Math.round(shownPower * 100)}%`;
  el("power-bar").style.width = `${shownPower * 100}%`;
  el("aim-readout").classList.toggle("charging", charging);
  const tap = touchMode.matches ? "Tap" : "Click";
  const fireKey = keyLabel(bindings.fire);
  el("weapon-hint").textContent =
    game.phase === "retreat"
      ? mine
        ? "Get to cover!"
        : "Rival retreating"
      : !aiming
        ? "Watch the landing…"
        : !mine
          ? `${game.active.name} · ${WEAPONS[shownWeapon].short}`
          : mode === "place"
            ? touchMode.matches
              ? "Tap to place"
              : game.canPlace(weapon, target.x, target.y).reason
            : mode === "self"
              ? `${tap} to use ${WEAPONS[weapon].short}`
              : mode !== "lob"
                ? `${tap} to ${weapon === "shove" ? "shove" : "fire"}`
                : charging
                  ? "Release to fire!"
                  : touchMode.matches
                    ? "Hold to charge"
                    : `Hold mouse or ${fireKey} to charge`;
  for (const id of ["walk-left", "walk-right", "touch-jump"])
    el<HTMLButtonElement>(id).disabled = !mine || !game.acting;
}

function showResult(): void {
  backgroundPlanner.cancel();
  if (matchType === "solo" && game.mode === "skirmish")
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {}
  resultShown = true;
  cancelInput();
  const win = game.winner === (isOnline() ? online.team : 0);
  const draw = game.winner === -1;
  const winner = game.winner === 0 ? "Red crew" : "Blue crew";
  el("result-title").textContent = draw
    ? "It’s a draw!"
    : matchType === "local"
      ? winner + " wins!"
      : win
        ? "Victory!"
        : "Defeat!";
  el("result-copy").textContent = draw
    ? "Both crews went down together."
    : `${winner} holds the island. ${new Intl.ListFormat("en").format(game.worms.filter((w) => w.team === game.winner && w.hp > 0).map((w) => w.name))} survived the brawl.`;
  el("stat-rounds").textContent = String(game.round);
  el("stat-shots").textContent = String(game.stats.shots);
  el("stat-craters").textContent = String(game.stats.craters);
  closeDialogs();
  el<HTMLDialogElement>("result-dialog").showModal();
}

el("friends-button").onclick = () => showMenuView("friends");
el("local-button").onclick = () => {
  matchType = "local";
  start(randomSeed(game.seed));
};
el("seed-input").oninput = updatePreview;
el("theme-input").onchange = updatePreview;
el("play-button").onclick = () => showMenuView("play");
el("options-button").onclick = () => showMenuView("options");
el("menu-back").onclick = () => showMenuView("home");
el<HTMLFormElement>("match-form").onsubmit = (event) => {
  event.preventDefault();
  start();
};
el("start-help").onclick = showHelp;
el("help-button").onclick = showHelp;
el("close-help").onclick = closeHelp;
el("help-done").onclick = closeHelp;
el("pause-button").onclick = pause;
el("resume-button").onclick = resume;
el("restart-button").onclick = () => start(game.seed, undefined, game.mode);
el("rematch-button").onclick = () => {
  if (isOnline()) online.rematch();
  else start(game.seed);
};
el("new-button").onclick = () =>
  start(randomSeed(game.seed), undefined, game.mode);
el("result-new").onclick = () => start(randomSeed(game.seed));
el("result-menu").onclick = returnToMenu;
el("title-sound").onclick = el("sound-button").onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  if (!audio.muted) audio.menuCue(false);
  if (running) gameCanvas.focus();
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("sound-setting").onchange = (e) => {
  audio.setMuted(!(e.target as HTMLInputElement).checked);
  if (!audio.muted) audio.menuCue(false);
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("motion-setting").onchange = (e) => {
  scene.reducedMotion = (e.target as HTMLInputElement).checked;
  syncSettings();
  storeSettings();
};
el("close-arsenal").onclick = closeArsenal;
el<HTMLInputElement>("arsenal-search").oninput = renderArsenal;
el<HTMLSelectElement>("arsenal-category").onchange = (e) => {
  arsenalCategory = (e.target as HTMLSelectElement).value;
  renderArsenal();
};
el("arsenal-grid").onclick = (e) => {
  const button = (e.target as HTMLElement).closest<HTMLButtonElement>(
    "[data-item]",
  );
  if (!button || button.getAttribute("aria-disabled") === "true") return;
  const next = button.dataset.item as Weapon;
  closeArsenal();
  if (!quickSlots.includes(next)) {
    quickSlots[3] = next;
    buildDock();
  }
  selectWeapon(next);
};
for (const type of ["pointerover", "focusin"])
  el("arsenal-grid").addEventListener(type, (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>(
      "[data-item]",
    );
    if (button) describeItem(button.dataset.item as Weapon);
  });
el("arsenal-grid").addEventListener("keydown", (e) => {
  const event = e as KeyboardEvent;
  const current = (event.target as HTMLElement).closest<HTMLButtonElement>(
    "[data-item]",
  );
  if (
    !current ||
    ![
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
    ].includes(event.key)
  )
    return;
  event.preventDefault();
  const buttons = [
    ...el("arsenal-grid").querySelectorAll<HTMLButtonElement>("[data-item]"),
  ];
  if (event.key === "Home" || event.key === "End") {
    (event.key === "Home" ? buttons[0] : buttons.at(-1))?.focus();
    return;
  }
  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
  const sign = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
  const origin = current.getBoundingClientRect();
  const next = buttons
    .filter((b) => b !== current)
    .map((button) => {
      const rect = button.getBoundingClientRect();
      const dx = rect.x - origin.x,
        dy = rect.y - origin.y;
      return {
        button,
        along: sign * (horizontal ? dx : dy),
        across: Math.abs(horizontal ? dy : dx),
      };
    })
    .filter((p) => p.along > 1 && (!horizontal || p.across < 4))
    .sort((a, b) =>
      horizontal ? a.along - b.along : a.along - b.along || a.across - b.across,
    )[0];
  next?.button.focus();
});
el("arsenal-dialog").addEventListener("contextmenu", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  closeArsenal();
});
el("arsenal-dialog").addEventListener("click", (e) => {
  if (e.target !== el("arsenal-dialog")) return;
  const rect = el("arsenal-dialog").getBoundingClientRect();
  if (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  )
    closeArsenal();
});
const samples = [
  voiceLine("miss", 0, 0),
  voiceLine("jump", 1, 1),
  voiceLine("friendly", 2, 2),
  voiceLine("hurt", 0, 3),
  voiceLine("skip", 3, 4),
  voiceLine("turn", 0, 5),
];
let sampleIndex = 0;
function audition(sample: VoiceLine) {
  const name = DEFAULT_NAMES[Math.floor(sample.actor / 3)][sample.actor % 3];
  el("voice-note").textContent = name + " · “" + sample.line + "”";
  audio.unlock();
  audio.stopScene();
  audio.speak(sample.line, sample.actor, sample.url);
}
el("test-voice").onclick = () =>
  audition(samples[sampleIndex++ % samples.length]);
el<HTMLInputElement>("voice-pitch").oninput = (e) => {
  audio.setVoicePitch(Number((e.target as HTMLInputElement).value) / 100);
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("voice-pitch").onchange = () => {
  if (!el<HTMLButtonElement>("test-voice").disabled)
    audition(samples[Math.max(0, sampleIndex - 1) % samples.length]);
};
for (const kind of ["steps", "pear"] as const) {
  el("test-" + kind).onclick = () => {
    el("voice-note").textContent =
      kind === "steps"
        ? "Pip · A little wiggle"
        : "Choir Pear · The grand finale";
    audio.preview(kind);
  };
}
el<HTMLInputElement>("effects-volume").oninput = (e) => {
  audio.setEffectsVolume(Number((e.target as HTMLInputElement).value) / 100);
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("music-volume").oninput = (e) => {
  audio.setMusicVolume(Number((e.target as HTMLInputElement).value) / 100);
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("voice-volume").oninput = (e) => {
  audio.setVoiceVolume(Number((e.target as HTMLInputElement).value) / 100);
  syncSettings();
  storeSettings();
};
el<HTMLInputElement>("voice-setting").onchange = (e) => {
  audio.setVoices((e.target as HTMLInputElement).checked);
  syncSettings();
  storeSettings();
};
el("shuffle-seed").onclick = () => {
  const input = el<HTMLInputElement>("seed-input");
  input.value = String(randomSeed(Number(input.value)));
  updatePreview();
};
function renderBindings(): void {
  const guide = [
    [
      `${keyLabel(bindings.left)} / ${keyLabel(bindings.right)}`,
      "Inch left / right",
    ],
    [keyLabel(bindings.jump), "Jump · hold Shift for a backward high jump"],
    ["Pointer / ↑ / ↓", "Set your aim · all four arrows position placed items"],
    [
      keyLabel(bindings.fire),
      "Hold to charge, release to fire · or use the left mouse button",
    ],
    ["1 · 2 · 3 · 4", "Your four quick slots"],
    [keyLabel(bindings.arsenal), "Open arsenal"],
    [
      `Right-click / drag · Wheel · ${keyLabel(bindings.recenter)}`,
      "Arsenal / pan · zoom · recenter",
    ],
  ];
  el("help-controls").replaceChildren(
    ...guide.map(([key, description]) => {
      const row = document.createElement("div"),
        badge = document.createElement("kbd");
      badge.textContent = key;
      row.append(badge, document.createTextNode(description));
      return row;
    }),
  );
  if (el("arsenal-button")) buildDock();
  el("bindings").replaceChildren(
    ...(Object.keys(bindings) as Action[]).map((action) => {
      const row = document.createElement("div"),
        label = document.createElement("span"),
        button = document.createElement("button");
      row.className = "settings-row";
      label.textContent = ACTION_LABELS[action];
      button.className = "shuffle-button";
      button.textContent = keyLabel(bindings[action]);
      button.setAttribute(
        "aria-label",
        `Change ${ACTION_LABELS[action]}: ${keyLabel(bindings[action])}`,
      );
      button.onclick = () => {
        bindingCapture = action;
        button.textContent = "Press a key…";
        el("binding-note").textContent =
          "Choose an unused letter or Space. Escape cancels.";
      };
      row.append(label, button);
      return row;
    }),
  );
  el("control-summary").innerHTML =
    `<kbd>${keyLabel(bindings.left)} / ${keyLabel(bindings.right)}</kbd> Move <kbd>${keyLabel(bindings.jump)}</kbd> Jump <kbd>${keyLabel(bindings.fire)}</kbd> Fire <kbd>${keyLabel(bindings.arsenal)}</kbd> Arsenal <kbd>${keyLabel(bindings.recenter)}</kbd> Recenter`;
}
el("reset-bindings").onclick = () => {
  bindings = { ...DEFAULT_BINDINGS };
  bindingCapture = null;
  renderBindings();
  storeSettings();
};
renderBindings();
function buildTeamBars(): void {
  for (const team of [0, 1]) {
    const members = game.worms.filter((w) => w.team === team);
    el(`bars-${team}`).replaceChildren(
      ...members.map((w) => {
        const track = document.createElement("i"),
          bar = document.createElement("b");
        bar.id = `hp-${w.id}`;
        bar.style.width = `${w.hp}%`;
        track.title = w.name;
        track.append(bar);
        return track;
      }),
    );
    el(`squad-${team}`).textContent =
      matchType === "local"
        ? team
          ? "Blue crew"
          : "Red crew"
        : team === (isOnline() ? online.team : 0)
          ? "Your crew"
          : isOnline()
            ? "Rival"
            : game.mode === "practice"
              ? "Targets"
              : "Computer";
  }
}
function checkpoint(): void {
  if (matchType !== "solo") {
    el("checkpoint-note").textContent = isOnline()
      ? "Leaving the room ends this match for both players."
      : "Pass the controls after each turn. Your solo save stays intact.";
    return;
  }
  if (game.mode !== "skirmish") {
    el("checkpoint-note").textContent =
      "Practice resets targets after each shot. Your saved skirmish stays available in the menu.";
    return;
  }
  if (
    game.active.team !== 0 ||
    game.phase !== "aim" ||
    checkpointTurn === game.turn
  )
    return;
  checkpointTurn = game.turn;
  try {
    localStorage.setItem(SAVE_KEY, encodeSave(game, theme));
    el("checkpoint-note").textContent =
      `Round ${game.round} saved. Returning to the menu resumes from the start of this turn.`;
  } catch {
    el("checkpoint-note").textContent =
      "Your browser could not save this turn. Keep this page open to finish the match.";
  }
}
function refreshContinue(): void {
  const button = el<HTMLButtonElement>("continue-button");
  button.hidden = true;
  el("save-status").textContent = "";
  el("new-match-note").textContent =
    "Solo battles save at the start of each of your turns.";
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (!text) return;
    const saved = decodeSave(text);
    button.hidden = false;
    el("continue-meta").textContent =
      `${saved.game.teamSize}v${saved.game.teamSize} · ROUND ${saved.game.round}`;
    button.title = `Resume field ${saved.game.seed}, saved ${new Date(saved.savedAt).toLocaleString()}`;
    el("new-match-note").textContent =
      "A new battle replaces your save. Practice keeps it.";
  } catch {
    el("save-status").textContent =
      "The saved match could not be opened. You can start a fresh skirmish.";
  }
}
el("practice-button").onclick = () => {
  if (!el<HTMLFormElement>("match-form").reportValidity()) return;
  start(
    Number(el<HTMLInputElement>("seed-input").value),
    undefined,
    "practice",
  );
};
el("continue-button").onclick = () => {
  try {
    const saved = decodeSave(localStorage.getItem(SAVE_KEY) ?? "");
    el<HTMLSelectElement>("theme-input").value = saved.theme;
    start(saved.game.seed, saved.game);
  } catch {
    refreshContinue();
  }
};
el("menu-button").onclick = returnToMenu;
for (const [team, names] of DEFAULT_NAMES.entries())
  for (const [index, name] of names.slice(0, 3).entries()) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    label.textContent = `${team === 0 ? "Crew" : "Rival"} ${index + 1}`;
    input.id = `name-${team}-${index}`;
    input.value = name;
    input.maxLength = 16;
    label.append(input);
    el(team === 0 ? "crew-names" : "rival-names").append(label);
  }
buildTeamBars();
refreshContinue();
buildDock();
el<HTMLInputElement>("seed-input").value = String(game.seed);
dialogs.forEach((d) =>
  d.addEventListener("cancel", (e) => {
    e.preventDefault();
    if (d.id === "help-dialog") closeHelp();
    else if (d.id === "pause-dialog") resume();
    else if (d.id === "arsenal-dialog") closeArsenal();
  }),
);

const gameCanvas = field.querySelector("canvas")!;
let rightDragged = false,
  rightStartX = 0,
  rightStartY = 0;
gameCanvas.tabIndex = 0;
const touches = new Set<number>();
let touchPan = false;
function updatePointer(e: PointerEvent) {
  target = scene.screenToWorld(e.clientX, e.clientY);
  pointerKnown = true;
  if (canAct()) {
    angle = Math.atan2(
      target.y - (game.active.y - 18),
      target.x - game.active.x,
    );
    if (!isOnline()) game.active.facing = Math.cos(angle) < 0 ? -1 : 1;
  }
}

gameCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
gameCanvas.addEventListener("pointerdown", (e) => {
  if (!running || paused) return;
  gameCanvas.focus();
  if (e.pointerType === "touch") {
    touches.add(e.pointerId);
    gameCanvas.setPointerCapture(e.pointerId);
    if (touches.size > 1 || touchPan) {
      cancelInput();
      touchPan = true;
      return;
    }
  }
  updatePointer(e);
  if (e.button === 2) {
    dragging = true;
    rightDragged = false;
    rightStartX = e.clientX;
    rightStartY = e.clientY;
    dragX = e.clientX;
    dragY = e.clientY;
    gameCanvas.setPointerCapture(e.pointerId);
  } else if (e.button === 0 && canAct()) {
    beginCharge();
    gameCanvas.setPointerCapture(e.pointerId);
  }
});
gameCanvas.addEventListener("pointermove", (e) => {
  if (touchPan && e.pointerType === "touch") {
    scene.pan(e.movementX / touches.size, e.movementY / touches.size);
    return;
  }
  if (dragging) {
    if (Math.hypot(e.clientX - rightStartX, e.clientY - rightStartY) > 6)
      rightDragged = true;
    if (!rightDragged) return;
    scene.pan(e.clientX - dragX, e.clientY - dragY);
    dragX = e.clientX;
    dragY = e.clientY;
    return;
  }
  updatePointer(e);
});
gameCanvas.addEventListener("pointerup", (e) => {
  touches.delete(e.pointerId);
  if (e.pointerType === "touch" && touchPan) {
    if (!touches.size) touchPan = false;
    return;
  }
  const openKit = e.button === 2 && dragging && !rightDragged;
  if (e.button === 2) dragging = false;
  else if (e.button === 0) fire();
  if (gameCanvas.hasPointerCapture(e.pointerId))
    gameCanvas.releasePointerCapture(e.pointerId);
  if (openKit) openArsenal();
});
gameCanvas.addEventListener("pointercancel", (e) => {
  touches.delete(e.pointerId);
  if (!touches.size) touchPan = false;
  cancelInput();
});
gameCanvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (running && !paused)
      scene.zoomBy(e.deltaY, scene.screenToWorld(e.clientX, e.clientY));
  },
  { passive: false },
);
window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (bindingCapture) {
    e.preventDefault();
    const action = bindingCapture;
    if (e.code === "Escape") {
      bindingCapture = null;
      renderBindings();
      return;
    }
    if (
      !bindable(e.code) ||
      Object.entries(bindings).some(
        ([key, code]) => key !== action && code === e.code,
      )
    ) {
      el("binding-note").textContent =
        "Choose an unused letter or Space. Escape cancels.";
      return;
    }
    bindings[action] = e.code;
    bindingCapture = null;
    storeSettings();
    renderBindings();
    el("binding-note").textContent =
      "Control saved. Select another control to change it.";
    return;
  }
  if (e.code === "Escape") {
    e.preventDefault();
    if (!running) {
      if (menuView !== "home") showMenuView("home");
      return;
    }
    if (arsenalOpen) closeArsenal();
    else if (el<HTMLDialogElement>("help-dialog").open) closeHelp();
    else if (el<HTMLDialogElement>("pause-dialog").open) resume();
    else if (running && !paused) pause();
    return;
  }
  if (!running) return;
  if (
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement ||
    (e.target instanceof HTMLElement && e.target.isContentEditable)
  )
    return;
  if (e.code === bindings.arsenal && !e.repeat) {
    e.preventDefault();
    if (arsenalOpen) closeArsenal();
    else openArsenal();
    return;
  }
  if (!running || paused || arsenalOpen || game.phase === "over") return;
  if (
    e.target instanceof HTMLButtonElement &&
    ["Space", "Enter"].includes(e.code)
  )
    return;
  if (
    ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
      e.code,
    ) ||
    Object.values(bindings).includes(e.code)
  )
    e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === bindings.jump) requestJump(e.shiftKey);
  if (e.code === bindings.fire) beginCharge();
  if (e.code === bindings.recenter) {
    overview = e.shiftKey;
    scene.recenter(game, overview);
  }
  const slot = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
  if (slot >= 0) selectWeapon(quickSlots[slot]);
});
window.addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code === bindings.fire) {
    if (e.metaKey || e.ctrlKey || e.altKey) cancelInput();
    else fire();
  }
});
window.addEventListener("blur", () => {
  cancelInput();
  if (
    running &&
    !isOnline() &&
    !paused &&
    !arsenalOpen &&
    game.phase !== "over"
  )
    pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    audio.stopScene();
    scene.stopSpeaking();
    wasHidden = true;
    cancelInput();
    if (
      running &&
      !isOnline() &&
      !paused &&
      !arsenalOpen &&
      game.phase !== "over"
    )
      pause();
  } else if (wasHidden) {
    // Drop accumulated one-shots. The current fuse and choir can resume in place.
    if (isOnline()) game.events = [];
    if (running && !paused && !arsenalOpen && !audio.muted) audio.unlock();
    lastTime = performance.now();
    wasHidden = false;
  }
});
function requestJump(backflip: boolean) {
  if (!myTurn() || !game.acting || paused || arsenalOpen) return;
  if (isOnline()) online.jump(movementDirection(), backflip);
  else jumpInput.request(game, movementDirection(), backflip);
}
for (const action of ["left", "right"] as const) {
  const button = el("walk-" + action);
  button.onpointerdown = (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    keys.add(bindings[action]);
  };
  button.onlostpointercapture = () => keys.delete(bindings[action]);
}
let overview = false;
el("recenter").onclick = () => {
  overview = !overview;
  scene.recenter(game, overview);
};
el("touch-jump").onpointerdown = (e) => {
  e.preventDefault();
  requestJump(false);
};

function movementDirection(): number {
  const arrowsMove = WEAPONS[weapon].mode !== "place" || game.phase !== "aim";
  return (
    (keys.has(bindings.right) || (arrowsMove && keys.has("ArrowRight"))
      ? 1
      : 0) -
    (keys.has(bindings.left) || (arrowsMove && keys.has("ArrowLeft")) ? 1 : 0)
  );
}

function frame(time: number): void {
  const dt = Math.min(0.06, (time - lastTime) / 1000 || STEP);
  lastTime = time;
  if (!running) {
    requestAnimationFrame(frame);
    return;
  }
  if (
    isOnline() &&
    game.phase === "over" &&
    (paused || arsenalOpen) &&
    !resultShown
  )
    resume();
  if (lastTurn !== game.turn && game.phase !== "over") {
    lastTurn = game.turn;
    if (arsenalOpen) closeArsenal();
    cancelInput();
    weapon = "rocket";
    angle = game.active.facing > 0 ? -Math.PI / 4 : (-Math.PI * 3) / 4;
    charging = false;
    if (isAiTurn()) startAi();
    else {
      backgroundPlanner.cancel();
      workerPending = false;
      planner = null;
      checkpoint();
    }
    if (game.turn === 0 && !game.events.length)
      game.events.push({
        type: "turn",
        x: game.active.x,
        y: game.active.y,
        actor: game.activeId,
      });
  }
  if (!paused && !arsenalOpen && game.phase !== "over") {
    if (charging) {
      const old = charge;
      charge = Math.min(1.4, charge + dt);
      if (
        WEAPONS[weapon].mode === "lob" &&
        Math.floor(charge * 7) > Math.floor(old * 7)
      )
        audio.powerCue(currentPower());
    }
    if (canAct()) {
      const adjust =
        (keys.has("ArrowUp") ? -1 : 0) + (keys.has("ArrowDown") ? 1 : 0);
      if (WEAPONS[weapon].mode === "place") {
        target.x = clamp(
          target.x +
            ((keys.has("ArrowRight") ? 1 : 0) -
              (keys.has("ArrowLeft") ? 1 : 0)) *
              dt *
              160,
          24,
          1576,
        );
        target.y = clamp(target.y + adjust * dt * 160, 25, game.water - 20);
      } else if (adjust) {
        const facing = Math.cos(angle) < 0 ? -1 : 1;
        const inclination = clamp(
          Math.asin(Math.sin(angle)) + adjust * dt * 0.95,
          -1.56,
          1.56,
        );
        angle = Math.atan2(
          Math.sin(inclination),
          facing * Math.cos(inclination),
        );
      }
    }
    if (isOnline()) {
      if (myTurn() && game.acting)
        online.input(
          movementDirection(),
          angle,
          weapon,
          target,
          currentPower(),
        );
    } else advanceLocal(dt);
  }
  for (const event of game.events) scene.event(event);
  if (
    !paused &&
    !arsenalOpen &&
    !document.hidden &&
    (!isOnline() || online.connected || game.phase === "over")
  ) {
    audio.update(game, theme);
    for (const event of game.events) {
      const pan =
        (scene.worldToScreen(event.x, event.y).x /
          Math.max(1, field.clientWidth) -
          0.5) *
        1.12;
      audio.event(event, pan);
      if (event.type === "choir") scene.stopSpeaking();
    }
    const chatter = banter.react(game, game.events, time);
    if (chatter) say(chatter);
  }
  game.events = [];
  const remote = isOnline() && !myTurn();
  const cpu = isAiTurn();
  scene.mouthOpen = audio.mouthOpen;
  scene.render(
    game,
    remote ? online.aim.angle : cpu ? aiAim : angle,
    remote ? online.aim.weapon : cpu ? (aiBest?.weapon ?? "rocket") : weapon,
    remote ? online.aim.target : cpu ? (aiBest?.target ?? target) : target,
    time,
    !paused && !arsenalOpen,
    remote ? online.aim.power : cpu ? (aiBest?.power ?? 0.7) : currentPower(),
  );
  if (time - lastHud > 65) {
    updateHud();
    lastHud = time;
  }
  if (time > toastUntil) el("toast").classList.remove("show");
  el("banter").classList.toggle("show", scene.needsCaption);
  if (game.phase === "over" && !resultShown && !scene.waterSequenceActive)
    showResult();
  requestAnimationFrame(frame);
}

function advanceLocal(dt: number) {
  if (isAiTurn()) updateAi(dt);
  accumulator += dt;
  let count = 0;
  while (accumulator >= STEP && count++ < 5) {
    if (myTurn() && game.acting) game.move(movementDirection());
    jumpInput.tick(game);
    if (isAiTurn()) {
      if (
        aiRoute &&
        game.phase === "aim" &&
        aiRoute.terrainRevision !== game.terrain.revision
      ) {
        aiRoute = planMovement(game);
        aiRouteIndex = 0;
        backgroundPlanner.cancel();
        workerPending = false;
        planner = null;
        aiReady = false;
        aiBest = null;
        aiAge = 0;
      }
      if (
        aiRetreat &&
        game.phase === "retreat" &&
        aiRetreat.terrainRevision !== game.terrain.revision
      ) {
        aiRetreat = planMovement(game, true);
        aiRetreatIndex = 0;
      }

      if (
        game.phase === "aim" &&
        aiRoute &&
        aiRouteIndex < aiRoute.commands.length
      )
        executeMove(game, aiRoute.commands[aiRouteIndex++]);
      else if (
        game.phase === "retreat" &&
        aiRetreat &&
        aiRetreatIndex < aiRetreat.commands.length
      )
        executeMove(game, aiRetreat.commands[aiRetreatIndex++]);
    }
    const previousTurn = game.turn;
    game.tick();
    accumulator -= STEP;
    if (game.turn !== previousTurn) {
      if (game.active.team === 0) checkpoint();
      accumulator = 0;
      break;
    }
    if (game.winner !== null) break;
  }
  if (count > 5) accumulator = 0;
}
showMenuView("home");
lobby.acceptInvite();
requestAnimationFrame(frame);

// Read-only inspection supports browser smoke tests; no cheat controls are
// exposed in production. Tests exercise normal input and the pure simulation.
if (import.meta.env.DEV) {
  Object.defineProperty(window, "__burrow", {
    configurable: true,
    get: () => ({
      matchType,
      sound: readMatch().sound,
      playerTeam: isOnline() ? online.team : 0,
      seed: game.seed,
      phase: game.phase,
      turn: game.turn,
      active: game.activeId,
      team: game.active.team,
      turnTicks: game.turnTicks,
      retreatTicks: game.retreatTicks,
      paused,
      running,
      weapon,
      angle,
      power,
      terrainRevision: game.terrain.revision,
      projectile: game.projectile
        ? {
            x: game.projectile.x,
            y: game.projectile.y,
            kind: game.projectile.kind,
          }
        : null,
      winner: game.winner,
      worms: game.worms.map((w) => ({
        id: w.id,
        x: w.x,
        y: w.y,
        hp: w.hp,
        grounded: w.grounded,
      })),
      stats: { ...game.stats },
    }),
  });
}

const readMatch = () => ({
  mode: game.mode,
  teamSize: game.teamSize,
  running,
  paused: paused || arsenalOpen,
  arsenalOpen,
  sound: {
    muted: audio.muted,
    voices: audio.voicesEnabled,
    voiceVolume: audio.voiceVolume,
    voicePitch: audio.voicePitch,
    voicePlayback: audio.voiceState,
    clipsPlayed: audio.clipsPlayed,
    choirPlays: audio.choirPlays,
    stepsPlayed: audio.stepsPlayed,
    musicVolume: audio.musicVolume,
    effectsVolume: audio.effectsVolume,
  },
  layout: game.terrain.layout,
  seed: game.seed,
  turn: game.turn,
  round: game.round,
  phase: game.phase,
  active: game.activeId,
  team: game.active.team,
  secondsLeft: Math.ceil(
    (game.phase === "retreat" ? game.retreatTicks : game.turnTicks) / 60,
  ),
  wind: game.wind,
  water: game.water,
  terrainRevision: game.terrain.revision,
  projectiles: game.projectiles.map((p) => ({
    kind: p.kind,
    fuseSeconds: p.fuse > 0 ? Math.round(p.fuse / 6) / 10 : null,
    underwater: p.submergedTicks > 0,
    x: Math.round(p.x),
    y: Math.round(p.y),
  })),
  winner: game.winner,
  weapon,
  stats: { ...game.stats },
  worms: game.worms.map((w) => ({
    id: w.id,
    name: w.name,
    team: w.team,
    x: Math.round(w.x),
    y: Math.round(w.y),
    hp: w.hp,
    drowned: w.drowned,
  })),
  inventory: { ...game.inventory[game.active.team] },
});
const inputRecord = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Expected an input object.");
  return input as Record<string, unknown>;
};
registerGameTools([
  {
    name: "read_match",
    description:
      "Read the visible local skirmish state, worm positions, health, inventory, wind, and turn. Does not advance time or alter the match.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, untrustedContentHint: false },
    execute: () => readMatch(),
  },
  {
    name: "start_skirmish",
    description:
      "Start or restart the local 3-versus-3 game at the given map seed. Replaces the current match, exactly like the Start/Restart buttons.",
    inputSchema: {
      type: "object",
      properties: { seed: { type: "integer", minimum: 1, maximum: 999999 } },
      required: ["seed"],
      additionalProperties: false,
    },
    execute: (input) => {
      const { seed } = inputRecord(input);
      if (
        typeof seed !== "number" ||
        !Number.isInteger(seed) ||
        seed < 1 ||
        seed > 999999
      )
        throw new Error("Seed must be an integer from 1 to 999999.");
      if (matchType !== "solo" || menuView === "waiting")
        throw new Error("Leave the current room first.");
      start(seed);
      return readMatch();
    },
  },
  {
    name: "fire_weapon",
    description:
      "Commit the human worm’s attack during its action phase, using the same ammo, terrain, and damage rules as the UI. Angle is degrees in screen coordinates: 0 right, -90 up, -180 left. Power ranges from 0.15 to 1. Bridge, teleport and airstrike also require targetX/targetY in world pixels. Direct weapons ignore power.",
    inputSchema: {
      type: "object",
      properties: {
        weapon: { type: "string", enum: kinds },
        angleDegrees: { type: "number", minimum: -180, maximum: 180 },
        power: { type: "number", minimum: 0.15, maximum: 1 },
        targetX: { type: "number" },
        targetY: { type: "number" },
      },
      required: ["weapon", "angleDegrees", "power"],
      additionalProperties: false,
    },
    execute: (input) => {
      const v = inputRecord(input);
      if (!canAct() || isOnline())
        throw new Error(
          "A local human action turn must be active and unpaused.",
        );
      if (
        !kinds.includes(v.weapon as Weapon) ||
        typeof v.angleDegrees !== "number" ||
        !Number.isFinite(v.angleDegrees) ||
        Math.abs(v.angleDegrees) > 180 ||
        typeof v.power !== "number" ||
        !Number.isFinite(v.power) ||
        v.power < 0.15 ||
        v.power > 1
      )
        throw new Error("Invalid weapon, angle, or power.");
      const aim = (v.angleDegrees * Math.PI) / 180;
      const placement =
        typeof v.targetX === "number" && typeof v.targetY === "number"
          ? { x: v.targetX, y: v.targetY }
          : undefined;
      if (!game.attack(v.weapon as Weapon, aim, v.power, placement))
        throw new Error(
          "Attack rejected: check ammo, health, and placement validity.",
        );
      weapon = v.weapon as Weapon;
      if (!quickSlots.includes(weapon)) {
        quickSlots[3] = weapon;
        buildDock();
      }
      angle = aim;
      power = v.power;
      cancelInput();
      updateHud();
      return readMatch();
    },
  },
  {
    name: "end_turn",
    description:
      "End the human worm’s current unused action turn. Existing physics settle before the computer acts.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    execute: () => {
      if (!canAct() || isOnline())
        throw new Error(
          "A local human action turn must be active and unpaused.",
        );
      game.endTurn();
      cancelInput();
      updateHud();
      return readMatch();
    },
  },
  {
    name: "set_match_paused",
    description:
      "Pause or resume the active local match through the same controls as the pause dialog.",
    inputSchema: {
      type: "object",
      properties: { paused: { type: "boolean" } },
      required: ["paused"],
      additionalProperties: false,
    },
    execute: (input) => {
      const v = inputRecord(input);
      if (typeof v.paused !== "boolean")
        throw new Error("paused must be a boolean.");
      if (!running || game.phase === "over" || isOnline())
        throw new Error("There is no active local match.");
      if (v.paused) pause();
      else resume();
      updateHud();
      return readMatch();
    },
  },
]);

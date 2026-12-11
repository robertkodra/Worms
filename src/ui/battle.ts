import { CATEGORIES, WEAPON_IDS } from "../game/weapons";
import { svg } from "./icons";

function team(side: number) {
  return `<div class="team-card team-${side}">
    <img id="portrait-${side}" alt=""/>
    <div><div class="team-heading"><span id="squad-${side}"></span><strong id="team-hp-${side}">300</strong></div>
      <div class="team-bars" id="bars-${side}"></div></div>
    </div>`;
}

export const battlefieldMarkup = `
<main id="game-shell" class="shell" hidden inert>
  <section class="battlefield" id="battlefield" aria-label="Game battlefield">
    <div class="labels" id="labels" aria-hidden="true"></div>
    <div class="weather">
      <div class="wind" title="Wind speed and direction">${svg("wind")}<span id="wind-arrow"></span><span id="wind-value"></span></div>
      <div id="round-label"></div>
    </div>
    <div class="top-actions">
      <button class="tile" id="sound-button" aria-label="Mute sound" title="Sound">${svg("sound")}</button>
      <button class="tile" id="help-button" aria-label="How to play" title="How to play">${svg("help")}</button>
      <button class="tile" id="pause-button" aria-label="Pause game" title="Game menu (Esc)">${svg("pause")}</button>
    </div>
    <div class="field-top">
      ${team(0)}
      <div id="timer" class="time">45</div>
      ${team(1)}
      <div id="turn-banner" class="turn-banner"><span id="turn-caption"></span><span id="turn-detail"></span></div>
    </div>
    <div id="banter" class="banter" aria-live="polite"></div>
    <div class="touch-controls">
      <button class="tile" id="walk-left" aria-label="Walk left">${svg("back")}</button>
      <button class="tile" id="walk-right" aria-label="Walk right">${svg("arrow")}</button>
      <button class="tile" id="touch-jump" aria-label="Jump">${svg("jump")}</button>
      <button class="tile" id="recenter" aria-label="Toggle overview">${svg("target")}</button>
    </div>
    <div class="hud">
      <div class="aim-readout" id="aim-readout">
        <span class="meter" id="angle-readout"></span>
        <span class="power-track"><i id="power-bar"></i></span><span id="power-value"></span>
        <span id="weapon-hint"></span>
      </div>
      <nav class="weapon-dock" id="weapon-dock" aria-label="Equipment"></nav>
    </div>
    <div id="control-summary"></div>
    <div class="toast" id="toast" role="status"></div>
    <div id="connection" role="status" hidden></div>
  </section>
</main>
<dialog id="pause-dialog" aria-labelledby="pause-title">
  <div class="dialog-inner">
    <h2 id="pause-title">Paused</h2>
    <p class="intro" id="match-location"></p>
    <div id="pause-settings"><div id="settings-content">
      <div class="sound-switches"><label class="settings-row">Game sound<input type="checkbox" id="sound-setting" checked /></label>
        <label class="settings-row">Worm voices<input type="checkbox" id="voice-setting"/></label>
      </div>
      <label class="settings-row">Voice volume<input type="range" id="voice-volume" min="0" max="100" value="70" /></label>
      <label class="settings-row"><span>Voice pitch <small id="pitch-value">100%</small></span><input type="range" id="voice-pitch" min="80" max="120" step="5" value="100" aria-label="Voice pitch"/></label>
      <label class="settings-row">Effects volume<input type="range" id="effects-volume" min="0" max="100" value="84" /></label>
      <label class="settings-row">Island music<input type="range" id="music-volume" min="0" max="100" value="54" /></label>
      <div class="sound-preview">
        <button class="shuffle-button" id="test-voice">Try a voice</button>
        <button class="shuffle-button" id="test-steps">Wiggle</button>
        <button class="shuffle-button" id="test-pear">Choir Pear</button>
      </div>
      <p class="note" id="voice-note" aria-live="polite">Captions stay on.</p>
      <label class="settings-row">Reduce motion<input type="checkbox" id="motion-setting" /></label>
      <details class="match-setup"><summary>Keyboard controls</summary>
        <div id="bindings"></div><p class="note" id="binding-note">Choose a control, then press a letter or Space.</p>
        <button class="shuffle-button" id="reset-bindings">Reset controls</button>
      </details>
    </div></div>
    <p class="note" id="checkpoint-note"></p>
    <div class="dialog-buttons">
      <button class="primary-button" id="resume-button">Resume ${svg("arrow")}</button>
      <button class="secondary-button" id="restart-button">Restart</button>
      <button class="secondary-button" id="new-button">New map</button>
      <button class="plain" id="menu-button">Main menu</button>
    </div>
  </div>
</dialog>
<dialog id="help-dialog" aria-labelledby="help-title">
  <button class="tile dismiss" id="close-help" aria-label="Close guide">${svg("close")}</button>
  <div id="help-dialog-body"><div class="dialog-inner" id="help-content">
    <h2 id="help-title">How to play</h2>
    <p class="intro">Keep the last worm standing. Each turn gives you 45 seconds to move and attack, then 5 seconds to run for cover.</p>
    <div class="help-list" id="help-controls"></div>
    <p class="touch-help">Use the arrow buttons to walk and jump. Touch the field to aim, drag to adjust and release to fire. Drag with two fingers to pan.</p>
    <p class="help-note">Check the wind before you fire. A tap repeats your last power. Watch out for friendly fire and deep water. Open the arsenal to see all ${WEAPON_IDS.length} items.</p>
    <p class="help-note">Quick match pairs you with another player online. To play someone you know, choose Play a friend. Online turns keep counting down in menus.</p>
    <button class="primary-button" id="help-done">Got it ${svg("check")}</button>
  </div></div>
</dialog>
<dialog id="result-dialog" aria-labelledby="result-title">
  <div class="dialog-inner"><h2 id="result-title"></h2>
    <p class="intro" id="result-copy"></p>
    <p class="note" id="result-quip"></p>
    <div class="stats-grid">
      <div><b id="stat-rounds">0</b><span>Rounds</span></div>
      <div><b id="stat-shots">0</b><span>Shots</span></div>
      <div><b id="stat-craters">0</b><span>Craters</span></div>
    </div>
    <p role="status" id="rematch-note" class="note"></p>
    <div class="dialog-buttons">
      <button class="primary-button" id="rematch-button">Rematch ${svg("arrow")}</button>
      <button class="secondary-button" id="result-new">New battlefield</button>
      <button class="plain" id="result-menu">Main menu</button>
    </div>
  </div>
</dialog>
<dialog id="arsenal-dialog" class="arsenal-dialog" aria-labelledby="arsenal-title">
  <div class="arsenal-header"><h2 id="arsenal-title">Arsenal <small id="arsenal-count"></small></h2>
    <button class="tile dismiss" id="close-arsenal" aria-label="Close arsenal">${svg("close")}</button>
  </div>
  <div class="arsenal-toolbar inline"><input type="search" id="arsenal-search" placeholder="Search…" aria-label="Search kit"/><select id="arsenal-category" aria-label="Weapon category"><option value="All">All items</option>${CATEGORIES.map((category) => `<option>${category}</option>`).join("")}</select></div>
  <div class="arsenal-grid" id="arsenal-grid" aria-label="Available equipment"></div>
  <div class="arsenal-detail" id="arsenal-detail" aria-live="polite" aria-atomic="true"></div>
  <div id="arsenal-foot" class="note"></div>
</dialog>`;

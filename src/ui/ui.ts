import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import type { Quality, SaveData, SaveStore } from '../engine/save'
import type { RaceMode, RaceResult, RaceTelemetry } from '../game/game'

export type Screen = 'boot' | 'title' | 'hud' | 'pause' | 'settings' | 'garage' | 'results' | 'notice'
export type UiActions = { play(mode?: RaceMode): void; resume(): void; restart(): void; quit(): void; garage?(): void; settings(patch: Partial<SaveData>): void }

export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private navRepeat = 0
  private lastMethod = ''
  private readonly stack: Screen[] = []

  constructor(private readonly i18n: I18n, private readonly save: SaveStore, private readonly audio: Audio, private readonly input: Input, private readonly actions: UiActions) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.root.addEventListener('click', e => this.onClick(e))
    this.root.addEventListener('input', e => this.onInput(e))
    this.root.addEventListener('focusin', e => { if ((e.target as HTMLElement).matches?.('[data-nav]')) this.audio.play('ui') })
    window.addEventListener('keydown', e => this.onKey(e))
    i18n.onChange(() => this.translate())
    this.translate(); this.refreshSettings()
  }

  show(screen: Screen): void { this.stack.length = 0; this.setScreen(screen) }
  push(screen: Screen): void { this.stack.push(this.screen); this.setScreen(screen) }
  back(): void { const prev = this.stack.pop(); if (prev) this.setScreen(prev); else if (this.screen === 'pause') this.actions.resume() }
  setBootProgress(progress: number): void { const bar = this.root.querySelector<HTMLElement>('.boot-bar i'); if (bar) bar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, progress))})` }

  updateRace(telemetry: RaceTelemetry): void {
    const set = (slot: string, value: string) => { const el = this.root.querySelector<HTMLElement>(`[data-slot="${slot}"]`); if (el) el.textContent = value }
    set('speed', String(telemetry.speed).padStart(3, '0')); set('rpm', `${telemetry.rpm.toLocaleString(this.i18n.locale)} RPM`); set('gear', String(telemetry.gear)); set('lap', `${telemetry.lap} / ${telemetry.laps}`); set('position', `${telemetry.position.toString().padStart(2, '0')} / ${telemetry.opponents}`); set('timer', formatTime(telemetry.time)); set('track', telemetry.track); set('track-subtitle', telemetry.trackSubtitle); set('car', telemetry.car); set('class', telemetry.carClass); set('surface', telemetry.surface); set('weather', telemetry.weather.toUpperCase()); set('camera', telemetry.camera); set('drift-score', telemetry.driftScore.toLocaleString(this.i18n.locale)); set('countdown', telemetry.countdown > 0 ? (telemetry.countdown > 3 ? 'READY' : Math.ceil(telemetry.countdown).toString()) : '')
    const boost = this.root.querySelector<HTMLElement>('[data-slot="boost-bar"]'); if (boost) boost.style.width = `${telemetry.boost}%`
    const damage = this.root.querySelector<HTMLElement>('[data-slot="damage-bar"]'); if (damage) damage.style.width = `${Math.max(0, 100 - telemetry.damage)}%`
    this.root.querySelector<HTMLElement>('.race-hud')?.classList.toggle('is-racing', telemetry.phase === 'racing')
    this.root.querySelector<HTMLElement>('.race-hud')?.classList.toggle('is-finished', telemetry.phase === 'finished')
  }

  showResults(result: RaceResult): void {
    this.updateRace(result)
    const set = (s: string, v: string) => { const el = this.root.querySelector<HTMLElement>(s); if (el) el.textContent = v }
    set('.result-title', result.completed ? this.i18n.t('results.finished') : this.i18n.t('results.dnf')); set('.result-score', result.score.toLocaleString(this.i18n.locale)); set('.result-position', `P${result.position}`); set('.result-time', formatTime(result.time)); set('.result-reward', `+${result.reward} CR`); set('.result-track', result.track)
    this.show('results')
  }

  frame(frameSeconds: number): void {
    if (this.input.method !== this.lastMethod) { this.lastMethod = this.input.method; this.renderPrompts() }
    if (this.screen === 'hud' || this.screen === 'boot') return
    if (this.input.method !== 'gamepad') { this.input.consume('confirm'); this.input.consume('back'); return }
    this.navRepeat = Math.max(0, this.navRepeat - frameSeconds); const y = this.input.move.y
    if (Math.abs(y) > 0.6 && this.navRepeat <= 0) { this.moveFocus(y < 0 ? 1 : -1); this.navRepeat = 0.22 }
    else if (Math.abs(y) < 0.3) this.navRepeat = 0
    if (this.input.consume('confirm')) (document.activeElement as HTMLElement | null)?.click()
    if (this.input.consume('back') && this.screen !== 'title') this.back()
  }

  private setScreen(screen: Screen): void {
    this.screen = screen
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-screen]')) { const active = el.dataset.screen === screen || (el.dataset.screen === 'hud' && ['pause', 'results'].includes(screen)); el.classList.toggle('is-active', active); el.setAttribute('aria-hidden', String(!active)) }
    this.root.dataset.activeScreen = screen
    requestAnimationFrame(() => { const first = this.navItems()[0]; if (first && this.input.method !== 'touch') first.focus({ preventScroll: true }) })
  }

  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], .toggle, .seg button')
    if (!target) return
    this.audio.unlock()
    if (target.matches('.toggle')) { const key = target.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'; this.actions.settings({ [key]: !this.save.data[key] }); this.refreshSettings(); this.audio.play('ui'); return }
    if (target.matches('.seg button')) { const key = target.parentElement?.dataset.setting; if (key === 'quality') this.actions.settings({ quality: target.dataset.value as Quality }); if (key === 'locale') this.actions.settings({ locale: target.dataset.value as SaveData['locale'] }); this.refreshSettings(); this.audio.play('ui'); return }
    const action = target.dataset.action
    if (action === 'play') this.actions.play((target.dataset.mode as RaceMode | undefined) ?? 'quick')
    else if (action === 'resume') this.actions.resume()
    else if (action === 'restart') this.actions.restart()
    else if (action === 'quit') this.actions.quit()
    else if (action === 'settings') this.push('settings')
    else if (action === 'garage') this.actions.garage?.()
    else if (action === 'back') this.back()
    else if (action === 'notice') this.show('notice')
    else if (action === 'pause') window.dispatchEvent(new CustomEvent('game:pause'))
  }

  private onInput(e: Event): void { const el = e.target as HTMLInputElement; if (el.type !== 'range') return; this.actions.settings({ [el.name]: Number(el.value) } as Partial<SaveData>) }
  private onKey(e: KeyboardEvent): void { if (this.screen === 'hud' || this.screen === 'boot') return; if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); if (this.screen !== 'title') this.back(); return } if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); this.moveFocus(e.code === 'ArrowDown' ? 1 : -1) } }
  private moveFocus(dir: 1 | -1): void { const items = this.navItems(); if (!items.length) return; const i = items.indexOf(document.activeElement as HTMLElement); items[(i + dir + items.length) % items.length]?.focus() }
  private navItems(): HTMLElement[] { return [...this.root.querySelectorAll<HTMLElement>(`[data-screen="${this.screen}"] [data-nav]`)].filter(e => e.offsetParent !== null) }
  private translate(): void { for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = this.i18n.t(el.dataset.i18n!); for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-label]')) el.setAttribute('aria-label', this.i18n.t(el.dataset.i18nLabel!)); this.renderPrompts(); document.title = this.i18n.t('game.title') }
  private renderPrompts(): void { for (const el of this.root.querySelectorAll<HTMLElement>('.prompts')) el.textContent = this.input.method === 'touch' ? '' : `ENTER ${this.i18n.t('prompt.select')}  ·  ESC ${this.i18n.t('prompt.back')}` }
  refreshSettings(): void { const d = this.save.data; const set = (n: string, v: string) => { const el = this.root.querySelector<HTMLInputElement>(`[name="${n}"]`); if (el) el.value = v }; set('musicVolume', String(d.musicVolume)); set('sfxVolume', String(d.sfxVolume)); set('sensitivity', String(d.sensitivity)); for (const t of this.root.querySelectorAll<HTMLButtonElement>('.toggle')) { const on = d[t.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'] === true; t.setAttribute('aria-pressed', String(on)); const span = t.querySelector('span'); if (span) span.textContent = on ? this.i18n.t('settings.on') : this.i18n.t('settings.off') } }

  private template(): string {
    const range = (name: string, key: string, min: number, max: number, step: number) => `<label class="setting-row"><span data-i18n="${key}"></span><input data-nav type="range" name="${name}" min="${min}" max="${max}" step="${step}"></label>`
    const toggle = (setting: string, key: string) => `<div class="setting-row"><span data-i18n="${key}"></span><button data-nav class="toggle" data-setting="${setting}" aria-pressed="false"><i></i><span></span></button></div>`
    return `
<section class="screen boot-screen is-active" data-screen="boot"><div class="boot-mark">NR<span>//</span></div><div class="boot-logo" data-i18n="game.title"></div><div class="boot-bar"><i></i></div><div class="boot-label" data-i18n="boot.loading"></div></section>
<section class="screen title-screen" data-screen="title"><div class="title-grid"></div><div class="title-glow"></div><div class="title-copy"><div class="brand-line"><span>HS AI SOLUTIONS</span><i></i><span>DRIVE SYSTEM / 01</span></div><h1 data-i18n="game.title"></h1><p class="tagline" data-i18n="game.tagline"></p><div class="title-rule"></div><nav class="main-menu"><button data-nav data-action="play" data-mode="quick" class="menu-btn primary"><b>01</b><span data-i18n="menu.start"></span><em>↗</em></button><button data-nav data-action="play" data-mode="career" class="menu-btn"><b>02</b><span data-i18n="menu.career"></span><em>↗</em></button><button data-nav data-action="play" data-mode="time" class="menu-btn"><b>03</b><span data-i18n="menu.time"></span><em>↗</em></button><button data-nav data-action="play" data-mode="drift" class="menu-btn"><b>04</b><span data-i18n="menu.drift"></span><em>↗</em></button><button data-nav data-action="garage" class="menu-btn"><b>05</b><span data-i18n="menu.garage"></span><em>↗</em></button></nav><div class="secondary-menu"><button data-nav data-action="play" data-mode="free" data-i18n="menu.free"></button><button data-nav data-action="notice" data-i18n="menu.multiplayer"></button><button data-nav data-action="settings" data-i18n="menu.settings"></button></div></div><div class="title-telemetry"><span data-i18n="menu.featured"></span><b>NEON CITY</b><small>RAIN / 03 LAPS / NIGHT RUN</small><div class="telemetry-line"><i></i><i></i><i></i><i></i><i></i></div></div><footer class="bottom-bar"><div class="prompts"></div><small data-i18n="credits.developer"></small><small>v0.1 / BUILD 001</small></footer></section>
<section class="screen race-hud" data-screen="hud"><div class="hud-vignette"></div><div class="hud-top"><div><span class="eyebrow" data-i18n="hud.track"></span><b data-slot="track"></b><small data-slot="track-subtitle"></small></div><div class="hud-center"><span class="countdown" data-slot="countdown"></span><span data-slot="camera"></span></div><div class="hud-right"><span class="eyebrow" data-i18n="hud.position"></span><b data-slot="position"></b><span class="lap-pill"><span data-i18n="hud.lap"></span> <b data-slot="lap"></b></span></div></div><div class="speed-readout"><span data-slot="speed">000</span><small>KM/H</small></div><div class="rpm-readout"><span data-slot="rpm"></span><i><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b></i></div><div class="gear-readout"><span data-slot="gear">1</span><small>GEAR</small></div><div class="race-stats"><div><span data-i18n="hud.time"></span><b data-slot="timer">00:00.0</b></div><div><span data-i18n="hud.car"></span><b data-slot="car"></b><small data-slot="class"></small></div><div><span data-i18n="hud.surface"></span><b data-slot="surface"></b><small data-slot="weather"></small></div></div><div class="boost-card"><span>BOOST</span><i><b data-slot="boost-bar"></b></i><small>SHIFT / <kbd>SPACE</kbd></small></div><div class="damage-card"><span>INTEGRITY</span><i><b data-slot="damage-bar"></b></i></div><div class="drift-card"><span>DRIFT SCORE</span><b data-slot="drift-score">0</b><small data-slot="drift-angle">0° ANGLE</small></div><button class="pause-button" data-action="pause" data-i18n-label="touch.pause">Ⅱ</button><div class="touch"><div class="touch-stick"><i></i></div><button class="touch-btn touch-handbrake" data-touch="jump" data-i18n="touch.handbrake"></button><button class="touch-btn touch-boost" data-touch="sprint" data-i18n="touch.boost"></button><button class="touch-btn touch-camera" data-touch="camera" data-i18n="touch.camera"></button></div></section>
<section class="screen modal-screen" data-screen="pause"><div class="modal-card"><span class="eyebrow">NEURO RACING / RUN CONTROL</span><h2 data-i18n="pause.title"></h2><button data-nav data-action="resume" class="menu-btn primary"><b>01</b><span data-i18n="menu.continue"></span><em>↗</em></button><button data-nav data-action="restart" class="menu-btn"><b>02</b><span data-i18n="menu.restart"></span><em>↗</em></button><button data-nav data-action="settings" class="menu-btn"><b>03</b><span data-i18n="menu.settings"></span><em>↗</em></button><button data-nav data-action="quit" class="menu-btn"><b>04</b><span data-i18n="menu.quit"></span><em>↗</em></button></div></section>
<section class="screen modal-screen" data-screen="settings"><div class="modal-card wide"><span class="eyebrow">NEURO RACING / SYSTEM</span><h2 data-i18n="settings.title"></h2><div class="settings-grid"><fieldset><legend data-i18n="settings.audio"></legend>${range('musicVolume', 'settings.music', 0, 1, 0.05)}${range('sfxVolume', 'settings.sfx', 0, 1, 0.05)}${toggle('muted', 'settings.mute')}</fieldset><fieldset><legend data-i18n="settings.controls"></legend>${range('sensitivity', 'settings.sensitivity', 0.2, 3, 0.1)}${toggle('invertY', 'settings.invertY')}</fieldset><fieldset><legend data-i18n="settings.display"></legend><div class="setting-row"><span data-i18n="settings.quality"></span><div class="seg" data-setting="quality"><button data-nav data-value="low">LOW</button><button data-nav data-value="medium">MED</button><button data-nav data-value="high">HIGH</button></div></div>${toggle('reducedMotion', 'settings.reducedMotion')}</fieldset></div><button data-nav data-action="back" class="menu-btn"><b>←</b><span data-i18n="menu.back"></span><em>↗</em></button></div></section>
<section class="screen modal-screen" data-screen="garage"><div class="modal-card garage-card"><span class="eyebrow">HS AI SOLUTIONS / MOTOR POOL</span><h2 data-i18n="garage.title"></h2><div class="garage-preview"><div class="garage-car-mark">NR</div><div><b>SPECTER X</b><small>HYPERCAR / 1,420 KG / 96 M/S</small></div></div><p data-i18n="garage.copy"></p><div class="upgrade-grid"><button data-nav data-action="play" data-mode="quick"><span data-i18n="garage.drive"></span><em>↗</em></button><button data-nav data-action="play" data-mode="free"><span data-i18n="garage.free"></span><em>↗</em></button></div><button data-nav data-action="back" class="menu-btn"><b>←</b><span data-i18n="menu.back"></span><em>↗</em></button></div></section>
<section class="screen modal-screen" data-screen="notice"><div class="modal-card"><span class="eyebrow">NEURO RACING / NETWORK</span><h2 data-i18n="notice.title"></h2><p data-i18n="notice.copy"></p><button data-nav data-action="back" class="menu-btn primary"><b>←</b><span data-i18n="menu.back"></span><em>↗</em></button></div></section>
<section class="screen modal-screen" data-screen="results"><div class="modal-card result-card"><span class="eyebrow" data-slot="result-track"></span><h2 class="result-title"></h2><div class="result-score">0</div><div class="result-grid"><div><span data-i18n="results.position"></span><b class="result-position"></b></div><div><span data-i18n="results.time"></span><b class="result-time"></b></div><div><span data-i18n="results.reward"></span><b class="result-reward"></b></div></div><button data-nav data-action="restart" class="menu-btn primary"><b>01</b><span data-i18n="results.retry"></span><em>↗</em></button><button data-nav data-action="quit" class="menu-btn"><b>02</b><span data-i18n="results.title"></span><em>↗</em></button></div></section>`
  }
}

function formatTime(seconds: number): string { const m = Math.floor(seconds / 60).toString().padStart(2, '0'); const s = (seconds % 60).toFixed(1).padStart(4, '0'); return `${m}:${s}` }

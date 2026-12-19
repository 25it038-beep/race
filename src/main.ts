import './styles/main.css'
import { Audio } from './engine/audio'
import { I18n, resolveLocale } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SAVE_KEY, SaveStore, type SaveData } from './engine/save'
import type { Game } from './game/game'
import { TouchControls } from './ui/touch'
import { Ui } from './ui/ui'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const save = new SaveStore()
  const firstRun = safeGet(SAVE_KEY) === null
  const i18n = new I18n(resolveLocale(save.data.locale, navigator.languages))
  const input = new Input(canvas)
  const audio = new Audio()
  let game: Game | undefined
  let loop: GameLoop | undefined
  let lockLostAt = 0

  const applySettings = (data: SaveData) => {
    input.sensitivity = data.sensitivity
    input.invertY = data.invertY
    audio.setVolumes(data.musicVolume, data.sfxVolume, data.muted)
    if (game) game.reducedMotion = data.reducedMotion
  }

  const pause = () => {
    if (!game || game.mode !== 'playing') return
    game.pause()
    ui.show('pause')
    input.unlockPointer()
  }
  const resume = () => {
    if (!game || game.mode !== 'paused') return
    audio.unlock()
    game.resume()
    ui.show('hud')
    loop?.resetAccumulator()
    input.lockPointer()
  }
  const startRun = (mode: Parameters<NonNullable<Game['start']>>[0] = 'quick') => {
    if (!game) return
    audio.unlock()
    audio.startMusic()
    game.start(mode)
    ui.show('hud')
    loop?.resetAccumulator()
    input.lockPointer()
  }

  const ui = new Ui(i18n, save, audio, input, {
    play: mode => startRun(mode),
    restart: () => startRun(game?.raceMode ?? 'quick'),
    resume,
    quit: () => {
      game?.toTitle()
      ui.show('title')
      input.unlockPointer()
    },
    garage: () => ui.show('garage'),
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (patch.locale) i18n.set(patch.locale)
      if (qualityChanged) game?.setQuality(save.data.quality)
    },
  })

  ui.show('boot')
  applySettings(save.data)
  let loaded = 0
  const track = <T>(promise: Promise<T>): Promise<T> => promise.then(value => {
    loaded += 1
    ui.setBootProgress(0.1 + (loaded / 4) * 0.9)
    return value
  })
  ui.setBootProgress(0.1)
  const [{ Game }, { Renderer, suggestQuality }, physics] = await Promise.all([
    track(import('./game/game')),
    track(import('./engine/renderer')),
    track(import('./engine/physics')),
    track(document.fonts.ready),
  ])
  await physics.initPhysics()
  if (firstRun) {
    save.update({ quality: suggestQuality() })
    ui.refreshSettings()
  }

  const renderer = new Renderer(canvas, save.data.quality)
  game = new Game(renderer, input, audio, {
    status: text => { document.body.dataset.status = text },
    end: result => {
      input.unlockPointer()
      window.setTimeout(() => ui.showResults(result), 500)
    },
  })
  game.reducedMotion = save.data.reducedMotion
  game.setQuality(save.data.quality)
  const currentGame = game

  if (import.meta.env.DEV) {
    const [{ registerGameTuning }, { tuning }] = await Promise.all([
      import('../scripts/manus-tuning/adapter.js'),
      import('./game/tuning'),
    ])
    await registerGameTuning(tuning)
  }

  loop = new GameLoop({
    beforeFrame: frameSeconds => input.update(frameSeconds),
    step: dt => currentGame.step(dt),
    render: (alpha, frameSeconds) => {
      if (input.consume('pause') && performance.now() - lockLostAt > 300) {
        if (currentGame.mode === 'playing') pause()
        else if (currentGame.mode === 'paused' && ui.screen === 'pause') resume()
      }
      ui.frame(frameSeconds)
      loop!.paused = currentGame.mode === 'paused'
      currentGame.render(alpha, frameSeconds)
      ui.updateRace(currentGame.telemetry())
    },
  })
  loop.start()

  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && currentGame.mode === 'playing' && input.method === 'keyboard') {
      lockLostAt = performance.now()
      pause()
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  })
  window.addEventListener('game:pause', pause)
  canvas.addEventListener('click', () => {
    if (currentGame.mode === 'playing') input.lockPointer()
  })
  new TouchControls(document.getElementById('ui')!, input, () => currentGame.mode === 'playing')

  window.setTimeout(() => ui.show('title'), 250)
  ;(window as unknown as { __game: unknown }).__game = { game: currentGame, ui, input, save }
}

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

boot().catch(error => {
  console.error(error)
  const el = document.getElementById('ui')
  if (el) el.innerHTML = `<div class="fatal">Failed to start: ${String((error as Error)?.message ?? error).replace(/[<>&]/g, '')}</div>`
})

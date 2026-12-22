/** ゲームの規則：画面遷移、支払い、獲得、フィーバー、演出の待ち行列 */
import { CONFIG } from '../data/config';
import { KANA } from '../data/kana';
import { isAllComplete, isNormalComplete, isRowComplete, hasKana, rowDef } from './collection';
import { judge } from './judge';
import {
  createFeverMachine,
  createRowMachine,
  fillRow,
  isRescue,
  replaceFeverPlush,
  resetArm,
  toMachineState,
  type Machine,
} from './machine';
import { advance, enterPhase, EPSILON, timeToBoundary } from './motion';
import { initialSaveData, loadSaveData, writeSaveData } from './save';
import type {
  Cutscene,
  CutsceneContent,
  EngineDeps,
  GameEvent,
  GameInput,
  GameState,
  KanaId,
  RowId,
  SceneId,
} from './types';

interface Fever {
  phase: 'running' | 'finishing';
  remainingMs: number;
  readonly caught: KanaId[];
  /** フィーバー中にそろった行（そろった順） */
  readonly completedRows: RowId[];
  /** 終了後に戻る台 */
  readonly origin: Machine;
}

const rowOf = (id: KanaId): RowId => KANA.find((k) => k.id === id)!.row;

const clampAxis = (v: number): number => (Number.isFinite(v) ? Math.min(Math.max(v, -1), 1) : 0);

const rowCutscene = (row: RowId): CutsceneContent => ({
  kind: 'row_complete',
  row,
  bonus: CONFIG.economy.rowBonus,
});

export function createGame({ storage, random }: EngineDeps) {
  const saved = loadSaveData(storage);
  let money = saved.money;
  let counts = { ...saved.counts };
  let winStreak = isNormalComplete(counts) ? 0 : saved.winStreak;
  let missStreaks = { ...saved.missStreaks };
  let isMuted = saved.isMuted;
  let isPaused = false;

  let scene: SceneId = 'title';
  let zukanReturn: SceneId = 'select';
  let machine: Machine | null = null;
  let fever: Fever | null = null;
  let cutscene: Cutscene | null = null;
  let cutsceneQueue: CutsceneContent[] = [];
  let nextCutsceneId = 1;
  /** 演出をすべて見終えたら移る画面 */
  let exitScene: 'select' | 'clear' | null = null;
  let events: GameEvent[] = [];

  const emit = (event: GameEvent): void => {
    events.push(event);
  };

  const persist = (): void => {
    writeSaveData(storage, { version: 1, money, counts, winStreak, missStreaks, isMuted });
  };

  const missStreakOf = (m: Machine): number => (m.id === 'fever' ? 0 : (missStreaks[m.id] ?? 0));

  function changeScene(next: SceneId): void {
    if (next !== 'play' && next !== 'zukan') machine = null;
    if (scene === next) return;
    scene = next;
    emit({ type: 'scene_changed', scene });
  }

  // ───── 演出 ─────

  function showNextCutscene(): boolean {
    const content = cutsceneQueue.shift();
    if (!content) return false;
    cutscene = { id: nextCutsceneId++, ...content };
    emit({ type: 'cutscene_started', cutscene });
    return true;
  }

  function finishCutscene(id: number): void {
    if (!cutscene || cutscene.id !== id) return;
    const { kind } = cutscene;
    cutscene = null;
    if (kind === 'fever_intro') startFever();
    if (showNextCutscene()) return;
    const next = exitScene;
    exitScene = null;
    if (next) changeScene(next);
  }

  // ───── フィーバー ─────

  function startFever(): void {
    if (!machine) return;
    exitScene = null;
    fever = {
      phase: 'running',
      remainingMs: CONFIG.fever.durationMs,
      caught: [],
      completedRows: [],
      origin: machine,
    };
    machine = createFeverMachine(counts, random);
    emit({ type: 'fever_started' });
  }

  function endFever(reason: 'time_up' | 'all_collected'): void {
    if (!fever || !machine) return;
    const { caught, completedRows, origin } = fever;
    if (machine.phase === 'aiming' && (machine.input.x || machine.input.y)) {
      emit({ type: 'arm_move_stopped' });
    }
    fever = null;
    machine = origin;
    resetArm(origin);
    origin.input = { x: 0, y: 0 };
    origin.needsNeutral = false;
    if (origin.id !== 'fever' && isRowComplete(counts, origin.id)) exitScene = 'select';
    else origin.plushes = origin.plushes.filter((p) => !hasKana(counts, p.kanaId));
    winStreak = 0;
    emit({ type: 'fever_ended', reason });
    cutsceneQueue.push({ kind: 'fever_result', caught }, ...completedRows.map(rowCutscene));
    if (isNormalComplete(counts)) cutsceneQueue.push({ kind: 'boss_unlock' });
    showNextCutscene();
  }

  // ───── 1プレイ ─────

  function pay(): boolean {
    if (money < CONFIG.economy.playCost) {
      emit({ type: 'money_short' });
      return false;
    }
    money -= CONFIG.economy.playCost;
    persist();
    emit({ type: 'coin_inserted', money });
    return true;
  }

  function startDescent(m: Machine): void {
    m.outcome = judge(m, isRescue(m, missStreakOf(m)), random);
    enterPhase(m, 'descending');
    emit({ type: 'arm_descending' });
  }

  /** releasing に入った瞬間に獲得・ミスを確定する */
  function settle(m: Machine): void {
    const target = m.outcome?.success
      ? m.plushes.find((p) => p.id === m.outcome?.targetId)
      : undefined;
    if (target) settleCatch(m, target.kanaId);
    else settleMiss(m);
    persist();
  }

  function settleCatch(m: Machine, kanaId: KanaId): void {
    const wasNormalComplete = isNormalComplete(counts);
    const wasAllComplete = isAllComplete(counts);
    const isNew = !hasKana(counts, kanaId);
    const row = m.id === 'fever' ? rowOf(kanaId) : m.id;
    const wasRowComplete = isRowComplete(counts, row);
    counts = { ...counts, [kanaId]: (counts[kanaId] ?? 0) + 1 };
    if (m.id !== 'fever') missStreaks = { ...missStreaks, [m.id]: 0 };
    emit({ type: 'plush_caught', kanaId, isNew, inFever: fever !== null });
    fever?.caught.push(kanaId);

    const completedRow = !wasRowComplete && isRowComplete(counts, row);
    if (completedRow) {
      const bonus = CONFIG.economy.rowBonus;
      money += bonus;
      emit({ type: 'row_completed', row, bonus, inFever: fever !== null });
    }
    const unlocked = !wasNormalComplete && isNormalComplete(counts);
    if (unlocked) emit({ type: 'boss_unlocked' });
    const cleared = !wasAllComplete && isAllComplete(counts);
    if (cleared) emit({ type: 'all_completed' });

    if (fever) {
      if (completedRow) fever.completedRows.push(row);
      return;
    }

    let startsFever = false;
    if (isNormalComplete(counts)) winStreak = 0;
    else if (++winStreak >= CONFIG.fever.winsToTrigger) {
      winStreak = 0;
      startsFever = true;
    } else if (winStreak === CONFIG.fever.winsToTrigger - 1) emit({ type: 'fever_reach' });

    if (completedRow) {
      cutsceneQueue.push(rowCutscene(row));
      exitScene = 'select';
    }
    if (unlocked) cutsceneQueue.push({ kind: 'boss_unlock' });
    if (cleared) {
      cutsceneQueue.push({ kind: 'ending' });
      exitScene = 'clear';
    }
    if (startsFever) cutsceneQueue.push({ kind: 'fever_intro' });
  }

  function settleMiss(m: Machine): void {
    let missStreak = 0;
    if (m.id !== 'fever') {
      missStreak = missStreakOf(m) + 1;
      missStreaks = { ...missStreaks, [m.id]: missStreak };
      winStreak = 0;
    }
    emit({ type: 'play_missed', missStreak, isRescueNext: isRescue(m, missStreak) });
  }

  /** releasing を終えた：ぬいぐるみを片づけて待機に戻し、たまった演出を出す */
  function finishCycle(m: Machine): void {
    const caughtId = m.outcome?.success ? m.outcome.targetId : null;
    resetArm(m);
    if (caughtId !== null) {
      if (m.id === 'fever') replaceFeverPlush(m, caughtId, counts, random);
      else {
        m.plushes = m.plushes.filter((p) => p.id !== caughtId);
        // おかわりの台を取りきったら並べ直す
        const row = rowDef(m.id);
        if (row && m.plushes.length === 0 && !exitScene) fillRow(m, row, counts, random);
      }
    }
    if (fever) {
      if (isNormalComplete(counts)) endFever('all_collected');
      else if (fever.phase === 'finishing') endFever('time_up');
    } else showNextCutscene();
  }

  function handleBoundary(m: Machine): void {
    switch (m.phase) {
      case 'moving_right':
        m.x = 1;
        enterPhase(m, 'wait_up');
        emit({ type: 'arm_move_stopped' });
        break;
      case 'moving_up':
        m.z = 1;
        emit({ type: 'arm_move_stopped' });
        startDescent(m);
        break;
      case 'descending':
        enterPhase(m, 'grabbing');
        break;
      case 'grabbing': {
        const held = m.plushes.find((p) => p.id === m.outcome?.targetId);
        m.heldPlushId = held?.id ?? null;
        enterPhase(m, 'lifting');
        emit({ type: 'arm_grabbed', kanaId: held?.kanaId ?? null });
        break;
      }
      case 'lifting': {
        const held = m.plushes.find((p) => p.id === m.heldPlushId);
        if (held && !m.outcome?.success) {
          m.heldPlushId = null;
          emit({ type: 'plush_slipped', kanaId: held.kanaId });
        } else enterPhase(m, 'returning');
        break;
      }
      case 'returning':
        enterPhase(m, 'releasing');
        settle(m);
        break;
      case 'releasing':
        finishCycle(m);
        break;
    }
  }

  function tick(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    let rest = deltaMs;
    while (!isPaused && !cutscene && scene === 'play' && machine) {
      const current: Machine = machine;
      const toMachine = timeToBoundary(current);
      const toTimeUp = fever?.phase === 'running' ? fever.remainingMs : Infinity;
      const step = Math.min(rest, toMachine, toTimeUp);
      advance(current, step);
      if (fever?.phase === 'running') fever.remainingMs -= step;
      rest -= step;

      const atBoundary = toMachine - step <= EPSILON;
      if (atBoundary) handleBoundary(current);
      const timeUp = fever?.phase === 'running' && fever.remainingMs <= EPSILON;
      if (fever && timeUp) {
        fever.remainingMs = 0;
        if (machine.phase === 'idle' || machine.phase === 'aiming') endFever('time_up');
        else fever.phase = 'finishing';
      }
      if (!atBoundary && !timeUp && rest <= EPSILON) break;
    }
  }

  // ───── 入力 ─────

  /** レバーとフックの傾きを反映する。hook は y=0 で呼ぶ */
  function tilt(m: Machine, x: number, y: number): void {
    const neutral = x === 0 && y === 0;
    const wasMoving = m.input.x !== 0 || m.input.y !== 0;
    m.input = { x, y };
    if (neutral) m.needsNeutral = false;

    if (m.phase === 'idle') {
      if (neutral || m.needsNeutral) return;
      // お金が足りないとき、倒している間は何度も知らせない
      const isShort = !fever && money < CONFIG.economy.playCost;
      if (isShort && wasMoving) return;
      if (!fever && !pay()) return;
      enterPhase(m, 'aiming');
      emit({ type: 'arm_move_started' });
    } else if (m.phase === 'aiming' && neutral === wasMoving) {
      emit({ type: neutral ? 'arm_move_stopped' : 'arm_move_started' });
    }
  }

  function grabFromAiming(m: Machine): void {
    if (m.input.x || m.input.y) {
      m.needsNeutral = true;
      emit({ type: 'arm_move_stopped' });
    }
    startDescent(m);
  }

  /** 実機と同じ：押すと動き出す */
  function pressButton(m: Machine, button: 'right' | 'up'): void {
    if (button === 'right') {
      if (m.phase !== 'idle' || !pay()) return;
      enterPhase(m, 'moving_right');
    } else {
      if (m.phase !== 'wait_up') return;
      enterPhase(m, 'moving_up');
    }
    emit({ type: 'arm_move_started' });
  }

  /** 離した所で止まる。[↑] はそのまま降下する。端に着いて止まった後の release は無視する */
  function releaseButton(m: Machine, button: 'right' | 'up'): void {
    if (button === 'right' && m.phase === 'moving_right') {
      enterPhase(m, 'wait_up');
      emit({ type: 'arm_move_stopped' });
    } else if (button === 'up' && m.phase === 'moving_up') {
      emit({ type: 'arm_move_stopped' });
      startDescent(m);
    }
  }

  function selectMachine(id: RowId): void {
    const row = rowDef(id);
    if (!row || (row.theme === 'boss' && !isNormalComplete(counts))) return;
    machine = createRowMachine(row, counts, random);
    changeScene('play');
  }

  function resetAll(): void {
    const fresh = initialSaveData(isMuted);
    money = fresh.money;
    counts = {};
    winStreak = 0;
    missStreaks = {};
    isPaused = false;
    fever = null;
    cutscene = null;
    cutsceneQueue = [];
    exitScene = null;
    persist();
    emit({ type: 'game_reset' });
    changeScene('title');
  }

  function dispatch(input: GameInput): void {
    // どの場面でも受け付ける入力
    switch (input.type) {
      case 'cutscene_done':
        finishCutscene(input.id);
        return;
      case 'set_muted':
        if (isMuted === input.muted) return;
        isMuted = input.muted;
        persist();
        emit({ type: 'muted_changed', muted: isMuted });
        return;
      case 'set_paused':
        isPaused = input.paused;
        return;
      case 'reset_all':
        resetAll();
        return;
    }
    if (cutscene) {
      // 操作は無視するが、指を離したことだけは覚えておく
      const released =
        (input.type === 'lever_move' && input.x === 0 && input.y === 0) ||
        (input.type === 'hook_move' && input.direction === 0);
      if (released && machine) machine.needsNeutral = false;
      return;
    }

    switch (input.type) {
      case 'start':
        if (scene === 'title') changeScene(isAllComplete(counts) ? 'clear' : 'select');
        return;
      case 'select_machine':
        if (scene === 'select') selectMachine(input.row);
        return;
      case 'back_to_select':
        if (scene === 'clear' || (scene === 'play' && !fever && machine?.phase === 'idle')) {
          changeScene('select');
        }
        return;
      case 'open_zukan':
        if (scene !== 'select' && scene !== 'clear') return;
        zukanReturn = scene;
        changeScene('zukan');
        return;
      case 'close_zukan':
        if (scene === 'zukan') changeScene(zukanReturn);
        return;
      case 'replay_ending':
        if (scene !== 'clear') return;
        cutsceneQueue.push({ kind: 'ending' });
        showNextCutscene();
        return;
      case 'refill_money': {
        const usable = scene === 'select' || (scene === 'play' && machine?.phase === 'idle');
        if (!usable || money >= CONFIG.economy.playCost) return;
        money += CONFIG.economy.refillAmount;
        persist();
        emit({ type: 'money_refilled', money });
        return;
      }
    }

    // ここから台の操作
    const m = machine;
    if (scene !== 'play' || !m) return;
    switch (input.type) {
      case 'button_press':
        if (m.control === 'button') pressButton(m, input.button);
        break;
      case 'button_release':
        if (m.control === 'button') releaseButton(m, input.button);
        break;
      case 'lever_move':
        if (m.control === 'lever') tilt(m, clampAxis(input.x), clampAxis(input.y));
        break;
      case 'catch_press':
        if (m.control === 'lever' && m.phase === 'aiming') grabFromAiming(m);
        break;
      case 'hook_move':
        if (m.control === 'hook') tilt(m, Math.sign(clampAxis(input.direction)), 0);
        break;
      case 'hook_tap':
        if (m.control === 'hook' && m.phase === 'aiming') grabFromAiming(m);
        break;
    }
  }

  function getState(): GameState {
    return {
      scene,
      money,
      counts: { ...counts },
      winStreak,
      machine:
        scene === 'play' && machine ? toMachineState(machine, counts, missStreakOf(machine)) : null,
      fever: fever
        ? { phase: fever.phase, remainingMs: fever.remainingMs, caught: [...fever.caught] }
        : null,
      cutscene,
      isBossUnlocked: isNormalComplete(counts),
      isCleared: isAllComplete(counts),
      isMuted,
      isPaused,
    };
  }

  /** たまったイベントを取り出す */
  function takeEvents(): GameEvent[] {
    const taken = events;
    events = [];
    return taken;
  }

  return { getState, dispatch, tick, takeEvents };
}

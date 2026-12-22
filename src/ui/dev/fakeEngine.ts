import type {
  Cutscene,
  CutsceneContent,
  Engine,
  FeverState,
  GameEvent,
  GameEventListener,
  GameInput,
  GameState,
  KanaCounts,
  MachineState,
  PlushState,
  RowId,
  SceneId,
} from '../../core/types';
import { CONFIG } from '../../data/config';
import { BOSS_ROW, KANA, NORMAL_KANA, ROWS } from '../../data/kana';

const ROW_MAP = new Map(ROWS.map((r) => [r.id, r]));

export interface DevFakeEngine extends Engine {
  devJumpScene(scene: SceneId, row?: RowId): void;
  devStartFever(): void;
  devTriggerCutscene(content: CutsceneContent): void;
  devSetMoney(money: number): void;
  devSetWinStreak(streak: number): void;
  devSetRescue(rescue: boolean): void;
  devPresetProgress(mode: 'empty' | 'mid' | 'almost_boss' | 'almost_clear' | 'all_clear'): void;
}

/**
 * 開発確認用の仮エンジン（src/ui/dev/ 専用。本番ビルドには含まれない）。
 * 本物のエンジン仕様＋リード確定事項に沿った状態遷移を再現する。
 */
export function createFakeEngine(): DevFakeEngine {
  const listeners = new Set<GameEventListener>();
  let nextPlushId = 1;
  let nextCutsceneId = 1;
  let prevSceneBeforeZukan: SceneId = 'select';
  let returnRowAfterFever: RowId = 'a';

  let scene: SceneId = 'title';
  let money: number = CONFIG.economy.initialMoney;
  let counts: Record<string, number> = {};
  let winStreak = 0;
  let missStreaks: Record<string, number> = {};
  let isMuted = false;
  let isPaused = false;
  let fever: FeverState | null = null;
  let cutscene: Cutscene | null = null;
  const cutsceneQueue: Cutscene[] = [];

  // 台の内部ランタイム
  let machine: MachineState | null = null;
  let phaseElapsedMs = 0;
  let moveElapsedMs = 0;
  let ringTimeMs = 0;
  let swayTimeMs = 0;
  let leverVec = { x: 0, y: 0 };
  let hookDir: -1 | 0 | 1 = 0;
  let needsZeroBeforeNextPlay = false;

  // 降下抽選の結果（仮エンジン用）
  let pendingTargetId: number | null = null;
  let pendingWillCatch = false;
  let pendingSlipped = false;
  let pendingStartPos = { x: 0, z: 0 };
  let feverCompletedRows: RowId[] = [];
  let rowBonusClaimed = new Set<RowId>();

  const emit = (ev: GameEvent) => {
    for (const l of [...listeners]) l(ev);
  };

  const isBossUnlocked = () => NORMAL_KANA.every((k) => (counts[k.id] ?? 0) > 0);
  const isCleared = () => KANA.every((k) => (counts[k.id] ?? 0) > 0);

  const enqueueCutscene = (content: CutsceneContent) => {
    const item: Cutscene = { id: nextCutsceneId++, ...content };
    if (!cutscene) {
      cutscene = item;
      emit({ type: 'cutscene_started', cutscene: item });
    } else {
      cutsceneQueue.push(item);
    }
  };

  const spawnPlushesForRow = (rowId: RowId): PlushState[] => {
    const row = ROW_MAP.get(rowId)!;
    const uncollected = row.kana.filter((k) => (counts[k] ?? 0) === 0);
    const list = uncollected.length > 0 ? uncollected : [...row.kana];
    return list.map((kanaId, idx) => {
      const ratio = list.length === 1 ? 0.5 : idx / (list.length - 1);
      const x = CONFIG.field.minX + ratio * (CONFIG.field.maxX - CONFIG.field.minX);
      const z =
        row.control === 'hook'
          ? CONFIG.hook.z
          : idx % 2 === 0
            ? 0.42
            : 0.72;
      return {
        id: nextPlushId++,
        kanaId,
        x,
        z,
        sway: 0,
        isNew: (counts[kanaId] ?? 0) === 0,
      };
    });
  };

  const spawnFeverPlushes = (): PlushState[] => {
    const out: PlushState[] = [];
    for (let i = 0; i < CONFIG.fever.plushCount; i++) {
      const pool = NORMAL_KANA;
      const pick = pool[Math.floor(Math.random() * pool.length)]!;
      const col = i % 5;
      const row = Math.floor(i / 5);
      out.push({
        id: nextPlushId++,
        kanaId: pick.id,
        x: CONFIG.field.minX + (col / 4) * (CONFIG.field.maxX - CONFIG.field.minX),
        z: row === 0 ? 0.4 : 0.75,
        sway: 0,
        isNew: (counts[pick.id] ?? 0) === 0,
      });
    }
    return out;
  };

  const openMachine = (rowId: RowId) => {
    const row = ROW_MAP.get(rowId)!;
    const tuning = row.theme === 'boss' ? CONFIG.machines.boss : CONFIG.machines.standard;
    const miss = missStreaks[rowId] ?? 0;
    machine = {
      id: rowId,
      control: row.control,
      theme: row.theme,
      phase: 'idle',
      arm: { position: { x: 0, y: 1, z: 0 }, open: 0 },
      plushes: spawnPlushesForRow(rowId),
      heldPlushId: null,
      ringPhase: row.control === 'hook' ? 0 : null,
      missStreak: miss,
      isRescue: tuning.rescueAfterMisses !== null && miss >= tuning.rescueAfterMisses,
    };
    phaseElapsedMs = 0;
    moveElapsedMs = 0;
    needsZeroBeforeNextPlay = false;
    scene = 'play';
    emit({ type: 'scene_changed', scene: 'play' });
  };

  const startFeverMachine = () => {
    feverCompletedRows = [];
    fever = {
      phase: 'running',
      remainingMs: CONFIG.fever.durationMs,
      caught: [],
    };
    machine = {
      id: 'fever',
      control: CONFIG.fever.control,
      theme: 'fever',
      phase: 'idle',
      arm: { position: { x: 0, y: 1, z: 0 }, open: 0 },
      plushes: spawnFeverPlushes(),
      heldPlushId: null,
      ringPhase: null,
      missStreak: 0,
      isRescue: false,
    };
    scene = 'play';
    emit({ type: 'fever_started' });
  };

  const endFever = (reason: 'time_up' | 'all_collected') => {
    const caught = fever ? [...fever.caught] : [];
    fever = null;
    emit({ type: 'fever_ended', reason });
    // 仕様確定事項：fever_result 表示時点で state.fever は null、machine は元の台へ戻っている
    const origRow = ROW_MAP.get(returnRowAfterFever)!;
    const origDone = origRow.kana.every((k) => (counts[k] ?? 0) > 0);
    if (origDone) {
      machine = null;
      scene = 'select';
      emit({ type: 'scene_changed', scene: 'select' });
    } else {
      openMachine(returnRowAfterFever);
    }
    enqueueCutscene({ kind: 'fever_result', caught });
    for (const r of feverCompletedRows) {
      enqueueCutscene({ kind: 'row_complete', row: r, bonus: CONFIG.economy.rowBonus });
    }
    if (isBossUnlocked()) {
      enqueueCutscene({ kind: 'boss_unlock' });
    }
  };

  const beginDescending = () => {
    if (!machine) return;
    const tuning = CONFIG.machines[machine.theme];
    const ax = machine.arm.position.x;
    const az = machine.arm.position.z;

    let nearest: PlushState | null = null;
    let bestD = Infinity;
    for (const p of machine.plushes) {
      const dx = p.x + p.sway - ax;
      const dz = machine.control === 'hook' ? 0 : p.z - az;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        nearest = p;
      }
    }

    pendingTargetId = null;
    pendingWillCatch = false;
    pendingSlipped = false;

    if (nearest) {
      if (machine.isRescue) {
        pendingTargetId = nearest.id;
        pendingWillCatch = true;
      } else {
        let tier: 'hit' | 'graze' | 'miss' =
          bestD <= tuning.hitRadius ? 'hit' : bestD <= tuning.grazeRadius ? 'graze' : 'miss';
        if (
          machine.control === 'hook' &&
          machine.ringPhase !== null &&
          Math.abs(machine.ringPhase) > CONFIG.hook.ringWindow
        ) {
          tier = tier === 'hit' ? 'graze' : 'miss';
        }
        if (tier !== 'miss') {
          pendingTargetId = nearest.id;
          const rate = tier === 'hit' ? tuning.hitRate : tuning.grazeRate;
          pendingWillCatch = Math.random() < rate;
        }
      }
    }

    if (leverVec.x !== 0 || leverVec.y !== 0 || hookDir !== 0) {
      needsZeroBeforeNextPlay = true;
    }

    machine = { ...machine, phase: 'descending', arm: { ...machine.arm, open: 1 } };
    phaseElapsedMs = 0;
    emit({ type: 'arm_descending' });
  };

  const payIfNeeded = (): boolean => {
    if (fever) return true;
    if (money < CONFIG.economy.playCost) {
      emit({ type: 'money_short' });
      return false;
    }
    money -= CONFIG.economy.playCost;
    emit({ type: 'coin_inserted', money });
    return true;
  };

  const getState = (): GameState => ({
    scene,
    money,
    counts: { ...counts } as KanaCounts,
    winStreak,
    machine,
    fever,
    cutscene,
    isBossUnlocked: isBossUnlocked(),
    isCleared: isCleared(),
    isMuted,
    isPaused,
  });

  const dispatch = (input: GameInput) => {
    if (input.type === 'set_muted') {
      isMuted = input.muted;
      emit({ type: 'muted_changed', muted: isMuted });
      return;
    }
    if (input.type === 'set_paused') {
      isPaused = input.paused;
      return;
    }
    if (input.type === 'reset_all') {
      counts = {};
      money = CONFIG.economy.initialMoney;
      winStreak = 0;
      missStreaks = {};
      fever = null;
      cutscene = null;
      cutsceneQueue.length = 0;
      machine = null;
      rowBonusClaimed.clear();
      scene = 'title';
      emit({ type: 'game_reset' });
      emit({ type: 'scene_changed', scene: 'title' });
      return;
    }
    if (input.type === 'cutscene_done') {
      if (!cutscene || cutscene.id !== input.id) return;
      const done = cutscene;
      cutscene = cutsceneQueue.shift() ?? null;
      if (cutscene) {
        emit({ type: 'cutscene_started', cutscene });
      } else {
        if (done.kind === 'fever_intro') {
          startFeverMachine();
        } else if (done.kind === 'ending') {
          machine = null;
          scene = 'clear';
          emit({ type: 'scene_changed', scene: 'clear' });
        } else if (done.kind === 'row_complete' && scene === 'play' && !fever) {
          machine = null;
          scene = 'select';
          emit({ type: 'scene_changed', scene: 'select' });
        }
      }
      return;
    }

    // 演出中は上記以外の入力を無視
    if (cutscene !== null) return;

    switch (input.type) {
      case 'start':
        if (scene !== 'title') return;
        scene = isCleared() ? 'clear' : 'select';
        emit({ type: 'scene_changed', scene });
        break;

      case 'select_machine':
        if (scene !== 'select') return;
        if (input.row === BOSS_ROW && !isBossUnlocked()) return;
        returnRowAfterFever = input.row;
        openMachine(input.row);
        break;

      case 'back_to_select':
        if (scene === 'clear') {
          scene = 'select';
          emit({ type: 'scene_changed', scene: 'select' });
          return;
        }
        if (scene !== 'play' || !machine || machine.phase !== 'idle' || fever) return;
        machine = null;
        scene = 'select';
        emit({ type: 'scene_changed', scene: 'select' });
        break;

      case 'open_zukan':
        if (scene !== 'select' && scene !== 'clear') return;
        prevSceneBeforeZukan = scene;
        scene = 'zukan';
        emit({ type: 'scene_changed', scene: 'zukan' });
        break;

      case 'close_zukan':
        if (scene !== 'zukan') return;
        scene = prevSceneBeforeZukan;
        emit({ type: 'scene_changed', scene });
        break;

      case 'replay_ending':
        if (scene !== 'clear') return;
        enqueueCutscene({ kind: 'ending' });
        break;

      case 'refill_money':
        if (money >= CONFIG.economy.playCost) return;
        if (scene !== 'select' && !(scene === 'play' && machine?.phase === 'idle' && !fever)) return;
        money += CONFIG.economy.refillAmount;
        emit({ type: 'money_refilled', money });
        break;

      case 'button_press': {
        if (scene !== 'play' || !machine || machine.control !== 'button') return;
        if (input.button === 'right') {
          if (machine.phase === 'idle') {
            if (!payIfNeeded()) return;
            machine = { ...machine, phase: 'moving_right' };
            moveElapsedMs = 0;
            emit({ type: 'arm_move_started' });
          } else if (machine.phase === 'moving_right' && moveElapsedMs >= CONFIG.button.minMoveMs) {
            machine = { ...machine, phase: 'wait_up' };
            emit({ type: 'arm_move_stopped' });
          }
        } else if (input.button === 'up') {
          if (machine.phase === 'wait_up') {
            machine = { ...machine, phase: 'moving_up' };
            moveElapsedMs = 0;
            emit({ type: 'arm_move_started' });
          } else if (machine.phase === 'moving_up' && moveElapsedMs >= CONFIG.button.minMoveMs) {
            emit({ type: 'arm_move_stopped' });
            beginDescending();
          }
        }
        break;
      }

      case 'lever_move': {
        leverVec = { x: input.x, y: input.y };
        if (input.x === 0 && input.y === 0) {
          needsZeroBeforeNextPlay = false;
          return;
        }
        if (scene !== 'play' || !machine || machine.control !== 'lever') return;
        if (machine.phase === 'idle' && !needsZeroBeforeNextPlay) {
          if (!payIfNeeded()) return;
          machine = { ...machine, phase: 'aiming' };
          emit({ type: 'arm_move_started' });
        }
        break;
      }

      case 'catch_press': {
        if (scene !== 'play' || !machine || machine.control !== 'lever' || machine.phase !== 'aiming') return;
        beginDescending();
        break;
      }

      case 'hook_move': {
        hookDir = input.direction;
        if (input.direction === 0) {
          needsZeroBeforeNextPlay = false;
          return;
        }
        if (scene !== 'play' || !machine || machine.control !== 'hook') return;
        if (machine.phase === 'idle' && !needsZeroBeforeNextPlay) {
          if (!payIfNeeded()) return;
          machine = {
            ...machine,
            phase: 'aiming',
            arm: { ...machine.arm, position: { ...machine.arm.position, z: CONFIG.hook.z } },
          };
          emit({ type: 'arm_move_started' });
        }
        break;
      }

      case 'hook_tap': {
        if (scene !== 'play' || !machine || machine.control !== 'hook' || machine.phase !== 'aiming') return;
        beginDescending();
        break;
      }
    }
  };

  const tick = (deltaMs: number) => {
    if (deltaMs <= 0 || isPaused || cutscene !== null || scene !== 'play' || !machine) return;
    const dt = deltaMs / 1000;
    const tuning = CONFIG.machines[machine.theme];

    // フィーバー時計
    if (fever && fever.phase === 'running') {
      const rem = Math.max(0, fever.remainingMs - deltaMs);
      fever = { ...fever, remainingMs: rem };
      if (rem <= 0) {
        if (machine.phase === 'idle' || machine.phase === 'aiming') {
          endFever('time_up');
          return;
        }
        fever = { ...fever, phase: 'finishing' };
      }
    }

    // ボス台の揺れ
    if (tuning.swayAmplitude > 0) {
      swayTimeMs += deltaMs;
      const sway = Math.sin((swayTimeMs / tuning.swayPeriodMs) * Math.PI * 2) * tuning.swayAmplitude;
      machine = {
        ...machine,
        plushes: machine.plushes.map((p) => (p.id === machine!.heldPlushId ? p : { ...p, sway })),
      };
    }

    // フック式の輪っか往復
    if (machine.control === 'hook') {
      ringTimeMs += deltaMs;
      const ringPhase = Math.sin((ringTimeMs / CONFIG.hook.ringPeriodMs) * Math.PI * 2);
      machine = { ...machine, ringPhase };
    }

    const scale = tuning.cycleScale;
    let pos = { ...machine.arm.position };
    let open = machine.arm.open;

    switch (machine.phase) {
      case 'moving_right': {
        moveElapsedMs += deltaMs;
        pos.x = Math.min(1, pos.x + tuning.moveSpeed * dt);
        machine = { ...machine, arm: { position: pos, open } };
        if (pos.x >= 1) {
          machine = { ...machine, phase: 'wait_up' };
          emit({ type: 'arm_move_stopped' });
        }
        break;
      }
      case 'moving_up': {
        moveElapsedMs += deltaMs;
        pos.z = Math.min(1, pos.z + tuning.moveSpeed * dt);
        machine = { ...machine, arm: { position: pos, open } };
        if (pos.z >= 1) {
          emit({ type: 'arm_move_stopped' });
          beginDescending();
        }
        break;
      }
      case 'aiming': {
        if (machine.control === 'lever') {
          pos.x = Math.max(0, Math.min(1, pos.x + leverVec.x * tuning.moveSpeed * dt));
          pos.z = Math.max(0, Math.min(1, pos.z + leverVec.y * tuning.moveSpeed * dt));
        } else if (machine.control === 'hook') {
          pos.x = Math.max(0, Math.min(1, pos.x + hookDir * tuning.moveSpeed * dt));
          pos.z = CONFIG.hook.z;
        }
        machine = { ...machine, arm: { position: pos, open } };
        break;
      }
      case 'descending': {
        phaseElapsedMs += deltaMs;
        const dur = CONFIG.cycleMs.descending * scale;
        const t = Math.min(1, phaseElapsedMs / dur);
        pos.y = 1 - t * 0.9;
        // 確定救済の吸い寄せ
        if (machine.isRescue && pendingTargetId !== null) {
          const target = machine.plushes.find((p) => p.id === pendingTargetId);
          if (target) {
            pos.x += (target.x + target.sway - pos.x) * Math.min(1, dt * 6);
            pos.z += (target.z - pos.z) * Math.min(1, dt * 6);
          }
        }
        open = machine.control === 'hook' ? 0 : Math.min(1, t * 2);
        machine = { ...machine, arm: { position: pos, open } };
        if (t >= 1) {
          machine = { ...machine, phase: 'grabbing' };
          phaseElapsedMs = 0;
        }
        break;
      }
      case 'grabbing': {
        phaseElapsedMs += deltaMs;
        const dur = CONFIG.cycleMs.grabbing * scale;
        const t = Math.min(1, phaseElapsedMs / dur);
        open = machine.control === 'hook' ? 0 : 1 - t;
        machine = { ...machine, arm: { position: pos, open } };
        if (t >= 1) {
          const grabbed =
            pendingTargetId !== null
              ? (machine.plushes.find((p) => p.id === pendingTargetId) ?? null)
              : null;
          machine = {
            ...machine,
            phase: 'lifting',
            heldPlushId: grabbed ? grabbed.id : null,
            arm: { position: pos, open: 0 },
          };
          phaseElapsedMs = 0;
          emit({ type: 'arm_grabbed', kanaId: grabbed ? grabbed.kanaId : null });
        }
        break;
      }
      case 'lifting': {
        phaseElapsedMs += deltaMs;
        const dur = CONFIG.cycleMs.lifting * scale;
        const t = Math.min(1, phaseElapsedMs / dur);
        pos.y = 0.1 + t * 0.9;
        if (!pendingWillCatch && !pendingSlipped && machine.heldPlushId !== null && t >= 0.52) {
          const slipped = machine.plushes.find((p) => p.id === machine!.heldPlushId);
          pendingSlipped = true;
          machine = { ...machine, heldPlushId: null };
          if (slipped) emit({ type: 'plush_slipped', kanaId: slipped.kanaId });
        }
        machine = { ...machine, arm: { position: pos, open: 0 } };
        if (t >= 1) {
          pendingStartPos = { x: pos.x, z: pos.z };
          machine = { ...machine, phase: 'returning' };
          phaseElapsedMs = 0;
        }
        break;
      }
      case 'returning': {
        phaseElapsedMs += deltaMs;
        const dur = CONFIG.cycleMs.returning * scale;
        const t = Math.min(1, phaseElapsedMs / dur);
        pos.x = pendingStartPos.x * (1 - t);
        pos.z = pendingStartPos.z * (1 - t);
        pos.y = 1;
        machine = { ...machine, arm: { position: pos, open: 0 } };
        if (t >= 1) {
          // releasing に入った瞬間に獲得／ミスを確定（ぬいぐるみはまだ plushes と heldPlushId に残す）
          machine = { ...machine, phase: 'releasing' };
          phaseElapsedMs = 0;
          handleEnterReleasing();
        }
        break;
      }
      case 'releasing': {
        phaseElapsedMs += deltaMs;
        const dur = CONFIG.cycleMs.releasing * scale;
        const t = Math.min(1, phaseElapsedMs / dur);
        open = machine.control === 'hook' ? 0 : t;
        machine = { ...machine, arm: { position: pos, open } };
        if (t >= 1) {
          handleFinishReleasing();
        }
        break;
      }
      case 'idle':
      case 'wait_up':
        break;
    }
  };

  let postReleaseQueue: CutsceneContent[] = [];
  let postReleaseEndFever: 'time_up' | 'all_collected' | null = null;

  const handleEnterReleasing = () => {
    if (!machine) return;
    postReleaseQueue = [];
    postReleaseEndFever = null;

    const held =
      machine.heldPlushId !== null
        ? (machine.plushes.find((p) => p.id === machine!.heldPlushId) ?? null)
        : null;

    if (held) {
      const wasNew = (counts[held.kanaId] ?? 0) === 0;
      const wasBossUnlocked = isBossUnlocked();
      const wasCleared = isCleared();
      counts[held.kanaId] = (counts[held.kanaId] ?? 0) + 1;

      if (fever) {
        fever = { ...fever, caught: [...fever.caught, held.kanaId] };
      } else {
        if (machine.id !== 'fever') {
          missStreaks[machine.id] = 0;
        }
      }

      emit({ type: 'plush_caught', kanaId: held.kanaId, isNew: wasNew, inFever: fever !== null });

      // 行コンプ判定
      const rowDef = ROWS.find((r) => r.kana.includes(held.kanaId));
      if (rowDef && wasNew && rowDef.kana.every((k) => (counts[k] ?? 0) > 0)) {
        if (!rowBonusClaimed.has(rowDef.id)) {
          rowBonusClaimed.add(rowDef.id);
          money += CONFIG.economy.rowBonus;
          emit({
            type: 'row_completed',
            row: rowDef.id,
            bonus: CONFIG.economy.rowBonus,
            inFever: fever !== null,
          });
          if (fever) {
            feverCompletedRows.push(rowDef.id);
          } else {
            postReleaseQueue.push({
              kind: 'row_complete',
              row: rowDef.id,
              bonus: CONFIG.economy.rowBonus,
            });
          }
        }
      }

      const nowBossUnlocked = isBossUnlocked();
      const nowCleared = isCleared();

      if (!wasBossUnlocked && nowBossUnlocked) {
        emit({ type: 'boss_unlocked' });
        if (fever) {
          postReleaseEndFever = 'all_collected';
        } else {
          postReleaseQueue.push({ kind: 'boss_unlock' });
        }
      } else if (!wasCleared && nowCleared) {
        emit({ type: 'all_completed' });
        postReleaseQueue.push({ kind: 'ending' });
      } else if (!fever && !nowBossUnlocked) {
        winStreak += 1;
        if (winStreak === 2) {
          emit({ type: 'fever_reach' });
        } else if (winStreak >= CONFIG.fever.winsToTrigger) {
          winStreak = 0;
          postReleaseQueue.push({ kind: 'fever_intro' });
        }
      }
    } else {
      if (!fever) {
        winStreak = 0;
        const rowId = machine.id;
        const nextMiss = (missStreaks[rowId] ?? 0) + 1;
        missStreaks[rowId] = nextMiss;
        const rescueLimit = CONFIG.machines[machine.theme].rescueAfterMisses;
        const isRescueNext = rescueLimit !== null && nextMiss >= rescueLimit;
        emit({ type: 'play_missed', missStreak: nextMiss, isRescueNext });
      }
    }
  };

  const handleFinishReleasing = () => {
    if (!machine) return;
    const heldId = machine.heldPlushId;
    let nextPlushes = machine.plushes.filter((p) => p.id !== heldId);
    if (fever && heldId !== null) {
      const old = machine.plushes.find((p) => p.id === heldId);
      const pick = NORMAL_KANA[Math.floor(Math.random() * NORMAL_KANA.length)]!;
      if (old) {
        nextPlushes = [
          ...nextPlushes,
          {
            id: nextPlushId++,
            kanaId: pick.id,
            x: old.x,
            z: old.z,
            sway: 0,
            isNew: (counts[pick.id] ?? 0) === 0,
          },
        ];
      }
    }

    const tuning = CONFIG.machines[machine.theme];
    const miss = machine.id === 'fever' ? 0 : (missStreaks[machine.id] ?? 0);
    machine = {
      ...machine,
      phase: 'idle',
      arm: { position: { x: 0, y: 1, z: 0 }, open: 0 },
      plushes: nextPlushes.map((p) => ({ ...p, isNew: (counts[p.kanaId] ?? 0) === 0 })),
      heldPlushId: null,
      missStreak: miss,
      isRescue: tuning.rescueAfterMisses !== null && miss >= tuning.rescueAfterMisses,
    };

    if (postReleaseEndFever) {
      endFever(postReleaseEndFever);
      return;
    }
    if (fever && fever.phase === 'finishing') {
      endFever('time_up');
      return;
    }
    for (const c of postReleaseQueue) {
      enqueueCutscene(c);
    }
    postReleaseQueue = [];
  };

  return {
    getState,
    dispatch,
    tick,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    // ─── Dev テスト専用ヘルパー ───
    devJumpScene(targetScene, row = 'a') {
      cutscene = null;
      cutsceneQueue.length = 0;
      fever = null;
      if (targetScene === 'play') {
        returnRowAfterFever = row;
        openMachine(row);
      } else {
        machine = null;
        scene = targetScene;
        emit({ type: 'scene_changed', scene: targetScene });
      }
    },

    devStartFever() {
      cutscene = null;
      cutsceneQueue.length = 0;
      returnRowAfterFever = 'a';
      startFeverMachine();
    },

    devTriggerCutscene(content) {
      cutscene = null;
      cutsceneQueue.length = 0;
      enqueueCutscene(content);
    },

    devSetMoney(val) {
      money = Math.max(0, Math.floor(val));
    },

    devSetWinStreak(streak) {
      winStreak = Math.max(0, Math.min(2, streak));
      if (winStreak === 2) emit({ type: 'fever_reach' });
    },

    devSetRescue(rescue) {
      if (!machine) return;
      machine = { ...machine, isRescue: rescue };
    },

    devPresetProgress(mode) {
      counts = {};
      rowBonusClaimed.clear();
      if (mode === 'mid') {
        for (const k of KANA.slice(0, 14)) counts[k.id] = k.id === 'あ' ? 3 : 1;
      } else if (mode === 'almost_boss') {
        for (const k of NORMAL_KANA.slice(0, 42)) counts[k.id] = 1;
      } else if (mode === 'almost_clear') {
        for (const k of NORMAL_KANA) counts[k.id] = 1;
        counts['わ'] = 1;
        counts['を'] = 1;
      } else if (mode === 'all_clear') {
        for (const k of KANA) counts[k.id] = 1;
      }
    },
  };
}

/**
 * 3エージェント共通の型契約。Step 0 完了後は凍結（変更は統合フェーズのみ）。
 * 挙動の説明は SPEC.md。このファイルには実行時コードを置かない。
 */

// ───────── 46音データ ─────────

export type KanaId =
  | 'あ' | 'い' | 'う' | 'え' | 'お'
  | 'か' | 'き' | 'く' | 'け' | 'こ'
  | 'さ' | 'し' | 'す' | 'せ' | 'そ'
  | 'た' | 'ち' | 'つ' | 'て' | 'と'
  | 'な' | 'に' | 'ぬ' | 'ね' | 'の'
  | 'は' | 'ひ' | 'ふ' | 'へ' | 'ほ'
  | 'ま' | 'み' | 'む' | 'め' | 'も'
  | 'や' | 'ゆ' | 'よ'
  | 'ら' | 'り' | 'る' | 'れ' | 'ろ'
  | 'わ' | 'を' | 'ん';

export type RowId = 'a' | 'ka' | 'sa' | 'ta' | 'na' | 'ha' | 'ma' | 'ya' | 'ra' | 'wa';

/** 行ごとの10台＋フィーバー台 */
export type MachineId = RowId | 'fever';

export type ControlType = 'button' | 'lever' | 'hook';
export type MachineTheme = 'standard' | 'boss' | 'fever';

export interface KanaDef {
  readonly id: KanaId;
  readonly row: RowId;
  /** ASCIIの識別名。例: し → 'shi'、を → 'wo' */
  readonly romaji: string;
  /** 読み上げ用の文字。「は」「へ」を助詞読みされないようカタカナで持つ */
  readonly speech: string;
}

export interface RowDef {
  readonly id: RowId;
  /** 表示名。例: 'あぎょう' */
  readonly label: string;
  readonly kana: readonly KanaId[];
  readonly control: ControlType;
  readonly theme: Exclude<MachineTheme, 'fever'>;
}

// ───────── 台の状態 ─────────

/**
 * 台の中の座標はすべて 0〜1 に正規化する。画面への投影は UI の仕事。
 * x: 0=左 → 1=右 / z: 0=手前 → 1=奥 / y: 0=床 → 1=天井
 */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * 1プレイの進行。
 * button: idle → moving_right → wait_up → moving_up → descending → …
 * lever / hook: idle → aiming → descending → …
 * 共通: descending → grabbing → lifting → returning → releasing → idle
 */
export type PlayPhase =
  | 'idle'
  | 'aiming'
  | 'moving_right'
  | 'wait_up'
  | 'moving_up'
  | 'descending'
  | 'grabbing'
  | 'lifting'
  | 'returning'
  | 'releasing';

export interface PlushState {
  /** 台の中で一意な番号。フィーバー台では同じ文字が複数並ぶので kanaId では識別しない */
  readonly id: number;
  readonly kanaId: KanaId;
  /** 揺れを含まない基準位置 */
  readonly x: number;
  readonly z: number;
  /** 揺れによる x 方向のずれ。当たり判定は x + sway で行う。揺れない台では 0 */
  readonly sway: number;
  /** ずかん未登録なら true */
  readonly isNew: boolean;
}

export interface ArmState {
  readonly position: Vec3;
  /** 0=閉 → 1=開。フック式では常に 0 */
  readonly open: number;
}

export interface MachineState {
  readonly id: MachineId;
  readonly control: ControlType;
  readonly theme: MachineTheme;
  readonly phase: PlayPhase;
  readonly arm: ArmState;
  readonly plushes: readonly PlushState[];
  /** アームが持っているぬいぐるみの PlushState.id */
  readonly heldPlushId: number | null;
  /**
   * フック式のリボン輪っかの向き。-1〜1 を往復し、0 が正面（引っかけやすい）。
   * 台の全ぬいぐるみで共通。フック式以外は null
   */
  readonly ringPhase: number | null;
  /** この台での連続ミス数 */
  readonly missStreak: number;
  /** true なら今回（idle 中は次回）のプレイは確定救済 */
  readonly isRescue: boolean;
}

// ───────── ゲーム全体の状態 ─────────

/** clear = 46音コンプ後のメニュー */
export type SceneId = 'title' | 'select' | 'play' | 'zukan' | 'clear';

export interface FeverState {
  /** finishing = 時間切れ後、降下済みの1回を最後まで動かしている状態 */
  readonly phase: 'running' | 'finishing';
  readonly remainingMs: number;
  /** このフィーバーで獲得した文字（重複あり、獲得順） */
  readonly caught: readonly KanaId[];
}

/**
 * 演出。表示中はエンジンの台とフィーバーの時計が止まる。
 * UI は再生を終えたら cutscene_done を id 付きで返す。
 */
export type Cutscene = { readonly id: number } & CutsceneContent;

export type CutsceneContent =
  | { readonly kind: 'row_complete'; readonly row: RowId; readonly bonus: number }
  | { readonly kind: 'fever_intro' }
  | { readonly kind: 'fever_result'; readonly caught: readonly KanaId[] }
  | { readonly kind: 'boss_unlock' }
  | { readonly kind: 'ending' };

/** キーが無い文字は未獲得。値は獲得数（1以上） */
export type KanaCounts = Readonly<Partial<Record<KanaId, number>>>;

export interface GameState {
  readonly scene: SceneId;
  readonly money: number;
  readonly counts: KanaCounts;
  /** 連続獲得数（0〜2）。2 が「あと1回！」 */
  readonly winStreak: number;
  /** scene が play のときだけ非 null。フィーバー中はフィーバー台 */
  readonly machine: MachineState | null;
  readonly fever: FeverState | null;
  /** 再生中の演出。待ち行列はエンジン内部で持つ */
  readonly cutscene: Cutscene | null;
  /** わ行以外の43文字がそろったか */
  readonly isBossUnlocked: boolean;
  /** 46音コンプ済みか */
  readonly isCleared: boolean;
  readonly isMuted: boolean;
  readonly isPaused: boolean;
}

// ───────── 操作入力（UI → エンジン）─────────

export type GameInput =
  // 画面
  | { readonly type: 'start' }
  | { readonly type: 'select_machine'; readonly row: RowId }
  | { readonly type: 'back_to_select' }
  | { readonly type: 'open_zukan' }
  | { readonly type: 'close_zukan' }
  // Aボタン式。押している間だけ動く。押したら press、離したら release を必ず送る
  | { readonly type: 'button_press'; readonly button: 'right' | 'up' }
  | { readonly type: 'button_release'; readonly button: 'right' | 'up' }
  // レバー式。各軸 -1〜1、y は奥が正。指を離したら (0, 0) を必ず送る
  | { readonly type: 'lever_move'; readonly x: number; readonly y: number }
  | { readonly type: 'catch_press' }
  // フック式。押している間 -1 / 1、離したら 0 を必ず送る
  | { readonly type: 'hook_move'; readonly direction: -1 | 0 | 1 }
  | { readonly type: 'hook_tap' }
  // お金・演出・設定
  | { readonly type: 'refill_money' }
  | { readonly type: 'cutscene_done'; readonly id: number }
  | { readonly type: 'replay_ending' }
  /** 確認ダイアログで「はい」が押された後にだけ送る */
  | { readonly type: 'reset_all' }
  | { readonly type: 'set_muted'; readonly muted: boolean }
  /** 横向き表示・確認ダイアログ中など、UI の都合で時計を止める */
  | { readonly type: 'set_paused'; readonly paused: boolean };

// ───────── ゲームイベント（エンジン → UI）─────────

export type GameEvent =
  | { readonly type: 'scene_changed'; readonly scene: SceneId }
  | { readonly type: 'coin_inserted'; readonly money: number }
  | { readonly type: 'money_short' }
  | { readonly type: 'money_refilled'; readonly money: number }
  | { readonly type: 'arm_move_started' }
  | { readonly type: 'arm_move_stopped' }
  | { readonly type: 'arm_descending' }
  /** 何もつかめなければ kanaId は null */
  | { readonly type: 'arm_grabbed'; readonly kanaId: KanaId | null }
  | { readonly type: 'plush_slipped'; readonly kanaId: KanaId }
  | {
      readonly type: 'plush_caught';
      readonly kanaId: KanaId;
      readonly isNew: boolean;
      readonly inFever: boolean;
    }
  | { readonly type: 'play_missed'; readonly missStreak: number; readonly isRescueNext: boolean }
  /** 2連続獲得で「あと1回！」 */
  | { readonly type: 'fever_reach' }
  | { readonly type: 'fever_started' }
  | { readonly type: 'fever_ended'; readonly reason: 'time_up' | 'all_collected' }
  | {
      readonly type: 'row_completed';
      readonly row: RowId;
      readonly bonus: number;
      readonly inFever: boolean;
    }
  | { readonly type: 'boss_unlocked' }
  | { readonly type: 'all_completed' }
  | { readonly type: 'cutscene_started'; readonly cutscene: Cutscene }
  | { readonly type: 'muted_changed'; readonly muted: boolean }
  | { readonly type: 'game_reset' };

export type GameEventListener = (event: GameEvent) => void;

// ───────── エンジン API ─────────

export interface Engine {
  /** 呼んだ時点の状態。受け取った側は書き換えず、フレームをまたいで保持しない */
  getState(): GameState;
  /** 今の場面で無効な入力は無視する（例外を投げない） */
  dispatch(input: GameInput): void;
  /** 経過時間だけ進める。エンジンは自分でタイマーや Date を使わない */
  tick(deltaMs: number): void;
  /** 戻り値は購読解除。状態を更新し終えてから通知する */
  subscribe(listener: GameEventListener): () => void;
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface EngineDeps {
  /** null なら保存なしで動く */
  readonly storage: StorageLike | null;
  /** 0以上1未満。テストでは固定値を渡す */
  readonly random: () => number;
}

export type CreateEngine = (deps: EngineDeps) => Engine;

/** localStorage に JSON で入れる形 */
export interface SaveDataV1 {
  readonly version: 1;
  readonly money: number;
  readonly counts: KanaCounts;
  readonly winStreak: number;
  readonly missStreaks: Readonly<Partial<Record<RowId, number>>>;
  readonly isMuted: boolean;
}

// ───────── UI ─────────

/** main.ts が呼ぶ UI 側のコールバック */
export interface UiCallbacks {
  /** 毎フレーム、エンジンの tick の後に呼ばれる。描画はここで行う */
  onFrame(state: GameState, deltaMs: number): void;
  onEvent(event: GameEvent): void;
}

export interface AppDeps {
  readonly root: HTMLElement;
  readonly engine: Pick<Engine, 'getState' | 'dispatch'>;
  readonly audio: AudioService;
}

export type CreateApp = (deps: AppDeps) => UiCallbacks;

// ───────── 音 ─────────

export type BgmId = 'normal' | 'fever' | 'boss' | 'ending';

export type SeId =
  | 'tap'
  | 'coin'
  | 'refill'
  | 'arm_move'
  | 'arm_stop'
  | 'arm_down'
  | 'grab'
  | 'slip'
  | 'get'
  | 'miss'
  | 'reach'
  | 'fever_start'
  | 'fever_end'
  | 'row_complete'
  | 'boss_unlock'
  | 'confetti';

export type VoiceLineId =
  | 'title'
  | 'get'
  | 'miss'
  | 'reach'
  | 'fever_start'
  | 'fever_end'
  | 'row_complete'
  | 'boss_unlock'
  | 'refill'
  | 'ending';

export type VoiceRequest =
  /** delayMs: 効果音が鳴り終わるのを待ってから話し始める */
  /** interrupt: 読んでいる途中の文字を止めて、すぐこの文字に切り替える（ずかん用） */
  | { readonly kind: 'kana'; readonly id: KanaId; readonly delayMs?: number; readonly interrupt?: boolean }
  | { readonly kind: 'line'; readonly id: VoiceLineId; readonly delayMs?: number };

/** どのメソッドも例外を投げない。音が出せない環境では黙って何もしない */
export interface AudioService {
  /** タップのハンドラ内から同期で呼ぶ。何度呼んでもよい */
  unlock(): void;
  /** 前の曲からフェードで切り替える。同じ曲の再生中に呼ばれたら続行する。アンロック前なら解除後に鳴らす */
  playBgm(id: BgmId): void;
  stopBgm(): void;
  playSe(id: SeId): void;
  /** 文字の声は、interrupt か stopVoice 以外では止めない。その間に来た声は、言い終わってから話す */
  speak(request: VoiceRequest): void;
  /** 文字を読み上げている間（話し始める前の待ち時間も含む） */
  isReadingKana(): boolean;
  stopVoice(): void;
  setMuted(muted: boolean): void;
  /** ページが隠れたとき */
  suspend(): void;
  /** ページに戻ったとき */
  resume(): void;
}

export type CreateAudio = () => AudioService;

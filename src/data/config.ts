import type { ControlType } from '../core/types';

/**
 * 調整用パラメータはすべてここに集める。
 * 長さは台の中の座標（0〜1）、速さは「座標/秒」、時間はミリ秒、確率は 0〜1。
 */

/** 腕前と確率に関わる台ごとの設定 */
export interface MachineTuning {
  /** 操作中と、戻りの移動の速さ */
  readonly moveSpeed: number;
  /** 降下・持ち上げ・戻りにかかる時間の倍率。小さいほど速い */
  readonly cycleScale: number;
  /** ぬいぐるみの中心からこの距離以内なら「狙いが合った」 */
  readonly hitRadius: number;
  /** この距離以内なら「かすった」。これより外は何もつかめない */
  readonly grazeRadius: number;
  readonly hitRate: number;
  readonly grazeRate: number;
  /** ぬいぐるみの揺れ幅。0 なら揺れない */
  readonly swayAmplitude: number;
  readonly swayPeriodMs: number;
  /** この回数続けてミスしたら、次の1回は必ず取れる。null なら救済なし */
  readonly rescueAfterMisses: number | null;
}

const STANDARD: MachineTuning = {
  moveSpeed: 0.52,
  cycleScale: 1,
  hitRadius: 0.133,
  grazeRadius: 0.205,
  hitRate: 0.8,
  grazeRate: 0.4,
  swayAmplitude: 0,
  swayPeriodMs: 2000,
  rescueAfterMisses: 3,
};

export const CONFIG = {
  storageKey: 'hiragana_crane_v1_state',

  loop: {
    /** 1フレームで進める上限。タブ復帰時の時間飛びを防ぐ */
    maxDeltaMs: 100,
  },

  economy: {
    initialMoney: 1000,
    playCost: 100,
    rowBonus: 300,
    refillAmount: 1000,
  },

  /** アームの速さは全台共通（STANDARD のまま）。台ごとに変えると遊んでいて混乱する */
  machines: {
    standard: STANDARD,
    boss: {
      ...STANDARD,
      hitRadius: 0.109,
      grazeRadius: 0.157,
      hitRate: 0.7,
      grazeRate: 0.25,
      swayAmplitude: 0.037,
      rescueAfterMisses: 4,
    },
    fever: {
      ...STANDARD,
      hitRadius: 0.193,
      grazeRadius: 0.29,
      hitRate: 1,
      grazeRate: 0.9,
      rescueAfterMisses: null,
    },
  } satisfies Record<string, MachineTuning>,

  /** cycleScale = 1 のときの各動作の時間。戻り（returning）は moveSpeed で動くのでここには無い */
  cycleMs: {
    descending: 1100,
    grabbing: 400,
    lifting: 1000,
    releasing: 700,
  },

  arm: {
    /** 抽選に外れたぬいぐるみを落とす位置（lifting の進み具合 0〜1） */
    slipAt: 0.5,
  },

  placement: {
    /** ランダム配置をやり直す回数。全部失敗したら等間隔に並べる */
    attempts: 200,
  },

  hook: {
    /** 輪っかが -1 → 1 → -1 と一往復する時間 */
    ringPeriodMs: 2400,
    /** |ringPhase| がこの値以内なら輪っかが正面 */
    ringWindow: 0.5,
    /** フック式の奥行きは固定 */
    z: 0.5,
  },

  /** ぬいぐるみを置く範囲。左手前（0, 0）はアームの初期位置と取り出し口 */
  field: {
    minX: 0.18,
    maxX: 0.97,
    minZ: 0.14,
    maxZ: 0.85,
  },

  fever: {
    winsToTrigger: 3,
    durationMs: 60_000,
    control: 'lever' as ControlType,
    /** 同時に並べる数。取られたら同じ場所に補充する */
    plushCount: 10,
    /** 未獲得の文字の抽選重み（獲得済みは1） */
    newKanaWeight: 3.5,
  },
} as const;

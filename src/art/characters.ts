/**
 * 演出・タイトル・案内用のオリジナル SVG イラスト群。
 * 仕様6章の制約を厳守：
 * - 爆弾・武器の表現は一切なし（まくのは星・ハート・紙吹雪だけ）
 * - トントンサフールには武器に見える棒ではなくカラフルなマラカスを持たせる
 * - トララレロ・トラララの靴には実在ブランドのロゴや線の模様を付けない
 */

const FONT_STACK = "'Hiragino Maru Gothic ProN', 'Yu Gothic UI', sans-serif";

/** お祝いキャラ「67」（数字の6と7をそのまま体にした可愛いオリジナルキャラ） */
export function createCharacter67Svg(): string {
  return `
    <svg class="char-67-svg" viewBox="0 0 260 210" aria-label="67のおいわいキャラ">
      <defs>
        <linearGradient id="g6" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffd2e8" />
          <stop offset="100%" stop-color="#ff8cbc" />
        </linearGradient>
        <linearGradient id="g7" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c4ecff" />
          <stop offset="100%" stop-color="#76c5ff" />
        </linearGradient>
      </defs>

      <!-- キラキラ背景星 -->
      <polygon points="34,36 38,45 48,46 40,52 43,62 34,56 25,62 28,52 20,46 30,45" fill="#ffd95a" />
      <polygon points="224,32 228,41 238,42 230,48 233,58 224,52 215,58 218,48 210,42 220,41" fill="#ff9cc2" />
      <circle cx="132" cy="22" r="6" fill="#9de8c4" />

      <!-- キャラ「6」 -->
      <g class="char67-bounce-a">
        <!-- パーティーハット -->
        <polygon points="62,48 80,14 96,48" fill="#ffe066" stroke="#c78b18" stroke-width="3" stroke-linejoin="round" />
        <circle cx="80" cy="14" r="6" fill="#ff7fb0" />
        <!-- バンザイの腕 -->
        <path d="M44 108 Q22 92 24 72" fill="none" stroke="#c95686" stroke-width="8" stroke-linecap="round" />
        <circle cx="24" cy="70" r="7" fill="#ffd2e8" stroke="#c95686" stroke-width="2.5" />
        <path d="M114 108 Q130 96 130 82" fill="none" stroke="#c95686" stroke-width="8" stroke-linecap="round" />
        <!-- 元気な足 -->
        <path d="M68 172 L60 192" stroke="#c95686" stroke-width="8" stroke-linecap="round" />
        <ellipse cx="56" cy="194" rx="11" ry="6" fill="#ff8cbc" stroke="#c95686" stroke-width="2.5" />
        <path d="M94 172 L102 192" stroke="#c95686" stroke-width="8" stroke-linecap="round" />
        <ellipse cx="106" cy="194" rx="11" ry="6" fill="#ff8cbc" stroke="#c95686" stroke-width="2.5" />
        <!-- 数字の「6」そのままの体 -->
        <text x="80" y="168" text-anchor="middle" font-size="146" font-weight="900"
          fill="url(#g6)" stroke="#c95686" stroke-width="7" paint-order="stroke"
          font-family="${FONT_STACK}">6</text>
        <!-- きらきら顔（6のお腹部分） -->
        <circle cx="67" cy="128" r="5.5" fill="#4f223b" />
        <circle cx="65.5" cy="126" r="2" fill="#ffffff" />
        <circle cx="95" cy="128" r="5.5" fill="#4f223b" />
        <circle cx="93.5" cy="126" r="2" fill="#ffffff" />
        <ellipse cx="57" cy="136" rx="6" ry="3.5" fill="#ff7fa8" opacity="0.6" />
        <ellipse cx="105" cy="136" rx="6" ry="3.5" fill="#ff7fa8" opacity="0.6" />
        <path d="M74 136 Q81 146 88 136" fill="none" stroke="#4f223b" stroke-width="3.2" stroke-linecap="round" />
      </g>

      <!-- キャラ「7」 -->
      <g class="char67-bounce-b">
        <!-- ちいさな王冠 -->
        <polygon points="154,46 160,26 172,38 182,22 192,38 204,26 208,46" fill="#ffd95a" stroke="#b97d14" stroke-width="2.8" stroke-linejoin="round" />
        <!-- バンザイの腕 -->
        <path d="M148 106 Q134 94 134 80" fill="none" stroke="#3c7eb5" stroke-width="8" stroke-linecap="round" />
        <path d="M210 100 Q234 86 234 66" fill="none" stroke="#3c7eb5" stroke-width="8" stroke-linecap="round" />
        <circle cx="234" cy="64" r="7" fill="#c4ecff" stroke="#3c7eb5" stroke-width="2.5" />
        <!-- 元気な足 -->
        <path d="M168 172 L160 192" stroke="#3c7eb5" stroke-width="8" stroke-linecap="round" />
        <ellipse cx="156" cy="194" rx="11" ry="6" fill="#76c5ff" stroke="#3c7eb5" stroke-width="2.5" />
        <path d="M190 172 L198 192" stroke="#3c7eb5" stroke-width="8" stroke-linecap="round" />
        <ellipse cx="202" cy="194" rx="11" ry="6" fill="#76c5ff" stroke="#3c7eb5" stroke-width="2.5" />
        <!-- 数字の「7」そのままの体 -->
        <text x="180" y="168" text-anchor="middle" font-size="146" font-weight="900"
          fill="url(#g7)" stroke="#3c7eb5" stroke-width="7" paint-order="stroke"
          font-family="${FONT_STACK}">7</text>
        <!-- きらきら顔（7の上部横棒あたり） -->
        <circle cx="169" cy="88" r="5.2" fill="#1e3c5c" />
        <circle cx="167.5" cy="86.2" r="1.9" fill="#ffffff" />
        <circle cx="195" cy="88" r="5.2" fill="#1e3c5c" />
        <circle cx="193.5" cy="86.2" r="1.9" fill="#ffffff" />
        <ellipse cx="160" cy="95" rx="5.5" ry="3.2" fill="#ff8db5" opacity="0.58" />
        <ellipse cx="204" cy="95" rx="5.5" ry="3.2" fill="#ff8db5" opacity="0.58" />
        <path d="M176 96 Q182 104 188 96" fill="none" stroke="#1e3c5c" stroke-width="3" stroke-linecap="round" />
      </g>
    </svg>
  `.trim();
}

/** わ行ボス台の「怖すぎないイタズラ悪役筐体」（封印解除演出用） */
export function createBossCabinetSvg(unlocked: boolean): string {
  return `
    <svg class="boss-unlock-svg" viewBox="0 0 220 220" aria-label="わぎょうのぼすだい">
      <defs>
        <linearGradient id="bossBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#6e579c" />
          <stop offset="55%" stop-color="#3c2b61" />
          <stop offset="100%" stop-color="#22173a" />
        </linearGradient>
      </defs>
      <!-- 小さな可愛い紫の角 -->
      <path d="M58 46 Q40 16 64 26 L74 44 Z" fill="#d9a6ff" stroke="#53338a" stroke-width="3" />
      <path d="M162 46 Q180 16 156 26 L146 44 Z" fill="#d9a6ff" stroke="#53338a" stroke-width="3" />
      <!-- 紫〜黒メタリック筐体 -->
      <rect x="44" y="40" width="132" height="156" rx="20" fill="url(#bossBody)" stroke="#1b1130" stroke-width="4" />
      <rect x="56" y="78" width="108" height="82" rx="12" fill="#4c3678" stroke="#c89eff" stroke-width="2.5" />
      <!-- いたずらにやり顔マーキー -->
      <ellipse cx="92" cy="58" rx="7" ry="6" fill="#ffe67d" />
      <circle cx="93" cy="58" r="3" fill="#2c1750" />
      <ellipse cx="128" cy="58" rx="7" ry="6" fill="#ffe67d" />
      <circle cx="127" cy="58" r="3" fill="#2c1750" />
      <path d="M96 67 Q110 78 124 67" fill="none" stroke="#ffd4f4" stroke-width="3.5" stroke-linecap="round" />
      <!-- 中のわ・を・ん -->
      <g font-family="${FONT_STACK}" font-weight="800" font-size="22" text-anchor="middle">
        <circle cx="78" cy="134" r="17" fill="#ece2ff" stroke="#7c5cd6" stroke-width="2.5" />
        <text x="78" y="142" fill="#2d1760">わ</text>
        <circle cx="110" cy="126" r="17" fill="#ece2ff" stroke="#7c5cd6" stroke-width="2.5" />
        <text x="110" y="134" fill="#2d1760">を</text>
        <circle cx="142" cy="134" r="17" fill="#ece2ff" stroke="#7c5cd6" stroke-width="2.5" />
        <text x="142" y="142" fill="#2d1760">ん</text>
      </g>
      <!-- 下部のボタン -->
      <circle cx="92" cy="178" r="9" fill="#ff94c9" stroke="#ffffff" stroke-width="2" />
      <circle cx="128" cy="178" r="9" fill="#92d8ff" stroke="#ffffff" stroke-width="2" />

      ${
        unlocked
          ? `
            <!-- 封印がはじけてキラキラ解放！ -->
            <g class="boss-sparkle-burst">
              <polygon points="34,90 38,100 48,101 40,108 42,118 34,112 26,118 28,108 20,101 30,100" fill="#ffe169" />
              <polygon points="186,86 190,96 200,97 192,104 194,114 186,108 178,114 180,104 172,97 182,96" fill="#ff9cd0" />
              <circle cx="110" cy="18" r="7" fill="#9de8ff" />
            </g>
          `
          : `
            <!-- 封印リボン＆鍵 -->
            <path d="M40 84 L180 154 M180 84 L40 154" stroke="#ffd466" stroke-width="10" stroke-linecap="round" opacity="0.9" />
            <rect x="92" y="106" width="36" height="30" rx="8" fill="#ffe066" stroke="#99640b" stroke-width="3" />
            <path d="M100 106 V96 A10 10 0 0 1 120 96 V106" fill="none" stroke="#ffe066" stroke-width="5" />
            <circle cx="110" cy="121" r="4" fill="#99640b" />
          `
      }
    </svg>
  `.trim();
}

/**
 * エンディングパレード SVG：
 * 丸っこいプロペラ飛行機ワニ（爆弾・武器ゼロ！まくのは星・ハート・紙吹雪だけ）の背中に、
 * トントンサフール（マラカス持ち）、バレリーナ・カプチーナ、トララレロ・トラララ（無地スニーカー）が乗ってお祝い！
 */
export function createEndingParadeSvg(): string {
  return `
    <svg class="ending-parade-svg" viewBox="0 0 360 270" aria-label="ひこうきワニと3にんぐみのおいわいパレード">
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#c9efff" />
          <stop offset="55%" stop-color="#ffeaf5" />
          <stop offset="100%" stop-color="#fff8d6" />
        </linearGradient>
        <linearGradient id="gatorBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#9cf0b8" />
          <stop offset="100%" stop-color="#58c785" />
        </linearGradient>
        <linearGradient id="wingGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffe580" />
          <stop offset="100%" stop-color="#ffb85c" />
        </linearGradient>
      </defs>

      <!-- パステル青空とふわふわ雲 -->
      <rect x="0" y="0" width="360" height="270" rx="22" fill="url(#skyGrad)" />
      <g fill="#ffffff" opacity="0.86">
        <ellipse cx="64" cy="48" rx="34" ry="16" />
        <ellipse cx="84" cy="44" rx="24" ry="14" />
        <ellipse cx="294" cy="54" rx="36" ry="15" />
        <ellipse cx="272" cy="50" rx="22" ry="13" />
      </g>

      <!-- ワニがまく星・ハート・紙吹雪（爆弾・武器は一切なし！） -->
      <g class="parade-confetti-group">
        <polygon points="74,210 78,219 88,220 80,226 83,236 74,230 65,236 68,226 60,220 70,219" fill="#ffd447" />
        <polygon points="184,224 187,231 195,232 189,237 191,245 184,240 177,245 179,237 173,232 181,231" fill="#7ad8ff" />
        <polygon points="274,212 278,220 287,221 280,227 282,236 274,231 266,236 268,227 261,221 270,220" fill="#ff94c2" />
        <!-- ハート -->
        <path d="M128 228 C120 218, 112 228, 128 240 C144 228, 136 218, 128 228 Z" fill="#ff73a8" />
        <path d="M232 222 C226 214, 218 222, 232 232 C246 222, 238 214, 232 222 Z" fill="#ff9966" />
        <!-- 紙吹雪 -->
        <rect x="44" y="196" width="10" height="6" rx="2" transform="rotate(24 44 196)" fill="#b39eff" />
        <rect x="154" y="214" width="9" height="6" rx="2" transform="rotate(-18 154 214)" fill="#8ce8b5" />
        <rect x="304" y="200" width="10" height="6" rx="2" transform="rotate(32 304 200)" fill="#ffd866" />
        <circle cx="102" cy="212" r="4.5" fill="#9de8ff" />
        <circle cx="252" cy="240" r="4.5" fill="#c9a6ff" />
      </g>

      <!-- 飛行機ワニ＋背中の3人組（ふわふわ飛行アニメ） -->
      <g class="parade-flyer">
        <!-- ──── 3人組（ワニの背中に仲良く乗車） ──── -->

        <!-- 1. トントンサフール（左：温かい木のドラムキャラ＋マラカス。棒は持たせない！） -->
        <g transform="translate(88, 66)">
          <!-- かわいい足 -->
          <path d="M14 54 L10 66 M26 54 L30 66" stroke="#8a5430" stroke-width="5" stroke-linecap="round" />
          <!-- 丸みのある木のボディ -->
          <rect x="6" y="8" width="28" height="48" rx="13" fill="#d99a62" stroke="#8a5430" stroke-width="2.6" />
          <ellipse cx="20" cy="11" rx="12" ry="4" fill="#f0c292" />
          <!-- 笑顔 -->
          <circle cx="14.5" cy="25" r="2.8" fill="#3d2110" />
          <circle cx="25.5" cy="25" r="2.8" fill="#3d2110" />
          <ellipse cx="10" cy="30" rx="3" ry="1.8" fill="#ff8ca8" opacity="0.6" />
          <ellipse cx="30" cy="30" rx="3" ry="1.8" fill="#ff8ca8" opacity="0.6" />
          <path d="M16 32 Q20 37 24 32" fill="none" stroke="#3d2110" stroke-width="2.2" stroke-linecap="round" />
          <!-- 両手にカラフルなマラカス（武器ではないおもちゃ楽器！） -->
          <path d="M6 34 L-4 24" stroke="#8a5430" stroke-width="3.6" stroke-linecap="round" />
          <ellipse cx="-7" cy="20" rx="6" ry="7.5" transform="rotate(-25 -7 20)" fill="#ff7fb0" stroke="#a63c68" stroke-width="1.8" />
          <circle cx="-8" cy="19" r="1.5" fill="#fff599" />
          <path d="M34 34 L44 24" stroke="#8a5430" stroke-width="3.6" stroke-linecap="round" />
          <ellipse cx="47" cy="20" rx="6" ry="7.5" transform="rotate(25 47 20)" fill="#ffe066" stroke="#b07b10" stroke-width="1.8" />
          <circle cx="48" cy="19" r="1.5" fill="#ff7fb0" />
        </g>

        <!-- 2. バレリーナ・カプチーナ（中央：ラテアートカップ頭＆ピンクチュチュのバレリーナ） -->
        <g transform="translate(154, 52)">
          <!-- 優雅な足とバレエシューズ -->
          <path d="M19 60 L15 76 M29 60 L34 75" stroke="#c9899e" stroke-width="3.5" stroke-linecap="round" />
          <ellipse cx="14" cy="77" rx="5.5" ry="3" fill="#ff8cbc" />
          <ellipse cx="35" cy="76" rx="5.5" ry="3" fill="#ff8cbc" />
          <!-- ふんわりピンクチュチュ -->
          <path d="M12 48 Q24 44 36 48 L44 63 Q24 68 4 63 Z" fill="#ffb8d9" stroke="#cc6494" stroke-width="2.2" />
          <path d="M15 39 L33 39 L35 50 L13 50 Z" fill="#ff9cc8" stroke="#cc6494" stroke-width="2" />
          <!-- 踊る腕 -->
          <path d="M14 42 Q2 32 6 20" fill="none" stroke="#e8b8a8" stroke-width="3.5" stroke-linecap="round" />
          <path d="M34 42 Q46 32 42 20" fill="none" stroke="#e8b8a8" stroke-width="3.5" stroke-linecap="round" />
          <!-- カプチーノカップの頭 -->
          <path d="M9 18 Q9 38 24 38 Q39 38 39 18 Z" fill="#fff7f0" stroke="#b88874" stroke-width="2.4" />
          <!-- カップの取っ手 -->
          <path d="M39 22 C46 22 46 33 38 33" fill="none" stroke="#b88874" stroke-width="2.8" />
          <!-- ふわふわフォームミルク＆ハートラテアート -->
          <ellipse cx="24" cy="17" rx="16" ry="7" fill="#fffaf5" stroke="#d9b49c" stroke-width="1.8" />
          <path d="M24 16 C21 12.5, 17 16, 24 20 C31 16, 27 12.5, 24 16 Z" fill="#c98a63" />
          <!-- にっこり顔 -->
          <circle cx="18" cy="27" r="2.2" fill="#523026" />
          <circle cx="30" cy="27" r="2.2" fill="#523026" />
          <path d="M21 31 Q24 34 27 31" fill="none" stroke="#523026" stroke-width="1.8" stroke-linecap="round" />
        </g>

        <!-- 3. トララレロ・トラララ（右：まんまる青いサメキャラ＋ロゴも線模様もない無地スニーカー！） -->
        <g transform="translate(208, 56)">
          <!-- 背びれ -->
          <path d="M18 14 Q24 0 32 14 Z" fill="#68b9ff" stroke="#2f6ea8" stroke-width="2.2" />
          <!-- ぷっくりサメ本体 -->
          <ellipse cx="24" cy="30" rx="22" ry="17" fill="#7ac4ff" stroke="#2f6ea8" stroke-width="2.5" />
          <ellipse cx="26" cy="36" rx="16" ry="9" fill="#e8f6ff" />
          <!-- しっぽ -->
          <path d="M4 28 L-6 20 L-4 36 Z" fill="#68b9ff" stroke="#2f6ea8" stroke-width="2" />
          <!-- にっこり目＆口 -->
          <circle cx="32" cy="25" r="2.8" fill="#1b3a5c" />
          <circle cx="31.2" cy="24" r="1" fill="#ffffff" />
          <path d="M28 33 Q35 37 40 32" fill="none" stroke="#1b3a5c" stroke-width="2.2" stroke-linecap="round" />
          <ellipse cx="27" cy="30" rx="3.2" ry="2" fill="#ff94b8" opacity="0.6" />
          <!-- 脚と完全無地の丸っこいスニーカー（ブランドロゴ・線模様一切なし！） -->
          <path d="M14 45 L12 56 M26 46 L26 56 M36 44 L38 56" stroke="#2f6ea8" stroke-width="3.6" stroke-linecap="round" />
          <rect x="4" y="54" width="15" height="9" rx="4.5" fill="#70c0ff" stroke="#2f6ea8" stroke-width="2" />
          <rect x="19" y="54" width="15" height="9" rx="4.5" fill="#70c0ff" stroke="#2f6ea8" stroke-width="2" />
          <rect x="33" y="54" width="15" height="9" rx="4.5" fill="#70c0ff" stroke="#2f6ea8" stroke-width="2" />
        </g>

        <!-- ──── 丸っこいプロペラ飛行機ワニ ──── -->
        <!-- 尾翼（後ろの小さなかわいいひれ翼） -->
        <path d="M52 146 L26 122 L34 152 Z" fill="url(#wingGrad)" stroke="#b3731e" stroke-width="2.8" stroke-linejoin="round" />
        <!-- 奥の翼 -->
        <ellipse cx="194" cy="126" rx="34" ry="11" transform="rotate(-14 194 126)" fill="#ffd86b" stroke="#b3731e" stroke-width="2.6" />

        <!-- ワニの丸っこい体（ずんぐり可愛い胴体） -->
        <path d="M54 158 C56 120, 128 112, 212 118 C258 122, 306 130, 310 156 C312 182, 260 194, 184 194 C106 194, 52 184, 54 158 Z"
          fill="url(#gatorBody)" stroke="#2e8755" stroke-width="3.4" />
        <!-- クリーム色のお腹 -->
        <path d="M84 176 Q190 198 294 170 Q252 194 184 194 Q120 194 84 176 Z" fill="#ebffd9" />
        <!-- 背中のまるいコブ -->
        <circle cx="88" cy="126" r="7" fill="#6fd998" stroke="#2e8755" stroke-width="2.2" />
        <circle cx="114" cy="121" r="7" fill="#6fd998" stroke="#2e8755" stroke-width="2.2" />

        <!-- 手前の主翼（星マーク付きのかわいい翼） -->
        <path d="M148 164 L222 158 L200 186 L132 184 Z" fill="url(#wingGrad)" stroke="#b3731e" stroke-width="2.8" stroke-linejoin="round" />
        <polygon points="178,164 180,170 186,171 181,175 183,181 178,177 173,181 175,175 170,171 176,170" fill="#ffffff" />

        <!-- パイロットゴーグル＆優しいにっこり目 -->
        <rect x="242" y="122" width="28" height="14" rx="7" fill="#ffe166" stroke="#8a5a12" stroke-width="2.2" />
        <circle cx="256" cy="129" r="5" fill="#d9f4ff" stroke="#8a5a12" stroke-width="1.6" />
        <circle cx="274" cy="144" r="5.5" fill="#214d33" />
        <circle cx="272.5" cy="142" r="2" fill="#ffffff" />
        <ellipse cx="264" cy="156" rx="7" ry="4" fill="#ff94b8" opacity="0.58" />
        <!-- やさしいワニ笑顔 -->
        <path d="M270 162 Q290 169 304 159" fill="none" stroke="#214d33" stroke-width="3" stroke-linecap="round" />

        <!-- くるくる回る鼻先の木製・金色プロペラ -->
        <g transform="translate(314, 154)">
          <g class="parade-propeller">
            <ellipse cx="0" cy="-22" rx="6" ry="20" fill="#ff9cc2" stroke="#a6426c" stroke-width="2" />
            <ellipse cx="0" cy="22" rx="6" ry="20" fill="#ff9cc2" stroke="#a6426c" stroke-width="2" />
          </g>
          <circle cx="0" cy="0" r="8" fill="#ffe066" stroke="#a67210" stroke-width="2.4" />
        </g>
      </g>
    </svg>
  `.trim();
}

/** タイトル画面のクレーンアーム＋もこもこぬいぐるみヒーロー SVG */
export function createTitleHeroSvg(): string {
  return `
    <svg class="title-hero-svg" viewBox="0 0 240 160" aria-hidden="true">
      <defs>
        <linearGradient id="tRail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="100%" stop-color="#9cb0cc" />
        </linearGradient>
      </defs>
      <rect x="20" y="10" width="200" height="12" rx="6" fill="url(#tRail)" stroke="#7c90ad" stroke-width="2" />
      <rect x="104" y="4" width="32" height="22" rx="7" fill="#eef4fc" stroke="#7c90ad" stroke-width="2.4" />
      <circle cx="120" cy="15" r="4" fill="#ff80b5" />
      <rect x="116" y="26" width="8" height="32" fill="url(#tRail)" />
      <!-- 爪 -->
      <path d="M120 62 L92 84 L100 108" fill="none" stroke="#d5e1f0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M120 62 L92 84 L100 108" fill="none" stroke="#7c90ad" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M120 62 L148 84 L140 108" fill="none" stroke="#d5e1f0" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M120 62 L148 84 L140 108" fill="none" stroke="#7c90ad" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="120" cy="60" r="11" fill="#e6effa" stroke="#7c90ad" stroke-width="2.4" />
      <!-- つかまれたもこもこ「あ」 -->
      <g transform="translate(82, 74)">
        <circle cx="38" cy="40" r="32" fill="#ffb8d2" stroke="#c95c86" stroke-width="3" />
        <circle cx="18" cy="18" r="9" fill="#ffb8d2" stroke="#c95c86" stroke-width="2.5" />
        <circle cx="58" cy="18" r="9" fill="#ffb8d2" stroke="#c95c86" stroke-width="2.5" />
        <circle cx="38" cy="41" r="23" fill="#fffafc" />
        <text x="38" y="51" text-anchor="middle" font-size="34" font-weight="800" fill="#542038"
          font-family="${FONT_STACK}">あ</text>
      </g>
      <!-- 周りのキラキラ星 -->
      <polygon points="44,86 48,94 57,95 50,101 52,110 44,105 36,110 38,101 31,95 40,94" fill="#ffd859" />
      <polygon points="196,74 200,82 209,83 202,89 204,98 196,93 188,98 190,89 183,83 192,82" fill="#8ce3ff" />
    </svg>
  `.trim();
}

/** 横向き警告用の「スマホをたてにする」SVG */
export function createRotatePhoneSvg(): string {
  return `
    <svg class="rotate-phone-svg" viewBox="0 0 120 120" aria-hidden="true">
      <rect x="34" y="18" width="52" height="84" rx="12" fill="#ffffff" stroke="#c96b96" stroke-width="4" />
      <rect x="40" y="28" width="40" height="60" rx="4" fill="#ffe6f2" />
      <circle cx="60" cy="94" r="3.5" fill="#c96b96" />
      <path d="M18 68 A44 44 0 0 1 40 24" fill="none" stroke="#ff7fb0" stroke-width="4.5" stroke-linecap="round" />
      <polygon points="44,16 32,20 42,30" fill="#ff7fb0" />
    </svg>
  `.trim();
}

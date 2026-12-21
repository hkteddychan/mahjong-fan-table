# 麻雀番數表 (Mahjong Fan Table)

香港 · 港式台牌 · 台灣 · 日本 麻雀番數速查 Android app，支援自設番數、命名儲存表格、留言同星投票排名。

- Package: `com.teddysir.mahjongfan`
- 技術：Java + WebView（單頁 HTML/CSS/JS，零第三方依賴），minSdk 24 / targetSdk 34
- 四張預設番數表：香港麻雀（新章）、**港式台牌（香港計法16張，計番冇上限）**、台灣 16 張、日本立直麻雀
- 開 app 自動開返最後瀏覽嘅番數表
- 自設番數：每個番數可以改，儲存喺本機 localStorage，可以還原預設
- 命名表格：任何張表可以「存做新表」改名儲存，**存咗就改唔到**，只可以「複製做新表」再改
- 網上功能（v2，唔使登入）：
  - 🏆 排名榜：上載咗嘅表按星數排名，撳入去睇
  - ⭐ 星投票：每部裝置每日只可以俾一星（本機＋伺服器雙重限制）
  - 💬 留言：要輸入名字先出到
- 後端：Cloudflare Worker + KV（`mjfan-api.teddy-spot.workers.dev`，source 喺 `api/worker.js`；live 版本可能落後 repo，部署前先對 `/api/health`）
- 分享：Android share intent，將成張表變文字傳俾牌友
- 私隱政策：https://mjfan-privacy.teddy-spot.workers.dev/

## 本地 build（local JDK 測試）

需要 JDK 17 + Android SDK（platforms;android-34, build-tools;34.0.0）。

```bash
# 1. 指返 SDK 位置
echo "sdk.dir=/path/to/android-sdk" > local.properties

# 2. arm64 Linux 先要：用 arm64 aapt2 代替官方 x86 版
#    （https://github.com/lzhiyong/android-sdk-tools releases 有 static build）
mkdir -p ~/.gradle
echo "android.aapt2FromMavenOverride=/path/to/aapt2-arm64" >> ~/.gradle/gradle.properties

# 3. Build（用 Gradle 8.9+；或 ./gradlew 如有生成 wrapper）
gradle assembleRelease bundleRelease
```

正式簽名（可選）：

```bash
export MJ_KEYSTORE=/path/to/release.keystore
export MJ_STORE_PASS=... MJ_KEY_PASS=... MJ_KEY_ALIAS=upload
gradle assembleRelease bundleRelease
```

冇設 `MJ_STORE_PASS` 嘅話，release 會 build 成 unsigned（一樣用嚟測試）。

## GitHub Actions build（CI 測試）

`.github/workflows/build.yml` 有兩個 job：

| Job | Runner | 重點 |
|---|---|---|
| `build-x86` | `ubuntu-latest` | 標準路徑，官方 aapt2 |
| `build-arm64` | `ubuntu-24.04-arm` | 模擬本地 arm64 環境，動態下載 arm64 aapt2 再 override |

兩個 job 都會出 debug APK、release APK、release AAB 做 artifacts。

## 目錄

```
shared/mahjong-engine.js         # 計番引擎單一真源（同步去 app assets 同 web/）
app/src/main/assets/index.html   # app UI（四分頁，離線）
app/src/main/java/.../MainActivity.java  # WebView + AndroidBridge
api/worker.js                    # Cloudflare Worker API（表格/星/留言/房間）
web/                             # web 前台（index/rules/press）
store/                           # Play 上架素材、管理後台、私隱政策
tests/engine.test.js             # 引擎單元測試：node tests/engine.test.js
```

## 資料來源

番數以公開常見標準做參考（香港新章：mahjonggame.hk；港式台牌：mahjonglogbook.com 常見枱表＋hoitoi.hk 開枱預設表；台灣 16 張：madestudio.com.tw 對照表；日本：立直麻雀標準役一覽），各地牌例有異，app 內可以自設。

## v2.2 Flagship Upgrade

- `shared/mahjong-engine.js`：單一真源引擎（繁/EN i18n、香港廣東牌＋台灣16張完整番/台資料集、食糊/聽牌判定、計番互斥、派彩與最優找數、SVG 牌面渲染），同步副本喺 `app/src/main/assets/` 同 `web/`，Gradle `syncSharedEngine` 喺 preBuild 自動同步。
- App：四分頁（番數大全／智能計番器／開枱記帳／規則設定）、Neo-Cantonese Emerald & Ivory 主題（淺/深色）、完全離線 WebView、AndroidBridge（震動/常亮/分享/系統主題/返回鍵）。
- 後端：`api/worker.js` 新增 `/api/health`、`/api/rules`、多人房間 `/api/room/*`（KV 24 小時 TTL，無綁定自動退回記憶體），舊表格/星投票/留言 API 保留。
- Web：`web/index.html`、`web/rules.html`、`web/press.html` 宣傳與互動番數表頁。
- 測試：`node tests/engine.test.js`（引擎單元測試）。

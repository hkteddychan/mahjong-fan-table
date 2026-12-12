package com.teddysir.mahjongfan;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends Activity {
    private WebView web;
    private long lastBackAt = 0L;
    // v2.0.4：assets 經 WebViewAssetLoader 用真 https origin 載入（照 Android 官方建議），
    // 取代 setAllowUniversalAccessFromFileURLs——fetch https API 由正常 https origin 發出，
    // CORS 直接生效，唔使任何 file URL flag，封鎖 file:// 相關攻擊面
    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    // 與 WebView 設計 tokens 一致：深色翡翠墨、淺色象牙
    private static final int COLOR_DARK = Color.rgb(0x10, 0x16, 0x13);
    private static final int COLOR_LIGHT = Color.rgb(0xF7, 0xF3, 0xE8);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // v2.2：硬件加速（manifest 亦有 android:hardwareAccelerated），牌面動畫更順
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web = new WebView(this);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        // 自訂 confirm／prompt 彈窗（唔用 WebView 預設，唔會喺標題顯示
        // appassets.androidplatform.net 呢類英文 origin；老人家見到英文會懵）
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("麻雀番數表")
                        .setMessage(message)
                        .setPositiveButton("好", (d, w) -> result.confirm())
                        .setNegativeButton("唔使", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue == null ? "" : defaultValue);
                input.setSingleLine(true);
                int pad = (int) (16 * getResources().getDisplayMetrics().density);
                input.setPadding(pad, pad, pad, pad);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("麻雀番數表")
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton("好", (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton("取消", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, android.webkit.WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith(APP_ORIGIN + "/assets/"); // 擋外部導航
            }
        });
        // v2.2：AndroidBridge 為正式名稱；Android 為舊版別名，同一實例兩邊都叫得到
        Bridge bridge = new Bridge();
        web.addJavascriptInterface(bridge, "AndroidBridge");
        web.addJavascriptInterface(bridge, "Android");
        web.loadUrl(APP_ORIGIN + "/assets/index.html");
        setContentView(web);
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /**
     * 返回鍵：先問網頁 window.handleAndroidBack()（例如關閉彈窗／返回上一版），
     * 回 true 就消費今次按鍵；否則兩秒內連按兩次先退出，避免誤觸。
     * 本 Activity 繼承 android.app.Activity（無 AndroidX activity 依賴），
     * 故用 override onBackPressed，唔引入新 Gradle 依賴。
     */
    @Override
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript(
                "(function(){try{return !!(window.handleAndroidBack&&window.handleAndroidBack());}"
                        + "catch(e){return false;}})()",
                value -> {
                    if ("true".equals(value)) return; // 網頁已處理
                    long now = System.currentTimeMillis();
                    if (now - lastBackAt <= 2000L) {
                        finish();
                    } else {
                        lastBackAt = now;
                        Toast.makeText(MainActivity.this, "再按一次退出麻雀計番", Toast.LENGTH_SHORT).show();
                    }
                });
    }

    class Bridge {
        /** 舊版分享（只傳內容）；新版請用 shareText(title, content)。 */
        @JavascriptInterface
        public void share(final String text) {
            shareText("分享番數表", text);
        }

        @JavascriptInterface
        public void shareText(final String title, final String content) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                if (title != null && !title.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, title);
                i.putExtra(Intent.EXTRA_TEXT, content == null ? "" : content);
                startActivity(Intent.createChooser(i,
                        (title == null || title.isEmpty()) ? "分享" : title));
            });
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show());
        }

        /** 觸感回饋：1 = 15ms 輕按；2 = 雙脈衝（例如食糊／重要操作）。 */
        @JavascriptInterface
        public void vibrate(final int pattern) {
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (pattern == 2) {
                        v.vibrate(VibrationEffect.createWaveform(
                                new long[]{0L, 25L, 70L, 25L},
                                new int[]{0, 180, 0, 180}, -1));
                    } else {
                        v.vibrate(VibrationEffect.createOneShot(
                                15L, VibrationEffect.DEFAULT_AMPLITUDE));
                    }
                } else if (pattern == 2) {
                    v.vibrate(new long[]{0L, 25L, 70L, 25L}, -1);
                } else {
                    v.vibrate(15L);
                }
            } catch (Exception ignored) {
                // 無震動硬件／權限異常唔應該令 app 崩潰
            }
        }

        /** 對局期間保持螢幕長亮；離開對局傳 false 還原系統設定。 */
        @JavascriptInterface
        public void keepScreenOn(final boolean on) {
            runOnUiThread(() -> {
                if (on) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        /** 跟隨網頁主題：狀態欄／導航欄底色與圖示明暗一併切換，保證對比。 */
        @JavascriptInterface
        public void setSystemTheme(final boolean isDark) {
            runOnUiThread(() -> {
                int bg = isDark ? COLOR_DARK : COLOR_LIGHT;
                getWindow().setStatusBarColor(bg);
                getWindow().setNavigationBarColor(bg);
                int flags = getWindow().getDecorView().getSystemUiVisibility();
                if (isDark) {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                } else {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                }
                getWindow().getDecorView().setSystemUiVisibility(flags);
            });
        }
    }
}

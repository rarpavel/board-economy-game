package com.ralevio.rollisle;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/**
 * «Тема» of the game (packages/client/src/settings/theme.ts) around the page: the launch screen, the window before the
 * page has drawn, and the clock over it. The choice is the page's; a copy is kept here, because Android draws the launch
 * screen before there is a page. Light until the player chooses, also on a phone in the dark theme.
 */
final class ShellTheme {

    /** The name of this object in the page (shell.js, shell/offline.html). */
    static final String JS_NAME = "RollisleSystem";

    private final Activity activity;
    private final SharedPreferences kept;

    ShellTheme(Activity activity) {
        this.activity = activity;
        kept = activity.getSharedPreferences("theme", Context.MODE_PRIVATE);
    }

    /** The phone's own theme, for `prefers-color-scheme`: WebView answers it by the app's theme, which is light. */
    @JavascriptInterface
    public boolean dark() {
        int mode = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    /** What the player has now, for the «No connection» page. */
    @JavascriptInterface
    public boolean pageIsDark() {
        String choice = choice();
        return "dark".equals(choice) || ("system".equals(choice) && dark());
    }

    private String choice() {
        return kept.getString("choice", "light");
    }

    void keep(String choice, WebView view) {
        if (!"dark".equals(choice) && !"system".equals(choice)) choice = "light";
        kept.edit().putString("choice", choice).apply();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Android remembers it for the next starts. Older ones have no such call: their launch screen stays light.
            int launch = R.style.AppTheme_NoActionBarLaunch;
            if ("dark".equals(choice)) launch = R.style.AppTheme_NoActionBarLaunch_Dark;
            else if ("system".equals(choice)) launch = R.style.AppTheme_NoActionBarLaunch_System;
            activity.getSplashScreen().setSplashScreenTheme(launch);
        }
        paint(view);
    }

    /** The window behind the page and the clock over it. */
    void paint(WebView view) {
        boolean dark = pageIsDark();
        // SystemBars paints the window with the theme's own background each time the page sets the bars' style.
        activity.getTheme().applyStyle(dark ? R.style.PageDark : R.style.PageLight, true);
        int color = ContextCompat.getColor(activity, dark ? R.color.page_dark : R.color.page);
        View decor = activity.getWindow().getDecorView();
        decor.setBackgroundColor(color);
        view.setBackgroundColor(color);
        // After Capacitor's SystemBars, which puts its own style from the config on the same queue.
        decor.post(() -> {
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(activity.getWindow(), decor);
            bars.setAppearanceLightStatusBars(!dark);
            bars.setAppearanceLightNavigationBars(!dark);
        });
    }
}

package com.ralevio.rollisle;

import android.content.ClipData;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.WebSettings;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * What Android's WebView lacks and the game uses: the share sheet, the screen wake lock and the phone's own theme.
 * assets/shell.js gives them to the page under their standard names, so the game needs no code for the app.
 */
@CapacitorPlugin(name = "RollisleShell")
public class ShellPlugin extends Plugin {

    private static final long DAY_MS = 24 * 60 * 60 * 1000L;

    private ShellTheme theme;

    @Override
    public void load() {
        theme = new ShellTheme(getActivity());
        bridge.getWebView().addJavascriptInterface(theme, ShellTheme.JS_NAME);
        theme.paint(bridge.getWebView());
        // Runs before the first page load (Bridge registers plugins first).
        // The game tells the player about a newer file by this version (packages/client/src/app/appUpdate.ts), and
        // shows nothing for sale in a store build (nativeApp.ts, isStoreApp).
        WebSettings settings = bridge.getWebView().getSettings();
        String marks = " Rollisle/" + BuildConfig.VERSION_NAME + (BuildConfig.STORE ? " RollisleStore/1" : "");
        settings.setUserAgentString(settings.getUserAgentString() + marks);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        try (InputStream in = getContext().getAssets().open("shell.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n = in.read(buffer); n > 0; n = in.read(buffer)) out.write(buffer, 0, n);
            String script = new String(out.toByteArray(), StandardCharsets.UTF_8);
            WebViewCompat.addDocumentStartJavaScript(
                bridge.getWebView(),
                script,
                Collections.singleton("https://play.rollisle.com")
            );
        } catch (IOException e) {
            Logger.error("shell.js is missing", e);
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        String png = call.getString("png");
        if ((text == null || text.isEmpty()) && png == null) {
            call.reject("nothing to share");
            return;
        }
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain");
        if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        if (png != null) {
            try {
                Uri picture = keepPicture(Base64.decode(png, Base64.DEFAULT));
                send.setType("image/png").putExtra(Intent.EXTRA_STREAM, picture);
                // The menu shows the picture, and the app the player picks may read this one file.
                send.setClipData(ClipData.newRawUri(null, picture));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (IOException | IllegalArgumentException e) {
                call.reject("the picture was not saved", e);
                return;
            }
        }
        getActivity().startActivity(Intent.createChooser(send, null));
        call.resolve();
    }

    /** Each picture has its own address: the app that got the last one may still be reading it. */
    private Uri keepPicture(byte[] png) throws IOException {
        long now = System.currentTimeMillis();
        File shared = new File(getContext().getCacheDir(), "shared"); // res/xml/shared_files.xml
        File[] earlier = shared.listFiles();
        if (earlier != null) {
            for (File dir : earlier) {
                if (now - dir.lastModified() < DAY_MS) continue;
                new File(dir, "rollisle.png").delete();
                dir.delete();
            }
        }
        File dir = new File(shared, String.valueOf(now));
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no folder for the picture");
        File file = new File(dir, "rollisle.png");
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(png);
        }
        return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".shared", file);
    }

    /** The player's choice in Settings, also at every start of the page. */
    @PluginMethod
    public void theme(PluginCall call) {
        String choice = call.getString("choice", "light");
        getActivity()
            .runOnUiThread(() -> {
                theme.keep(choice, bridge.getWebView());
                call.resolve();
            });
    }

    /** The phone went dark or light while the game is open; Android does not start the activity again (uiMode). */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        theme.paint(bridge.getWebView());
        bridge
            .getWebView()
            .evaluateJavascript("typeof rollisleSystemTheme === 'function' && rollisleSystemTheme()", null);
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity()
            .runOnUiThread(() -> {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                call.resolve();
            });
    }
}

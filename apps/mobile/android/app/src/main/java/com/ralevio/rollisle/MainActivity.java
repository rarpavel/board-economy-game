package com.ralevio.rollisle;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/** The game at play.rollisle.com in a WebView (ADR 0010), plus what a browser would do around it. */
public class MainActivity extends BridgeActivity {

    private static final String SITE_HOST = "play.rollisle.com";

    /** Android restores the activity with the intent that first started it: that link was used already. */
    private boolean restoring;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        restoring = savedInstanceState != null;
        registerPlugin(ShellPlugin.class);
        super.onCreate(savedInstanceState); // Ends with onNewIntent(getIntent()).
        restoring = false;
        EdgeToEdge.enable(this);
        if (bridge == null) return; // No WebView on the device: Capacitor shows its own page.

        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        WebView view = bridge.getWebView();
                        boolean offline = String.valueOf(view.getUrl()).equals(bridge.getErrorUrl());
                        if (!offline && view.copyBackForwardList().getCurrentIndex() > 0) {
                            // The page's own history.back(): WebView.goBack() skips entries added without a tap, and the
                            // match's «leave?» entry (MatchMenu.tsx) is one of them.
                            view.evaluateJavascript("history.back()", null);
                        } else {
                            // Like Home: the game stays open, so a match goes on when the player returns.
                            moveTaskToBack(true);
                        }
                    }
                }
            );

        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    // Android took the page's memory while the app was in the background: open the game again.
                    recreate();
                    return true;
                }
            }
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!restoring) openLink(intent);
    }

    /** An invite link (/r/, /c/, /f/, /league) tapped outside the app. */
    private void openLink(Intent intent) {
        if (bridge == null || intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri link = intent.getData();
        if (link == null || !"https".equals(link.getScheme()) || !SITE_HOST.equals(link.getHost())) return;
        bridge.getWebView().loadUrl(link.toString());
    }
}

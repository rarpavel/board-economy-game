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
    private static final String SIGN_IN_SCHEME = "com.ralevio.rollisle";

    /** Android restores the activity with the intent that first started it: that link was used already. */
    private boolean restoring;

    /** The page is there. A load cut off by another one ends on the «No connection» page, so the sign-in waits for it. */
    private boolean pageLoaded;

    /** A return from Google that came while the page was loading. */
    private String waitingReturn;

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
                public void onPageStarted(WebView view) {
                    pageLoaded = false;
                }

                @Override
                public void onPageLoaded(WebView view) {
                    pageLoaded = true;
                    String fragment = waitingReturn;
                    waitingReturn = null;
                    if (fragment != null) handOver(fragment);
                }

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

    /** An invite link (/r/, /c/, /f/, /league) tapped outside the app, or the way back from Google. */
    private void openLink(Intent intent) {
        if (bridge == null || intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri link = intent.getData();
        if (link != null && SIGN_IN_SCHEME.equals(link.getScheme())) {
            signInReturn(link);
            return;
        }
        if (link == null || !"https".equals(link.getScheme()) || !SITE_HOST.equals(link.getHost())) return;
        bridge.getWebView().loadUrl(link.toString());
    }

    /**
     * Any app or page can open this address, so only a well-formed code or a known error goes on, and the server takes
     * the code from the session that began the sign-in alone (packages/client/src/net/appSocial.ts).
     */
    private void signInReturn(Uri link) {
        if (!link.isHierarchical() || !"signin".equals(link.getHost())) return;
        String code = link.getQueryParameter("code");
        String error = link.getQueryParameter("error");
        String fragment;
        if (code != null && code.matches("[A-Za-z0-9]{32}")) fragment = "app=" + code;
        else if ("cancelled".equals(error) || "failed".equals(error)) fragment = "app-error=" + error;
        else return;
        if (pageLoaded) handOver(fragment);
        else waitingReturn = fragment;
    }

    private void handOver(String fragment) {
        WebView view = bridge.getWebView();
        view.evaluateJavascript(
            "typeof rollisleSignInReturn === 'function' && rollisleSignInReturn('" + fragment + "')",
            (taken) -> {
                // Not the game (the «No connection» page): the game starts with the code.
                if (!"true".equals(taken)) view.loadUrl("https://" + SITE_HOST + "/auth-return.html#" + fragment);
            }
        );
    }
}

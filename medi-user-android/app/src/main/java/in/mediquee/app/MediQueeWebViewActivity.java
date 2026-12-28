package in.mediquee.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;

/**
 * Safe full-screen WebView fallback when a Trusted Web Activity provider
 * cannot be launched on the user's device.
 */
public class MediQueeWebViewActivity extends ComponentActivity {
    public static final String EXTRA_URL = "in.mediquee.app.EXTRA_URL";
    private static final String DEFAULT_URL = "https://mediquee.in/";

    private WebView webView;

    private static boolean isAllowedHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        String normalized = host.toLowerCase(java.util.Locale.ROOT);
        return isExactOrSubdomain(normalized, "mediquee.in")
                || isExactOrSubdomain(normalized, "razorpay.com")
                || isExactOrSubdomain(normalized, "payu.in")
                || isExactOrSubdomain(normalized, "payubiz.in");
    }

    private static boolean isExactOrSubdomain(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setFitsSystemWindows(true);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) {
                    return false;
                }
                String scheme = uri.getScheme();
                if ("https".equalsIgnoreCase(scheme)) {
                    if (isAllowedHost(uri.getHost())) {
                        return false;
                    }
                }
                if (scheme == null) {
                    return true;
                }
                String lowerScheme = scheme.toLowerCase(java.util.Locale.ROOT);
                boolean isSafeExternal = "https".equals(lowerScheme)
                        || "http".equals(lowerScheme)
                        || "tel".equals(lowerScheme)
                        || "mailto".equals(lowerScheme)
                        || "geo".equals(lowerScheme)
                        || "upi".equals(lowerScheme);
                if (!isSafeExternal) {
                    return true;
                }
                try {
                    Intent external = "tel".equals(lowerScheme)
                            ? new Intent(Intent.ACTION_DIAL, uri)
                            : new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(external);
                    return true;
                } catch (Exception ignored) {
                    return true;
                }
            }
        });

        setContentView(webView);

        final OnBackPressedCallback backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);

        String url = getIntent().getStringExtra(EXTRA_URL);
        if (url == null || !url.startsWith("https://") || !isAllowedHost(Uri.parse(url).getHost())) {
            url = DEFAULT_URL;
        }
        webView.loadUrl(url);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}

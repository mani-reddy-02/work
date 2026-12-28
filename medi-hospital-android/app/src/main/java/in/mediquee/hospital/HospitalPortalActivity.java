package in.mediquee.hospital;

import android.Manifest;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.PathInterpolator;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Full-screen native app container for MediQuee Hospital Partner Portal.
 * Renders directly in an embedded hardware-accelerated WebView with zero
 * browser URL bar and launches with the native animated MediQuee splash screen.
 */
public class HospitalPortalActivity extends ComponentActivity {
    public static final String EXTRA_URL = "in.mediquee.hospital.EXTRA_URL";
    private static final String DEFAULT_URL = "https://mediquee.in/hospital/login";
    private static final String SUPPORT_PHONE_URI = "tel:8331045500";
    private static final String NATIVE_UA_MARKER = "MediQueeHospitalApp/1.0";

    private static final long MIN_SPLASH_DURATION_MS = 2350L;
    private static final long MAX_SPLASH_FAILSAFE_MS = 5500L;
    private static final long SPLASH_FADE_OUT_MS = 500L;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private FrameLayout rootContainer;
    private WebView webView;
    private View errorOverlay;
    private View splashOverlay;

    private boolean minSplashElapsed = false;
    private boolean initialPageFinished = false;
    private boolean splashDismissed = false;
    private boolean hasMainFrameError = false;

    private ValueCallback<Uri[]> pendingFileCallback;
    private PermissionRequest pendingWebPermissionRequest;
    private AnimatorSet splashAnimatorSet;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (pendingFileCallback == null) {
                    return;
                }
                Uri[] results = null;
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    results = WebChromeClient.FileChooserParams.parseResult(
                            result.getResultCode(), result.getData());
                }
                pendingFileCallback.onReceiveValue(results);
                pendingFileCallback = null;
            });

    private final ActivityResultLauncher<String[]> mediaPermissionLauncher =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), grantMap -> {
                if (pendingWebPermissionRequest == null) {
                    return;
                }
                PermissionRequest request = pendingWebPermissionRequest;
                pendingWebPermissionRequest = null;

                List<String> grantedResources = new ArrayList<>();
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                            && Boolean.TRUE.equals(grantMap.get(Manifest.permission.CAMERA))) {
                        grantedResources.add(resource);
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                            && Boolean.TRUE.equals(grantMap.get(Manifest.permission.RECORD_AUDIO))) {
                        grantedResources.add(resource);
                    }
                }
                if (grantedResources.isEmpty()) {
                    request.deny();
                } else {
                    request.grant(grantedResources.toArray(new String[0]));
                }
            });

    private static boolean isAllowedInAppHost(String host) {
        if (host == null || host.isEmpty()) {
            return false;
        }
        String normalized = host.toLowerCase(Locale.ROOT);
        return isExactOrSubdomain(normalized, "mediquee.in")
                || isExactOrSubdomain(normalized, "razorpay.com")
                || isExactOrSubdomain(normalized, "payu.in")
                || isExactOrSubdomain(normalized, "payubiz.in");
    }

    private static boolean isTrustedOriginForMedia(Uri origin) {
        if (origin == null || !"https".equalsIgnoreCase(origin.getScheme())) {
            return false;
        }
        String host = origin.getHost();
        if (host == null) {
            return false;
        }
        String normalized = host.toLowerCase(Locale.ROOT);
        return isExactOrSubdomain(normalized, "mediquee.in");
    }

    private static boolean isExactOrSubdomain(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    private static boolean isExternalNavigation(Uri uri) {
        String scheme = uri.getScheme();
        if (scheme == null || !"https".equalsIgnoreCase(scheme)) {
            return true;
        }
        String host = uri.getHost();
        if (host == null) {
            return true;
        }
        String normalizedHost = host.toLowerCase(Locale.ROOT);
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";

        // Keep Google Maps, WhatsApp links, and direct PDF downloads in dedicated system viewers
        if (normalizedHost.equals("wa.me")
                || normalizedHost.endsWith(".whatsapp.com")
                || normalizedHost.equals("maps.app.goo.gl")
                || (normalizedHost.contains("google.") && path.startsWith("/maps"))) {
            return true;
        }
        return !isAllowedInAppHost(normalizedHost);
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(
                this,
                SystemBarStyle.light(Color.WHITE, Color.WHITE),
                SystemBarStyle.light(Color.WHITE, Color.WHITE)
        );
        super.onCreate(savedInstanceState);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(Color.WHITE);

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime()
            );
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return windowInsets;
        });

        webView = createConfiguredWebView();
        errorOverlay = createErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        splashOverlay = createSplashOverlay();

        rootContainer.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rootContainer.addView(errorOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        rootContainer.addView(splashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(rootContainer);
        registerBackHandler();
        scheduleSplashDismissGates();

        String initialUrl = resolveStartUrl(getIntent());
        webView.loadUrl(initialUrl);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String target = resolveStartUrl(intent);
        if (webView != null && target != null) {
            webView.loadUrl(target);
        }
    }

    private String resolveStartUrl(Intent intent) {
        if (intent == null) {
            return DEFAULT_URL;
        }
        String candidate = intent.getStringExtra(EXTRA_URL);
        if (candidate == null && intent.getData() != null) {
            candidate = intent.getDataString();
        }
        if (candidate != null && candidate.startsWith("https://")) {
            Uri parsed = Uri.parse(candidate);
            if (isAllowedInAppHost(parsed.getHost())) {
                return candidate;
            }
        }
        return DEFAULT_URL;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createConfiguredWebView() {
        WebView view = new WebView(this);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
        view.setBackgroundColor(Color.WHITE);

        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUserAgentString(settings.getUserAgentString() + " " + NATIVE_UA_MARKER);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(view, true);

        view.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            handleFileDownload(url, userAgent, contentDisposition, mimeType);
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                try {
                    Intent chooserIntent = fileChooserParams.createIntent();
                    fileChooserLauncher.launch(chooserIntent);
                    return true;
                } catch (Exception error) {
                    pendingFileCallback = null;
                    Toast.makeText(
                            HospitalPortalActivity.this,
                            "Unable to open file picker",
                            Toast.LENGTH_SHORT
                    ).show();
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }
        });

        view.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView v, String url, Bitmap favicon) {
                hasMainFrameError = false;
                if (errorOverlay != null) {
                    errorOverlay.setVisibility(View.GONE);
                }
                super.onPageStarted(v, url, favicon);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                super.onPageFinished(v, url);
                if (!hasMainFrameError) {
                    initialPageFinished = true;
                    tryDismissSplash();
                }
            }

            @Override
            public void onReceivedError(
                    WebView v,
                    WebResourceRequest request,
                    WebResourceError error
            ) {
                if (request != null && request.isForMainFrame()) {
                    hasMainFrameError = true;
                    initialPageFinished = true;
                    if (errorOverlay != null) {
                        errorOverlay.setVisibility(View.VISIBLE);
                    }
                    tryDismissSplash();
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) {
                    return false;
                }
                String urlStr = uri.toString();
                if (urlStr.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
                    openExternalUri(uri);
                    return true;
                }
                if (!isExternalNavigation(uri)) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }
        });

        return view;
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        if (!isTrustedOriginForMedia(request.getOrigin())) {
            request.deny();
            return;
        }
        List<String> neededAndroidPermissions = new ArrayList<>();
        List<String> alreadyGrantedResources = new ArrayList<>();

        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED) {
                    alreadyGrantedResources.add(resource);
                } else {
                    neededAndroidPermissions.add(Manifest.permission.CAMERA);
                }
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    alreadyGrantedResources.add(resource);
                } else {
                    neededAndroidPermissions.add(Manifest.permission.RECORD_AUDIO);
                }
            }
        }

        if (neededAndroidPermissions.isEmpty()) {
            if (alreadyGrantedResources.isEmpty()) {
                request.deny();
            } else {
                request.grant(alreadyGrantedResources.toArray(new String[0]));
            }
            return;
        }

        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
        }
        pendingWebPermissionRequest = request;
        mediaPermissionLauncher.launch(neededAndroidPermissions.toArray(new String[0]));
    }

    private void handleFileDownload(
            String url,
            String userAgent,
            String contentDisposition,
            String mimeType
    ) {
        if (url == null || !url.startsWith("https://")) {
            return;
        }
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setMimeType(mimeType);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null && !cookies.isEmpty()) {
                req.addRequestHeader("Cookie", cookies);
            }
            if (userAgent != null) {
                req.addRequestHeader("User-Agent", userAgent);
            }
            req.setTitle(URLUtil.guessFileName(url, contentDisposition, mimeType));
            req.setDescription("Downloading MediQuee Hospital document");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    URLUtil.guessFileName(url, contentDisposition, mimeType)
            );
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(req);
                Toast.makeText(this, "Downloading file to Downloads folder", Toast.LENGTH_SHORT).show();
            }
        } catch (Exception error) {
            openExternalUri(Uri.parse(url));
        }
    }

    private void openExternalUri(Uri uri) {
        if (uri == null || uri.getScheme() == null) {
            return;
        }
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        boolean isAllowedScheme = "https".equals(scheme)
                || "http".equals(scheme)
                || "tel".equals(scheme)
                || "mailto".equals(scheme)
                || "geo".equals(scheme)
                || "upi".equals(scheme)
                || "whatsapp".equals(scheme);
        if (!isAllowedScheme) {
            return;
        }
        try {
            Intent intent = "tel".equals(scheme)
                    ? new Intent(Intent.ACTION_DIAL, uri)
                    : new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (Exception ignored) {
            Toast.makeText(this, "No app available to open link", Toast.LENGTH_SHORT).show();
        }
    }

    private View createSplashOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(Color.WHITE);
        overlay.setClickable(true);
        overlay.setFocusable(true);

        LinearLayout centerColumn = new LinearLayout(this);
        centerColumn.setOrientation(LinearLayout.VERTICAL);
        centerColumn.setGravity(Gravity.CENTER_HORIZONTAL);

        // Exact 1024 : 341 logo container matching medi-user SplashScreen.tsx
        int totalWidthPx = dp(300);
        int totalHeightPx = Math.round(totalWidthPx * (341f / 1024f));
        int emblemWidthPx = Math.round(totalWidthPx * 0.2861f);
        int wordmarkWidthPx = totalWidthPx - emblemWidthPx;

        LinearLayout logoRow = new LinearLayout(this);
        logoRow.setOrientation(LinearLayout.HORIZONTAL);
        logoRow.setGravity(Gravity.CENTER_VERTICAL);
        logoRow.setClipChildren(false);
        logoRow.setClipToPadding(false);

        ImageView emblemView = new ImageView(this);
        emblemView.setImageResource(R.drawable.splash_emblem);
        emblemView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        emblemView.setContentDescription("MediQuee Logo");
        logoRow.addView(emblemView, new LinearLayout.LayoutParams(emblemWidthPx, totalHeightPx));

        ImageView wordmarkView = new ImageView(this);
        wordmarkView.setImageResource(R.drawable.splash_wordmark);
        wordmarkView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        wordmarkView.setContentDescription("MediQuee Healthcare at Your Doorstep");
        logoRow.addView(wordmarkView, new LinearLayout.LayoutParams(wordmarkWidthPx, totalHeightPx));

        TextView subtitleView = new TextView(this);
        subtitleView.setText("HOSPITAL PARTNER PORTAL");
        subtitleView.setTextColor(Color.parseColor("#CC1769E0"));
        subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        subtitleView.setTypeface(Typeface.DEFAULT_BOLD);
        subtitleView.setLetterSpacing(0.12f);
        subtitleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subtitleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subtitleParams.topMargin = dp(10);

        centerColumn.addView(logoRow, new LinearLayout.LayoutParams(totalWidthPx, totalHeightPx));
        centerColumn.addView(subtitleView, subtitleParams);

        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        overlay.addView(centerColumn, columnParams);

        float animScale = Settings.Global.getFloat(
                getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1.0f);
        if (animScale <= 0f) {
            emblemView.setAlpha(1f);
            wordmarkView.setAlpha(1f);
            subtitleView.setAlpha(1f);
            return overlay;
        }

        // Initial positions mirroring mqLogoZoomOut + mqTitleReveal keyframes
        float centeredOffsetPx = emblemWidthPx * 1.2474f;
        emblemView.setAlpha(0f);
        emblemView.setScaleX(2.0f);
        emblemView.setScaleY(2.0f);
        emblemView.setTranslationX(centeredOffsetPx);

        wordmarkView.setAlpha(0f);
        wordmarkView.setTranslationX(-dp(12));

        subtitleView.setAlpha(0f);
        subtitleView.setTranslationY(dp(8));

        overlay.post(() -> startSplashAnimation(emblemView, wordmarkView, subtitleView));
        return overlay;
    }

    private void startSplashAnimation(View emblemView, View wordmarkView, View subtitleView) {
        if (splashDismissed) {
            return;
        }
        PathInterpolator cubicEase = new PathInterpolator(0.22f, 1f, 0.36f, 1f);

        ObjectAnimator emblemAlpha = ObjectAnimator.ofFloat(emblemView, View.ALPHA, 0f, 1f);
        emblemAlpha.setDuration(290L);

        ObjectAnimator emblemScaleX = ObjectAnimator.ofFloat(emblemView, View.SCALE_X, 2.0f, 1.0f);
        ObjectAnimator emblemScaleY = ObjectAnimator.ofFloat(emblemView, View.SCALE_Y, 2.0f, 1.0f);
        emblemScaleX.setDuration(1090L);
        emblemScaleY.setDuration(1090L);
        emblemScaleX.setInterpolator(cubicEase);
        emblemScaleY.setInterpolator(cubicEase);

        ObjectAnimator emblemSlide = ObjectAnimator.ofFloat(
                emblemView, View.TRANSLATION_X, emblemView.getTranslationX(), 0f);
        emblemSlide.setStartDelay(1090L);
        emblemSlide.setDuration(510L);
        emblemSlide.setInterpolator(cubicEase);

        ObjectAnimator wordmarkAlpha = ObjectAnimator.ofFloat(wordmarkView, View.ALPHA, 0f, 1f);
        ObjectAnimator wordmarkSlide = ObjectAnimator.ofFloat(wordmarkView, View.TRANSLATION_X, -dp(12), 0f);
        wordmarkAlpha.setStartDelay(1050L);
        wordmarkSlide.setStartDelay(1050L);
        wordmarkAlpha.setDuration(750L);
        wordmarkSlide.setDuration(750L);
        wordmarkAlpha.setInterpolator(cubicEase);
        wordmarkSlide.setInterpolator(cubicEase);

        ObjectAnimator subtitleAlpha = ObjectAnimator.ofFloat(subtitleView, View.ALPHA, 0f, 1f);
        ObjectAnimator subtitleSlide = ObjectAnimator.ofFloat(subtitleView, View.TRANSLATION_Y, dp(8), 0f);
        subtitleAlpha.setStartDelay(1250L);
        subtitleSlide.setStartDelay(1250L);
        subtitleAlpha.setDuration(600L);
        subtitleSlide.setDuration(600L);
        subtitleAlpha.setInterpolator(cubicEase);
        subtitleSlide.setInterpolator(cubicEase);

        splashAnimatorSet = new AnimatorSet();
        splashAnimatorSet.playTogether(
                emblemAlpha,
                emblemScaleX,
                emblemScaleY,
                emblemSlide,
                wordmarkAlpha,
                wordmarkSlide,
                subtitleAlpha,
                subtitleSlide
        );
        splashAnimatorSet.start();
    }

    private void scheduleSplashDismissGates() {
        mainHandler.postDelayed(() -> {
            minSplashElapsed = true;
            tryDismissSplash();
        }, MIN_SPLASH_DURATION_MS);

        mainHandler.postDelayed(() -> {
            minSplashElapsed = true;
            initialPageFinished = true;
            tryDismissSplash();
        }, MAX_SPLASH_FAILSAFE_MS);
    }

    private void tryDismissSplash() {
        if (splashDismissed || !minSplashElapsed || !initialPageFinished || splashOverlay == null) {
            return;
        }
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(SPLASH_FADE_OUT_MS)
                .setListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        if (splashOverlay != null) {
                            splashOverlay.setVisibility(View.GONE);
                        }
                    }
                })
                .start();
    }

    private View createErrorOverlay() {
        FrameLayout wrapper = new FrameLayout(this);
        wrapper.setBackgroundColor(Color.parseColor("#F5F8FD"));
        wrapper.setClickable(true);
        wrapper.setFocusable(true);
        int pad = dp(24);
        wrapper.setPadding(pad, pad, pad, pad);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        int cardPad = dp(28);
        card.setPadding(cardPad, cardPad, cardPad, cardPad);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.WHITE);
        cardBg.setCornerRadius(dp(24));
        cardBg.setStroke(dp(1), Color.parseColor("#E2E8F0"));
        card.setBackground(cardBg);
        card.setElevation(dp(4));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.splash_emblem);
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(dp(64), dp(64));
        iconParams.bottomMargin = dp(16);
        card.addView(icon, iconParams);

        TextView title = new TextView(this);
        title.setText("No Internet Connection");
        title.setTextColor(Color.parseColor("#0F172A"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19f);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleParams.bottomMargin = dp(8);
        card.addView(title, titleParams);

        TextView body = new TextView(this);
        body.setText("Please check your Wi-Fi or mobile data connection to access MediQuee Hospital.");
        body.setTextColor(Color.parseColor("#475569"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        body.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams bodyParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyParams.bottomMargin = dp(20);
        card.addView(body, bodyParams);

        Button retryBtn = new Button(this);
        retryBtn.setText("Retry Connection");
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#1769E0"));
        btnBg.setCornerRadius(dp(14));
        retryBtn.setBackground(btnBg);
        retryBtn.setOnClickListener(v -> {
            if (errorOverlay != null) {
                errorOverlay.setVisibility(View.GONE);
            }
            if (webView != null) {
                webView.reload();
            }
        });
        card.addView(retryBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));

        Button supportBtn = new Button(this);
        supportBtn.setText("Call Partner Support: 8331045500");
        supportBtn.setAllCaps(false);
        supportBtn.setTextColor(Color.parseColor("#1769E0"));
        supportBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        supportBtn.setTypeface(Typeface.DEFAULT_BOLD);
        supportBtn.setBackgroundColor(Color.TRANSPARENT);
        LinearLayout.LayoutParams supParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(44));
        supParams.topMargin = dp(8);
        supportBtn.setOnClickListener(v -> openExternalUri(Uri.parse(SUPPORT_PHONE_URI)));
        card.addView(supportBtn, supParams);

        FrameLayout.LayoutParams cardParams = new FrameLayout.LayoutParams(
                dp(360), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        wrapper.addView(card, cardParams);
        return wrapper;
    }

    private void registerBackHandler() {
        OnBackPressedCallback backCallback = new OnBackPressedCallback(true) {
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
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (splashAnimatorSet != null) {
            splashAnimatorSet.cancel();
            splashAnimatorSet = null;
        }
        if (pendingFileCallback != null) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
        }
        if (pendingWebPermissionRequest != null) {
            pendingWebPermissionRequest.deny();
            pendingWebPermissionRequest = null;
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}

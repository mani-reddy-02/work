package in.mediquee.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/**
 * Launches MediQuee as a Trusted Web Activity and falls back to an embedded
 * WebView if the device browser or TWA service throws an unexpected error.
 */
public class MediQueeLauncherActivity extends LauncherActivity {
    private static final String TAG = "MediQueeLauncher";
    private static final String DEFAULT_URL = "https://mediquee.in/";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        try {
            super.onCreate(savedInstanceState);
        } catch (Throwable error) {
            Log.e(TAG, "TWA launch failed during onCreate, opening WebView fallback", error);
            openWebViewFallback(DEFAULT_URL);
        }
    }

    @Override
    protected void launchTwa() {
        try {
            super.launchTwa();
        } catch (Throwable error) {
            Log.e(TAG, "TWA launch failed during launchTwa, opening WebView fallback", error);
            openWebViewFallback(DEFAULT_URL);
        }
    }

    @Override
    protected TwaLauncher.FallbackStrategy getFallbackStrategy() {
        return (context, twaBuilder, providerPackage, completionCallback) -> {
            Uri uri = twaBuilder.getUri();
            String url = uri != null ? uri.toString() : DEFAULT_URL;
            Intent intent = new Intent(context, MediQueeWebViewActivity.class);
            intent.putExtra(MediQueeWebViewActivity.EXTRA_URL, url);
            if (!(context instanceof android.app.Activity)) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            }
            context.startActivity(intent);
            if (completionCallback != null) {
                completionCallback.run();
            }
        };
    }

    private void openWebViewFallback(String url) {
        Intent intent = new Intent(this, MediQueeWebViewActivity.class);
        intent.putExtra(MediQueeWebViewActivity.EXTRA_URL, url);
        startActivity(intent);
        finish();
    }
}

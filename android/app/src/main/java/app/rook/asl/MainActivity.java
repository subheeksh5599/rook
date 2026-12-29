package app.rook.asl;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/** One full-screen web page: the Rook caller app. */
public class MainActivity extends Activity {
    private static final String HOST = "rook.187.127.137.136.sslip.io";
    private static final String ORIGIN = "https://" + HOST;
    private static final String START = ORIGIN + "/app/";
    private static final int ASK = 1;

    private WebView web;
    private View trouble;
    private boolean failed;
    private PermissionRequest waiting;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.main);
        web = findViewById(R.id.web);
        trouble = findViewById(R.id.trouble);
        findViewById(R.id.retry).setOnClickListener(v -> retry());
        fitSystemBars();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, type, length) -> openOutside(Uri.parse(url)));
        connectPage();
        web.loadUrl(START);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private static boolean isRook(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && (u.getPort() == -1 || u.getPort() == 443);
    }

    // ---- layout ----

    /** Keeps the page clear of the status bar, navigation bar, camera cutout and keyboard. */
    private void fitSystemBars() {
        if (Build.VERSION.SDK_INT < 30) return; // older versions do this on their own
        getWindow().setDecorFitsSystemWindows(false);
        findViewById(R.id.root).setOnApplyWindowInsetsListener((v, all) -> {
            Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    // ---- back ----

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() { // Android 12 and older
        back();
    }

    private void back() {
        // With no page to go back to, leave the app open behind, so a call is not cut off.
        if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }

    // ---- loading ----

    private void retry() {
        if (web.getUrl() == null) web.loadUrl(START); else web.reload();
    }

    private void fail(int message) {
        failed = true;
        ((TextView) findViewById(R.id.message)).setText(message);
        trouble.setVisibility(View.VISIBLE);
        web.setVisibility(View.INVISIBLE);
    }

    private void openOutside(Uri u) {
        String scheme = String.valueOf(u.getScheme());
        if (!Set.of("https", "http", "mailto", "tel").contains(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            say(R.string.no_app);
        }
    }

    private void say(int text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
            if (isRook(q.getUrl())) return false;
            if (q.isForMainFrame()) openOutside(q.getUrl());
            return true;
        }

        @Override
        public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
            failed = false;
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (failed) return;
            web.setVisibility(View.VISIBLE);
            trouble.setVisibility(View.GONE);
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
            if (q.isForMainFrame()) fail(R.string.offline);
        }

        @Override
        public void onReceivedHttpError(WebView v, WebResourceRequest q, WebResourceResponse r) {
            if (q.isForMainFrame() && r.getStatusCode() >= 500) fail(R.string.server_down);
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            recreate();
            return true;
        }
    }

    // ---- camera and microphone ----

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest q) {
            List<String> missing = new ArrayList<>();
            if (isRook(q.getOrigin())) {
                for (String r : q.getResources()) {
                    String p = permissionFor(r);
                    if (p != null && checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
                }
            }
            if (missing.isEmpty()) {
                answer(q);
            } else if (waiting != null) {
                q.deny(); // Android shows one permission question at a time
            } else {
                waiting = q;
                requestPermissions(missing.toArray(new String[0]), ASK);
            }
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest q) {
            if (q == waiting) waiting = null;
        }
    }

    private static String permissionFor(String resource) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    /** Gives the page only what the person allowed, and only if the page is Rook. */
    private void answer(PermissionRequest q) {
        List<String> ok = new ArrayList<>();
        if (isRook(q.getOrigin())) {
            for (String r : q.getResources()) {
                String p = permissionFor(r);
                if (p != null && checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) ok.add(r);
            }
        }
        if (ok.isEmpty()) q.deny(); else q.grant(ok.toArray(new String[0]));
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        PermissionRequest q = waiting;
        waiting = null;
        if (code == ASK && q != null) answer(q);
    }

    // ---- saving the call record ----

    private void connectPage() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        Set<String> only = Set.of(ORIGIN);
        WebViewCompat.addWebMessageListener(web, "rookApp", only, (v, message, from, mainFrame, reply) -> {
            if (mainFrame && isRook(from) && message.getData() != null) save(message.getData());
        });
        try (InputStream in = getResources().openRawResource(R.raw.page)) {
            java.io.ByteArrayOutputStream js = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[4096];
            for (int n; (n = in.read(b)) > 0; ) js.write(b, 0, n);
            WebViewCompat.addDocumentStartJavaScript(web, js.toString("UTF-8"), only);
        } catch (IOException e) {
            throw new IllegalStateException(e); // the file is part of the app
        }
    }

    private void save(String json) {
        String name, text;
        try {
            JSONObject o = new JSONObject(json);
            name = o.getString("name").replaceAll("[^A-Za-z0-9._-]", "_");
            text = o.getString("text");
        } catch (JSONException e) {
            say(R.string.not_saved);
            return;
        }
        if (Build.VERSION.SDK_INT < 29) { // saving to Downloads needs an extra permission here, so share instead
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, name).putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(send, getString(R.string.share_record)));
            return;
        }
        ContentResolver files = getContentResolver();
        ContentValues about = new ContentValues();
        about.put(MediaStore.Downloads.DISPLAY_NAME, name);
        about.put(MediaStore.Downloads.MIME_TYPE, "application/json");
        Uri file = null;
        try {
            file = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about);
            if (file == null) throw new IOException("no file");
            try (OutputStream out = files.openOutputStream(file)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
            say(R.string.saved);
        } catch (IOException | RuntimeException e) {
            if (file != null) files.delete(file, null, null);
            say(R.string.not_saved);
        }
    }
}

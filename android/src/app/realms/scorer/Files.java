package app.realms.scorer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/**
 * Hands the page its files from inside the app. They get an https address because Android gives the camera only to secure pages;
 * nothing is loaded from the network, and the app has no permission to do so.
 */
class Files extends WebViewClient {
    static final String HOME = "https://localhost/index.html";
    private final Activity activity;
    private final AssetManager assets;

    Files(Activity activity) {
        this.activity = activity;
        this.assets = activity.getAssets();
    }

    private static boolean own(Uri url) {
        return "https".equals(url.getScheme()) && "localhost".equals(url.getHost());
    }

    private static String type(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".txt")) return "text/plain";
        if (path.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!own(url)) return null;
        String path = String.valueOf(url.getPath());
        try {
            String type = type(path);
            return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, assets.open("www" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    /** Links to other sites open in the browser instead of inside the app. */
    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (own(url)) return false;
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, url));
        } catch (ActivityNotFoundException e) {
            // no browser on this device
        }
        return true;
    }

    /** If Android had to stop the page, for example because memory ran out, start it again; players and cards are saved. */
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        activity.recreate();
        return true;
    }
}

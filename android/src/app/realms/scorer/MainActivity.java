package app.realms.scorer;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** Shows the scorer, which is a set of web files inside the app. Nothing is loaded from the network. */
public class MainActivity extends Activity implements View.OnApplyWindowInsetsListener, ValueCallback<String> {
    private WebView web;
    private Camera camera;
    private Shelf shelf;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int page = getColor(R.color.page);

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);   // remembers players and cards
        settings.setTextZoom(100);             // the board is laid out to fit; large system fonts would cut names off
        web.setBackgroundColor(page);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        settings.setMediaPlaybackRequiresUserGesture(false);   // the live camera picture starts by itself
        camera = new Camera(this);
        web.setWebViewClient(new Files(this));
        web.setWebChromeClient(camera);
        shelf = new Shelf(this, web);
        web.addJavascriptInterface(shelf, "Shelf");      // only the app's own page is ever shown in here

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(page);
        root.setOnApplyWindowInsetsListener(this);
        root.addView(web);
        setContentView(root);

        web.loadUrl(Files.HOME);
    }

    /** Tells the page when it is out of sight, so that it lets go of the camera. */
    @Override
    protected void onStop() {
        super.onStop();
        web.onPause();
    }

    @Override
    protected void onStart() {
        super.onStart();
        web.onResume();
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == Camera.ASK) camera.answered();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == Camera.PHOTO) camera.photo(result, data);
        if (request == Shelf.ONCE || request == Shelf.ALWAYS) shelf.chosen(request, result, data);
    }

    /** Android 15 and later draw apps behind the system bars, so keep clear of bars, camera hole and keyboard. */
    @Override
    public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        }
        view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
        return insets.consumeSystemWindowInsets();
    }

    /** Back first closes a dialog or the points view; the page answers whether there was one. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? window.appBack() : false", this);
    }

    @Override
    public void onReceiveValue(String handled) {
        if (!"true".equals(handled)) super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        shelf.close();
        web.destroy();
        super.onDestroy();
    }
}

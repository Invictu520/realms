package app.realms.scorer;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/** Lets the page use the camera, once the player has allowed it, and choose a photo or a backup. */
class Camera extends WebChromeClient {
    static final int ASK = 1, PHOTO = 2;
    private static final String[] VIDEO = { PermissionRequest.RESOURCE_VIDEO_CAPTURE };
    private final Activity activity;
    private PermissionRequest waiting;
    private boolean asking;
    private ValueCallback<Uri[]> chosen;

    Camera(Activity activity) {
        this.activity = activity;
    }

    private boolean allowed() {
        return activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onPermissionRequest(PermissionRequest request) {
        String[] wanted = request.getResources();
        if (wanted.length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(wanted[0])) {
            request.deny();
            return;
        }
        if (allowed()) {
            request.grant(VIDEO);
            return;
        }
        if (waiting != null) waiting.deny();
        waiting = request;
        if (!asking) {
            asking = true;
            activity.requestPermissions(new String[] { Manifest.permission.CAMERA }, ASK);
        }
    }

    @Override
    public void onPermissionRequestCanceled(PermissionRequest request) {
        if (waiting == request) waiting = null;
    }

    /** The player has answered Android's question about the camera. */
    void answered() {
        asking = false;
        PermissionRequest request = waiting;
        waiting = null;
        if (request == null) return;
        if (allowed()) request.grant(VIDEO);
        else request.deny();
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (chosen != null) chosen.onReceiveValue(null);
        chosen = callback;
        try {
            activity.startActivityForResult(params.createIntent(), PHOTO);
        } catch (ActivityNotFoundException e) {
            photo(Activity.RESULT_CANCELED, null);
        }
        return true;
    }

    /** The player has chosen a file, or gone back without one. */
    void photo(int result, Intent data) {
        ValueCallback<Uri[]> callback = chosen;
        chosen = null;
        if (callback != null) callback.onReceiveValue(FileChooserParams.parseResult(result, data));
    }
}

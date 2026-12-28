package android.webkit;
public class WebChromeClient { public WebChromeClient(){} public void onPermissionRequest(PermissionRequest r){} public void onPermissionRequestCanceled(PermissionRequest r){} public boolean onShowFileChooser(WebView v, ValueCallback<android.net.Uri[]> c, FileChooserParams p){return false;}
  public abstract static class FileChooserParams { public static android.net.Uri[] parseResult(int r, android.content.Intent d){return null;} public abstract android.content.Intent createIntent(); } }

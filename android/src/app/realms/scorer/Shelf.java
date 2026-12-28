package app.realms.scorer;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Writes the backup file where the player wants it, for example into Google Drive. Android's file picker finds the place, and the app
 * behind that place does everything that needs a network; this app still has no access to it.
 *
 * The page knows this as window.Shelf. It calls the marked methods, which arrive on a thread of their own, and is told through
 * window.appNews when there is an answer to pick up.
 */
public class Shelf {
    /** What the player is choosing a place for: a single backup, or all backups from now on. */
    static final int ONCE = 3, ALWAYS = 4;
    private static final String FILE = "file";
    private final Activity activity;
    private final WebView web;
    private final SharedPreferences notes;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private final Queue<String> news = new ConcurrentLinkedQueue<>();
    private volatile Uri once;
    private volatile boolean closed;

    Shelf(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        this.notes = activity.getSharedPreferences("shelf", Context.MODE_PRIVATE);
    }

    /** Lets the player choose where a new file goes. Android never overwrites an existing one here. */
    @JavascriptInterface
    public void choose(String name, final boolean always) {
        final Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    activity.startActivityForResult(intent, always ? ALWAYS : ONCE);
                } catch (ActivityNotFoundException e) {
                    tell("failed " + (always ? "always" : "once"));
                }
            }
        });
    }

    /** The player has chosen a place, or gone back without one. The page then writes the backup. */
    void chosen(int request, int result, Intent data) {
        Uri file = result == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (file == null) {
            tell("none");
            return;
        }
        if (request == ONCE) {
            once = file;
            tell("once");
            return;
        }
        try {
            activity.getContentResolver().takePersistableUriPermission(file, Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException e) {
            tell("failed always");   // this place allows writing only now, not later
            return;
        }
        forget();
        notes.edit().putString(FILE, file.toString()).apply();
        tell("always");
    }

    /** Writes the backup into the file for all backups, or into the one that was just chosen. */
    @JavascriptInterface
    public void write(final String text, final boolean always) {
        String kept = notes.getString(FILE, null);
        final Uri file = !always ? once : kept == null ? null : Uri.parse(kept);
        writer.execute(new Runnable() {
            @Override
            public void run() {
                String which = always ? "always" : "once";
                tell(put(file, text) ? "saved " + which + "\n" + name(file) : "failed " + which);
            }
        });
    }

    /** No more backups into the file; the file itself stays. */
    @JavascriptInterface
    public void forget() {
        String kept = notes.getString(FILE, null);
        if (kept == null) return;
        notes.edit().remove(FILE).apply();
        try {
            activity.getContentResolver().releasePersistableUriPermission(Uri.parse(kept), Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException e) {
            // Android had already withdrawn it
        }
    }

    /** The oldest answer that the page has not seen yet, or nothing. */
    @JavascriptInterface
    public String news() {
        String oldest = news.poll();
        return oldest == null ? "" : oldest;
    }

    private boolean put(Uri file, String text) {
        if (file == null) return false;
        try (OutputStream out = activity.getContentResolver().openOutputStream(file, "wt")) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            return false;            // the file is gone, access was withdrawn, or the place cannot be reached
        }
        return true;
    }

    /** What the player sees in that place: the name of the file, and whether it is in Google Drive. */
    private String name(Uri file) {
        String name = null;
        try (Cursor row = activity.getContentResolver().query(file, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (row != null && row.moveToFirst()) name = row.getString(0);
        } catch (RuntimeException e) {
            // saved all the same, only without a name to show
        }
        return (name == null ? "" : name) + ("com.google.android.apps.docs.storage".equals(file.getAuthority()) ? " (Google Drive)" : "");
    }

    private void tell(String what) {
        news.add(what);
        web.post(new Runnable() {
            @Override
            public void run() {
                if (!closed) web.evaluateJavascript("window.appNews && window.appNews()", null);
            }
        });
    }

    /** The page is gone. A backup that is still being written is finished. */
    void close() {
        closed = true;
        writer.shutdown();
    }
}

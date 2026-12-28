package android.content;
public class ContextWrapper extends Context { public void startActivity(Intent i){} public int checkSelfPermission(String p){return 0;} public android.content.res.AssetManager getAssets(){return null;} public ContentResolver getContentResolver(){return null;} public SharedPreferences getSharedPreferences(String n, int m){return null;} }

package com.midacommunity.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** MİDA İcma ana ekran vidjeti: binada su/işıq/qaz vəziyyəti, ərazidəki kəsintilər, son vacib elan. */
public class MidaWidget extends AppWidgetProvider {
  static final String API = "https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/widget_feed";
  static final String KEY = "sb_publishable_5lf1SoK6PwNuLH1GcGC72g_G3kKxDuL";
  static final String REFRESH = "com.midacommunity.app.WIDGET_REFRESH";

  @Override
  public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
    refresh(ctx, mgr, ids);
  }

  @Override
  public void onReceive(Context ctx, Intent intent) {
    super.onReceive(ctx, intent);
    if (REFRESH.equals(intent.getAction())) {
      AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
      int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, MidaWidget.class));
      refresh(ctx, mgr, ids);
    }
  }

  private void refresh(final Context ctx, final AppWidgetManager mgr, final int[] ids) {
    final PendingResult pr = goAsync();
    new Thread(new Runnable() {
      public void run() {
        SharedPreferences sp = ctx.getSharedPreferences("mida_widget", Context.MODE_PRIVATE);
        JSONObject cfg = readConfig(ctx);
        String lang = cfg.optString("l", "az");
        String json = null;
        boolean offline = false;
        try {
          json = fetch(cfg);
          sp.edit().putString("last", json).apply();
        } catch (Exception e) {
          json = sp.getString("last", null);
          offline = true;
        }
        try {
          for (int id : ids) mgr.updateAppWidget(id, render(ctx, json, lang, offline));
        } catch (Exception ignored) {
        } finally {
          pr.finish();
        }
      }
    }).start();
  }

  /** Tətbiq AsyncStorage-ə "mida.widget" yazır: {b: bina id, a: ərazi id, l: dil} */
  static JSONObject readConfig(Context ctx) {
    SQLiteDatabase db = null;
    Cursor c = null;
    try {
      db = SQLiteDatabase.openDatabase(ctx.getDatabasePath("RKStorage").getPath(), null, SQLiteDatabase.OPEN_READONLY);
      c = db.rawQuery("SELECT value FROM catalystLocalStorage WHERE key = ?", new String[] { "mida.widget" });
      if (c.moveToFirst()) return new JSONObject(c.getString(0));
    } catch (Exception ignored) {
    } finally {
      if (c != null) c.close();
      if (db != null) db.close();
    }
    return new JSONObject();
  }

  static String fetch(JSONObject cfg) throws Exception {
    JSONObject body = new JSONObject();
    body.put("p_building", cfg.has("b") && !cfg.isNull("b") ? cfg.get("b") : JSONObject.NULL);
    body.put("p_area", cfg.has("a") && !cfg.isNull("a") ? cfg.get("a") : JSONObject.NULL);
    body.put("p_lang", cfg.optString("l", "az"));
    HttpURLConnection con = (HttpURLConnection) new URL(API).openConnection();
    con.setConnectTimeout(10000);
    con.setReadTimeout(10000);
    con.setRequestMethod("POST");
    con.setDoOutput(true);
    con.setRequestProperty("apikey", KEY);
    con.setRequestProperty("Content-Type", "application/json");
    OutputStream os = con.getOutputStream();
    os.write(body.toString().getBytes("UTF-8"));
    os.close();
    if (con.getResponseCode() >= 300) throw new Exception("http " + con.getResponseCode());
    BufferedReader br = new BufferedReader(new InputStreamReader(con.getInputStream(), "UTF-8"));
    StringBuilder sb = new StringBuilder();
    String line;
    while ((line = br.readLine()) != null) sb.append(line);
    br.close();
    return sb.toString();
  }

  static RemoteViews render(Context ctx, String json, String lang, boolean offline) {
    boolean ru = "ru".equals(lang);
    RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.mida_widget);
    String title = "MİDA İcma";
    StringBuilder status = new StringBuilder();
    String area = "";
    String ann = "";
    boolean alarm = false;
    try {
      JSONObject o = json == null ? new JSONObject() : new JSONObject(json);
      if (!o.isNull("building") && o.optString("building", "").length() > 0) title = "🏢 " + o.optString("building");
      JSONArray mine = o.optJSONArray("mine");
      if (mine != null && mine.length() > 0) {
        alarm = true;
        for (int i = 0; i < mine.length() && i < 3; i++) {
          JSONObject m = mine.getJSONObject(i);
          if (status.length() > 0) status.append("\n");
          status.append(m.optString("emoji")).append(" ").append(m.optString("text"));
          int n = m.optInt("n", 0);
          int up = m.optInt("up", 0);
          if (up > 0) status.append(ru ? " · 🟡 " + up + " говорят «есть»" : " · 🟡 " + up + " qonşu «gəldi» deyir");
          else if (n > 1) status.append(ru ? " · " + n + " соседей" : " · " + n + " qonşu");
        }
      } else if (json != null) {
        status.append(ru ? "✅ Проблем нет" : "✅ Problem yoxdur");
      } else {
        status.append(ru ? "Откройте приложение один раз" : "Tətbiqi bir dəfə açın");
      }
      JSONArray ar = o.optJSONArray("area");
      if (ar != null) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < ar.length() && i < 2; i++) {
          JSONObject a = ar.getJSONObject(i);
          if (sb.length() > 0) sb.append("\n");
          sb.append(a.optString("emoji")).append(" ").append(a.optString("text")).append(": ").append(a.optString("where_"));
        }
        area = sb.toString();
      }
      JSONObject an = o.optJSONObject("ann");
      if (an != null) ann = ("xeberdarliq".equals(an.optString("kind")) ? "⚠️ " : "📣 ") + an.optString("title");
    } catch (Exception ignored) {
    }
    v.setTextViewText(R.id.mw_title, title);
    v.setTextViewText(R.id.mw_status, status.toString());
    v.setInt(R.id.mw_root, "setBackgroundResource", alarm ? R.drawable.mida_widget_bg_alarm : json != null ? R.drawable.mida_widget_bg_ok : R.drawable.mida_widget_bg);
    v.setTextViewText(R.id.mw_area, area);
    v.setViewVisibility(R.id.mw_area, area.length() > 0 ? View.VISIBLE : View.GONE);
    v.setTextViewText(R.id.mw_ann, ann);
    v.setViewVisibility(R.id.mw_ann, ann.length() > 0 ? View.VISIBLE : View.GONE);
    String time = new SimpleDateFormat("HH:mm", Locale.US).format(new Date());
    v.setTextViewText(R.id.mw_time, offline ? (ru ? "офлайн ⟳" : "oflayn ⟳") : time + " ⟳");

    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
    Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
    if (open != null) v.setOnClickPendingIntent(R.id.mw_root, PendingIntent.getActivity(ctx, 0, open, flags));
    Intent r = new Intent(ctx, MidaWidget.class).setAction(REFRESH);
    v.setOnClickPendingIntent(R.id.mw_time, PendingIntent.getBroadcast(ctx, 1, r, flags));
    return v;
  }
}

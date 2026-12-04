package com.midacommunity.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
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

/** Rol widgetləri: xidmət göstərən (sifarişlər) və əmlakçı (elanlar). Şəxsi açar ilə serverdən oxuyur. */
public abstract class MidaRoleWidget extends AppWidgetProvider {
  static final String API = "https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/widget_personal";

  abstract String kind();

  String refreshAction() {
    return "com.midacommunity.app.WIDGET_REFRESH_" + kind().toUpperCase(Locale.US);
  }

  @Override
  public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
    refresh(ctx, mgr, ids);
  }

  @Override
  public void onReceive(Context ctx, Intent intent) {
    super.onReceive(ctx, intent);
    if (refreshAction().equals(intent.getAction())) {
      AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
      int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, getClass()));
      refresh(ctx, mgr, ids);
    }
  }

  private void refresh(final Context ctx, final AppWidgetManager mgr, final int[] ids) {
    final PendingResult pr = goAsync();
    final String k = kind();
    new Thread(new Runnable() {
      public void run() {
        SharedPreferences sp = ctx.getSharedPreferences("mida_widget_" + k, Context.MODE_PRIVATE);
        JSONObject cfg = MidaWidget.readConfig(ctx);
        String lang = cfg.optString("l", "az");
        String token = cfg.optString("t", "");
        String json = null;
        boolean offline = false;
        if (token.length() > 0) {
          try {
            json = fetch(token, k);
            sp.edit().putString("last", json).apply();
          } catch (Exception e) {
            json = sp.getString("last", null);
            offline = true;
          }
        }
        try {
          for (int id : ids) mgr.updateAppWidget(id, render(ctx, json, lang, offline, token.length() == 0));
        } catch (Exception ignored) {
        } finally {
          pr.finish();
        }
      }
    }).start();
  }

  static String fetch(String token, String kind) throws Exception {
    JSONObject body = new JSONObject();
    body.put("p_token", token);
    body.put("p_kind", kind);
    HttpURLConnection con = (HttpURLConnection) new URL(API).openConnection();
    con.setConnectTimeout(10000);
    con.setReadTimeout(10000);
    con.setRequestMethod("POST");
    con.setDoOutput(true);
    con.setRequestProperty("apikey", MidaWidget.KEY);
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

  RemoteViews render(Context ctx, String json, String lang, boolean offline, boolean noToken) {
    boolean ru = "ru".equals(lang);
    boolean pro = "pro".equals(kind());
    RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.mida_role_widget);
    v.setInt(R.id.rw_root, "setBackgroundResource", pro ? R.drawable.mida_widget_bg_pro : R.drawable.mida_widget_bg_estate);
    String title = pro ? (ru ? "Заказы" : "Sifarişlər") : (ru ? "Мои объявления" : "Elanlarım");
    String big = "—";
    String label = "";
    String l1 = "";
    String l2 = "";
    if (noToken) {
      label = ru ? "Откройте приложение один раз" : "Tətbiqi bir dəfə açın";
    } else {
      try {
        JSONObject o = json == null ? new JSONObject() : new JSONObject(json);
        if (o.has("error")) {
          label = ru ? "Откройте приложение" : "Tətbiqi açın";
        } else if (pro) {
          big = String.valueOf(o.optInt("open", 0));
          int today = o.optInt("today", 0);
          label = (ru ? "новых запросов" : "yeni sorğu") + (today > 0 ? (ru ? " · сегодня " : " · bu gün ") + today : "");
          JSONArray la = o.optJSONArray("latest");
          if (la != null && la.length() > 0) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < la.length() && i < 2; i++) {
              JSONObject x = la.getJSONObject(i);
              if (sb.length() > 0) sb.append("\n");
              sb.append("• ").append(x.optString("t"));
              if (!x.isNull("b") && x.optString("b").length() > 0) sb.append(" · ").append(x.optString("b"));
            }
            l1 = sb.toString();
          }
          JSONObject nx = o.optJSONObject("next");
          if (nx != null) l2 = (ru ? "Следующий: " : "Növbəti: ") + nx.optString("at") + " · " + nx.optString("t");
          else if (!o.isNull("rating") && o.optDouble("rating", 0) > 0)
            l2 = "★ " + String.format(Locale.US, "%.1f", o.optDouble("rating")) + " · " + o.optInt("reviews", 0) + (ru ? " отзывов" : " rəy");
        } else {
          int act = o.optInt("active", 0);
          big = o.isNull("max") ? String.valueOf(act) : act + "/" + o.optInt("max");
          label = (ru ? "активных" : "aktiv elan") + (o.isNull("package") ? "" : " · " + o.optString("package"));
          l1 = "👁 " + o.optInt("views", 0) + (ru ? " просмотров" : " baxış")
              + (o.isNull("vip") ? "" : " · VIP " + o.optInt("vip_used", 0) + "/" + o.optInt("vip"));
          JSONObject last = o.optJSONObject("last");
          if (last != null && last.optString("t").length() > 0) {
            String cl = last.isNull("closed") ? "" : last.optString("closed");
            String clt = "sold".equals(cl) ? (ru ? "Продано" : "Satıldı") : "rented".equals(cl) ? (ru ? "Сдано" : "Kirayə verildi") : "";
            l2 = (ru ? "Последнее: " : "Son: ") + last.optString("t") + (clt.length() > 0 ? " — " + clt : "");
          }
        }
      } catch (Exception ignored) {
      }
    }
    v.setTextViewText(R.id.rw_title, title);
    v.setTextViewText(R.id.rw_big, big);
    v.setTextViewText(R.id.rw_label, label);
    v.setTextViewText(R.id.rw_l1, l1);
    v.setViewVisibility(R.id.rw_l1, l1.length() > 0 ? View.VISIBLE : View.GONE);
    v.setTextViewText(R.id.rw_l2, l2);
    v.setViewVisibility(R.id.rw_l2, l2.length() > 0 ? View.VISIBLE : View.GONE);
    String time = new SimpleDateFormat("HH:mm", Locale.US).format(new Date());
    v.setTextViewText(R.id.rw_time, offline ? (ru ? "офлайн ⟳" : "oflayn ⟳") : time + " ⟳");

    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
    Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(pro ? "midacommunity://services/panel" : "midacommunity://emlak"));
    open.setPackage(ctx.getPackageName());
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    v.setOnClickPendingIntent(R.id.rw_root, PendingIntent.getActivity(ctx, pro ? 10 : 20, open, flags));
    Intent r = new Intent(ctx, getClass()).setAction(refreshAction());
    v.setOnClickPendingIntent(R.id.rw_time, PendingIntent.getBroadcast(ctx, pro ? 11 : 21, r, flags));
    return v;
  }
}

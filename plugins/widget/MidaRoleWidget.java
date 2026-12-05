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

/** Rol widgetləri: xidmət göstərən, əmlakçı, partnyor, "Mənim" (şəxsi açarla) və elanlar (açıq). */
public abstract class MidaRoleWidget extends AppWidgetProvider {
  static final String API = "https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/widget_personal2";
  static final String NEWS_API = "https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/widget_news";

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
        boolean news = "news".equals(k);
        String json = null;
        boolean offline = false;
        if (news || token.length() > 0) {
          try {
            json = news ? fetchNews(cfg) : fetch(token, k);
            sp.edit().putString("last", json).apply();
          } catch (Exception e) {
            json = sp.getString("last", null);
            offline = true;
          }
        }
        try {
          for (int id : ids) mgr.updateAppWidget(id, render(ctx, json, lang, offline, !news && token.length() == 0));
        } catch (Exception ignored) {
        } finally {
          pr.finish();
        }
      }
    }).start();
  }

  static String fetchNews(JSONObject cfg) throws Exception {
    JSONObject body = new JSONObject();
    if (cfg.has("a") && !cfg.isNull("a")) body.put("p_area", cfg.optInt("a"));
    else body.put("p_area", JSONObject.NULL);
    body.put("p_lang", cfg.optString("l", "az"));
    return post(NEWS_API, body);
  }

  static String fetch(String token, String kind) throws Exception {
    JSONObject body = new JSONObject();
    body.put("p_token", token);
    body.put("p_kind", kind);
    return post(API, body);
  }

  static String post(String api, JSONObject body) throws Exception {
    HttpURLConnection con = (HttpURLConnection) new URL(api).openConnection();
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
    String k = kind();
    RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.mida_role_widget);
    int bg = R.drawable.mida_widget_bg_pro;
    String title = "MİDA";
    String link = "midacommunity://";
    int rc = 10;
    if ("pro".equals(k)) { title = ru ? "Заказы" : "Sifarişlər"; link = "midacommunity://services/panel"; rc = 10; }
    else if ("estate".equals(k)) { bg = R.drawable.mida_widget_bg_estate; title = ru ? "Мои объявления" : "Elanlarım"; link = "midacommunity://emlak"; rc = 20; }
    else if ("partner".equals(k)) { bg = R.drawable.mida_widget_bg_partner; title = ru ? "Партнёр · сегодня" : "Partnyor · bu gün"; link = "midacommunity://partner"; rc = 30; }
    else if ("me".equals(k)) { bg = R.drawable.mida_widget_bg_me; title = ru ? "Моё" : "Mənim"; link = "midacommunity://chats"; rc = 40; }
    else if ("news".equals(k)) { bg = R.drawable.mida_widget_bg_news; title = ru ? "Объявления" : "Elanlar"; link = "midacommunity://elanlar"; rc = 50; }
    v.setInt(R.id.rw_root, "setBackgroundResource", bg);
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
        } else if ("pro".equals(k)) {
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
        } else if ("estate".equals(k)) {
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
        } else if ("partner".equals(k)) {
          if (!o.optBoolean("has", false)) {
            label = ru ? "Нет вашего места" : "Məkanınız yoxdur";
            l1 = ru ? "Подайте заявку на партнёрство" : "Partnyorluq üçün müraciət edin";
          } else {
            big = String.valueOf(o.optInt("scans_today", 0));
            label = (ru ? "по карте сегодня" : "kartla gəlib · bu gün") + (o.isNull("name") ? "" : "\n" + o.optString("name"));
            l1 = (ru ? "Месяц: " : "Bu ay: ") + o.optInt("scans_month", 0) + (ru ? " визитов · " : " gəliş · ")
                + String.format(Locale.US, "%.0f", o.optDouble("sum_month", 0)) + " ₼"
                + "\n👁 " + o.optInt("views_today", 0) + (ru ? " просм. · ☎ " : " baxış · ☎ ") + o.optInt("calls_week", 0) + (ru ? " за 7 дн" : " (7 gün)");
            int no = o.optInt("new_orders", 0);
            int nr = o.optInt("new_reviews", 0);
            if (no > 0) l2 = "🛍 " + no + (ru ? " активных заказов" : " aktiv sifariş");
            else if (nr > 0) l2 = "💬 " + nr + (ru ? " отзывов ждут ответа" : " rəy cavab gözləyir");
            else if (!o.isNull("rating") && o.optDouble("rating", 0) > 0)
              l2 = "★ " + String.format(Locale.US, "%.1f", o.optDouble("rating")) + " · " + o.optInt("reviews", 0) + (ru ? " отзывов" : " rəy");
            else if (!o.isNull("flash")) l2 = "⚡ " + o.optString("flash");
          }
        } else if ("me".equals(k)) {
          int chats = o.optInt("chats", 0);
          int notif = o.optInt("notif", 0);
          big = String.valueOf(chats);
          label = (ru ? "непрочит. чатов" : "oxunmamış söhbət") + (notif > 0 ? (ru ? " · 🔔 " : " · 🔔 ") + notif : "");
          int ro = o.optInt("req_open", 0);
          int of = o.optInt("offers", 0);
          l1 = ro > 0 ? (ru ? "Мои запросы: " : "Sorğularım: ") + ro + (of > 0 ? (ru ? " · предложений " : " · təklif ") + of : "") : "";
          JSONObject job = o.optJSONObject("job");
          if (job != null) l2 = "🛠 " + job.optString("at") + " · " + job.optString("t");
          else l2 = "⭐ " + o.optInt("points", 0) + (ru ? " бонусов" : " bonus");
          JSONObject ord = o.optJSONObject("order");
          if (ord != null) {
            String st = ord.optString("st");
            String stT = "new".equals(st) ? (ru ? "Партнёр смотрит" : "Partnyor baxır") : "confirm".equals(st) ? (ru ? "Подтвердите" : "Təsdiqləyin")
                : "accepted".equals(st) ? (ru ? "Готовится" : "Hazırlanır") : "on_way".equals(st) ? (ru ? "В пути" : "Yoldadır") : "arrived".equals(st) ? (ru ? "Курьер приехал" : "Kuryer çatdı") : st;
            big = ("on_way".equals(st) || "arrived".equals(st)) ? "🛵" : "🛍";
            label = stT + " · " + ord.optString("place");
            int eta = ord.optInt("eta", 0);
            l1 = eta > 0 && !"new".equals(st) ? "~" + eta + (ru ? " мин" : " dəq") : l1;
            l2 = (ru ? "Код: " : "Təhvil kodu: ") + ord.optString("code");
            link = "midacommunity://order/track/" + ord.optInt("id");
          }
        } else if ("news".equals(k)) {
          JSONArray an = o.optJSONArray("ann");
          int n = an == null ? 0 : an.length();
          int posts = o.optInt("posts", 0);
          if (n == 0) {
            big = "✓";
            label = ru ? "Новых объявлений нет" : "Yeni elan yoxdur";
          } else {
            JSONObject a0 = an.getJSONObject(0);
            big = "📢";
            label = a0.optString("t") + " · " + a0.optString("ago");
            StringBuilder sb = new StringBuilder();
            for (int i = 1; i < n && i < 3; i++) {
              if (sb.length() > 0) sb.append("\n");
              sb.append("• ").append(an.getJSONObject(i).optString("t"));
            }
            l1 = sb.toString();
          }
          JSONObject poll = o.optJSONObject("poll");
          if (poll != null) l2 = "🗳 " + poll.optString("q");
          else if (posts > 0) l2 = "💬 " + posts + (ru ? " новых постов за сутки" : " yeni paylaşım · 24 saat");
          if (poll != null) link = "midacommunity://poll/" + poll.optInt("id");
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
    Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(link));
    open.setPackage(ctx.getPackageName());
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    v.setOnClickPendingIntent(R.id.rw_root, PendingIntent.getActivity(ctx, rc, open, flags));
    Intent r = new Intent(ctx, getClass()).setAction(refreshAction());
    v.setOnClickPendingIntent(R.id.rw_time, PendingIntent.getBroadcast(ctx, rc + 1, r, flags));
    return v;
  }
}

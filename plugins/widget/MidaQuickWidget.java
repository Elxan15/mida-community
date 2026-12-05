package com.midacommunity.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** Tez keçidlər: Xidmət al, Problem, Kitabça, Sakin kartı, Asistan — internet lazım deyil */
public class MidaQuickWidget extends AppWidgetProvider {
  @Override
  public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
    boolean ru = false;
    try {
      JSONObject cfg = MidaWidget.readConfig(ctx);
      ru = "ru".equals(cfg.optString("l", "az"));
    } catch (Exception ignored) {
    }
    for (int id : ids) {
      RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.mida_quick_widget);
      if (ru) {
        v.setTextViewText(R.id.q_svc_t, "Услуги");
        v.setTextViewText(R.id.q_prob_t, "Проблема");
        v.setTextViewText(R.id.q_pb_t, "Справочник");
        v.setTextViewText(R.id.q_card_t, "Карта");
        v.setTextViewText(R.id.q_ai_t, "Ассистент");
      }
      link(ctx, v, R.id.q_svc, "midacommunity://services/new", 60);
      link(ctx, v, R.id.q_prob, "midacommunity://problems/new", 61);
      link(ctx, v, R.id.q_pb, "midacommunity://phonebook", 62);
      link(ctx, v, R.id.q_card, "midacommunity://card", 63);
      link(ctx, v, R.id.q_ai, "midacommunity://ai", 64);
      mgr.updateAppWidget(id, v);
    }
  }

  static void link(Context ctx, RemoteViews v, int viewId, String url, int rc) {
    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
    i.setPackage(ctx.getPackageName());
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    v.setOnClickPendingIntent(viewId, PendingIntent.getActivity(ctx, rc, i, flags));
  }
}

package com.midacommunity.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

/** midawidget://pin?k=home|pro|estate|partner|me|news|quick — telefonun "Ana ekrana əlavə edilsin?" pəncərəsini açır */
public class MidaPinActivity extends Activity {
  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    try {
      Uri u = getIntent() != null ? getIntent().getData() : null;
      String k = u != null ? u.getQueryParameter("k") : null;
      Class<?> c = "pro".equals(k) ? MidaProWidget.class
          : "estate".equals(k) ? MidaEstateWidget.class
          : "partner".equals(k) ? MidaPartnerWidget.class
          : "me".equals(k) ? MidaMeWidget.class
          : "news".equals(k) ? MidaNewsWidget.class
          : "quick".equals(k) ? MidaQuickWidget.class
          : MidaWidget.class;
      AppWidgetManager m = AppWidgetManager.getInstance(this);
      if (Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported()) {
        m.requestPinAppWidget(new ComponentName(this, c), null, null);
      } else {
        Toast.makeText(this, "Ana ekranda boş yerə basıb saxlayın → Vidcetlər → MİDA İcma", Toast.LENGTH_LONG).show();
      }
    } catch (Exception ignored) {
    }
    finish();
  }
}

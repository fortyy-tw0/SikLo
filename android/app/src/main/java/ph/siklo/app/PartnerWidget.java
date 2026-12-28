package ph.siklo.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.ZoneId;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The Home Screen widget for a calendar someone shared with this phone.
 *
 * SikLo writes the words for each day ahead (widgetPlan in lib/shareWords.ts), so this
 * only picks today's. It reads nothing else, and it changes just after midnight.
 */
public class PartnerWidget extends AppWidgetProvider {

    private static final String STORE = "siklo-widget", PLAN = "plan", NEW_DAY = "ph.siklo.app.NEW_DAY";

    /** Null empties the widget. */
    static void keep(Context context, String plan) {
        SharedPreferences.Editor store = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit();
        (plan == null ? store.remove(PLAN) : store.putString(PLAN, plan)).apply();
        draw(context);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager widgets, int[] ids) {
        draw(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (NEW_DAY.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) draw(context);
    }

    @Override
    public void onDisabled(Context context) {
        context.getSystemService(AlarmManager.class).cancel(newDay(context));
    }

    private static void draw(Context context) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(context);
        ComponentName self = new ComponentName(context, PartnerWidget.class);
        if (widgets.getAppWidgetIds(self).length == 0) return;

        String name = "SikLo", title = context.getString(R.string.widget_empty), detail = context.getString(R.string.widget_empty_detail);
        String plan = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(PLAN, null);
        if (plan != null) {
            title = context.getString(R.string.widget_old);
            detail = context.getString(R.string.widget_old_detail);
            try {
                JSONObject all = new JSONObject(plan);
                name = all.getString("name");
                String today = LocalDate.now().toString();
                JSONArray days = all.getJSONArray("days");
                for (int i = 0; i < days.length(); i++) {
                    JSONObject day = days.getJSONObject(i);
                    if (!today.equals(day.getString("d"))) continue;
                    title = day.getString("t");
                    detail = day.getString("s");
                    break;
                }
            } catch (JSONException e) {
                // Unreadable: it asks for a new link
            }
        }

        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.partner_widget);
        view.setTextViewText(R.id.widget_name, name);
        view.setTextViewText(R.id.widget_title, title);
        view.setTextViewText(R.id.widget_detail, detail);
        Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        view.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE));
        widgets.updateAppWidget(self, view);

        // Not exact and does not wake the phone: it runs when the screen is next used
        long midnight = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli();
        context.getSystemService(AlarmManager.class).set(AlarmManager.RTC, midnight + 5_000, newDay(context));
    }

    private static PendingIntent newDay(Context context) {
        Intent intent = new Intent(context, PartnerWidget.class).setAction(NEW_DAY);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }
}

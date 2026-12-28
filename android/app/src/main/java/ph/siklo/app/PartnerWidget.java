package ph.siklo.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Base64;
import android.widget.RemoteViews;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The Home Screen widget for a calendar someone shared with this phone.
 *
 * SikLo writes the words for each day ahead (widgetPlan in lib/shareWords.ts), so this only
 * picks today's, just after midnight. A few times a day it also fetches the newest ones from
 * the address SikLo gave it, and opens them with the key (lock in lib/share.ts). It sends
 * nothing about this phone or the person using it.
 */
public class PartnerWidget extends AppWidgetProvider {

    private static final String STORE = "siklo-widget", PLAN = "plan", NEW_DAY = "ph.siklo.app.NEW_DAY";
    private static final int WAIT = 4_000, MOST = 32_000;

    /** What lib/nativeShare.ts gives: the plan, and where to look for a newer one. Null empties the widget. */
    static synchronized void keep(Context context, String given) {
        SharedPreferences store = context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
        try {
            String had = store.getString(PLAN, null);
            if (given != null && had != null) {
                JSONObject before = new JSONObject(had), now = new JSONObject(given);
                // The widget may have fetched newer dates than SikLo has seen
                if (before.getString("id").equals(now.getString("id")) && before.getString("made").compareTo(now.getString("made")) > 0) return;
            }
        } catch (JSONException e) {
            // Unreadable: replaced
        }
        (given == null ? store.edit().remove(PLAN) : store.edit().putString(PLAN, given)).apply();
        draw(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        boolean check = NEW_DAY.equals(action) || AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(action);
        if (!check && !Intent.ACTION_TIME_CHANGED.equals(action) && !Intent.ACTION_TIMEZONE_CHANGED.equals(action)) return;
        draw(context);
        if (!check || context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(PLAN, null) == null) return;
        PendingResult working = goAsync();
        new Thread(() -> {
            try {
                fetch(context);
            } catch (Exception e) {
                // No connection, or not readable: the words it has stay, and it tries again later
            } finally {
                working.finish();
            }
        }).start();
    }

    private static void fetch(Context context) throws Exception {
        String had = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(PLAN, null);
        if (had == null) return;
        JSONObject kept = new JSONObject(had);
        HttpURLConnection ask = (HttpURLConnection) new URL(kept.getString("url")).openConnection();
        byte[] sealed;
        try {
            ask.setConnectTimeout(WAIT);
            ask.setReadTimeout(WAIT);
            ask.setUseCaches(false);
            int status = ask.getResponseCode();
            if (status == HttpURLConnection.HTTP_GONE) {
                replace(context, had, null); // sharing stopped
                return;
            }
            if (status != HttpURLConnection.HTTP_OK) return;
            sealed = Base64.decode(read(ask.getInputStream()), Base64.DEFAULT);
        } finally {
            ask.disconnect();
        }
        Cipher aes = Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(bytes(kept.getString("key")), "AES"), new GCMParameterSpec(128, sealed, 0, 12));
        aes.updateAAD(bytes(kept.getString("id")));
        JSONObject parcel = new JSONObject(new String(aes.doFinal(sealed, 12, sealed.length - 12), StandardCharsets.UTF_8));
        String made = parcel.getJSONObject("shared").getString("made");
        if (made.compareTo(kept.getString("made")) <= 0) return;
        // No plan when the person no longer wants it on a Home Screen
        kept.put("plan", parcel.isNull("plan") ? JSONObject.NULL : parcel.getJSONObject("plan")).put("made", made);
        replace(context, had, kept.toString());
    }

    /** Unless SikLo changed it meanwhile. */
    private static synchronized void replace(Context context, String had, String now) {
        if (had.equals(context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(PLAN, null))) keep(context, now);
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[4096];
        for (int n; (n = in.read(part)) != -1; ) {
            all.write(part, 0, n);
            if (all.size() > MOST) throw new IOException("Too long");
        }
        return all.toString("US-ASCII");
    }

    private static byte[] bytes(String hex) {
        byte[] out = new byte[hex.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
        return out;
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
        String kept = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(PLAN, null);
        JSONObject plan = null;
        try {
            plan = kept == null ? null : new JSONObject(kept).optJSONObject("plan");
        } catch (JSONException e) {
            // Unreadable: shown as empty
        }
        if (plan != null) {
            title = context.getString(R.string.widget_old);
            detail = context.getString(R.string.widget_old_detail);
            try {
                name = plan.getString("name");
                String today = LocalDate.now().toString();
                JSONArray days = plan.getJSONArray("days");
                for (int i = 0; i < days.length(); i++) {
                    JSONObject day = days.getJSONObject(i);
                    if (!today.equals(day.getString("d"))) continue;
                    title = day.getString("t");
                    detail = day.getString("s");
                    break;
                }
            } catch (JSONException e) {
                // Unreadable: it says there is nothing newer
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

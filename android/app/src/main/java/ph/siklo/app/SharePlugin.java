package ph.siklo.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Android's own share window, and the widget for a shared calendar (lib/nativeShare.ts). */
@CapacitorPlugin(name = "Share")
public class SharePlugin extends Plugin {

    @PluginMethod
    public void send(PluginCall call) {
        Intent text = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        getActivity().startActivity(Intent.createChooser(text, null));
        call.resolve();
    }

    @PluginMethod
    public void setWidget(PluginCall call) {
        PartnerWidget.keep(getContext(), call.getString("plan"));
        call.resolve();
    }

    /** Asks the home screen to offer the widget. Some home screens cannot. */
    @PluginMethod
    public void placeWidget(PluginCall call) {
        AppWidgetManager widgets = AppWidgetManager.getInstance(getContext());
        boolean asked =
            widgets.isRequestPinAppWidgetSupported() &&
            widgets.requestPinAppWidget(new ComponentName(getContext(), PartnerWidget.class), null, null);
        JSObject result = new JSObject();
        result.put("asked", asked);
        call.resolve(result);
    }
}

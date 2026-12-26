package ph.siklo.app;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Paints the strips behind the status and navigation bars in SikLo's own colour.
 * SikLo's light or dark setting can differ from the phone's, so the system theme
 * would leave a pale strip above a dark screen.
 */
@CapacitorPlugin(name = "ScreenColor")
public class ScreenColorPlugin extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("Not a colour");
            return;
        }
        getBridge().executeOnMainThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            getBridge().getWebView().setBackgroundColor(color);
            call.resolve();
        });
    }
}

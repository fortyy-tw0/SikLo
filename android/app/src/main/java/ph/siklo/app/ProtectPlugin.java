package ph.siklo.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

/**
 * What the app lock and backup need from Android itself (lib/protect.ts):
 * fingerprint or face, hiding the app in the list of recent apps, and the
 * system's save window. None of it needs a permission the user must grant.
 */
@CapacitorPlugin(name = "Protect")
public class ProtectPlugin extends Plugin {

    private static final int BIOMETRIC = Authenticators.BIOMETRIC_WEAK;

    /** The backup waiting for a place. Already encrypted. */
    private byte[] waiting;

    @PluginMethod
    public void biometry(PluginCall call) {
        boolean can = BiometricManager.from(getContext()).canAuthenticate(BIOMETRIC) == BiometricManager.BIOMETRIC_SUCCESS;
        JSObject result = new JSObject();
        result.put("name", can ? "fingerprint or face" : JSObject.NULL);
        call.resolve(result);
    }

    @PluginMethod
    public void confirm(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                getActivity(),
                ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        answer(call, "ok", true);
                    }

                    // Cancelled, or too many tries. A single miss is shown by Android and can be repeated.
                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        answer(call, "ok", false);
                    }
                }
            );
            prompt.authenticate(
                new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(call.getString("reason", "SikLo"))
                    .setNegativeButtonText("Use code")
                    .setAllowedAuthenticators(BIOMETRIC)
                    .build()
            );
        });
    }

    @PluginMethod
    public void hide(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getBridge().executeOnMainThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getActivity().setRecentsScreenshotEnabled(!on);
            } else if (on) {
                // Older Android can only do this together with blocking screenshots
                getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        try {
            waiting = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            waiting = null;
        }
        if (waiting == null || waiting.length == 0) {
            call.reject("Nothing to save");
            return;
        }
        // Capacitor keeps the call while the window is open, and Android limits how much can be kept
        call.getData().remove("data");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "siklo.siklobackup"));
        startActivityForResult(call, intent, "placeChosen");
    }

    @ActivityCallback
    private void placeChosen(PluginCall call, ActivityResult result) {
        byte[] file = waiting;
        waiting = null;
        if (call == null) return;
        Uri place = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || place == null) {
            answer(call, "saved", false);
            return;
        }
        // Off the main thread: the place can be slow, such as a memory card
        new Thread(() -> {
            try {
                if (file == null) throw new IOException("Android closed the app in between");
                try (OutputStream out = getContext().getContentResolver().openOutputStream(place, "wt")) {
                    if (out == null) throw new IOException("Cannot write there");
                    out.write(file);
                }
                answer(call, "saved", true);
            } catch (Exception e) {
                // Leave no empty or half-written file that looks like a backup
                try {
                    DocumentsContract.deleteDocument(getContext().getContentResolver(), place);
                } catch (Exception ignored) {}
                call.reject("Could not save");
            }
        }).start();
    }

    private static void answer(PluginCall call, String key, boolean value) {
        JSObject result = new JSObject();
        result.put(key, value);
        call.resolve(result);
    }
}

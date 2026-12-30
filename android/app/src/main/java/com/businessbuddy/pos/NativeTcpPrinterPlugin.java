package com.businessbuddy.pos;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "NativeTcpPrinter")
public class NativeTcpPrinterPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void send(PluginCall call) {
        String host = call.getString("host");
        Integer portVal = call.getInt("port", 9100);
        String dataBase64 = call.getString("dataBase64");

        if (host == null || host.trim().isEmpty() || dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Missing host or print data.");
            return;
        }

        final int port = portVal != null ? portVal : 9100;
        final byte[] bytes;
        try {
            bytes = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 print payload.");
            return;
        }

        executor.execute(() -> {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(host.trim(), port), 4500);
                socket.setSoTimeout(4500);
                OutputStream out = socket.getOutputStream();
                out.write(bytes);
                out.flush();

                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("TCP print failed (" + host + ":" + port + "): " + e.getMessage());
            }
        });
    }
}


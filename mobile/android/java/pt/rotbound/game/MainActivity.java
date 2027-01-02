package pt.rotbound.game;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.*;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.TextView;
import java.io.*;

public class MainActivity extends Activity {
    private WebView web; private Servidor servidor; private Procura procura; private WifiManager.MulticastLock trinco; private WifiManager.WifiLock rapido; private ConnectivityManager.NetworkCallback wifi;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) try { // usar também a zona da câmara (o campo não existe na API com que isto é compilado)
            WindowManager.LayoutParams p = getWindow().getAttributes(); p.getClass().getField("layoutInDisplayCutoutMode").setInt(p, 1); getWindow().setAttributes(p);
        } catch (Exception e) { /* fica com uma faixa preta */ }
        for (int i = 0; servidor == null && i < 15; i++) try {
            servidor = new Servidor(new Servidor.Ficheiros() { public InputStream abrir(String c) throws IOException { return getAssets().open("www/" + c, 2); } });
        } catch (IOException e) { try { Thread.sleep(150); } catch (InterruptedException x) { break; } }
        if (servidor == null) { TextView t = new TextView(this); t.setTextColor(Color.WHITE); t.setTextSize(18); t.setPadding(60, 60, 60, 60); t.setText("O Rotbound não arrancou: outra app está a usar a porta " + Servidor.PORTA + ". Reinicia o telemóvel e tenta outra vez."); setContentView(t); return; }
        servidor.start();
        web = new WebView(this); web.setBackgroundColor(Color.BLACK); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
        web.setLongClickable(true); web.setHapticFeedbackEnabled(false); web.setOnLongClickListener(new View.OnLongClickListener() { public boolean onLongClick(View v) { return true; } }); // sem menus de copiar
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setTextZoom(100); s.setSupportZoom(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Ponte(), "RotboundAndroid");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { // só o jogo abre aqui dentro
                if (url.startsWith("http://127.0.0.1:" + Servidor.PORTA + "/")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { /* sem navegador */ } return true;
            }
        });
        setContentView(web); web.loadUrl("http://127.0.0.1:" + Servidor.PORTA + "/client/index.html");
    }

    public class Ponte {
        @JavascriptInterface public String jogos() { Procura p = procura; return p == null ? "[]" : p.lista(); }
        @JavascriptInterface public String ficha() { return servidor.ficha; }
        @JavascriptInterface public void sair() { runOnUiThread(new Runnable() { public void run() { moveTaskToBack(true); } }); }
    }

    private void ecraInteiro() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) ecraInteiro(); }
    @Override protected void onResume() {
        super.onResume(); ecraInteiro(); if (web != null) web.onResume();
        try { WifiManager w = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE); trinco = w.createMulticastLock("rotbound"); trinco.acquire(); } catch (Exception e) { trinco = null; }
        try { rapido = ((WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "rotbound"); rapido.acquire(); } catch (Exception e) { rapido = null; } // o Wi-Fi a poupar bateria dá soluços no jogo
        prenderWifi(); procura = new Procura(); procura.start();
    }
    @Override protected void onPause() {
        if (procura != null) { procura.parar(); procura = null; } if (trinco != null) { try { trinco.release(); } catch (Exception e) { /* já solto */ } trinco = null; }
        if (rapido != null) { try { rapido.release(); } catch (Exception e) { /* já solto */ } rapido = null; }
        if (web != null) web.onPause(); super.onPause();
    }
    /** Num hotspot sem internet o Android manda as ligações pelos dados móveis, e o outro telemóvel fica inalcançável: aqui fica-se sempre no Wi-Fi. */
    private void prenderWifi() {
        if (wifi != null) return; final ConnectivityManager c = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        try {
            ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(Network n) { c.bindProcessToNetwork(n); }
                @Override public void onLost(Network n) { c.bindProcessToNetwork(null); }
            };
            c.registerNetworkCallback(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), cb); wifi = cb;
        } catch (Exception e) { /* fica a rede que o Android escolher */ }
    }
    @Override protected void onDestroy() {
        if (wifi != null) { ConnectivityManager c = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE); try { c.unregisterNetworkCallback(wifi); c.bindProcessToNetwork(null); } catch (Exception e) { /* já solto */ } wifi = null; }
        if (web != null) { web.destroy(); web = null; } if (servidor != null) servidor.parar(); super.onDestroy(); }
    @Override public void onBackPressed() { if (web != null) web.evaluateJavascript("window.rotboundVoltar&&rotboundVoltar()", null); else super.onBackPressed(); }
}

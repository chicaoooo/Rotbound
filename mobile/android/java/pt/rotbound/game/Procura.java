package pt.rotbound.game;

import java.net.*;
import java.util.*;
import org.json.*;

/** Ouve os anúncios que os PCs com um mundo aberto à rede fazem a cada segundo (UDP 7778), como o server/discovery.js. */
class Procura extends Thread {
    private final Map<String, JSONObject> jogos = new LinkedHashMap<String, JSONObject>(); private final Map<String, Long> visto = new HashMap<String, Long>();
    private volatile DatagramSocket sock; private volatile boolean fim;
    Procura() { super("procura"); setDaemon(true); }
    public void run() {
        try {
            DatagramSocket s = new DatagramSocket(null); sock = s; s.setReuseAddress(true); s.setBroadcast(true); s.bind(new InetSocketAddress(7778)); byte[] b = new byte[4096];
            while (!fim) {
                DatagramPacket p = new DatagramPacket(b, b.length); s.receive(p);
                try {
                    JSONObject m = new JSONObject(new String(p.getData(), 0, p.getLength(), "UTF-8")); if (m.optInt("rotbound") != 1) continue;
                    String ip = p.getAddress().getHostAddress(); m.put("ip", ip); String k = ip + ":" + m.optInt("port");
                    synchronized (jogos) { jogos.put(k, m); visto.put(k, System.currentTimeMillis()); }
                } catch (JSONException e) { /* não é um anúncio do jogo */ }
            }
        } catch (Exception e) { /* sem rede, ou a app vai fechar: resta escrever o endereço */ }
    }
    String lista() {
        JSONArray a = new JSONArray(); long agora = System.currentTimeMillis();
        synchronized (jogos) { for (Iterator<String> i = jogos.keySet().iterator(); i.hasNext();) { String k = i.next(); if (agora - visto.get(k) > 3500) { i.remove(); visto.remove(k); } else a.put(jogos.get(k)); } }
        return a.toString();
    }
    void parar() { fim = true; DatagramSocket s = sock; if (s != null) s.close(); }
}

package pt.rotbound.game;

import java.io.*;
import java.net.*;

/** Serve os ficheiros do jogo à página, só dentro do telemóvel (127.0.0.1). A porta é fixa porque as gravações pertencem ao endereço. */
class Servidor extends Thread {
    interface Ficheiros { InputStream abrir(String caminho) throws IOException; }
    static final int PORTA = 47779;
    private final ServerSocket srv; private final Ficheiros fich;
    /** Só a página do jogo a conhece: sem ela, outra app do telemóvel não consegue passar por anfitrião. */
    final String ficha = new java.math.BigInteger(128, new java.security.SecureRandom()).toString(16);

    Servidor(Ficheiros f) throws IOException {
        super("ficheiros"); fich = f; setDaemon(true);
        srv = new ServerSocket(); srv.setReuseAddress(true); srv.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORTA), 32);
    }
    public void run() {
        while (!srv.isClosed()) try {
            final Socket s = srv.accept();
            Thread t = new Thread("pedido") { public void run() { try { responder(s); } catch (Exception e) { /* a página desistiu do pedido */ } finally { try { s.close(); } catch (IOException e) { /* já fechado */ } } } };
            t.setDaemon(true); t.start();
        } catch (IOException e) { /* fechado */ }
    }
    void parar() { try { srv.close(); } catch (IOException e) { /* já fechado */ } }

    static String tipo(String f) {
        if (f.endsWith(".html")) return "text/html; charset=utf-8"; if (f.endsWith(".js")) return "text/javascript; charset=utf-8"; if (f.endsWith(".json")) return "application/json; charset=utf-8";
        if (f.endsWith(".png")) return "image/png"; if (f.endsWith(".woff2")) return "font/woff2"; return "application/octet-stream";
    }
    static class Pedido {
        String metodo, url, chave;
        static Pedido ler(InputStream in) throws IOException {
            String l = linha(in); if (l == null) return null; Pedido r = new Pedido(); String[] p = l.split(" "); r.metodo = p[0]; r.url = p.length > 1 ? p[1] : "/";
            for (int i = 0; i < 100; i++) { String h = linha(in); if (h == null || h.length() == 0) break; if (h.toLowerCase(java.util.Locale.ROOT).startsWith("sec-websocket-key:")) r.chave = h.substring(18).trim(); }
            return r;
        }
        private static String linha(InputStream in) throws IOException { // byte a byte: o que vem a seguir já pode ser da ligação de jogo
            StringBuilder b = new StringBuilder(); int c; while ((c = in.read()) >= 0 && c != '\n') { if (b.length() > 8192) throw new IOException("linha enorme"); if (c != '\r') b.append((char) c); }
            return c < 0 && b.length() == 0 ? null : b.toString();
        }
    }
    private void responder(Socket s) throws IOException {
        s.setSoTimeout(10000); s.setTcpNoDelay(true);
        Pedido p = Pedido.ler(s.getInputStream()); if (p == null) return; String url = p.url;
        if (p.chave != null && url.equals("/anfitriao?" + ficha)) { new Rede(new Ligacao(s, s.getInputStream(), p.chave, 32000000)).correr(); return; }
        int q = url.indexOf('?'); if (q >= 0) url = url.substring(0, q); if (url.equals("/")) url = "/client/index.html";
        OutputStream o = new BufferedOutputStream(s.getOutputStream(), 65536); InputStream in = null;
        if (p.metodo.equals("GET") && !url.contains("..")) try { in = fich.abrir(url.substring(1)); } catch (IOException e) { in = null; }
        if (in == null) { o.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes("UTF-8")); o.flush(); return; }
        try {
            o.write(("HTTP/1.1 200 OK\r\nContent-Type: " + tipo(url) + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
            byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); o.flush(); s.shutdownOutput();
        } finally { in.close(); }
    }
}

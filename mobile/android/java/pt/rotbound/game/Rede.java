package pt.rotbound.game;

import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Deixa outros telemóveis (ou PCs) entrar no mundo deste. Uma página não consegue receber ligações, por isso a app atende-as
 * e passa tudo ao anfitrião (mobile/anfitriao.js) por uma só ligação interna. Cada pacote: id do jogador (4 bytes), tipo (1 byte), conteúdo.
 * Tipos: 0 abrir/resposta, 1 texto, 2 binário, 3 fechar, 4 entrou alguém, 5 o anúncio a espalhar pela rede.
 */
class Rede {
    static final int PORTA = 7777, PROCURA = 7778, MAX_LIGACOES = 12;
    private final Ligacao anf; private final Map<Integer, Ligacao> outros = new ConcurrentHashMap<Integer, Ligacao>();
    private volatile ServerSocket srv; private volatile byte[] anuncio; private volatile boolean fim; private int proximo = 1;

    Rede(Ligacao anf) { this.anf = anf; }

    /** Corre enquanto o mundo estiver aberto; ao sair, fecha tudo. */
    void correr() throws IOException {
        try {
            anf.ler(new Ligacao.Ouvinte() { public void mensagem(boolean texto, byte[] d) {
                if (d.length < 5) return; int id = d[0] & 255 | (d[1] & 255) << 8 | (d[2] & 255) << 16 | (d[3] & 255) << 24; Ligacao l = outros.get(id);
                switch (d[4]) {
                    case 0: abrir(); break;
                    case 1: case 2: if (l != null) l.enviar(d[4], d, 5); break;
                    case 3: if (l != null) l.fechar(); break;
                    case 5: anuncio = Arrays.copyOfRange(d, 5, d.length); break;
                }
            } });
        } finally { fim = true; ServerSocket s = srv; if (s != null) s.close(); for (Ligacao l : outros.values()) l.fechar(); anf.cortar(); }
    }
    private void paraAnfitriao(int id, int tipo, byte[] d) { byte[] b = new byte[5 + d.length]; for (int i = 0; i < 4; i++) b[i] = (byte) (id >> 8 * i); b[4] = (byte) tipo; System.arraycopy(d, 0, b, 5, d.length); anf.enviar(2, b, 0); }
    private static byte[] utf(String s) { try { return s.getBytes("UTF-8"); } catch (UnsupportedEncodingException e) { throw new RuntimeException(e); } }

    private void abrir() {
        if (srv == null) for (int p = PORTA; p < PORTA + 10 && srv == null; p++) try { ServerSocket s = new ServerSocket(); s.setReuseAddress(true); s.bind(new InetSocketAddress(p), 16); srv = s; } catch (IOException e) { /* ocupada: tenta a seguinte */ }
        if (srv == null) { paraAnfitriao(0, 0, utf("{\"ok\":false}")); return; }
        StringBuilder ips = new StringBuilder(); for (InterfaceAddress a : enderecos()) ips.append(ips.length() > 0 ? "," : "").append('"').append(a.getAddress().getHostAddress()).append('"');
        paraAnfitriao(0, 0, utf("{\"ok\":true,\"port\":" + srv.getLocalPort() + ",\"ips\":[" + ips + "]}"));
        fio("entradas", new Runnable() { public void run() { while (!fim) try { final Socket s = srv.accept(); fio("jogador", new Runnable() { public void run() { atender(s); } }); } catch (IOException e) { if (!fim) dormir(200); } } });
        fio("anuncio", new Runnable() { public void run() { anunciar(); } });
    }
    private static void fio(String nome, Runnable r) { Thread t = new Thread(r, nome); t.setDaemon(true); t.start(); }
    private static void dormir(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { /* segue */ } }

    private void atender(Socket s) {
        int id = 0; Ligacao l = null;
        try {
            s.setSoTimeout(10000); Servidor.Pedido p = Servidor.Pedido.ler(s.getInputStream());
            if (p == null || p.chave == null || fim || outros.size() >= MAX_LIGACOES) { s.getOutputStream().write(utf("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")); return; }
            l = new Ligacao(s, s.getInputStream(), p.chave, 65536); s.setSoTimeout(45000); // responde aos pings; se sumir da rede, sai do mundo
            synchronized (this) { id = proximo++; } outros.put(id, l); final int eu = id;
            paraAnfitriao(id, 4, utf(s.getInetAddress().getHostAddress()));
            l.ler(new Ligacao.Ouvinte() { public void mensagem(boolean texto, byte[] d) { paraAnfitriao(eu, texto ? 1 : 2, d); } });
            l.fechar();
        } catch (IOException e) { if (l != null) l.cortar(); }
        finally { if (id != 0) { outros.remove(id); paraAnfitriao(id, 3, new byte[0]); } if (l == null) try { s.close(); } catch (IOException e) { /* já fechado */ } }
    }

    /** Redes onde outros podem estar: o Wi-Fi e o hotspot deste telemóvel, mas não os dados móveis. */
    static List<InterfaceAddress> enderecos() {
        List<InterfaceAddress> r = new ArrayList<InterfaceAddress>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback() || n.isPointToPoint() || n.getName().matches("(rmnet|ccmni|pdp|dummy|tun|ppp|v4-|clat).*")) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getAddress() instanceof Inet4Address && !a.getAddress().isLinkLocalAddress()) r.add(a);
            }
        } catch (SocketException e) { /* sem rede */ }
        return r;
    }
    private void anunciar() {
        DatagramSocket u = null;
        for (int n = 0; !fim; n++) {
            try {
                if (u == null) { u = new DatagramSocket(); u.setBroadcast(true); } byte[] a = anuncio;
                if (a != null) { Set<InetAddress> para = new LinkedHashSet<InetAddress>(); for (InterfaceAddress e : enderecos()) if (e.getBroadcast() != null) para.add(e.getBroadcast()); para.add(InetAddress.getByName("255.255.255.255"));
                    for (InetAddress d : para) try { u.send(new DatagramPacket(a, a.length, d, PROCURA)); } catch (IOException e) { /* essa rede não deixa */ } }
            } catch (IOException e) { if (u != null) u.close(); u = null; }
            if (n % 10 == 9) for (Ligacao l : outros.values()) l.enviar(9, new byte[0], 0);
            dormir(1000);
        }
        if (u != null) u.close();
    }
}

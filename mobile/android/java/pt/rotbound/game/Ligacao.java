package pt.rotbound.game;

import java.io.*;
import java.net.Socket;
import java.security.MessageDigest;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicLong;

/** Uma ligação WebSocket do lado do servidor (RFC 6455). Cada uma tem a sua fila de envio: um telemóvel lento não atrasa os outros. */
class Ligacao {
    interface Ouvinte { void mensagem(boolean texto, byte[] d); }
    private static final byte[] FIM = new byte[0];
    final Socket s; private final DataInputStream in; private final int maximo;
    private final LinkedBlockingQueue<byte[]> fila = new LinkedBlockingQueue<byte[]>(); private final AtomicLong porEnviar = new AtomicLong();
    private volatile boolean fechada;

    Ligacao(Socket s, InputStream in, String chave, int maximo) throws IOException {
        this.s = s; this.in = new DataInputStream(new BufferedInputStream(in, 16384)); this.maximo = maximo; s.setTcpNoDelay(true); s.setSoTimeout(0);
        final OutputStream out = new BufferedOutputStream(s.getOutputStream(), 32768);
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + aceitar(chave) + "\r\n\r\n").getBytes("UTF-8")); out.flush();
        Thread t = new Thread("envio") { public void run() {
            try {
                while (true) { byte[] b = fila.take(); if (b == FIM) break; out.write(b); porEnviar.addAndGet(-b.length); if (fila.isEmpty()) out.flush(); }
                out.flush(); Ligacao.this.s.shutdownOutput(); Thread.sleep(300);
            } catch (Exception e) { /* o outro lado desapareceu */ } finally { cortar(); }
        } }; t.setDaemon(true); t.start();
    }
    static String aceitar(String chave) throws IOException {
        try { return b64(MessageDigest.getInstance("SHA-1").digest((chave + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes("UTF-8"))); } catch (java.security.GeneralSecurityException e) { throw new IOException(e); }
    }
    private static String b64(byte[] d) { // java.util.Base64 só existe a partir do Android 8
        String a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; StringBuilder r = new StringBuilder();
        for (int i = 0; i < d.length; i += 3) { int n = (d[i] & 255) << 16 | (i + 1 < d.length ? (d[i + 1] & 255) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 255 : 0); r.append(a.charAt(n >> 18)).append(a.charAt(n >> 12 & 63)).append(i + 1 < d.length ? a.charAt(n >> 6 & 63) : '=').append(i + 2 < d.length ? a.charAt(n & 63) : '='); }
        return r.toString();
    }

    /** op: 1 texto, 2 binário, 8 fecho, 9 ping, 10 pong. Os n primeiros bytes de d são saltados. */
    void enviar(int op, byte[] d, int salta) {
        if (fechada) return; int n = d.length - salta; long p = porEnviar.get();
        if (p > 16000000) { cortar(); return; } if (op == 2 && p > 4000000) return; // ligação entupida: o mesmo limite do PC
        int c = n < 126 ? 2 : n < 65536 ? 4 : 10; byte[] b = new byte[c + n]; b[0] = (byte) (0x80 | op);
        if (c == 2) b[1] = (byte) n; else if (c == 4) { b[1] = 126; b[2] = (byte) (n >> 8); b[3] = (byte) n; } else { b[1] = 127; for (int i = 0; i < 4; i++) b[9 - i] = (byte) (n >> 8 * i); }
        System.arraycopy(d, salta, b, c, n); porEnviar.addAndGet(b.length); fila.add(b);
    }
    /** Entrega as mensagens até a ligação acabar. */
    void ler(Ouvinte o) throws IOException {
        ByteArrayOutputStream partes = null; boolean texto = false;
        while (true) {
            int a = in.readUnsignedByte(), b = in.readUnsignedByte(), op = a & 15; long n = b & 127; if (n == 126) n = in.readUnsignedShort(); else if (n == 127) n = in.readLong();
            if ((b & 128) == 0 || n < 0 || n > maximo) throw new IOException("mensagem inválida");
            byte[] m = new byte[4], d = new byte[(int) n]; in.readFully(m); in.readFully(d); for (int i = 0; i < d.length; i++) d[i] ^= m[i & 3];
            if (op == 8) return; if (op == 9) { enviar(10, d, 0); continue; } if (op > 2) continue;
            if (op != 0) texto = op == 1;
            if ((a & 128) != 0 && op != 0) { o.mensagem(texto, d); continue; }
            if (op != 0 || partes == null) partes = new ByteArrayOutputStream(); partes.write(d); if (partes.size() > maximo) throw new IOException("mensagem demasiado grande");
            if ((a & 128) != 0) { o.mensagem(texto, partes.toByteArray()); partes = null; }
        }
    }
    /** Fecha depois de enviar o que está na fila. */
    void fechar() { if (fechada) return; enviar(8, new byte[] { 3, (byte) 0xE8 }, 0); fechada = true; fila.add(FIM); }
    void cortar() { fechada = true; fila.clear(); fila.add(FIM); try { s.close(); } catch (IOException e) { /* já fechado */ } }
}

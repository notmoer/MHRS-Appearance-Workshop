package studio.zhapi.atelier;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Launched by test_pack.py inside a fresh tests/ subdirectory. */
public final class PackTest {
    static void check(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }

    static boolean canExport(Pack p) throws Exception {
        try {
            p.export(new ByteArrayOutputStream(), true);
            return true;
        } catch (IOException expected) { return false; }
    }

    public static void main(String[] args) throws Exception {
        Pack p = new Pack(new File("input.zip"));
        check(p.models.equals(Arrays.asList("A/u8.pmx", "B/u16.PMX", "C/missing.pmx")), "model list");
        for (String key : Arrays.asList("C/missing.pmx", "B/u16.PMX", "A/u8.pmx")) {
            p.select(key);
            check(p.vertices == 3, "vertices " + key);
            if (key.startsWith("C")) {
                check(p.missing == 2 && p.linked.equals(Arrays.asList(null, null)), "missing + ambiguous");
                check(!canExport(p), "export missing textures");
                System.out.println("PASS missing + ambiguous: 2 unresolved, export blocked");
                continue;
            }
            boolean utf8 = key.startsWith("A");
            String tag = utf8 ? "u8" : "u16";
            check(p.encoding.equals(utf8 ? StandardCharsets.UTF_8 : StandardCharsets.UTF_16LE), "encoding " + key);
            String local = key.charAt(0) + "/tex/色.PNG";
            check(p.missing == 0 && p.dest.size() == 2, "resolution " + key);
            check(p.linked.equals(Arrays.asList(local, "extra/面.png", local)), "paths " + p.linked);
            for (boolean ns : new boolean[]{true, false}) {
                String platform = ns ? "NS" : "PC";
                File out = new File(tag + "-" + platform + ".zip");
                try (OutputStream stream = new FileOutputStream(out)) { p.export(stream, ns); }
                Pack again = new Pack(out);
                String root = "pl279_" + platform + "/";
                check(again.models.equals(Collections.singletonList(root + "model.pmx")), "model in " + out);
                again.select(root + "model.pmx");
                check(again.encoding.equals(p.encoding) && again.missing == 0 && again.vertices == 3
                        && again.images == 2 && again.dest.size() == 2 && again.refs.size() == 3, "readback " + out);
                System.out.println("PASS JVM readback " + out + " " + again.encoding + " " + again.refs);
            }
        }
        // Separate observations: malformed files are not part of the round-trip contract.
        Pack broken = new Pack(new File("incomplete.zip"));
        for (String key : broken.models) {
            boolean accepted = true;
            try { broken.select(key); } catch (IOException ex) { accepted = false; }
            boolean exported = canExport(broken);
            System.out.println((accepted || exported ? "WARN " : "PASS ") + key + " selected=" + accepted + " exported=" + exported);
        }
    }
}

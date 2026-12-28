import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.*;

/** Signs the package and checks the result. Arguments: unsigned file, signed file, key store, file with its password. */
public class Sign {
    public static void main(String[] a) throws Exception {
        char[] pw = Files.readString(Path.of(a[3])).trim().toCharArray();
        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (InputStream in = new FileInputStream(a[2])) { ks.load(in, pw); }
        PrivateKey key = (PrivateKey) ks.getKey("realms", pw);
        X509Certificate cert = (X509Certificate) ks.getCertificate("realms");
        ApkSigner.SignerConfig who = new ApkSigner.SignerConfig.Builder("realms", key, List.of(cert)).build();
        File out = new File(a[1]);
        new ApkSigner.Builder(List.of(who)).setInputApk(new File(a[0])).setOutputApk(out)
            .setV1SigningEnabled(true).setV2SigningEnabled(true).setV3SigningEnabled(true).setMinSdkVersion(26).build().sign();
        ApkVerifier.Result r = new ApkVerifier.Builder(out).setMinCheckedPlatformVersion(26).build().verify();
        System.out.println("verified: " + r.isVerified() + "  v1: " + r.isVerifiedUsingV1Scheme() + "  v2: " + r.isVerifiedUsingV2Scheme() + "  v3: " + r.isVerifiedUsingV3Scheme());
        for (Object e : r.getErrors()) System.out.println("error: " + e);
        for (Object w : r.getWarnings()) System.out.println("warning: " + w);
        if (!r.isVerified()) System.exit(1);
    }
}

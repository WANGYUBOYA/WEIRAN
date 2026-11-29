package org.hmustudent.pocket;

import java.net.URI;

final class CardSnapshotOrigin {
    static boolean trusted(String url) {
        if (url == null) return false;
        try {
            URI uri = URI.create(url);
            String authority = uri.getRawAuthority();
            return "https".equalsIgnoreCase(uri.getScheme()) &&
                    ("ydfw.hrbmu.edu.cn".equalsIgnoreCase(authority) ||
                     "ydfw.hrbmu.edu.cn:443".equalsIgnoreCase(authority));
        } catch (IllegalArgumentException malformed) { return false; }
    }
    private CardSnapshotOrigin() {}
}

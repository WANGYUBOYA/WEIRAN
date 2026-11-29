package org.hmustudent.pocket;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.AtomicFile;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Both activities run in :services. Serialize all reads/writes/deletes off the UI thread. */
final class CardSnapshotStore {
    static final ExecutorService IO = Executors.newSingleThreadExecutor();
    static final int MAX_SIDE = 2048;
    final AtomicFile file;
    CardSnapshotStore(Context context) {
        file = new AtomicFile(new File(context.getNoBackupFilesDir(), "card-snapshot.bin"));
    }
    void save(Bitmap pixels, long capturedAt) throws IOException {
        FileOutputStream out = file.startWrite();
        try {
            new DataOutputStream(out).writeLong(capturedAt);
            if (!pixels.compress(Bitmap.CompressFormat.PNG, 100, out)) throw new IOException("encode");
            file.finishWrite(out);
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            file.failWrite(out); throw e;
        }
    }
    static final class Entry {
        final long time; final Bitmap image;
        Entry(long time, Bitmap image) { this.time = time; this.image = image; }
    }
    Entry read() throws IOException {
        try (FileInputStream in = file.openRead()) {
            long time = new DataInputStream(in).readLong();
            BitmapFactory.Options bounds = new BitmapFactory.Options(); bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeStream(in, null, bounds);
            if (bounds.outWidth < 1 || bounds.outWidth > MAX_SIDE || bounds.outHeight < 1 || bounds.outHeight > MAX_SIDE) throw new IOException("bounds");
            in.getChannel().position(8);
            Bitmap image = BitmapFactory.decodeStream(in);
            if (image == null) throw new IOException("decode");
            return new Entry(time, image);
        } catch (FileNotFoundException absent) { return null; }
    }
    void delete() throws IOException {
        file.delete();
        if (file.getBaseFile().exists() || new File(file.getBaseFile().getPath()+".bak").exists() || new File(file.getBaseFile().getPath()+".new").exists()) throw new IOException("delete");
    }
}

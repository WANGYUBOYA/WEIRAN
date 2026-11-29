"""Integration check using a supplied unsigned APK and freshly generated test keys."""
import hashlib
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory


tool = Path(__file__).resolve().parents[1] / 'tools' / 'verify_release.py'
jar, unsigned = map(lambda p: Path(p).resolve(), sys.argv[1:])
with TemporaryDirectory() as tmp:
    root = Path(tmp)
    apk, sums = root / 'hmu-pocket.apk', root / 'SHA256SUMS'

    def sign(alias):
        store = root / (alias + '.p12')
        keyargs = ['-keystore', str(store), '-storepass', 'test-only', '-alias', alias]
        subprocess.run(['keytool', '-genkeypair', *keyargs, '-storetype', 'PKCS12', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=Ephemeral test'], check=True)
        der = subprocess.check_output(['keytool', '-exportcert', *keyargs])
        subprocess.run(['java', '-jar', str(jar), 'sign', '--ks', str(store), '--ks-pass', 'pass:test-only', '--out', str(apk), str(unsigned)], check=True)
        return hashlib.sha256(der).hexdigest()

    def checksum():
        sums.write_bytes((hashlib.sha256(apk.read_bytes()).hexdigest() + '  hmu-pocket.apk\n').encode())

    def check(label, pin, expected=None):
        r = subprocess.run([sys.executable, str(tool), str(apk), '--sums', str(sums), '--trusted-cert', pin, '--apksigner-jar', str(jar)], capture_output=True, text=True)
        if (expected is None and r.returncode != 0) or (expected is not None and (r.returncode == 0 or expected not in r.stderr)):
            raise RuntimeError(f'{label}: {r.returncode}: {r.stdout} {r.stderr}')
        print('PASS:', label)

    pin = sign('maintainer-test')
    checksum()
    check('valid signature + pinned certificate + file hash', pin)
    check('missing pin', '', '64 SHA-256 hex digits')
    data = bytearray(apk.read_bytes())
    data[30] ^= 1  # First ZIP entry name: digest-protected, independent of file contents.
    apk.write_bytes(data)
    check('modified APK', pin, 'file SHA-256 mismatch')
    checksum()
    check('modified APK with matching replacement hash', pin, 'apksigner rejected')
    sign('different-test')
    checksum()
    check('valid re-signature with replacement hash', pin, 'pre-trusted certificate')

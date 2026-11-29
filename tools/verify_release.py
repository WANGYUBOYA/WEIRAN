"""Offline verification for the single-signer hmu-pocket release artifact."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import sys


def verify(apk, sums, trusted_cert, jar):
    if not re.fullmatch(r'[a-fA-F0-9]{64}', trusted_cert):
        raise ValueError('trusted certificate must be 64 SHA-256 hex digits')
    # Strictly parse a single known asset. Never open paths supplied by a manifest.
    match = re.fullmatch(rb'([0-9a-fA-F]{64})  hmu-pocket\.apk\r?\n?', sums.read_bytes())
    if not match:
        raise ValueError('expected one hmu-pocket.apk entry in SHA256SUMS')
    with apk.open('rb') as stream:
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != match[1].decode().lower():
        raise ValueError('APK file SHA-256 mismatch')
    proc = subprocess.run(['java', '-Duser.language=en', '-Duser.country=US', '-jar', str(jar.resolve()),
                           'verify', '--verbose', '--print-certs', str(apk.resolve())],
                          capture_output=True, encoding='utf-8', errors='replace')
    if proc.returncode:
        raise ValueError('Android apksigner rejected the APK')
    lines = proc.stdout.splitlines()
    if 'Number of signers: 1' not in lines or not any(re.fullmatch(
            r'Verified using v[23] scheme \(APK Signature Scheme v[23]\): true', line) for line in lines):
        raise ValueError('expected a single APK signer and v2 or v3 verification')
    certs = [line.lower() for line in lines if re.match(r'^Signer #\d+ certificate SHA-256 digest:', line)]
    if certs != ['signer #1 certificate sha-256 digest: ' + trusted_cert.lower()]:
        raise ValueError('APK signer does not match the pre-trusted certificate')
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk', type=Path)
    parser.add_argument('--sums', type=Path, required=True)
    parser.add_argument('--trusted-cert', required=True, help='previously authenticated certificate SHA-256 (64 hex digits)')
    parser.add_argument('--apksigner-jar', type=Path, required=True, help='from a trusted local Android SDK Build Tools installation')
    args = parser.parse_args()
    try:
        digest = verify(args.apk, args.sums, args.trusted_cert, args.apksigner_jar)
    except (ValueError, OSError) as exc:
        sys.exit(f'FAIL: {exc}')
    print(f'OK: signature verified\nsigner-cert-sha256: {args.trusted_cert.lower()}\napk-sha256: {digest}')


if __name__ == '__main__':
    main()

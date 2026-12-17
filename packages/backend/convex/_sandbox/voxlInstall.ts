const VOXL_VERSION = "0.4.1";
const VOXL_URL = `https://github.com/vvedantb/eva/releases/download/voxl-v${VOXL_VERSION}/voxl-${VOXL_VERSION}-linux-x86_64-ubuntu`;
const VOXL_SHA256 =
  "f1ad4561a18b2accd7ff2bca53458ba964cd5958d3b4eb094bc72fcc949b3cd5";

/**
 * Installs voxl into /usr/local/bin/voxl, or exits non-zero so the desktop
 * falls back to noVNC.
 *
 * voxl ships no Linux binary, so Eva builds one on the Vercel `universal`
 * Ubuntu image and publishes it as a release asset on this repo. The sha256
 * pin makes a swapped asset fail the install. The binary links x264, so it is
 * GPL-2.0; the release notes link the voxl and x264 sources. AL2023 has no
 * x264/libyuv packages, so it exits 1 there.
 *
 * To upgrade: build the tag with `cargo build --release --locked` on the
 * universal image, `strip` it, publish it as `voxl-v<version>`, then bump
 * VOXL_VERSION and VOXL_SHA256.
 */
export const VOXL_INSTALL_SCRIPT = [
  `if /usr/local/bin/voxl --version 2>/dev/null | grep -qx 'voxl ${VOXL_VERSION}'; then exit 0; fi`,
  "command -v apt-get >/dev/null 2>&1 || { echo 'voxl: needs an Ubuntu image' >&2; exit 1; }",
  "sudo DEBIAN_FRONTEND=noninteractive apt-get install -y libx264-165 libyuv0 libopus0 libpulse0 >/tmp/voxl-apt.log 2>&1 || true",
  `curl -fsSL --retry 3 -o /tmp/voxl.download '${VOXL_URL}' || { echo 'voxl: download failed' >&2; exit 1; }`,
  `echo '${VOXL_SHA256}  /tmp/voxl.download' | sha256sum -c --quiet - || { echo 'voxl: checksum mismatch' >&2; rm -f /tmp/voxl.download; exit 1; }`,
  "sudo install -m 0755 /tmp/voxl.download /usr/local/bin/voxl && rm -f /tmp/voxl.download",
  "/usr/local/bin/voxl --version >/dev/null 2>&1 || { echo 'voxl: binary does not run' >&2; ldd /usr/local/bin/voxl | grep 'not found' >&2; exit 1; }",
].join("\n");

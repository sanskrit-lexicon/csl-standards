// Pinned external toolchain for the RELAX NG / Schematron validation lane.
//
// Every download is version-pinned AND content-pinned (SHA-256), verified by
// setup-external-tools.mjs before use. Kept in a module of its own so the pins
// are importable (and testable) on any platform without executing the setup:
// `node scripts/setup-external-tools.mjs --verify-pins` re-checks every URL
// without downloading the artifacts.

export const SCH_COMMIT = "77dcd36c53d12ed786c144ece3b2af7694abdc56";
export const SCH_BASE = `https://raw.githubusercontent.com/Schematron/schematron/${SCH_COMMIT}/trunk/schematron/code`;
export const SCH_FILES = new Map([
  ["iso_dsdl_include.xsl", "43ff20a1afd89d8a744d1c0b8df94ac5559ffa6a820d1ffbf508d6431ee4fdd9"],
  ["iso_abstract_expand.xsl", "c5267f124abf23eeb6669884e40a98607c055bfaa1f39e73b7d578feceeb6e46"],
  ["iso_svrl_for_xslt2.xsl", "0588d617924a0686255f6d182633d434c7986d561be8fcc3b363907d3f671b26"],
  ["iso_schematron_skeleton_for_saxon.xsl", "95f3195d9f437ea8ff5f75d1a27f4e68ae20b236fe0d4a217bb4209f498a10a3"],
]);

export const JRE_URL = "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.11%2B10/OpenJDK21U-jre_x64_windows_hotspot_21.0.11_10.zip";
export const JRE_SHA256 = "be26677aaa20b39a62edcaab4c8857a8b76673b0f45abc0b6143b142b62717e4";
export const SAXON_URL = "https://repo1.maven.org/maven2/net/sf/saxon/Saxon-HE/10.9/Saxon-HE-10.9.jar";
export const SAXON_SHA256 = "491d8edf4ec811d15c2b2417b007218b9b938f15e4dfbad004025beb4e70e960";
export const JING_URL = "https://repo1.maven.org/maven2/com/thaiopensource/jing/20091111/jing-20091111.jar";
export const JING_SHA256 = "fe02d596d2f3b1d433efd0a0fac32b7177627d74f6b9127bb5386e88e07282ba";
export const P5_URL = "https://www.tei-c.org/Vault/P5/4.11.0/xml/tei/odd/p5subset.xml";
export const P5_SHA256 = "afd1ebb873ca718d61be5cb4f61164a11037fe0c9b612a2623e6af1af19ef301";
export const TEI_STYLESHEETS_URL = "https://github.com/TEIC/Stylesheets/releases/download/v7.60.0/tei-xsl-7.60.0.zip";
export const TEI_STYLESHEETS_SHA256 = "01fe67e24cbae01840fd799dd83e9f0d59e382659fcfa2855c26c2bb6f6102a4";
export const TEI_STYLESHEETS_ODD2ODD_SHA256 = "ef3d7188c856832c0abbaa48136011e5f63be6bc37529f49e665c0471074fb59";

export const PINS = [
  { name: "Temurin JRE", version: "21.0.11+10", url: JRE_URL, sha256: JRE_SHA256 },
  { name: "Saxon-HE", version: "10.9", url: SAXON_URL, sha256: SAXON_SHA256 },
  { name: "jing", version: "20091111", url: JING_URL, sha256: JING_SHA256 },
  { name: "TEI P5 p5subset.xml", version: "4.11.0", url: P5_URL, sha256: P5_SHA256 },
  {
    name: "TEI Stylesheets",
    version: "7.60.0",
    url: TEI_STYLESHEETS_URL,
    sha256: TEI_STYLESHEETS_SHA256,
    extra: [{ label: "odd2odd.xsl", sha256: TEI_STYLESHEETS_ODD2ODD_SHA256 }]
  },
  ...[...SCH_FILES].map(([file, sha256]) => ({
    name: `ISO Schematron ${file}`,
    version: SCH_COMMIT.slice(0, 8),
    url: `${SCH_BASE}/${file}`,
    sha256
  }))
];

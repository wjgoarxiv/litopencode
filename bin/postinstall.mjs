// A global npm install only prints the install line. It sets nothing up by itself, in any environment.
try {
  console.log("LitOpenCode downloaded. Set it up with: npx @litfamily/litopencode@latest install");
} catch {
  // Printing must never fail an install.
}
process.exitCode = 0;

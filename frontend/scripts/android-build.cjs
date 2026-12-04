const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const windows = process.platform === 'win32';
const env = { ...process.env };
const issues = [];
const check = (ok, message) => {
  console.log(`${ok ? 'OK' : 'MISSING'}: ${message}`);
  if (!ok) issues.push(message);
};
const [major, minor] = process.versions.node.split('.').map(Number);
check(major > 22 || major === 22 && minor >= 12, 'Node.js 22.12+');
check(fs.existsSync(path.join(root, 'node_modules/@capacitor/cli/package.json')), 'Dependencies installed (run npm ci in frontend)');

const javaName = windows ? 'java.exe' : 'java';
const javaCandidates = [
  env.JAVA_HOME && { command: path.join(env.JAVA_HOME, 'bin', javaName), home: env.JAVA_HOME },
  { command: javaName },
  windows && env.ProgramFiles && {
    command: path.join(env.ProgramFiles, 'Android/Android Studio/jbr/bin/java.exe'),
    home: path.join(env.ProgramFiles, 'Android/Android Studio/jbr'),
  },
].filter(Boolean);
const java = javaCandidates.find(candidate => {
  const result = spawnSync(candidate.command, ['-version'], { encoding: 'utf8' });
  return result.status === 0 && /version "21[.\"]/.test(result.stderr + result.stdout);
});
check(Boolean(java), 'JDK 21 (set JAVA_HOME to a JDK 21 installation)');
if (java) {
  if (java.home) env.JAVA_HOME = java.home;
  else delete env.JAVA_HOME;
}

const sdkCandidates = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT,
  windows && env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Android/Sdk'),
  process.platform === 'darwin' && path.join(os.homedir(), 'Library/Android/sdk'),
  process.platform === 'linux' && path.join(os.homedir(), 'Android/Sdk'),
].filter(Boolean);
const sdk = sdkCandidates.find(candidate => fs.existsSync(path.join(candidate, 'platforms/android-36/android.jar')) &&
  fs.existsSync(path.join(candidate, 'build-tools/36.0.0')));
check(Boolean(sdk), 'Android SDK platform 36 and build tools 36.0.0 (install through Android Studio SDK Manager)');
if (sdk) {
  env.ANDROID_HOME = sdk;
  env.ANDROID_SDK_ROOT = sdk;
  console.log(`SDK: ${sdk}`);
}

if (issues.length) {
  console.error('\nInstall the missing requirements, then run this command again. See documentation/MOBILE_APPS.md.');
  process.exit(1);
}
if (process.argv.includes('--check')) {
  console.log('\nAndroid build requirements are ready. Run npm run mobile:apk to build.');
  process.exit(0);
}

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status || 1);
}
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error('Run this script through npm run mobile:apk.');
  process.exit(1);
}
run(process.execPath, [npmCli, 'run', 'mobile:sync']);
run(process.execPath, [npmCli, 'run', 'mobile:check']);
const android = path.join(root, 'android');
if (windows) run(env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'gradlew.bat --no-daemon assembleDebug lintDebug'], android);
else run('sh', ['./gradlew', '--no-daemon', 'assembleDebug', 'lintDebug'], android);
const apk = path.join(android, 'app/build/outputs/apk/debug/app-debug.apk');
if (!fs.existsSync(apk)) {
  console.error('Gradle completed without producing the expected APK.');
  process.exit(1);
}
console.log(`\nAndroid APK ready: ${apk}\nCopy this file to your Android phone and open it to install the development build.`);

import subprocess

# Uninstall the existing app to clear the signing conflict
adb = r'C:\Users\Siddharth Office\AppData\Local\Android\Sdk\platform-tools\adb.EXE'
r = subprocess.run([adb, 'uninstall', 'com.dotcircles.app'], capture_output=True, text=True)
print(r.stdout)
print(r.stderr)

# Now install the freshly built APK
r = subprocess.run([adb, 'install', 'release/app-release-1.11.0.apk'], capture_output=True, text=True)
print(r.stdout)
print(r.stderr)
print('RC:', r.returncode)

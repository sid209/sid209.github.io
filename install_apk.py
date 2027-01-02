import subprocess, os
adb = r'C:\Users\Siddharth Office\AppData\Local\Android\Sdk\platform-tools\adb.EXE'
r = subprocess.run([adb, 'install', '-r', os.path.join('.', 'release', 'app-release-1.11.0.apk')], capture_output=True, text=True)
print(r.stdout)
print(r.stderr)
print('RC:', r.returncode)

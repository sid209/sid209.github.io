import shutil, os
repo = os.path.abspath('.')
shutil.copy2(os.path.join(repo, 'app/build/outputs/apk/release/app-release.apk'), os.path.join(repo, 'release/app-release-1.11.0.apk'))
shutil.copy2(os.path.join(repo, 'app/build/outputs/bundle/release/app-release.aab'), os.path.join(repo, 'release/app-release-1.11.0.aab'))
print('copied')

import shutil, os, zipfile, glob
repo = os.path.abspath('.')
src_apk = os.path.join(repo, 'app/build/outputs/apk/release/app-release.apk')
shutil.copy2(src_apk, os.path.join(repo, 'release/app-release-1.11.0.apk'))
apks = glob.glob(os.path.join(repo, 'release', 'app-release-1.11.0.apk'))
z = zipfile.ZipFile(apks[0])
tests = [
    ('competitions option', '<option value="competitions">Competitions &amp; Prizes</option>' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('post-open CSS', 'body.post-open .mobile-search { display: none; }' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('real tile counts', 'const postCount = (threads[cat] || []).filter(t => !isTestPost(t)).length' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('web reward note', 'On the website you get 1 free post per day' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('report copy', 'Reports are saved on this device' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('contact copy', 'Notes are saved on this device only' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
    ('../font-awesome', 'href="../vendor/font-awesome/css/all.min.css"' in z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')),
    ('remote-config', 'src="../remote-config.js"' in z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')),
    ('../circles-posts.json', "fetchPublishedSource('../circles-posts.json?t='" in z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')),
    ('../games', 'src: "../games/" in z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')),
    ('favicon', 'icon' in z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')),
]
for name, ok in tests:
    print(f'  {name}: {"OK" if ok else "FAIL"}')
import os
os.remove(os.path.join(repo, 'release/app-release-1.11.0.apk'))

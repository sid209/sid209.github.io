import shutil, os, zipfile, glob
repo = os.path.abspath('.')
src_apk = os.path.join(repo, 'app/build/outputs/apk/release/app-release.apk')
shutil.copy2(src_apk, os.path.join(repo, 'release/app-release-1.11.0.apk'))
apks = glob.glob(os.path.join(repo, 'release', 'app-release-1.11.0.apk'))
z = zipfile.ZipFile(apks[0])
circles = z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')
tools = z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')
ok = True
# competitions option
ok = ok and ('<option value=\"competitions\">Competitions &amp; Prizes</option>' in circles)
# post-open CSS
ok = ok and 'body.post-open .mobile-search { display: none; }' in circles
# real tile counts
ok = ok and 'const postCount = (threads[cat] || []).filter(t => !isTestPost(t)).length' in circles
# web reward note
ok = ok and 'On the website you get 1 free post per day' in circles
# report copy
ok = ok and 'Reports are saved on this device' in circles
# contact copy
ok = ok and 'Notes are saved on this device only' in circles
# ../font-awesome
ok = ok and 'href="../vendor/font-awesome/css/all.min.css"' in tools
# remote-config
ok = ok and 'src=\"../remote-config.js\"' in tools
# ../circles-posts.json
ok = ok and \"fetchPublishedSource('../circles-posts.json?t=\"' in tools
# ../games
ok = ok and 'src: \"../games/\"' in tools
# favicon
ok = ok and 'icon' in circles
if ok:
    print('ALL CHECKS PASSED')
else:
    print('SOME CHECKS FAILED')
shutil.copy2(src_apk, os.path.join(repo, 'release/app-release-1.11.0.apk'))

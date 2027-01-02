import zipfile, glob
apks = glob.glob(r'C:\Users\Siddharth Office\Downloads\*release*app-release-1.11.0.apk')
z = zipfile.ZipFile(apks[0])
circles = z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')
tools = z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')
tests = {
    'competitions option': '<option value="competitions">Competitions &amp; Prizes</option>' in circles,
    'post-open CSS': 'body.post-open .mobile-search { display: none; }' in circles,
    'real tile counts': 'const postCount = (threads[cat] || []).filter(t => !isTestPost(t)).length' in circles,
    'web reward note': 'On the website you get 1 free post per day' in circles,
    'report copy': 'Reports are saved on this device' in circles,
    'contact copy': 'Notes are saved on this device only' in circles,
    '../font-awesome': 'href="../vendor/font-awesome/css/all.min.css"' in tools,
    '../remote-config': 'src="../remote-config.js"' in tools,
    'icon': 'icon' in circles,
}
for name, ok in tests.items():
    print(f'  {name}: {"OK" if ok else "FAIL"}')
if all(tests.values()):
    print('ALL CHECKS PASSED')
else:
    print('SOME CHECKS FAILED')

import zipfile, os
apk = os.path.join('.', 'release', 'app-release-1.11.0.apk')
z = zipfile.ZipFile(apk)
circles = z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')
tools = z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')

ok = True
# competitions option
ok = ok and ('<option value="competitions">Competitions &amp; Prizes</option>' in circles)
# post-open CSS
ok = ok and 'body.post-open .mobile-search { display: none; }' in circles
# real tile counts
ok = ok and 'const postCount = (threads[cat] || [])' in circles
# web reward note
ok = ok and 'On the website you get 1 free post per day' in circles
# report copy
ok = ok and 'Reports are saved on this device' in circles
# contact copy
ok = ok and 'Notes are saved on this device only' in circles
# ../font-awesome
ok = ok and 'href="../vendor/font-awesome/css/all.min.css"' in tools
# ../remote-config
ok = ok and 'src="../remote-config.js"' in tools
# icon
ok = ok and 'icon' in circles

for name, pass_check in [
    ('competitions option', '<option value="competitions">Competitions &amp; Prizes</option>' in circles),
    ('post-open CSS', 'body.post-open .mobile-search { display: none; }' in circles),
    ('real tile counts', 'const postCount = (threads[cat] || [])' in circles),
    ('web reward note', 'On the website you get 1 free post per day' in circles),
    ('report copy', 'Reports are saved on this device' in circles),
    ('contact copy', 'Notes are saved on this device only' in circles),
    ('../font-awesome', 'href="../vendor/font-awesome/css/all.min.css"' in tools),
    ('../remote-config', 'src="../remote-config.js"' in tools),
    ('icon', 'icon' in circles),
]:
    print(f'  [{\"PASS\" if pass_check else \"FAIL\"}] {name}')

if ok:
    print()
    print('ALL CHECKS PASSED')
else:
    print()
    print('SOME CHECKS FAILED')
"
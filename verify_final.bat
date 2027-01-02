import zipfile, os
apk = os.path.join('.', 'release', 'app-release-1.11.0.apk')
z = zipfile.ZipFile(apk)
circles = z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')
tools = z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')

# Check using simple string searches
c1 = '<option value="competitions">Competitions &amp; Prizes</option>' in circles
c2 = 'body.post-open .mobile-search { display: none; }' in circles
c3 = 'const postCount = (threads[cat] || [])' in circles
c4 = 'On the website you get 1 free post per day' in circles
c5 = 'Reports are saved on this device' in circles
c6 = 'Notes are saved on this device only' in circles
c6_tools = 'href="../vendor/font-awesome/css/all.min.css"' in tools
c7_tools = 'src="../remote-config.js"' in tools
c8 = 'icon' in circles

results = [
    ('competitions option', c1),
    ('post-open CSS', c2),
    ('real tile counts', c3),
    ('web reward note', c4),
    ('report copy', c5),
    ('contact copy', c6),
    ('../font-awesome', c6_tools),
    ('../remote-config', c7_tools),
    ('icon', c8),
]

print('Check Results:')
for name, ok in results:
    status = 'PASS' if ok else 'FAIL'
    print(f'  [{status}] {name}')

if all(r[1] for r in results):
    print()
    print('ALL CHECKS PASSED')
else:
    print()
    print('SOME CHECKS FAILED')
"
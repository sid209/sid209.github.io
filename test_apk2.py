import zipfile, os
apk = os.path.join('.', 'release', 'app-release-1.11.0.apk')
z = zipfile.ZipFile(apk)
circles = z.read('assets/www/forum/circles.html').decode('utf-8', 'replace')
tools = z.read('assets/www/forum/category/tools.html').decode('utf-8', 'replace')

# competitions option
c1 = '<option value="competitions">Competitions &amp; Prizes</option>' in circles
# post-open CSS
c2 = 'body.post-open .mobile-search { display: none; }' in circles
# real tile counts
c3 = 'const postCount = (threads[cat] || [])' in circles
# web reward note
c4 = 'On the website you get 1 free post per day' in circles
# report copy
c5 = 'Reports are saved on this device' in circles
# contact copy
c6 = 'Notes are saved on this device only' in circles
# ../font-awesome
c6_tools = 'href="../vendor/font-awesome/css/all.min.css"' in tools
# ../remote-config
c7_tools = 'src="../remote-config.js"' in tools
# icon
c8 = 'icon' in circles

print('competitions option:', 'PASS' if c1 else 'FAIL')
print('post-open CSS:', 'PASS' if c2 else 'FAIL')
print('real tile counts:', 'PASS' if c3 else 'FAIL')
print('web reward note:', 'PASS' if c4 else 'FAIL')
print('report copy:', 'PASS' if c5 else 'FAIL')
print('contact copy:', 'PASS' if c6 else 'FAIL')
print('../font-awesome in tools:', 'PASS' if c6_tools else 'FAIL')
print('../remote-config in tools:', 'PASS' if c7_tools else 'FAIL')
print('icon present:', 'PASS' if c8 else 'FAIL')

all_pass = all([c1, c2, c3, c4, c5, c6, c6_tools, c7_tools, c8])
if all_pass:
    print()
    print('ALL CHECKS PASSED')
else:
    print()
    print('SOME CHECKS FAILED')
"
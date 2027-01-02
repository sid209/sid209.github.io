src = open("web/forum/myprofile.html", encoding="utf-8").read()
i = src.find('div id="my-payout-info"')
if i >= 0:
    print("Found at position", i)
    print("---")
    print(src[i-100:i+600])
else:
    print("Not found")

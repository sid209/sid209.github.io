src = open("web/forum/circles.html", encoding="utf-8").read()
import re
# Find patterns
for pattern in ["Your activity", "Your posts", "Featured Posts", "featured-posts"]:
    idx = src.find(pattern)
    if idx >= 0:
        print(f"Found \"{pattern}\" at position {idx}")
        print(src[max(0,idx-100):idx+200])
        print("---")
"
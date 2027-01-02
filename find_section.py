src = open("web/forum/circles.html", encoding="utf-8").read()
import re
# Try different patterns to find the activity/featured section
for pattern in ["Your activity", "Your posts", "Featured Posts", "posts-list", "posts-list"]:
    idx = src.find(pattern)
    if idx >= 0:
        print(f"Found \"{pattern}\" at position {idx}")
        print(src[max(0,idx-50):idx+100])
        print("---")
"
import sys,re
t=re.sub(r'\n\s+',' ',sys.stdin.read())
print(re.findall(r'"thinWall[^}]*}',t), re.findall(r'pageerror.*',t))

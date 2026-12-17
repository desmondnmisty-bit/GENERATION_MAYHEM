D='/workspace/generation-mayhem/oct30_physics_1207'
h=open('/workspace/generation-mayhem/oct30_work/index.html',encoding='utf-8').read()
s0=h.index('<script type="module">')+len('<script type="module">'); e0=h.index('</script>',s0)
j=open(f'{D}/src/game_patched.min.js',encoding='utf-8').read(); assert '</script' not in j
out=h[:s0]+j+h[e0:]
out=out.replace('hud/hud.css?v=1207a','hud/hud.css?v=1207n').replace('hud/hud.js?v=1207a','hud/hud.js?v=1207n')
open(f'{D}/site/next/index.html','w',encoding='utf-8').write(out); print('built')

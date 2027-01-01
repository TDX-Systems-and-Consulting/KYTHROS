# Drives real Safari on an iPhone simulator with real taps, so the real keyboard opens.
import sys,time,json,subprocess,urllib.request
from appium import webdriver
from selenium.webdriver.remote.webelement import WebElement
from appium.options.ios import XCUITestOptions
from appium.webdriver.client_config import AppiumClientConfig
udid,old,new=sys.argv[1:4]; bad=0
def ok(n,c,x=''):
    global bad; bad+=not c; print(('PASS ' if c else 'FAIL ')+n+('' if c else ' :: '+json.dumps(x)),flush=True)
o=XCUITestOptions(); o.bundle_id='com.apple.mobilesafari'; o.udid=udid
for k,v in {'noReset':True,'connectHardwareKeyboard':False,'forceSimulatorSoftwareKeyboardPresence':True,'wdaLaunchTimeout':600000,'wdaConnectionTimeout':600000,'simulatorStartupTimeout':600000,'webviewConnectTimeout':90000,'newCommandTimeout':600,'showXcodeLog':False}.items(): o.set_capability(k,v)
for n in range(3):
    try: d=webdriver.Remote(options=o,client_config=AppiumClientConfig(remote_server_addr='http://127.0.0.1:4723',timeout=900)); break
    except Exception as e: print('no session yet',str(e)[:200],flush=True); time.sleep(10)
def el(q):
    e=d.find_element('css selector',q); return WebElement(d,next(iter(e.values()))) if isinstance(e,dict) else e
port=new
def js(c): return json.loads(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/_ask',data=c.encode()),timeout=40).read())
shot=lambda n: d.get_screenshot_as_file(f'shots/{n}.png')
M="""const r=q=>{const e=[...document.querySelectorAll(q)].pop(),b=e&&e.getBoundingClientRect();return b?[Math.round(b.top),Math.round(b.bottom)]:null},v=visualViewport,m=document.querySelector('#msgs');
return{h:Math.round(v.height),t:Math.round(v.offsetTop),inner:innerHeight,focus:document.activeElement.id,box:r('#cbox'),thread:r('.thread'),last:r('#msgs .m'),compose:r('.compose'),head:r('.thead'),fromEnd:Math.round(m.scrollHeight-m.scrollTop-m.clientHeight),home:getComputedStyle(document.querySelector('#home')).display,cls:document.body.className}"""
def box(text=None):
    # A finger tap on the message box itself, so iOS opens its own keyboard.
    e=None
    for _ in range(4):
        r=d.find_elements('-ios predicate string',"type == 'XCUIElementTypeTextView' AND visible == 1")
        if r: e=r[-1]; break
        time.sleep(2)
    if e is None and not text:
        print('tapping by position',d.page_source[:5000],flush=True); b=js("const b=document.querySelector('#box').getBoundingClientRect();return[b.left+b.width/2,b.top+b.height/2]"); w=d.find_elements('class name','XCUIElementTypeWebView')[-1]
        if isinstance(w,dict): w=WebElement(d,next(iter(w.values())))
        d.execute_script('mobile: tap',{'x':b[0],'y':w.rect['y']+b[1]}); time.sleep(3); return
    if e is None: d.execute_script('mobile: keys',{'keys':list(text)}); time.sleep(2); return
    if isinstance(e,dict): e=WebElement(d,next(iter(e.values())))
    if text: e.send_keys(text)
    else: q=e.rect; d.execute_script('mobile: tap',{'x':q['x']+q['width']/2,'y':q['y']+q['height']/2})
    time.sleep(3); print('keyboard up:',d.execute_script('mobile: isKeyboardShown'),flush=True)
tap_box=box
def openit(p):
    global port; port=p
    for n in range(3):
        subprocess.run(['xcrun','simctl','openurl',udid,f'http://127.0.0.1:{p}/jaxed/'],check=True); time.sleep(8)
        if js('return location.port')==str(p): break
        print('page not answering yet',flush=True)
    js("openThread('jx-1')"); time.sleep(3)
try:
    openit(old); time.sleep(4)
    for x in d.find_elements('-ios predicate string',"type == 'XCUIElementTypeButton' AND (name CONTAINS[c] 'close' OR label CONTAINS[c] 'close')"):
        try: WebElement(d,next(iter(x.values()))).click() if isinstance(x,dict) else x.click(); time.sleep(1)
        except Exception: pass
    tap_box(); shot('0_before_fix_keyboard'); print('before fix',json.dumps(js(M)),flush=True)
    openit(new); shot('1_end_of_chat'); js("document.querySelector('.tw.many').scrollIntoView()"); time.sleep(1); shot('2_tables')
    t=js("const t=document.querySelector('.tw.many'),c=t.querySelector('tr:nth-child(2) td .c'),r=document.createRange();r.selectNodeContents(c);return{w:c.getBoundingClientRect().width,lines:r.getClientRects().length,scrolls:t.scrollWidth>t.clientWidth+10,card:getComputedStyle(document.querySelector('.tw.two td')).display,page:document.documentElement.scrollWidth<=innerWidth}")
    ok('tables: whole words, wide one scrolls in its box, two columns are cards',t['w']>60 and t['lines']<=2 and t['scrolls'] and t['card']=='block' and t['page'],t)
    js("document.querySelector('#msgs').scrollTop=1e9"); time.sleep(1); tap_box(); shot('3_keyboard_open'); s=js(M); print('open',json.dumps(s),flush=True)
    sit=lambda s: 0<=s['h']-s['box'][1]<=16 and abs(s['thread'][0])<=2 and abs(s['thread'][1]-s['h'])<=2 and s['head'][0]>=-2
    ok('the real keyboard is open',s['focus']=='box' and 'kb' in s['cls'] and s['h']<500,s); ok('message box sits on the keyboard, top bar still on screen',sit(s),s); ok('newest message is visible above the box',s['last'][1]<=s['compose'][0]+2 and s['fromEnd']<=3,s); ok('Crew list is hidden',s['home']=='none',s)
    box('Typing on the real keyboard so the box grows to a few lines, to be sure it stays where it belongs.'); time.sleep(2); shot('4_typing'); s=js(M); ok('still right while typing',sit(s) and s['fromEnd']<=3,s)
    js("document.querySelector('#sendBtn').click()"); time.sleep(4); shot('5_sent'); s=js(M); ok('the new answer shows after sending',s['last'][1]<=s['compose'][0]+2 and 'newest answer' in js("return document.querySelector('#msgs').innerText"),s)
    js("document.activeElement.blur()"); time.sleep(2); shot('6_keyboard_closed'); s=js(M); ok('back to full height when the keyboard closes','kb' not in s['cls'] and s['inner']-s['box'][1]<60,s)
except Exception as e:
    ok('finished',False,str(e)[:600]); 
    try: shot('fail')
    except Exception: pass
d.quit(); 
import glob,subprocess,base64
for f in sorted(glob.glob('shots/*.png')):
    subprocess.run(['sips','-s','format','jpeg','-s','formatOptions','60','--resampleWidth','430',f,'--out','/tmp/o.jpg'],capture_output=True); b=base64.b64encode(open('/tmp/o.jpg','rb').read()).decode()
    for i in range(0,len(b),4000): print('SHOT',f[6:-4],b[i:i+4000],flush=True)
print(f'{bad} failed'); sys.exit(1 if bad else 0)

import json, sys, time, re
import aha_browser_use as bu

JS = r"""
(function(){
  function txt(e){return (e.innerText||'').replace(/\u00a0/g,' ').trim();}
  var nodes=[];
  document.querySelectorAll('.materials-container, app-ti').forEach(function(el,i){
    if(el.classList.contains('materials-container')){
      var imgs=Array.from(el.querySelectorAll('img')).map(function(im){return im.getAttribute('src')||'';});
      var body=''; el.querySelectorAll('.material-content').forEach(function(m){body+=txt(m)+'\n';});
      nodes.push({t:'mat',idx:i,imgs:imgs,text:body.trim()});
    }else{
      var q={idx:i};
      var ix=el.querySelector('.title-index'); q.noTxt=ix?txt(ix):'';
      var tc=el.querySelector('.ti-content');
      var raw=tc?txt(tc):'';
      q.stem=raw.split(/\n\s*A\s*\n/)[0].trim();
      q.opts=Array.from(el.querySelectorAll('.choice-radio')).map(function(c,k){
        var lab=c.querySelector('.input-text')||c;
        return {l:'ABCD'[k]||'', t:txt(lab)};
      });
      var ca=el.querySelector('.correct-answer'); q.ans=ca?txt(ca):'';
      var cr=el.querySelector('.correct-rate'); q.rate=cr?txt(cr).replace(/\s+/g,'').replace('%',''):'';
      var at=el.querySelector('.answer-time'); q.secTxt=at?txt(at).replace(/\s+/g,''):'';
      var ep=el.querySelector('.error-prone'); q.miss=ep?txt(ep):'';
      q.kps=Array.from(el.querySelectorAll('.solution-keypoint-item-name')).map(txt);
      q.full=txt(el); q.ana=''; q.src='';
      el.querySelectorAll('.result-common-section').forEach(function(s){
        var head=s.querySelector('.result-common-section-head'); var h=head?txt(head):'';
        var t=txt(s);
        if(h.indexOf('解析')>=0 && !q.ana) q.ana=t.replace(h,'').replace(/题目讨论[\s\S]*$/,'').trim();
        if(h.indexOf('来源')>=0 && !q.src) q.src=t.replace(h,'').replace(/笔记[\s\S]*$/,'').trim();
      });
      nodes.push({t:'q',idx:i,q:q});
    }
  });
  return JSON.stringify(nodes);
})()
"""

def sec_of(s):
    if not s:
        return None
    v = 0
    m = re.search(r'(\d+)分', s)
    if m: v += int(m.group(1)) * 60
    m = re.search(r'(\d+)秒', s)
    if m: v += int(m.group(1))
    return v

def run(keys, out_prefix='/tmp/zlfx_'):
    for k in keys:
        u = 'https://spa.fenbi.com/ti/exam/solution/%s?routecs=syzc&examcatid=1000006' % k
        bu.navigate(u); time.sleep(2.5)
        for _ in range(16):
            bu.js('window.scrollBy(0,1500);1'); time.sleep(0.5)
        bu.js('window.scrollTo(0,0);1')
        time.sleep(1)
        raw = bu.js(JS)
        open(out_prefix + k + '.json', 'w', encoding='utf-8').write(raw)
        print(k, len(raw))

if __name__ == '__main__':
    run(sys.argv[1:])

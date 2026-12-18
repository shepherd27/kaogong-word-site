import json, sys, time, re
import aha_browser_use as bu

JS = r"""
(function(){
  function txt(e){return (e.innerText||'').replace(/\u00a0/g,' ').trim();}
  var nodes=[];
  document.querySelectorAll('app-ti').forEach(function(el,i){
    var q={idx:i};
    var ix=el.querySelector('.title-index'); q.noTxt=ix?txt(ix):'';
    var stemEl=el.querySelector('.question-choice-container app-format-html')||el.querySelector('app-format-html');
    q.stem=stemEl?txt(stemEl):'';
    q.stemImgs=stemEl?Array.from(stemEl.querySelectorAll('img')).map(function(im){return im.getAttribute('src')||'';}):[];
    q.opts=Array.from(el.querySelectorAll('.choice-radio')).map(function(c,k){
      var lab=c.querySelector('.input-text')||c;
      var fmt=c.querySelector('app-format-html');
      return {l:'ABCD'[k]||'', t:txt(lab), imgs:fmt?Array.from(fmt.querySelectorAll('img')).map(function(im){return im.getAttribute('src')||'';}):[]};
    });
    var ca=el.querySelector('.correct-answer'); q.ans=ca?txt(ca):'';
    var cr=el.querySelector('.correct-rate'); q.rate=cr?txt(cr).replace(/\s+/g,'').replace('%',''):'';
    var at=el.querySelector('.answer-time'); q.secTxt=at?txt(at).replace(/\s+/g,''):'';
    q.kps=Array.from(el.querySelectorAll('.solution-keypoint-item-name')).map(txt);
    q.ana=''; q.src='';
    el.querySelectorAll('.result-common-section').forEach(function(s){
      var head=s.querySelector('.result-common-section-head'); var h=head?txt(head):'';
      var t=txt(s);
      if(h.indexOf('解析')>=0 && !q.ana) q.ana=t.replace(h,'').replace(/题目讨论[\s\S]*$/,'').trim();
      if(h.indexOf('来源')>=0 && !q.src) q.src=t.replace(h,'').replace(/笔记[\s\S]*$/,'').trim();
    });
    nodes.push(q);
  });
  return JSON.stringify(nodes);
})()
"""

def run(keys, out_prefix='/tmp/pd_'):
    for k in keys:
        u='https://spa.fenbi.com/ti/exam/solution/%s?routecs=syzc&examcatid=1000006' % k
        bu.navigate(u); time.sleep(2.5)
        for _ in range(18):
            bu.js('window.scrollBy(0,1400);1'); time.sleep(0.5)
        time.sleep(1)
        raw=bu.js(JS)
        open(out_prefix+k+'.json','w',encoding='utf-8').write(raw)
        print(k, len(raw))

if __name__=='__main__':
    run(sys.argv[1:])

/* srs.js — 错题卡间隔复习（1/3/7/15/30 天），localStorage 存储，多页共用 */
(function(){
  var KEY='weeku.srs.v1';
  var STEPS=[1,3,7,15,30];
  function pad(n){return ('0'+n).slice(-2);}
  function T(d){d=d||new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
  function addDays(ymd,n){
    var a=ymd.split('-'), d=new Date(+a[0],+a[1]-1,+a[2]);
    d.setDate(d.getDate()+n); return T(d);
  }
  function diffDays(ymd){
    var a=ymd.split('-'), t=new Date(), s=new Date(+a[0],+a[1]-1,+a[2]);
    return Math.round((s-t)/86400000);
  }
  function load(){
    try{var v=JSON.parse(localStorage.getItem(KEY));return (v&&v.ids)?v:{v:1,ids:{}};}catch(e){return {v:1,ids:{}};}
  }
  function save(s){try{localStorage.setItem(KEY,JSON.stringify(s));}catch(e){}}

  function get(id){return load().ids[id]||null;}
  function state(id){
    var r=get(id);
    if(!r) return 'new';
    if(r.step>=5) return 'ok';
    return (r.due && r.due<=T())?'due':'learn';
  }
  function rank(st){return {'due':3,'new':2,'learn':1,'ok':0}[st]||0;}
  function worst(ids){
    var w='ok', st;
    (ids||[]).forEach(function(id){
      st=state(id); if(rank(st)>rank(w)) w=st;
    });
    return w;
  }
  function label(idOrState){
    var st = idOrState.split && idOrState.indexOf('-')>0 ? state(idOrState) : idOrState;
    if(st==='new') return '新卡';
    if(st==='due') return '今日到期';
    if(st==='ok') return '已掌握';
    var r=get(idOrState);
    return r&&r.due ? ('再练 '+Math.max(1,diffDays(r.due))+' 天') : '待复习';
  }
  function labelIds(ids){
    var st=worst(ids);
    if(st==='new') return '新卡';
    if(st==='due') return '今日到期';
    if(st==='ok') return '已掌握';
    var min=null;
    (ids||[]).forEach(function(id){
      var r=get(id);
      if(r&&r.due){var d=Math.max(1,diffDays(r.due)); if(min===null||d<min) min=d;}
    });
    return min!==null?('再练 '+min+' 天'):'待复习';
  }
  function mark(id,ok){
    var s=load(), r=s.ids[id]||{step:0,ok:0,bad:0,last:'',due:''};
    if(ok){r.ok++;r.step=Math.min(r.step+1,5);}else{r.bad++;r.step=0;}
    r.last=T();
    r.due = r.step>=5 ? '' : addDays(r.last, STEPS[Math.max(0,r.step-1)]||1);
    s.ids[id]=r; save(s);
    return state(id);
  }
  function markMany(ids,ok){var st='ok';(ids||[]).forEach(function(id){st=mark(id,ok);});return st;}
  function pending(ids){
    var n=0;(ids||[]).forEach(function(id){var st=state(id); if(st==='due'||st==='new') n++;});
    return n;
  }
  function summary(ids){
    var o={new:0,due:0,learn:0,ok:0,total:0};
    (ids||[]).forEach(function(id){o[state(id)]++;o.total++;});
    return o;
  }
  function dueIds(ids){return (ids||[]).filter(function(id){return state(id)==='due';});}

  window.SRS={T:T,addDays:addDays,get:get,state:state,worst:worst,label:label,labelIds:labelIds,mark:mark,markMany:markMany,
    pending:pending,summary:summary,dueIds:dueIds,STEPS:STEPS,KEY:KEY};
})();

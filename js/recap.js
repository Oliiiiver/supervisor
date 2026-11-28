window.Recap = (() => {
  const eve = "2026-11-28";
  const day = 86400000;
  const label = { ...Object.fromEntries(Exams.MODULES.map(m => [m.key, m.label])), tutui: "图形推理" };
  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const pct = (n, d) => (100 * n / d).toFixed(1) + "%";
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const short = date => date.slice(5).replace("-", ".");
  const order = (a, b) => a.date.localeCompare(b.date) || a.id - b.id;
  function group(rows, key) {
    const result = new Map();
    for (const r of rows) {
      if (!result.has(r[key])) result.set(r[key], []);
      result.get(r[key]).push(r);
    }
    return result;
  }
  function cleared(tasks) {
    const hers = tasks.filter(t => t.owner === "her" && t.date === eve);
    return hers.length > 0 && hers.every(t => t.done);
  }

  function chronicle({dates, drills, exams, hers, attempts}) {
    const highlights=[];
    for(const {date,wrong} of attempts){
      if(wrong<34)highlights.push({date,text:"模考正确率达到目标！"});
    }
    const marks = [];
    function firstRates(source, name, rows) {
      const mark = {source, name};
      for (const row of rows) {
        if (row.rate >= 90 && !mark.ninety) mark.ninety = row.date;
        if (row.rate === 100 && !mark.perfect) mark.perfect = row.date;
      }
      if (mark.ninety) marks.push(mark);
    }
    const modules = group(drills, "module");
    for (const [key, rows] of modules) {
      firstRates("专项", label[key] || key, rows.map(r=>({date:r.date, rate:100*r.correct/r.total})));
    }
    for (const [mode, source] of [["timed","限时模考"],["overtime","超时补做"]]) {
      const papers=exams.filter(e=>Exams.inMode(e,mode));
      for (const m of Exams.MODULES) {
        firstRates(source,m.label,papers.map(e=>({date:e.date, rate:Exams.accuracy(e,m.key)})));
        if(mode!=="timed")continue;
        let run=0;
        for(const [i,paper] of papers.entries()){
          const result=Exams.result(paper,m.key);
          run=result && result.total>=10 && 100*result.correct>=85*result.total ? run+1 : 0;
          if(run===3){
            const sameScore=papers.slice(i-2,i).every(e=>{
              const prior=Exams.result(e,m.key);
              return prior.correct===result.correct && prior.total===result.total;
            });
            const score=sameScore ? "各对"+result.correct+"/"+result.total+"题" : "正确率均≥85%";
            highlights.push({date:paper.date,text:m.label+"限时连续3次"+score});
            break;
          }
        }
      }
    }
    let volume=0, nextMark=2500;
    const volumes=[];
    const daily=group(drills,"date");
    for (const [date,rows] of daily) {
      volume+=sum(rows,"total");
      while (volume>=nextMark) {
        volumes.push({date,total:nextMark});
        nextMark+=2500;
      }
    }

    let smallTotal=0;
    const pairedMonths=new Map();
    let run=0, previousDate, longest=0, longestEnd;
    let peakWeek=0, peakEnd, widest=0, widestDate;
    const week=[];
    for(const [date,sets] of daily){
      const total=sum(sets,"total"), stamp=Date.parse(date);
      const breadth=new Set(sets.map(r=>r.module)).size;
      if(breadth>widest){widest=breadth;widestDate=date;}
      run=stamp-previousDate===day ? run+1 : 1;
      if(run>longest){longest=run;longestEnd=date;}
      previousDate=stamp;
      week.push({stamp,total});
      while(stamp-week[0].stamp>=7*day)week.shift();
      const volumeThisWeek=sum(week,"total");
      if(week.length>=4 && volumeThisWeek>peakWeek){peakWeek=volumeThisWeek;peakEnd=date;}
      const previous=smallTotal;
      const small=sets.filter(r=>r.total<=10);
      smallTotal+=sum(small,"total");
      if(previous<1000 && smallTotal>=1000)highlights.push({date,text:"十题以内的小练习攒了"+fmt(smallTotal)+"题"});
      if(["zhengzhi","changshi"].every(key=>small.some(r=>r.module===key))){
        const month=date.slice(0,7);
        pairedMonths.set(month,(pairedMonths.get(month)||0)+1);
      }
    }
    if(widest>=4)highlights.push({date:widestDate,text:"一天练遍"+widest+"个板块"});
    if(peakEnd)highlights.push({date:peakEnd,text:"七天刷完"+fmt(peakWeek)+"题"});
    if(longest>=7)highlights.push({date:longestEnd,text:"连续刷题"+longest+"天"});
    for(const [month,count] of pairedMonths){
      if(count<20)continue;
      const date=dates.filter(d=>d.startsWith(month)).at(-1);
      highlights.push({date,text:"政治、常识同练"+count+"天"});
    }
    for(const [key,rows] of modules){
      const days=Array.from(group(rows,"date"),([date,sets])=>({date,total:sum(sets,"total"),correct:sum(sets,"correct")}));
      for(let i=4;i<days.length;i++){
        const five=days.slice(i-4,i+1), total=sum(five,"total"), correct=sum(five,"correct");
        if(total>=50 && correct*10>=total*9){
          highlights.push({date:days[i].date,text:(label[key]||key)+"练了5天，"+total+"题对了"+correct+"题"});
          break;
        }
      }
    }
    if(!highlights.length && !marks.length && !volumes.length){
      const last=dates.at(-1);
      if(drills.length)highlights.push({date:last,text:"专项累计"+fmt(volume)+"题"});
      else if(hers.length)highlights.push({date:last,text:"完成备考任务"+hers.length+"项"});
      else highlights.push({date:last,text:"记下模考"+exams.length+"次"});
    }
    return {id:"chronicle",title:"大事日表",highlights,marks,volumes};
  }

  function stories(data, through = eve) {
    const end = through < eve ? through : eve;
    const before = r => r.date && r.date <= end;
    const tasks = data.tasks.filter(t => before(t) && t.done);
    const hers = tasks.filter(t => t.owner === "her");
    const drills = data.drills.filter(d => before(d) && d.total > 0 && d.correct >= 0 && d.correct <= d.total).sort(order);
    const exams = data.exams.filter(before).sort(order);
    const dates = [...new Set([...hers, ...drills, ...exams].map(r => r.date))].sort();
    const pages = [];
    const range = dates.length ? dates[0].replaceAll("-", ".") + " — " + end.replaceAll("-", ".") : end;
    function add(id, title, value, unit, chart, stats, fact) {
      pages.push({ id, title, value, unit, chart, stats, fact, range });
    }
    function bars(id, title, value, unit, rows, caption, stats, fact, max) {
      add(id, title, value, unit, {kind:"bars", rows, title:caption, max}, stats, fact);
    }
    const taskDays = group(hers, "date");
    const plans = group(data.tasks.filter(t => before(t) && t.owner === "her"), "date");
    if (dates.length) {
      const days = [];
      const active = new Set(dates);
      for (let ms = Date.parse(dates[0]); ms <= Date.parse(end); ms += day) {
        const date = iso(ms);
        days.push([date, taskDays.get(date)?.length || 0]);
      }
      let run = 0, longest = 0, runStart, streakStart, streakEnd;
      for (const [date] of days) {
        if (!active.has(date)) { run = 0; continue; }
        if (!run) runStart = date;
        run++;
        if (run > longest) {
          longest = run;
          streakStart = runStart;
          streakEnd = date;
        }
      }
      const full = [...plans.values()].filter(items => items.every(t => t.done)).length;
      const peak = Math.max(0, ...days.map(([,count]) => count));
      const first = new Date(dates[0]), last = new Date(end);
      let months = 12 * (last.getUTCFullYear() - first.getUTCFullYear()) + last.getUTCMonth() - first.getUTCMonth();
      const monthEnd = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth()+1, 0)).getUTCDate();
      if (last.getUTCDate() < Math.min(first.getUTCDate(), monthEnd)) months--;
      const duration = months > 0 ? (months < 10 ? "零一二三四五六七八九"[months] : months) + "个月" : days.length + "天";
      add("activity", "备考活动分布", hers.length, "项已完成任务",
        {kind:"calendar", rows:days, title:"每日完成任务数", streak:[streakStart,streakEnd]},
        [["活动日", dates.length + " 天"], ["最长连续活动", longest + " 天"],
         ["任务全清天数", full + " 天"], ["单日最多任务数", peak + " 项"]],
        "活动日合并备考任务、专项练习和模考记录。全清日只计当天有备考任务且全部完成的日期。");
      pages.at(-1).tokens = {时长:duration, 任务数:hers.length, 连续天数:longest};
    }
    const total = sum(drills, "total");
    const correct = sum(drills, "correct");
    const modules = group(drills, "module");
    const daily = [...group(drills, "date")].map(([date, rows]) => [date, sum(rows, "total")]);
    if (total) {
      let cumulative = 0;
      const curve = daily.map(([date, n]) => [date, cumulative += n]);
      const peak = Math.max(...daily.map(r => r[1]));
      const milestone = [10000,5000,3000,2000,1000,500,100].find(n => n <= total);
      add("volume", "专项练习累计题量", total, "题", {kind:"line",rows:curve,title:"累计题数",max:total},
        [["练习日",daily.length + " 天"],["单日最高",peak + " 题"],["其余日期占比",pct(total-peak,total)]],
        (milestone ? short(curve.find(r => r[1] >= milestone)[0]) + " 累计达到 " + milestone + " 题。" : "") +
        "其余日期占比 =（总题量 − 单日最高题量）÷ 总题量。");
      const byModule = [...modules].map(([key, rows]) => [label[key] || key, sum(rows,"total"),sum(rows,"correct")]).sort((a,b)=>b[1]-a[1]);
      const pocket = sum(drills.filter(d => d.total <= 10), "total");
      add("composition","各板块练习量",pct(correct,total),"综合正确率",{kind:"bars",rows:byModule.map(([k,n,c])=>[k,n,c + "/" + n]),title:"题量分布 · 标注为正确数 / 题数"},
        [["练习组数",drills.length + " 组"],["覆盖板块",modules.size + " 个"],["小组练习合计",pocket + " 题"]],
        "条长表示总题数。综合正确率 = 各板块正确数之和 ÷ 总题数。小组练习指单组不超过 10 题。");
      const practiceDays = group(drills,"date");
      const calendarMonths = new Map();
      for (let ms=Date.parse(dates[0]); ms<=Date.parse(end); ms+=day) {
        const date=iso(ms), month=date.slice(0,7);
        const counts=calendarMonths.get(month) || {active:0, days:0};
        counts.days++;
        if (practiceDays.has(date)) counts.active++;
        calendarMonths.set(month,counts);
      }
      const freq=[...calendarMonths].map(([m,c])=>[m,100*c.active/c.days,c.active+"/"+c.days]);
      const covered=(Date.parse(end)-Date.parse(dates[0]))/day+1;
      bars("frequency","专项练习频率",pct(daily.length,covered),"日期覆盖率",freq,"每月练习日 / 区间日历天数",
        [["练习日",daily.length+" 天"],["区间日历天数",covered+" 天"],["每周折合",(7*daily.length/covered).toFixed(1)+" 天"]],
        "同日多组只算一天。首月从第一条备考活动起算，末月截至报告日期。", 100);
      const sizes=[[1,10],[11,20],[21,40],[41,Infinity]];
      const sizeRows=sizes.map(([lo,hi],i)=>{
        const sets=drills.filter(d=>d.total>=lo && d.total<=hi);
        const n=sum(sets,"total");
        return [["1–10 题","11–20 题","21–40 题","41 题以上"][i],n,sets.length+" 组 · "+n+" 题"];
      });
      bars("sessionSize","练习组规模",pct(pocket,total),"小组题量占比",sizeRows,"按单组规模分档 · 累计题量",
        [["小组题量",pocket+" 题"],["总练习量",total+" 题"],["平均每组",(total/drills.length).toFixed(1)+" 题"]],
        "以一次专项录入为一组。每组不超过 10 题计入小组，条长表示该档所有题量之和。");
      const breadth=[...practiceDays].map(([date,rows])=>({date, n:new Set(rows.map(r=>r.module)).size}));
      const widest=Math.max(...breadth.map(r=>r.n));
      const breadthRows=Array.from({length:widest},(_,i)=>[(i+1)+" 个板块",breadth.filter(r=>r.n===i+1).length]);
      bars("breadth","单日练习覆盖面",widest,"个板块 / 单日最高",breadthRows,"按当日不同板块数统计 · 天",
        [["跨板块练习",breadth.filter(r=>r.n>=2).length+" 天"],["最高覆盖天数",breadthRows.at(-1)[1]+" 天"],["首次达到",short(breadth.find(r=>r.n===widest).date)]],
        "同一天同一板块练习多组只计一个板块。只统计专项练习。");
      if (daily.length >= 2) {
        const gaps=daily.slice(1).map(([date],i)=>(Date.parse(date)-Date.parse(daily[i][0]))/day);
        const rows=[["次日",1,1],["隔 2–3 天",2,3],["隔 4–7 天",4,7],["超过一周",8,Infinity]]
          .map(([name,lo,hi])=>[name,gaps.filter(g=>g>=lo && g<=hi).length]);
        bars("returnGap","相邻练习日间隔",pct(rows[0][1],gaps.length),"次日再练占比",rows,"两次相邻练习日的日期差 · 次",
          [["相邻日期对",gaps.length+" 对"],["次日再练",rows[0][1]+" 次"],["平均间隔",(gaps.reduce((a,b)=>a+b,0)/gaps.length).toFixed(1)+" 天"]],
          "把有专项练习的日期去重并排序，再计算相邻日期差。相隔一个日历日计为次日再练。");
      }
      const stability=[];
      for(const [key,rows] of modules){
        const eligible=[...group(rows,"date").values()].filter(r=>sum(r,"total")>=10).slice(-5);
        if(eligible.length<5) continue;
        const rates=eligible.map(r=>100*sum(r,"correct")/sum(r,"total"));
        const mean=rates.reduce((a,b)=>a+b,0)/5;
        const sd=Math.sqrt(rates.reduce((a,b)=>a+(b-mean)**2,0)/5);
        stability.push([label[key]||key,sd,mean]);
      }
      stability.sort((a,b)=>a[1]-b[1]);
      if(stability.length){
        const [name,sd,mean]=stability[0];
        bars("stability","近期正确率波动",sd.toFixed(1),"个百分点 · 最低标准差",
          stability.map(([l,v])=>[l,v,v.toFixed(1)]),"各板块日正确率标准差 · 百分点",
          [["波动最小板块",name],["该板块日均正确率",mean.toFixed(1)+"%"],["纳入板块",stability.length+" 个"]],
          "每个板块取最近五个题量至少 10 的练习日。各日等权，标准差按五天总体计算；条越短表示波动越小。");
      }
      const compare = [];
      for (const [key, rows] of modules) {
        const days = [...group(rows, "date").values()];
        if (days.length < 6) continue;
        const first = days.slice(0,3).flat(), last = days.slice(-3).flat();
        const a = sum(first,"total"), b = sum(last,"total");
        if (Math.min(a,b) < 30) continue;
        compare.push([label[key],sum(first,"correct"),a,sum(last,"correct"),b]);
      }
      if (compare.length) {
        const delta = r => 100 * (r[3]/r[4]-r[1]/r[2]);
        compare.sort((a,b)=>delta(b)-delta(a));
        const top = compare[0];
        add("change","专项正确率变化",(delta(top)>0?"+":"")+delta(top).toFixed(1),"个百分点",
          {kind:"compare",rows:compare,title:"最早三天 / 最近三天 · 正确率"},
          [["变化值最高",top[0]],["前期答对",top[1]+"/"+top[2]],["近期答对",top[3]+"/"+top[4]]],
          "每个板块分别取最早和最近三个练习日，两组各至少 30 题。变化值 = 近期正确率 − 前期正确率。");
      }
    }
    const timed = exams.filter(e => Exams.inMode(e,"timed"));
    const changes = Exams.MODULES.map(m => {
      const hist = timed.filter(e => Exams.result(e,m.key));
      if (hist.length<2 || hist[0].date === hist.at(-1).date) return null;
      return {m,hist,delta:Exams.accuracy(hist.at(-1),m.key)-Exams.accuracy(hist[0],m.key)};
    }).filter(Boolean).sort((a,b)=>b.delta-a.delta);
    if (changes.length) {
      const {m,hist,delta} = changes[0];
      const first = hist[0], last = hist.at(-1);
      const between = drills.filter(d=>d.module===m.key && d.date>first.date && d.date<last.date);
      const count = e => { const v=Exams.result(e,m.key); return v.correct+"/"+v.total; };
      add("exam","限时模考 · "+m.label,(delta>0?"+":"")+delta.toFixed(1),"个百分点",
        {kind:"line",rows:hist.map(e=>[e.date,Exams.accuracy(e,m.key)]),title:"历次限时正确率（%）",max:100},
        [["首次答对",count(first)],["最近答对",count(last)],["期间专项练习",sum(between,"total")+" 题"]],
        "选取首次至最近一次正确率变化值最高的板块。仅使用有题数的限时记录，专项题量取两次模考之间的日期。");
    }
    const extra = exams.filter(e=>Exams.inMode(e,"overtime")).map(Exams.counts).filter(r=>r.total);
    const attempts=timed.map(e=>({date:e.date,...Exams.counts(e)})).filter(r=>r.total>0);
    if(attempts.length){
      const n=sum(attempts,"total"), wrong=sum(attempts,"wrong");
      const last=attempts.at(-1);
      add("timedErrors","限时总错题走势",last.wrong,"题 · 最近一次",
        {kind:"line",rows:attempts.map(r=>[r.date,r.wrong]),max:Math.max(2,...attempts.map(r=>r.wrong)),title:"每次限时记录的客观题错题数"},
        [["最近作答",last.total+" 题"],["累计作答",n+" 题"],["统计记录",attempts.length+" 次"]],
        "每点对应一条有题数的限时记录。各次作答题量可能不同，错题数是绝对数量。");
      const mistakes=Exams.MODULES.map(m=>{
        const parts=timed.map(e=>Exams.result(e,m.key)).filter(Boolean);
        const n=sum(parts,"total");
        return [m.label,n-sum(parts,"correct"),n];
      }).filter(r=>r[2]>0).sort((a,b)=>b[1]-a[1]);
      bars("errorMix","限时错题来源",wrong,"道客观错题",mistakes.map(([l,w,n])=>[l,w,w+"/"+n]),
        "累计错题量 · 错误数 / 作答数",
        [["错题最多板块",wrong?mistakes[0][0]:"—"],["该板块错题占比",wrong?pct(mistakes[0][1],wrong):"—"],["综合正确率",pct(n-wrong,n)]],
        "分板块累计限时错题。占比的分母是全部限时错题数；仅有百分比的旧记录不参与。");
    }
    if (extra.length) {
      const n=sum(extra,"total"), c=sum(extra,"correct");
      add("overtime","超时补做结果",pct(c,n),"补做正确率",{kind:"split",rows:[["正确",c],["错误",n-c]],title:"补做结果构成"},
        [["补做题量",n+" 题"],["答对",c+" 题"],["答错",n-c+" 题"]],"只计限时结束后补做的客观题。正确率按题数加权。");
    }
    if(extra.length) {
      const rows=Exams.MODULES.map(m=>{
        const parts=exams.filter(e=>Exams.inMode(e,"overtime")).map(e=>Exams.result(e,m.key)).filter(Boolean);
        return [m.label,sum(parts,"total"),sum(parts,"correct")];
      }).filter(r=>r[1]).sort((a,b)=>b[1]-a[1]);
      bars("recovery","补做题量分布",rows[0][1],"题 · 最大补做板块",rows.map(([l,n,c])=>[l,n,c+"/"+n]),
        "补做题量 · 答对数 / 补做数",
        [["题量最多",rows[0][0]],["该板块答对",rows[0][2]+" 题"],["该板块正确率",pct(rows[0][2],rows[0][1])]],
        "仅汇总超时补做记录。单次限时作答与后续补做分开统计。");
    }
    const notes=exams.filter(e=>e.shenlun_reflection?.trim());
    if(notes.length) add("reflection","申论复盘频次",notes.length,"则感悟",
      {kind:"bars",rows:[...group(notes.map(e=>({month:e.date.slice(0,7)})),"month")].map(([m,r])=>[m,r.length]),title:"各月感悟记录数"},
      [["记录日期",new Set(notes.map(e=>e.date)).size+" 天"],["首次记录",short(notes[0].date)],["最近记录",short(notes.at(-1).date)]],"仅统计填写了申论感悟的记录。");
    if (!pages.length) add("activity","备考活动分布",0,"条记录",null,[],"统计区间内暂无记录。");
    if(dates.length)pages.push(chronicle({dates,drills,exams,hers,attempts}));
    return pages;
  }

  const esc = value => String(value).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = n => typeof n === "number" ? n.toLocaleString("zh-CN") : n;
  function graphic(chart) {
    if (!chart) return "";
    const {rows,kind} = chart;
    if (kind === "bars" || kind === "compare") {
      const max = chart.max || Math.max(1,...rows.map(r=>r[1]));
      return '<div class="ev-bars">'+rows.map(([name,n,t,c,d])=>{
        if(kind==="compare") return '<div class="ev-pair"><b>'+esc(name)+'</b><span>'+pct(n,t)+' → '+pct(c,d)+'</span><div><i style="width:'+100*n/t+'%"></i><i style="width:'+100*c/d+'%"></i></div></div>';
        return '<div class="ev-bar"><b>'+esc(name)+'</b><div><i style="width:'+100*n/max+'%"></i></div><span>'+esc(t??fmt(n))+'</span></div>';
      }).join("")+'</div>';
    }
    if(kind==="split") {
      const ratio=rows[0][1]/(rows[0][1]+rows[1][1]);
      return '<div class="ev-share"><div style="--share:'+100*ratio+'%"></div><span>正确 '+pct(rows[0][1],rows[0][1]+rows[1][1])+'</span><span>错误 '+pct(rows[1][1],rows[0][1]+rows[1][1])+'</span></div>';
    }
    const colors=["#e9e5da","#ced0bd","#a4ac92","#778671","#4b6254","#273f35"];
    let marks="", captions="";
    const svg=(w,h)=>'<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(chart.title)+'">'+marks+captions+'</svg>';
    if(kind==="calendar"){
      const offset=(new Date(rows[0][0]).getUTCDay()+6)%7;
      const cols=Math.ceil((rows.length+offset)/7);
      let lastMonth="";
      rows.forEach(([date,n],i)=>{
        const col=Math.floor((i+offset)/7), row=(i+offset)%7;
        const x=21+col*13, y=18+row*13;
        if(lastMonth!==date.slice(0,7)){
          if(col<cols-1 && (i===0 || col>1)) captions+='<text x="'+x+'" y="9">'+Number(date.slice(5,7))+'月</text>';
          lastMonth=date.slice(0,7);
        }
        const inStreak = chart.streak && date >= chart.streak[0] && date <= chart.streak[1];
        marks+='<rect '+(inStreak ? 'stroke="#a92f23" stroke-width="1.5" ' : '')+'x="'+x+'" y="'+y+'" width="10.5" height="10.5" rx=".6" fill="'+colors[Math.min(5,n)]+'"><title>'+date+' · '+n+' 项</title></rect>';
      });
      for(const [row,name] of [[0,"一"],[3,"四"],[6,"日"]]) captions+='<text x="0" y="'+(26+row*13)+'">'+name+'</text>';
      return svg(Math.max(120,21+cols*13),112)+'<div class="ev-key"><span class="ev-streak-key">最长连续活动</span>任务数 '+colors.map((c,i)=>'<span><i style="background:'+c+'"></i>'+(i===5?"5+":i)+'</span>').join("")+'</div>';
    }
    const first=Date.parse(rows[0][0]), duration=Date.parse(rows.at(-1)[0])-first;
    const coords=rows.map(([date,v])=>[44+338*(Date.parse(date)-first)/(duration||1),117-99*v/chart.max]);
    for(const ratio of [0,.5,1]){
      const y=117-99*ratio;
      marks+='<path d="M44 '+y+'H382" stroke="#bab5a6" stroke-dasharray="2 4"/><text x="36" text-anchor="end" y="'+(y+3)+'">'+fmt(Math.round(chart.max*ratio))+'</text>';
    }
    const points=coords.map(p=>p.join(",")).join(" ");
    marks+='<polygon points="44,117 '+points+' '+coords.at(-1)[0]+',117" fill="#798d7c" opacity=".17"/><polyline points="'+points+'" fill="none" stroke="#304b3d" stroke-width="2.4" stroke-linejoin="round"/>';
    coords.forEach(([x,y],i)=>{marks+='<circle cx="'+x+'" cy="'+y+'" r="'+(rows.length>40?1.2:3)+'" fill="#304b3d"><title>'+rows[i][0]+' · '+Number(rows[i][1].toFixed(1))+'</title></circle>'});
    captions='<text x="44" y="138">'+short(rows[0][0])+'</text><text x="382" y="138" text-anchor="end">'+short(rows.at(-1)[0])+'</text>';
    return svg(395,145);
  }
  let dialog, pages, copy;
  let stubDetached = false;
  let refreshAfterPull = false;
  const fortuneFields = [
    ["fortuneGood","宜"], ["fortuneAvoid","忌"],
    ["fortuneHexagram","卦象"], ["fortuneAsterism","星象"]
  ];
  // 旧版预览把默认文案也存进了草稿，只迁移当时未被改写的句子。
  const previousFortune = {
    fortuneGood: "金榜题名 · 落笔有神",
    fortuneAvoid: "优柔寡断 · 一题久缠"
  };
  function fortuneColumn() {
    const almanac = fortuneFields.slice(0,2).map(([key,label]) =>
      '<div class="np-day-rule"><b>'+label+'</b><div>'+(copy[key] || "").split(/\s*·\s*|\n/).filter(Boolean)
        .map(phrase=>'<span>'+esc(phrase)+'</span>').join(" ")+'</div></div>');
    const oracles = fortuneFields.slice(2).map(([key,label]) =>
      '<div><dt>'+label+'</dt><dd>'+esc(copy[key] || "")+'</dd></div>').join("");
    return '<aside class="np-fortune" aria-labelledby="fortune-title"><div class="np-calendar"><div class="np-calendar-body">'+
      '<div class="np-calendar-cap"><h3 id="fortune-title">明日运势</h3><time datetime="2026-11-29">公历 11月29日　星期日</time></div>'+
      '<div class="np-calendar-meta"><span>本命星座　射手座</span><span>幸运生肖　马</span></div>'+
      '<div class="np-day-face">'+almanac[0]+'<div class="np-day-seal"><small>第三十签</small><strong>大吉</strong>'+
      '<img class="np-osmanthus" src="css/fortune-osmanthus.jpg" alt="一枝桂花" width="480" height="240"></div>'+almanac[1]+'</div>'+
      '<dl class="np-oracles">'+oracles+'</dl></div>'+
      '<div class="np-ticket-stub" data-detached="'+stubDetached+'"><span class="np-paper-fixed" aria-hidden="true"></span><span class="np-paper-loose" aria-hidden="true"></span>'+
      '<button type="button" class="np-paper-grip" aria-label="'+(stubDetached?'放回签根':'撕下签根')+'" title="'+(stubDetached?'放回签根':'捏住右角向下拉')+'"></button></div></div></aside>';
  }
  function bindPaperGrip() {
    const stub=dialog.querySelector(".np-ticket-stub"), grip=dialog.querySelector(".np-paper-grip");
    let pull;
    function updatePull(y) {
      const distance=Math.max(0,y-pull.y);
      const span=Math.min(distance / .36,pull.grabX);
      const front=pull.grabX-span;
      // Pin the unbroken paper at the tear front and keep the grabbed point at the pointer.
      stub.style.setProperty("--front",front+"px");
      stub.style.setProperty("--slope",Math.atan2(Math.min(distance,span*.36),Math.max(span,.01))+"rad");
      stub.style.setProperty("--drop",Math.max(0,distance-span*.36)+"px");
      stub.style.setProperty("--grip-y",distance+"px");
      return front<=0;
    }
    function settle(detached) {
      stubDetached=detached;
      stub.dataset.detached=String(detached);
      stub.classList.remove("is-pulling");
      stub.removeAttribute("style");
      grip.setAttribute("aria-label",detached?"放回签根":"撕下签根");
      grip.title=detached?"放回签根":"捏住右角向下拉";
    }
    grip.onpointerdown=e=>{
      if(pull || !e.isPrimary || e.button!==0)return;
      const rect=stub.getBoundingClientRect();
      pull={id:e.pointerId,y:e.clientY,grabX:Math.max(1,Math.min(rect.width,e.clientX-rect.left)),detached:stubDetached};
      grip.setPointerCapture(e.pointerId);
      stub.dataset.held="true";
    };
    grip.onpointermove=e=>{
      if(!pull || e.pointerId!==pull.id || pull.detached)return;
      if(e.clientY<=pull.y && !stub.classList.contains("is-pulling"))return;
      stub.classList.add("is-pulling");
      updatePull(e.clientY);
    };
    function finish(e) {
      if(!pull || e.pointerId!==pull.id)return;
      let detached=pull.detached;
      if(e.type==="pointerup"){
        detached=pull.detached ? Math.abs(e.clientY-pull.y)>8 : updatePull(e.clientY);
      }
      pull=null;
      delete stub.dataset.held;
      settle(detached);
      if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);
      if(refreshAfterPull)render();
    }
    grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish;
    grip.onclick=e=>{if(e.detail===0 && !pull)settle(!stubDetached);};
  }
  function reportText(story) {
    return (copy[story.id] || "").replace(/\{(时长|任务数|连续天数)\}/g,(token,key)=>story.tokens?.[key] ?? token);
  }
  function article(s) {
    const lead=s.id==="activity", prose=reportText(s);
    const heading=lead && prose ? prose : s.title;
    const selected = {change:[0,1,2],stability:[0,1],exam:[0,1,2],volume:[0,1],frequency:[0,1],sessionSize:[0],recovery:[0],timedErrors:[0],breadth:[2]};
    const details=lead?s.stats:(selected[s.id]||[]).map(i=>s.stats[i]).filter(Boolean);
    const stats=details.map(([k,v,note])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>'+(!lead && note?'<small>'+esc(note)+'</small>':'')+'</div>').join("");
    const captions={volume:"累计题数",composition:"答对 / 作答",change:"最早三日 → 最近三日",frequency:"练习日 / 日历天数",sessionSize:"单组题量",breadth:"板块数 / 天数",returnGap:"间隔 / 次数",stability:"日正确率标准差（百分点）",exam:"限时正确率（%）",timedErrors:"错题数",errorMix:"错题 / 作答",overtime:"",recovery:"答对 / 补做",reflection:"每月感悟数"};
    const caption=captions[s.id];
    const figure=s.chart?'<figure>'+(caption?'<figcaption>'+esc(caption)+'</figcaption>':'')+graphic(s.chart)+'</figure>':'';
    const headline=lead?heading.split("\n").map((line,i)=>'<span class="np-line-'+i+'">'+esc(line)+'</span>').join(""):esc(heading);
    return '<article class="'+(lead?"np-lead":"np-story")+'" data-story="'+esc(s.id)+'">'+
      '<h3>'+headline+'</h3><div class="np-body">'+(lead && prose?'':'<div class="np-metric"><strong>'+esc(fmt(s.value))+'</strong> '+esc(s.unit)+'</div>')+figure+
      (stats?'<dl>'+stats+'</dl>':'')+'</div>'+
      (!lead && prose?'<p class="np-copy">'+esc(prose)+'</p>':'')+
      '</article>';
  }
  function supervisorLetter() {
    const text=copy.supervisorLetter || "";
    const paragraphs=text.trim().split(/(?:\r?\n)+/).filter(Boolean).map(line=>{
      const opener=line.match(/^你这个大(?:骗子|坏蛋)！/);
      return '<p>'+(opener?'<strong>'+esc(opener[0])+'</strong>'+esc(line.slice(opener[0].length)):esc(line))+'</p>';
    });
    return '<section id="np-letter"><h2>监督员来信</h2><div class="np-letter-sheet">'+paragraphs.join("")+'</div></section>';
  }
  function timelineMarkup({highlights,marks,volumes}) {
    const events=[...highlights,...volumes.map(v=>({date:v.date,text:"专项累计"+fmt(v.total)+"题"}))];
    for(const m of marks){
      const name=m.name+({"专项":"","限时模考":"限时","超时补做":"补做"}[m.source]??m.source);
      if(m.ninety!==m.perfect)events.push({date:m.ninety,text:name+"正确率首次达到90%"});
      if(m.perfect)events.push({date:m.perfect,text:name+"首次全对"});
    }
    const days=[...group(events.sort((a,b)=>a.date.localeCompare(b.date)),"date")];
    const ticks=days.map(([date,items])=>{
      const notes=items.map(({text})=>'<div class="np-axis-entry"><span>'+esc(text).replace(/[0-9][0-9,/.]*%?/g,'<b>$&</b>')+'</span></div>').join("");
      return '<li><time datetime="'+esc(date)+'">'+short(date)+'</time><div class="np-axis-notes">'+notes+'</div></li>';
    });
    return '<section id="np-chronicle"><h2>大事日表</h2><div class="np-chron-axis"><ol class="np-axis-row">'+ticks.join("")+'</ol></div></section>';
  }

  let axisObserver;
  function fitTimeline(axis){
    const ticks=Array.from(axis.querySelectorAll("li"));
    let rowCount=0;
    function arrange(){
      if(!axis.clientWidth || !ticks.length)return;
      const capacity=Math.max(1,Math.floor(axis.clientWidth/76));
      const targetRows=ticks.length>=15 ? 3 : 1;
      const count=Math.max(targetRows,Math.ceil(ticks.length/capacity));
      if(count===rowCount)return;
      rowCount=count;
      const rows=document.createDocumentFragment();
      for(let i=0;i<rowCount;i++){
        const start=Math.round(i*ticks.length/rowCount);
        const end=Math.round((i+1)*ticks.length/rowCount);
        const row=document.createElement("ol");
        row.className="np-axis-row";
        row.start=start+1;
        row.append(...ticks.slice(start,end));
        rows.append(row);
      }
      axis.replaceChildren(rows);
    }
    arrange();
    axisObserver=new ResizeObserver(arrange);
    axisObserver.observe(axis);
  }
  function render() {
    axisObserver?.disconnect();
    refreshAfterPull=false;
    const front=pages.find(p=>p.id==="activity");
    let links='<a href="#np-front">头版</a>';
    let content='<section id="np-front">'+(front?article(front):'')+fortuneColumn()+'</section>';
    const chron=pages.find(p=>p.id==="chronicle");
    if(chron){
      links+='<a href="#np-chronicle">大事日表</a>';
      content+=timelineMarkup(chron);
    }
    links+='<a href="#np-letter">监督员来信</a>';
    content+=supervisorLetter();
    dialog.querySelector(".np-nav").innerHTML=links;
    dialog.querySelector(".np-content").innerHTML=content;
    bindPaperGrip();
    if(chron && typeof ResizeObserver!=="undefined")fitTimeline(dialog.querySelector(".np-chron-axis"));
  }
  function open(book, options={}) {
    pages=book;stubDetached=false;
    copy={...window.RECAP_COPY};
    if(options.localDraft) try {
      const drafts=JSON.parse(localStorage.getItem("eve-recap-draft-v2")||"{}");
      for(const [key,original] of Object.entries(previousFortune)) {
        if(drafts[key]===original) delete drafts[key];
      }
      if(drafts.activity==="" && !drafts.activityRevision) delete drafts.activity;
      if(typeof drafts.activity==="string") drafts.activity=drafts.activity.replace(/^《([\s\S]+)》$/,"$1");
      delete drafts.supervisorLetter;
      Object.assign(copy,drafts);
    } catch {}
    if(!dialog){
      dialog=document.createElement("dialog");
      dialog.className="eve-recap";dialog.setAttribute("aria-labelledby","eve-title");
      dialog.innerHTML='<div class="np-sheet"><div class="np-mast"><h1 id="eve-title">真理报</h1><div class="np-edition">11.28特刊</div></div><div class="np-tools"><nav class="np-nav" aria-label="版面"></nav><button class="np-close" aria-label="关闭报纸">×</button></div><div class="np-content"></div></div>';
      document.body.append(dialog);
      dialog.querySelector(".np-close").onclick=()=>dialog.close();
      dialog.querySelector(".np-nav").onclick=e=>{
        const a=e.target.closest("a");if(!a)return;
        e.preventDefault();dialog.querySelector(a.hash).scrollIntoView({block:"start"});
      };
    }
    render();if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
  }
  function refreshBook(book) {
    if(!dialog?.open)return;
    pages=book;
    if(dialog.querySelector(".np-ticket-stub").dataset?.held==="true"){
      refreshAfterPull=true;
      return;
    }
    const y=dialog.scrollTop;render();dialog.scrollTop=y;
  }

  let delivery, stopWaiting;
  function receive(read) {
    if(delivery?.open || dialog?.open)return;
    if(!delivery){
      delivery=document.createElement("dialog");
      delivery.className="np-delivery";
      delivery.setAttribute("aria-labelledby","np-arrival-title");
      delivery.innerHTML='<h2 id="np-arrival-title">你收到了一份报纸</h2>'+
        '<button class="np-unfold" type="button" aria-label="展开报纸">'+
        '<span class="np-bundle" aria-hidden="true"><span class="np-cover">'+
        '<span class="np-cover-head"><b>真理报</b><small>11.28 特刊</small></span>'+
        '<span class="np-cover-columns"><i></i><img src="css/fortune-osmanthus.jpg" alt=""><i></i></span>'+
        '</span></span><span class="np-open-label">展开报纸 <span aria-hidden="true">↗</span></span></button>'+
        '<button class="np-later" type="button">稍后再读</button>';
      document.body.append(delivery);
    }
    const opener=delivery.querySelector(".np-unfold"), cover=delivery.querySelector(".np-cover");
    let opening=false, animation;
    function finish(){
      if(!delivery.open || !opening)return;
      opening=false;
      delivery.close();
      read();
    }
    opener.onclick=()=>{
      if(opening)return;
      opening=true;
      if(!cover.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches){finish();return;}
      animation=cover.animate([{transform:"perspective(700px) rotateX(0deg)"},{transform:"perspective(700px) rotateX(-78deg)"}],
        {duration:360,easing:"cubic-bezier(.4,0,.35,1)",fill:"forwards"});
      animation.finished.then(finish,()=>{});
    };
    delivery.onclose=()=>{opening=false;if(animation)animation.cancel();};
    delivery.querySelector(".np-later").onclick=()=>delivery.close();
    delivery.showModal();
  }

  const claimId="newspaper-2026-11-28";
  let claimedKey, syncedKey, savingClaim, pendingOffer=false;
  function update(data, today, supervisor, mode, options={}) {
    if(stopWaiting){stopWaiting();stopWaiting=null;}
    const replay=document.getElementById("recap-replay");
    const claim=document.getElementById("recap-claim");
    const key="supervisor-eve-recap-"+eve+"-"+mode;
    let receipt;
    try {receipt=localStorage.getItem(key);} catch {}
    if(options.claimed){claimedKey=key;syncedKey=key;}
    if(receipt==="claimed")claimedKey=key;
    const claimed=claimedKey===key;
    const reader=!supervisor && today>=eve;
    // 旧版的 "1" 只表示弹过收报窗口，不能据此认定已领取。
    const available=reader && (cleared(data.tasks) || receipt==="1" || receipt==="offered");
    replay.hidden=today<eve || !claimed;
    claim.hidden=!available || claimed;
    if(!available && replay.hidden){
      pendingOffer=false;
      if(delivery?.open)delivery.close();
      if(dialog?.open)dialog.close();
      return;
    }
    function saveClaim(){
      if(!options.saveClaim || syncedKey===key || savingClaim)return;
      savingClaim=options.saveClaim().then(()=>{syncedKey=key;}).catch(console.error)
        .finally(()=>{savingClaim=null;});
    }
    replay.onclick=()=>{if(!replay.hidden)open(stories(data,today));};
    claim.onclick=()=>{
      if(claim.hidden)return;
      open(stories(data,today));
      claimedKey=key;
      try {localStorage.setItem(key,"claimed");} catch {}
      claim.hidden=true;replay.hidden=false;
      saveClaim();
    };
    if(dialog?.open)refreshBook(stories(data,today));
    if(claimed){
      pendingOffer=false;
      if(delivery?.open)delivery.close();
      if(!supervisor)saveClaim();
      return;
    }
    pendingOffer=pendingOffer || options.offer===true;
    if(!pendingOffer || today!==eve || receipt || dialog?.open || delivery?.open)return;
    const blocker=document.querySelector("dialog[open]");
    if(blocker){
      const retry=()=>update(data,new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(new Date()),supervisor,mode,options);
      blocker.addEventListener("close",retry,{once:true});
      stopWaiting=()=>blocker.removeEventListener("close",retry);
      return;
    }
    pendingOffer=false;
    receive(()=>claim.onclick());
    try {localStorage.setItem(key,"offered");} catch {}
  }
  return {stories,cleared,open,receive,update,refreshBook,claimId};
})();

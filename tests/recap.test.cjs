const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

test("大事日表按日归并首次突破，不混计模考题量、申论和未来记录", () => {
  const recap=setup().recap;
  const drill=(date, total, correct)=>({date,module:"ziliao",total,correct});
  const drills=[drill("2026-09-02",10,10),drill("2026-09-01",2499,2249),
    drill("2026-09-02",10,9),drill("2026-09-03",2481,2300),drill("2026-09-04",2500,2500)];
  const exams=[{date:"2026-09-01",mode:"overtime",results:{ziliao:{total:10,correct:10}}},
    {date:"2026-09-03",ziliao:92},{date:"2026-09-02",shenlun_reflection:"感悟正文"}];
  const {highlights,marks,volumes}=recap.stories({drills,tasks:[],exams},"2026-09-03").at(-1);
  assert.ok(highlights.every(e=>e.date<="2026-09-03"));
  const mark=source=>marks.find(m=>m.source===source);
  assert.equal(mark("专项").ninety,"2026-09-02");
  assert.equal(mark("专项").perfect,"2026-09-02");
  assert.equal(mark("限时模考").ninety,"2026-09-03");
  assert.equal(mark("超时补做").perfect,"2026-09-01");
  assert.deepEqual(Array.from(volumes,v=>[v.date,v.total]),[["2026-09-02",2500],["2026-09-03",5000]]);
  assert.ok(!JSON.stringify(highlights).includes("感悟正文"));
});
test("十题以内的小组合并为一个节点，只计算她自己的练习和日期", () => {
  const drills=Array.from({length:100},(_,i)=>({date:i<80?"2026-08-02":"2026-09-03",module:"ziliao",total:10,correct:9}));
  drills.push({date:"2026-08-02",module:"ziliao",total:30,correct:15});
  const tasks=[{owner:"sup",done:true,date:"2026-07-01"},{owner:"sup",done:true,date:"2026-09-03"},{owner:"her",done:true,date:"2026-09-03"}];
  const pages=setup().recap.stories({drills,tasks,exams:[]});
  assert.equal(pages.some(p=>p.id==="together"),false);
  const {highlights}=pages.at(-1);
  assert.equal(highlights.length,1);
  assert.equal(highlights[0].date,"2026-09-03");
  assert.equal(highlights[0].text,"十题以内的小练习攒了1,000题");
});
test("错题少于34的限时模考逐场显示达标短句", () => {
  const date="2026-11-01";
  const paper=(mode,total,wrong)=>({date,mode,results:{ziliao:{total,correct:total-wrong}}});
  const exams=[paper("timed",100,33),paper("timed",130,34),paper("timed",130,28),
    paper("overtime",10,0),{date,ziliao:95},{date,shenlun_reflection:"复盘"}];
  const events=setup().recap.stories({drills:[],tasks:[],exams}).at(-1).highlights;
  assert.deepEqual(Array.from(events,e=>e.text),["模考正确率达到目标！","模考正确率达到目标！"]);
});
function setup(scripts=["exams","recap"]) {
  const replay = {}, claim = {}, memory = new Map(), body = { append() {} };
  let opens = 0;
  const dialogs=[];
  function makeDialog(){
    const d={parts:{},setAttribute(){},querySelector(key){return this.parts[key] ||= {setAttribute(){}};},
      showModal(){this.open=true;opens++;},close(){this.open=false;this.onclose?.();}};
    dialogs.push(d);return d;
  }
  const ctx = { document: { body, getElementById: id => id === "recap-replay" ? replay : claim, querySelector: () => null,
    createElement: makeDialog }, localStorage: { getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v) } };
  ctx.window = ctx;
  for (const name of scripts) vm.runInNewContext(fs.readFileSync(require.resolve("../js/" + name + ".js"), "utf8"), ctx);
  return { recap: ctx.Recap, store: ctx.Store, replay, claim, dialogs, memory, opens: () => opens };
}
test("三段定稿在旧预览中也优先显示，且没有编辑入口", () => {
  const {recap,dialogs,memory}=setup(["exams","recap-copy","recap"]);
  const book=recap.stories({tasks:[],drills:[],exams:[]});
  memory.set("eve-recap-draft-v2",JSON.stringify({supervisorLetter:"另存的原话\n第二段 <草稿>"}));
  recap.open(book,{localDraft:true});
  const [dialog]=dialogs;
  const content=()=>dialog.querySelector(".np-content").innerHTML;
  assert.doesNotMatch(content(),/另存的原话/);
  assert.match(content(),/<p>明天考试麻烦这位天才稍微得意一下，击碎所有的不甘与担忧，带着一路成长的底气与好运，一战上岸!!!<\/p>/);
  recap.open(book);
  assert.match(content(),/<strong>你这个大骗子！<\/strong>/);
  assert.match(content(),/<strong>你这个大坏蛋！<\/strong>/);
  assert.doesNotMatch(dialog.innerHTML+content(),/textarea|data-edit|导出配文|np-mode/);
});
test("考前日她的任务全清只送报一次，点击才展开正文，关闭后可重读", () => {
  const { recap, replay, dialogs, opens, memory } = setup();
  const data = { tasks: [], exams: [], drills: [] }, date = "2026-11-28";
  const update = (today = date, sup = false, offer = false) => recap.update(data, today, sup, "cloud", {offer});
  update();
  data.tasks.push({ date, owner: "sup", done: false }, { date, owner: "her", done: false });
  update();
  data.tasks[1].done = true;
  update(date, true); update("2026-11-27");
  assert.equal(opens(), 0);
  update();
  assert.equal(opens(),0);
  assert.equal(replay.hidden,true);
  update(date,false,true); update();
  assert.equal(opens(), 1);
  assert.equal(replay.hidden,true);
  const [delivery]=dialogs;
  assert.match(delivery.innerHTML,/你收到了一份报纸/);
  assert.doesNotMatch(delivery.innerHTML,/np-content|监督员来信/);
  delivery.querySelector(".np-unfold").onclick();
  assert.equal(replay.hidden,false);
  assert.equal(delivery.open,false);
  const dialog=dialogs[1];
  assert.match(dialog.querySelector(".np-content").innerHTML, /备考活动分布/);
  dialog.querySelector(".np-close").onclick();
  assert.equal(dialog.open, false);
  update("2026-11-29");
  assert.equal(replay.hidden, false);
  replay.onclick();
  assert.equal(opens(), 3);
  const fresh = setup();
  for (const [k,v] of memory) fresh.memory.set(k,v);
  fresh.recap.update(data, date, false, "cloud");
  assert.equal(fresh.opens(), 0);
  assert.equal(fresh.replay.hidden,false);
});
test("删除任务后按剩余任务开放领取，监督员和普通浏览都不会自动发报", async () => {
  const date="2026-11-28";
  const {recap,store,memory,opens,claim,replay}=setup(["exams","recap","store"]);
  const tasks=[
    {id:1,date,owner:"her",done:true},{id:2,date,owner:"her",done:false},
    {id:3,date,owner:"her",done:false},{id:4,date,owner:"sup",done:false},
    {id:5,date:"2026-11-27",owner:"her",done:false}
  ];
  memory.set("supervisor-data-v5",JSON.stringify({tasks,ledger:[]}));
  await store.init();
  const refresh=async(supervisor=false)=>recap.update({tasks:await store.listTasks(),drills:[],exams:[]},date,supervisor,store.mode());
  await store.deleteTask(2);
  await refresh();
  assert.equal(opens(),0);
  assert.equal(claim.hidden,true);
  await store.deleteTask(3);
  await refresh(true);
  assert.equal(opens(),0);
  assert.equal(claim.hidden,true);
  await refresh(); await refresh();
  assert.equal(opens(),0);
  assert.equal(claim.hidden,false);
  assert.equal(replay.hidden,true);
  await store.deleteTask(1);
  assert.equal(recap.cleared(await store.listTasks()),false);
});
test("推迟领取或旧版仅弹过窗时保留领取入口，实际展开后才同步领取", async () => {
  const date="2026-11-28", key="supervisor-eve-recap-"+date+"-cloud";
  const data={tasks:[{date,owner:"her",done:true}],drills:[],exams:[]};
  const {recap,replay,claim,dialogs,memory}=setup();
  let saves=0;
  const saveClaim=async()=>{saves++;};
  recap.update(data,date,false,"cloud",{offer:true,saveClaim});
  dialogs[0].querySelector(".np-later").onclick();
  assert.equal(replay.hidden,true);
  assert.equal(claim.hidden,false);
  assert.equal(saves,0);
  memory.set(key,"1");
  recap.update(data,date,false,"cloud",{saveClaim});
  assert.equal(replay.hidden,true);
  claim.onclick();
  assert.equal(replay.hidden,false);
  assert.equal(memory.get(key),"claimed");
  assert.equal(saves,1);
  const other=setup();
  data.tasks[0].done=false;
  other.recap.update(data,date,true,"cloud",{claimed:true,offer:true});
  assert.equal(other.opens(),0);
  assert.equal(other.replay.hidden,false);
  assert.equal(other.claim.hidden,true);
  other.replay.onclick();
  assert.equal(other.opens(),1);
  assert.equal(other.dialogs[0].className,"eve-recap");
  other.dialogs[0].querySelector(".np-close").onclick();
  other.recap.update(data,"2026-11-29",false,"cloud",{claimed:true});
  assert.equal(other.replay.hidden,false);
  assert.equal(other.opens(),1);
  other.replay.onclick();
  assert.equal(other.opens(),2);
});
test("跨记录证据保留正确分母，只比较限时，补做单列，排除未来记录", () => {
  const { recap } = setup();
  const make = (date, mode, correct) => ({ date, mode, results: { yanyu: { total: 20, correct } } });
  const data = { tasks: [], exams: [make("2026-09-01","timed",10),make("2026-10-01","timed",15),
    make("2026-10-02","overtime",20),make("2026-11-29","timed",1),{date:"2026-09-01", yanyu:99}],
    drills: [{date:"2026-09-15",module:"yanyu",total:40,correct:30},{date:"2026-09-16",module:"yanyu",total:60,correct:40}] };
  const pages = recap.stories(data);
  const page = title => pages.find(p => p.title.includes(title));
  assert.equal(page("限时模考").value, "+25.0");
  assert.equal(page("限时模考").stats[2][1], "100 题");
  assert.equal(page("累计题量").stats[2][1], "40.0%");
  assert.equal(page("超时补做").stats[0][1], "20 题");
  assert.equal(recap.stories({tasks:[],drills:[],exams:[]}).length, 1);
});

test("扩展统计按日期去重、保留未完成任务，并分开计算限时与补做", () => {
  const date = "2026-11-01";
  const t = (day, done) => ({ date:day, done, owner:"her" });
  const drills = [1,2,4,5,6].map(d => ({date:"2026-11-0"+d,module:"yanyu",total:10,correct:8}));
  drills.push({...drills[0]});
  const exam = (mode, correct) => ({date,mode,results:{yanyu:{total:10,correct}}});
  const pages = setup().recap.stories({
    tasks:[t(date,true),t(date,false),t("2026-11-02",true),t("2026-11-07",false)],
    drills, exams:[exam("timed",6),exam("overtime",9),{date,yanyu:80}]
  }, "2026-11-06");
  const by = new Map(pages.map(p => [p.id,p]));
  assert.equal(pages.length, by.size);
  const cover = by.get("activity");
  assert.equal(by.has("clearDays") || by.has("load"), false);
  assert.equal(cover.stats[2][1], "1 天");
  assert.equal(cover.stats[3][1], "1 项");
  assert.equal(cover.chart.streak.join("/"), "2026-11-04/2026-11-06");
  assert.equal(cover.tokens.连续天数, 3);
  assert.equal(by.get("frequency").value, "83.3%");
  assert.equal(by.get("returnGap").value, "75.0%");
  assert.equal(by.get("stability").value, "0.0");
  assert.equal(by.get("sessionSize").value, "100.0%");
  assert.equal(by.get("errorMix").value, 4);
  assert.equal(by.get("recovery").stats[1][1], "9 题");
});

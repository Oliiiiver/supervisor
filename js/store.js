// 数据层。两种模式,接口完全一致:
//   local — 未配置 Supabase 时,数据存 localStorage
//   cloud — config.js 填好后自动切换,数据存 Supabase,两人跨设备同步
window.Store = (function () {

  const LS_KEY = "supervisor-data-v5"; // 换 key 让新初始数据生效(旧本地数据即弃用)
  let mode = "local";
  let db = null;     // supabase client
  let cache = null;  // local 模式的内存数据

  function save() {
    localStorage.setItem(LS_KEY, JSON.stringify(cache));
  }

  function nextId(name) {
    return cache.seq[name]++;
  }

  async function sb(promise, quiet) {
    const { data, error } = await promise;
    if (error) {
      console.error(error);
      if (!quiet) alert("云端操作失败:" + error.message);
      throw error;
    }
    return data;
  }

  // 备考回顾需要完整历史。按稳定顺序分页，避免长时间积累后只统计前一页。
  async function historyRows(table, byDate) {
    const rows = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
      let query = db.from(table).select("*");
      if (byDate) query = query.order("date");
      const page = await sb(query.order("id").range(offset, offset + size - 1));
      rows.push(...page);
      if (page.length < size) return rows;
    }
  }

  return {

    mode: function () { return mode; },

    async init() {
      const cfg = window.CONFIG || {};
      // 测试后门:强制本地模式(配好云端后仍可做本地种子测试)
      const forceLocal = localStorage.getItem("supervisor-force-local") === "1";
      if (!forceLocal && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase) {
        db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
        mode = "cloud";
      } else {
        mode = "local";
        const raw = localStorage.getItem(LS_KEY);
        cache = raw ? JSON.parse(raw) : window.DemoData.seed();
        // Remove legacy showcase-only data while preserving all other local records.
        delete cache.draws;
        delete cache.shelf;
        delete cache.tiers;
        delete cache.shelfLog;
        if (cache.seq) {
          delete cache.seq.draw;
          delete cache.seq.shelfLog;
        }
        save();
      }
    },

    resetLocal() {
      localStorage.removeItem(LS_KEY);
      location.reload();
    },

    // ---------- 设置 ----------

    async getSettings() {
      if (mode === "local") return cache.settings;
      const rows = await sb(db.from("settings").select("*").eq("id", 1));
      return rows[0] || { exam_name: "", exam_date: null, current_phase: 1 };
    },

    async saveSettings(s) {
      if (mode === "local") {
        cache.settings = Object.assign({}, cache.settings, s);
        return save();
      }
      await sb(db.from("settings").upsert(Object.assign({ id: 1 }, s)));
    },

    // ---------- 阶段 ----------

    async listPhases() {
      if (mode === "local") return cache.phases.slice().sort((a, b) => a.sort - b.sort);
      return sb(db.from("phases").select("*").order("sort"));
    },

    // ---------- 任务 ----------

    async listTasks() {
      if (mode === "local") return cache.tasks.slice();
      return historyRows("tasks", false);
    },

    async addTask(t) {
      if (mode === "local") {
        cache.tasks.push({
          id: nextId("task"), date: t.date, title: t.title, owner: t.owner,
          points: t.points, done: false, done_at: null,
          dismissed: false, liked: false,
          created_by: t.created_by || "her",
          created_at: new Date().toISOString(),
        });
        return save();
      }
      await sb(db.from("tasks").insert(t)); // created_at 由数据库默认值生成
    },

    async updateTaskPoints(id, points) {
      if (mode === "local") {
        const t = cache.tasks.find(x => x.id === id);
        if (t) t.points = points;
        return save();
      }
      await sb(db.from("tasks").update({ points: points }).eq("id", id));
    },

    // 逾期自清:没做完的任务第二天自动消失(计划赶不上变化,不留催办列表)。
    // 软删除:页面上不再出现,但保留记录,全清成就照实判定
    async dismissOverdue(tHer, tSup) {
      if (mode === "local") {
        let changed = false;
        for (const t of cache.tasks) {
          if (!t.done && !t.dismissed && t.date < (t.owner === "her" ? tHer : tSup)) {
            t.dismissed = true;
            changed = true;
          }
        }
        if (changed) save();
        return;
      }
      await sb(db.from("tasks").update({ dismissed: true })
        .eq("owner", "her").eq("done", false).eq("dismissed", false).lt("date", tHer));
      await sb(db.from("tasks").update({ dismissed: true })
        .eq("owner", "sup").eq("done", false).eq("dismissed", false).lt("date", tSup));
    },

    // ---------- 任务目标(钉在任务列上方的阶段主线) ----------

    async listGoals() {
      if (mode === "local") return (cache.goals || []).slice();
      return sb(db.from("goals").select("*").order("id"));
    },

    async addGoal(g) {
      if (mode === "local") {
        cache.goals = cache.goals || [];
        cache.seq.goal = cache.seq.goal || 1;
        cache.goals.push({
          id: nextId("goal"), owner: g.owner, text: g.text, due: g.due,
          created_at: new Date().toISOString(),
        });
        return save();
      }
      await sb(db.from("goals").insert(g));
    },

    // 随时改内容和截止日,不必删了重写;到期只是不再显示,记录保留
    async updateGoal(id, patch) {
      if (mode === "local") {
        const g = (cache.goals || []).find(x => x.id === id);
        if (g) Object.assign(g, patch);
        return save();
      }
      await sb(db.from("goals").update(patch).eq("id", id));
    },

    async setTaskLiked(id, liked) {
      if (mode === "local") {
        const t = cache.tasks.find(x => x.id === id);
        if (t) t.liked = liked;
        return save();
      }
      await sb(db.from("tasks").update({ liked: liked }).eq("id", id));
    },

    async deleteTask(id) {
      if (mode === "local") {
        cache.tasks = cache.tasks.filter(x => x.id !== id);
        cache.ledger = cache.ledger.filter(x => x.task_id !== id);
        return save();
      }
      await sb(db.from("ledger").delete().eq("task_id", id));
      await sb(db.from("tasks").delete().eq("id", id));
    },

    // 勾选/取消勾选任务(积分 = 完成 × 赋分 × 幸运倍数,由前端实时推导,不再记流水)
    // multiplier 只在首次完成时随抽签结果传入并落库;取消重勾不再传,沿用已抽结果
    async setTaskDone(task, done, multiplier) {
      const patch = { done: done, done_at: done ? new Date().toISOString() : null };
      if (done && multiplier != null) patch.multiplier = multiplier;
      if (mode === "local") {
        const t = cache.tasks.find(x => x.id === task.id);
        Object.assign(t, patch);
        return save();
      }
      await sb(db.from("tasks").update(patch).eq("id", task.id));
    },

    // ---------- 奖品与积分 ----------

    async listRewards() {
      if (mode === "local") return cache.rewards.filter(r => r.active);
      return sb(db.from("rewards").select("*").eq("active", true).order("cost"));
    },

    async addReward(r) {
      if (mode === "local") {
        cache.rewards.push({
          id: nextId("reward"), title: r.title, cost: r.cost, active: true,
          created_by: r.created_by || "her",
        });
        return save();
      }
      await sb(db.from("rewards").insert(r));
    },

    async updateRewardCost(id, cost) {
      if (mode === "local") {
        const r = cache.rewards.find(x => x.id === id);
        if (r) r.cost = cost;
        return save();
      }
      await sb(db.from("rewards").update({ cost: cost }).eq("id", id));
    },

    // 她添加过的奖品总数(含已删除的,给"溺爱自己"成就用;监督员加的不算)
    async countAllRewards() {
      if (mode === "local") {
        return cache.rewards.filter(r => (r.created_by || "her") !== "sup").length;
      }
      const rows = await sb(db.from("rewards").select("created_by"));
      return rows.filter(r => (r.created_by || "her") !== "sup").length;
    },

    // 软删除:流水里可能引用它,只下架不抹掉
    async removeReward(id) {
      if (mode === "local") {
        const r = cache.rewards.find(x => x.id === id);
        if (r) r.active = false;
        return save();
      }
      await sb(db.from("rewards").update({ active: false }).eq("id", id));
    },

    async listLedger() {
      if (mode === "local") {
        return cache.ledger.slice().sort(
          (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      }
      return sb(db.from("ledger").select("*").order("created_at", { ascending: false }));
    },

    async addLedger(entry) {
      if (mode === "local") {
        cache.ledger.push(Object.assign({
          id: nextId("ledger"), task_id: null, reward_id: null,
          created_at: new Date().toISOString(),
        }, entry));
        return save();
      }
      await sb(db.from("ledger").insert(entry));
    },

    // ---------- 专项刷题 ----------

    async listDrills() {
      if (mode === "local") {
        return cache.drills.slice().sort(
          (a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      }
      return historyRows("drills", true);
    },

    async addDrill(d) {
      if (mode === "local") {
        cache.drills.push(Object.assign({ id: nextId("drill") }, d));
        return save();
      }
      await sb(db.from("drills").insert(d));
    },

    async deleteDrill(id) {
      if (mode === "local") {
        cache.drills = cache.drills.filter(x => x.id !== id);
        return save();
      }
      await sb(db.from("drills").delete().eq("id", id));
    },

    async setDrillLiked(id, liked) {
      if (mode === "local") {
        const d = cache.drills.find(x => x.id === id);
        if (d) d.liked = liked;
        return save();
      }
      await sb(db.from("drills").update({ liked: liked }).eq("id", id));
    },

    // ---------- 模考 ----------

    async listExams() {
      if (mode === "local") {
        return cache.exams.slice().sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      }
      return historyRows("mock_exams", true);
    },

    async addExam(e) {
      if (mode === "local") {
        const sequence = cache.seq.exam;
        cache.exams.push(Object.assign({ id: nextId("exam") }, e));
        try { return save(); }
        catch (error) { cache.exams.pop(); cache.seq.exam = sequence; throw error; }
      }
      await sb(db.from("mock_exams").insert(e), true);
    },

    async updateExam(id, changes) {
      const patch = {};
      for (const key of ["date", "mode", "notes", "results", "changshi", "yanyu", "shuliang", "panduan", "ziliao"]) {
        if (Object.prototype.hasOwnProperty.call(changes, key)) patch[key] = changes[key];
      }
      if (mode === "local") {
        const index = cache.exams.findIndex(item => item.id === id);
        if (index < 0) throw new Error("记录已不存在，请刷新后重试。");
        const previous = cache.exams[index];
        cache.exams[index] = Object.assign({}, previous, patch);
        try { return save(); }
        catch (error) { cache.exams[index] = previous; throw error; }
      }
      const rows = await sb(db.from("mock_exams").update(patch).eq("id", id).select("id"), true);
      if (!rows.length) throw new Error("记录已不存在，请刷新后重试。");
    },

    async deleteExam(id) {
      if (mode === "local") {
        const index = cache.exams.findIndex(item => item.id === id);
        if (index < 0) throw new Error("记录已不存在，请刷新后重试。");
        const previous = cache.exams.splice(index, 1)[0];
        try { return save(); }
        catch (error) { cache.exams.splice(index, 0, previous); throw error; }
      }
      const rows = await sb(db.from("mock_exams").delete().eq("id", id).select("id"), true);
      if (!rows.length) throw new Error("记录已不存在，请刷新后重试。");
    },

    async updateExamReflection(id, text) {
      if (mode === "local") {
        const exam = cache.exams.find(item => item.id === id);
        if (!exam) throw new Error("这条感悟已不存在，请刷新后重试。");
        const previous = exam.shenlun_reflection;
        exam.shenlun_reflection = text;
        try { return save(); }
        catch (error) { exam.shenlun_reflection = previous; throw error; }
      }
      const rows = await sb(db.from("mock_exams").update({ shenlun_reflection: text })
        .eq("id", id).select("id"), true);
      if (!rows.length) throw new Error("这条感悟已不存在，请刷新后重试。");
    },

    // ---------- 留言板 ----------

    async listMessages() {
      if (mode === "local") {
        return cache.messages.slice().sort(
          (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
      }
      return sb(db.from("messages").select("*").order("created_at", { ascending: false }));
    },

    // 静默版:后台轮询角标用,失败不弹窗
    async listMessagesQuiet() {
      if (mode === "local") return this.listMessages();
      const { data, error } = await db
        .from("messages").select("*").order("created_at", { ascending: false });
      return error ? null : data;
    },

    async addMessage(text, author, replyTo) {
      if (mode === "local") {
        cache.messages.push({
          id: nextId("message"), text: text, author: author || "her",
          reply_to: replyTo || null,
          created_at: new Date().toISOString(),
        });
        return save();
      }
      await sb(db.from("messages").insert({
        text: text, author: author || "her", reply_to: replyTo || null,
      }));
    },

    async deleteMessage(id) {
      if (mode === "local") {
        cache.messages = cache.messages.filter(x => x.id !== id);
        return save();
      }
      await sb(db.from("messages").delete().eq("id", id));
    },

    // ---------- 兑奖券(累计积分里程碑,开宝箱领取) ----------

    async listVouchers() {
      if (mode === "local") return (cache.vouchers || []).slice();
      return sb(db.from("vouchers").select("*").order("milestone"));
    },

    async addVoucher(v) {
      if (mode === "local") {
        cache.vouchers = cache.vouchers || [];
        cache.seq.voucher = cache.seq.voucher || 1;
        cache.vouchers.push({
          id: nextId("voucher"), milestone: v.milestone, serial: v.serial,
          claimed_at: new Date().toISOString(),
        });
        return save();
      }
      await sb(db.from("vouchers").insert(v));
    },

    // ---------- 成就解锁(解锁即永久) ----------

    async listBadgeUnlocks() {
      if (mode === "local") return (cache.badges || []).slice();
      const rows = await sb(db.from("badge_unlocks").select("badge_id"));
      return rows.map(r => r.badge_id);
    },

    async addBadgeUnlocks(ids) {
      if (!ids.length) return [];
      if (mode === "local") {
        const badges = cache.badges || [];
        const added = [...new Set(ids)].filter(id => !badges.includes(id));
        cache.badges = badges.concat(added);
        save();
        return added;
      }
      const rows = await sb(db.from("badge_unlocks")
        .upsert(ids.map(id => ({ badge_id: id })), { ignoreDuplicates: true })
        .select("badge_id"));
      return rows.map(row => row.badge_id);
    },

  };
})();

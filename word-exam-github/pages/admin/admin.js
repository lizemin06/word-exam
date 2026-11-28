const catalog = require('../../utils/catalog');
const admin = require('../../utils/admin');
const guard = require('../../utils/guard');

function pad(n) { return (n < 10 ? '0' : '') + n; }

function timeText(iso) {
  if (!iso) return '—';
  const raw = String(iso);
  const d = new Date(raw.replace(' ', 'T'));
  if (!isNaN(d.getTime())) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  return raw.slice(0, 16).replace('T', ' ');
}

function mmss(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
}

function kindText(kind, mode) {
  if (kind === 'study') return mode === 'study-write' ? '学习 · 写单词' : '学习 · 选择';
  if (mode === 'formal') return '正式考试';
  return '模拟考试';
}

function nameText(loginKey, displayName) {
  return displayName ? displayName + '（' + loginKey + '）' : loginKey;
}

Page({
  data: {
    isTablet: false,
    tab: 'material',
    loading: true,
    isAdmin: false,
    notice: '',
    busy: false,
    grades: [],
    gradeIndex: 0,
    gradeKey: '',
    gradeLabel: '',
    wordCount: 0,
    catalogSource: '',
    newKey: '',
    newLabel: '',
    newPublisher: '',
    copyWords: false,
    pasteText: '',
    parseCount: 0,
    parseErrors: [],
    importMode: 'append',
    wordKeyword: '',
    wordResults: [],
    wordResultMore: '',
    wordSearching: false,
    wordSearched: false,
    editSheet: false,
    editWordId: 0,
    editWord: '',
    editCn: '',
    accounts: [],
    dataLoading: false,
    dataLoaded: false,
    dataError: '',
    statTotal: 0,
    statUsers: 0,
    statExams: 0,
    statAvg: '0',
    statAccuracy: '0',
    statLast: '暂无',
    userStats: [],
    filterUser: '',
    filterLabel: '全部用户',
    recordRows: [],
    sheet: false,
    sheetTitle: '',
    sheetInfo: '',
    sheetItems: [],
    sheetEmpty: '',
  },

  onLoad: async function () {
    const ok = await guard.ensureAdmin(this);
    if (!ok) return;
    const app = getApp();
    this.setData({ isAdmin: true, isTablet: !!app.globalData.isTablet });
    wx.setNavigationBarTitle({ title: '后台管理' });
    await this.loadAll();
    await this.loadData();
  },

  // 旋转横竖屏后重新应用平板双栏样式
  onWindowResize: function (g) {
    this.setData({ isTablet: !!g.isTablet });
  },

  loadAll: async function () {
    const app = getApp();
    this.setData({ loading: true });
    const gradeResult = await catalog.listGrades(true);
    const grades = gradeResult.grades.map(function (g) {
      return { key: g.key, label: g.label, publisher: g.publisher || '', active: g.active !== false, wordCount: 0 };
    });
    const currentKey = (app.globalData.grade && app.globalData.grade.key) || catalog.DEFAULT_GRADE;
    let gradeIndex = 0;
    for (let i = 0; i < grades.length; i += 1) {
      if (grades[i].key === currentKey) gradeIndex = i;
    }
    const key = grades.length ? grades[gradeIndex].key : currentKey;
    const [countResult, accountResult] = await Promise.all([
      admin.wordCount(key), admin.listAccounts(),
    ]);
    if (grades.length) grades[gradeIndex].wordCount = countResult.count;
    this.setData({
      loading: false,
      grades: grades,
      gradeIndex: gradeIndex,
      gradeKey: key,
      gradeLabel: grades.length ? grades[gradeIndex].label : '三年级',
      wordCount: countResult.count,
      catalogSource: app.globalData.catalogSource,
      accounts: accountResult.accounts || [],
      notice: [gradeResult.error, countResult.error, accountResult.error].filter(function (t) { return t; }).join('；'),
    });
  },

  switchTab: function (event) {
    const tab = event.currentTarget.dataset.tab;
    this.setData({ tab: tab, notice: '' });
    if (tab === 'data' && !this.data.dataLoaded) this.loadData();
  },

  selectGrade: async function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const grade = this.data.grades[index];
    if (!grade) return;
    this.setData({
      gradeIndex: index, gradeKey: grade.key, gradeLabel: grade.label, wordCount: 0,
      wordKeyword: '', wordResults: [], wordResultMore: '', wordSearched: false,
    });
    const result = await admin.wordCount(grade.key);
    const grades = this.data.grades.slice();
    grades[index].wordCount = result.count;
    this.setData({ grades: grades, wordCount: result.count, notice: result.error || '' });
  },

  onNewKey: function (e) { this.setData({ newKey: e.detail.value }); },
  onNewLabel: function (e) { this.setData({ newLabel: e.detail.value }); },
  onNewPublisher: function (e) { this.setData({ newPublisher: e.detail.value }); },

  toggleCopy: function (e) { this.setData({ copyWords: !!e.detail.value }); },

  createGrade: async function () {
    const key = String(this.data.newKey || '').trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '-');
    const label = String(this.data.newLabel || '').trim();
    if (!key || !label) {
      this.setData({ notice: '请填写教材标识（英文/数字）和名称' });
      return;
    }
    this.setData({ busy: true });
    const sourceKey = this.data.gradeKey;
    const shouldCopy = !!this.data.copyWords;
    const result = await catalog.createGrade({ key: key, label: label, publisher: this.data.newPublisher, sort_no: this.data.grades.length + 1 });
    this.setData({ busy: false, newKey: '', newLabel: '', newPublisher: '' });
    if (result.error) { this.setData({ notice: result.error }); return; }
    let copied = 0;
    if (shouldCopy && sourceKey && sourceKey !== key) {
      const cp = await catalog.copyGrade(sourceKey, key);
      if (cp.error) {
        this.setData({ notice: '教材「' + label + '」已创建，但复制词表失败：' + cp.error });
        await this.loadAll();
        return;
      }
      copied = cp.count;
    }
    this.setData({
      notice: copied
        ? '已新增「' + label + '」并复制 ' + copied + ' 个单词作为起点；点上方新教材卡片即可整套替换'
        : '已新增教材「' + label + '」，点上方新教材卡片即可为它导入单词',
    });
    await this.loadAll();
  },

  toggleGradeActive: async function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const grade = this.data.grades[index];
    if (!grade) return;
    const result = await catalog.updateGrade(grade.key, { active: !grade.active });
    if (result.error) { this.setData({ notice: result.error }); return; }
    await this.loadAll();
  },

  onPaste: function (event) {
    const text = event.detail.value;
    const parsed = catalog.parsePasted(text);
    this.parsedRows = parsed.rows;
    this.setData({
      pasteText: text,
      parseCount: parsed.rows.length,
      parseErrors: parsed.errors.slice(0, 5),
    });
  },

  setImportMode: function (event) {
    this.setData({ importMode: event.currentTarget.dataset.mode });
  },

  doImport: async function () {
    if (!this.parsedRows || !this.parsedRows.length) {
      this.setData({ notice: '请先粘贴单词表，或检查格式是否正确' });
      return;
    }
    const replace = this.data.importMode === 'replace';
    const that = this;
    wx.showModal({
      title: replace ? '替换整套教材' : '追加单词',
      content: replace
        ? '将清空「' + this.data.gradeLabel + '」现有的 ' + this.data.wordCount + ' 个单词，再导入 ' + this.data.parseCount + ' 个。此操作不可撤销。'
        : '将向「' + this.data.gradeLabel + '」追加 ' + this.data.parseCount + ' 个单词。',
      confirmText: replace ? '确认替换' : '确认导入',
      success: async function (res) {
        if (!res.confirm) return;
        that.setData({ busy: true, notice: '' });
        const result = await catalog.insertWords(that.data.gradeKey, that.parsedRows, replace);
        that.setData({ busy: false });
        if (result.error) { that.setData({ notice: result.error }); return; }
        that.setData({ notice: '已导入 ' + result.count + ' 个单词，正在刷新词库', pasteText: '', parseCount: 0, parseErrors: [] });
        that.parsedRows = [];
        await getApp().refresh();
        await that.loadAll();
      },
    });
  },

  seedBuiltin: function () {
    const that = this;
    wx.showModal({
      title: '恢复内置教材',
      content: '将用内置的「人教版 PEP 三年级 225 词」替换当前教材的全部单词。',
      confirmText: '确认导入',
      success: async function (res) {
        if (!res.confirm) return;
        that.setData({ busy: true, notice: '' });
        const result = await catalog.seedBuiltin(that.data.gradeKey);
        that.setData({ busy: false });
        if (result.error) { that.setData({ notice: result.error }); return; }
        that.setData({ notice: '已导入内置 ' + result.count + ' 词' });
        await getApp().refresh();
        await that.loadAll();
      },
    });
  },

  // ---------- 查单词 / 改中文意思 ----------
  onWordKeyword: function (event) {
    this.setData({ wordKeyword: event.detail.value });
  },

  searchWord: async function () {
    const key = this.data.gradeKey;
    if (!key) { this.setData({ notice: '请先在上方选择一套教材' }); return; }
    const keyword = String(this.data.wordKeyword || '').trim();
    this.setData({ wordSearching: true, notice: '' });
    const result = await admin.searchWords(key, keyword);
    const total = result.total || 0;
    const shown = (result.words || []).length;
    this.setData({
      wordSearching: false,
      wordSearched: true,
      wordResults: result.words || [],
      wordResultMore: total > shown ? '（共 ' + total + ' 个，先显示 ' + shown + ' 个）' : '',
      notice: result.error || '',
    });
  },

  openEditCn: function (event) {
    const dataset = event.currentTarget.dataset;
    this.setData({
      editSheet: true,
      editWordId: Number(dataset.id) || 0,
      editWord: String(dataset.word || ''),
      editCn: String(dataset.cn || ''),
      notice: '',
    });
  },

  onEditCn: function (event) {
    this.setData({ editCn: event.detail.value });
  },

  closeEditSheet: function () {
    this.setData({ editSheet: false });
  },

  saveEditCn: async function () {
    const cn = String(this.data.editCn || '').trim();
    const word = this.data.editWord;
    if (!cn) { wx.showToast({ title: '中文意思不能为空', icon: 'none' }); return; }
    if (!this.data.editWordId) { this.setData({ notice: '没有找到这个单词，请重新搜索' }); return; }
    this.setData({ busy: true, notice: '' });
    const result = await admin.updateWordCn(this.data.editWordId, cn);
    this.setData({ busy: false });
    if (result.error) { this.setData({ notice: result.error }); return; }
    this.setData({ editSheet: false, notice: '正在同步新释义到词库…' });
    await getApp().refresh();
    await this.searchWord();
    this.setData({ notice: '「' + word + '」已改为：' + cn + '。学生下次进入或重新登录即可看到新释义。' });
  },

  chooseAccountGrade: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const account = this.data.accounts[index];
    if (!account) return;
    const labels = this.data.grades.map(function (g) { return g.label + '（' + g.key + '）'; });
    const that = this;
    wx.showActionSheet({
      itemList: labels,
      success: async function (res) {
        const grade = that.data.grades[res.tapIndex];
        if (!grade) return;
        const result = await admin.setAccountGrade(account.login_key, grade.key);
        if (result.error) { that.setData({ notice: result.error }); return; }
        that.setData({ notice: '已把「' + account.login_key + '」分配到 ' + grade.label });
        await that.loadAll();
      },
      fail: function () {},
    });
  },

  toggleAdmin: async function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const account = this.data.accounts[index];
    if (!account) return;
    const result = await admin.setAdmin(account.owner_id, account.login_key, !account.isAdmin);
    if (result.error) { this.setData({ notice: result.error }); return; }
    await this.loadAll();
  },

  // ---------- 答题数据 ----------
  loadData: async function () {
    this.setData({ dataLoading: true, dataError: '' });
    const result = await admin.listExamRecords(1000);
    if (result.error) {
      this.setData({ dataLoading: false, dataLoaded: true, dataError: result.error });
      return;
    }
    const gradeMap = {};
    this.data.grades.forEach(function (g) { gradeMap[g.key] = g.label; });
    const rows = (result.records || []).map(function (r) {
      const kind = String(r.kind || 'exam');
      const mode = String(r.mode || 'mock');
      const total = Number(r.total) || 0;
      const correct = Number(r.correct) || 0;
      const score = Number(r.score) || 0;
      const loginKey = String(r.login_key || '未知账号');
      const displayName = String(r.display_name || '');
      return {
        client_id: String(r.client_id || r.id),
        login_key: loginKey,
        display_name: displayName,
        user_text: nameText(loginKey, displayName),
        grade_text: gradeMap[r.grade_key] || String(r.grade_key || ''),
        kind: kind,
        kind_text: kindText(kind, mode),
        scope_label: String(r.scope_label || ''),
        total: total,
        correct: correct,
        score: score,
        elapsed: Number(r.elapsed) || 0,
        time_text: timeText(r.created_at),
        time_value: String(r.created_at || ''),
        word: String(r.word || ''),
        word_cn: String(r.word_cn || ''),
        answer_text: String(r.answer_text || ''),
        details: String(r.details || '[]'),
        wrong_words: String(r.wrong_words || ''),
        level_text: String(r.level_text || ''),
        auto_submit: !!r.auto_submit,
        ok: correct > 0,
      };
    });

    const exams = rows.filter(function (r) { return r.kind === 'exam'; });
    let scoreSum = 0;
    let totalQ = 0;
    let correctQ = 0;
    exams.forEach(function (r) { scoreSum += r.score; });
    rows.forEach(function (r) { totalQ += r.total; correctQ += r.correct; });

    const users = {};
    rows.forEach(function (r) {
      const k = r.login_key;
      if (!users[k]) {
        users[k] = {
          login_key: k,
          display_name: r.display_name,
          name_text: r.user_text,
          grade_text: r.grade_text,
          count: 0, exam_count: 0, study_count: 0,
          score_sum: 0, best: 0, total_q: 0, correct_q: 0,
          wrong_map: {}, last_text: r.time_text, last_value: r.time_value,
        };
      }
      const u = users[k];
      u.count += 1;
      u.total_q += r.total;
      u.correct_q += r.correct;
      if (r.kind === 'exam') {
        u.exam_count += 1;
        u.score_sum += r.score;
        if (r.score > u.best) u.best = r.score;
      } else {
        u.study_count += 1;
      }
      r.wrong_words.split('、').forEach(function (w) {
        if (w) u.wrong_map[w] = true;
      });
      if (!r.ok && r.kind === 'study' && r.word) u.wrong_map[r.word] = true;
      if (r.time_value > u.last_value) { u.last_value = r.time_value; u.last_text = r.time_text; }
    });

    const userStats = Object.keys(users).map(function (k) {
      const u = users[k];
      return {
        login_key: u.login_key,
        name_text: u.name_text,
        grade_text: u.grade_text,
        count_text: '共 ' + u.count + ' 条 · 考试 ' + u.exam_count + ' · 学习 ' + u.study_count,
        avg_text: u.exam_count ? (u.score_sum / u.exam_count).toFixed(1) + ' 分' : '—',
        best_text: u.exam_count ? u.best + ' 分' : '—',
        accuracy_text: u.total_q ? Math.round((u.correct_q / u.total_q) * 100) + '%' : '—',
        wrong_text: Object.keys(u.wrong_map).length + ' 个错词',
        last_text: u.last_text,
      };
    }).sort(function (a, b) { return b.last_text.localeCompare(a.last_text); });

    this.allRecords = rows;
    this.setData({
      dataLoading: false,
      dataLoaded: true,
      statTotal: rows.length,
      statUsers: userStats.length,
      statExams: exams.length,
      statAvg: exams.length ? (scoreSum / exams.length).toFixed(1) : '0',
      statAccuracy: totalQ ? String(Math.round((correctQ / totalQ) * 100)) : '0',
      statLast: rows.length ? rows[0].time_text : '暂无',
      userStats: userStats,
    });
    this.applyFilter();
  },

  applyFilter: function () {
    const filter = this.data.filterUser;
    const list = (this.allRecords || []).filter(function (r) {
      return !filter || r.login_key === filter;
    }).slice(0, 200);
    this.filteredRecords = list;
    const rows = list.map(function (r, i) {
      const isExam = r.kind === 'exam';
      return {
        client_id: r.client_id,
        index: i,
        user_text: r.user_text,
        kind_text: r.kind_text,
        time_text: r.time_text,
        scope_label: r.scope_label,
        summary_text: isExam
          ? r.total + ' 题 · 答对 ' + r.correct + ' · ' + r.score + ' 分 · 用时 ' + mmss(r.elapsed)
          : (r.word_cn ? r.word + '（' + r.word_cn + '）' : r.word) + ' → ' + (r.answer_text || '未作答'),
        result_text: isExam ? r.score + ' 分' : (r.ok ? '答对' : '答错'),
        ok: r.ok,
        has_detail: isExam,
      };
    });
    this.setData({ recordRows: rows });
  },

  selectUser: function (event) {
    const user = String(event.currentTarget.dataset.user || '');
    const stat = this.data.userStats.filter(function (u) { return u.login_key === user; })[0];
    this.setData({ filterUser: user, filterLabel: stat ? stat.name_text : user, tab: 'data' });
    this.applyFilter();
  },

  clearFilter: function () {
    this.setData({ filterUser: '', filterLabel: '全部用户' });
    this.applyFilter();
  },

  refreshData: function () { this.loadData(); },

  openDetail: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const rec = (this.filteredRecords || [])[index];
    if (!rec || rec.kind !== 'exam') return;
    let items = [];
    try { items = JSON.parse(rec.details || '[]'); } catch (e) { items = []; }
    const sheetItems = items.map(function (d) {
      return {
        no: d.no,
        type: d.type || '',
        prompt: d.prompt || '',
        word: d.word || '',
        cn: d.cn || '',
        answer: d.answer || '',
        given: d.given || '未作答',
        ok_text: d.ok ? '正确' : '错误',
        ok: !!d.ok,
      };
    });
    this.setData({
      sheet: true,
      sheetTitle: rec.kind_text + ' · ' + rec.score + ' 分',
      sheetInfo: rec.user_text + ' · ' + rec.time_text + ' · ' + rec.scope_label +
        ' · 答对 ' + rec.correct + '/' + rec.total + (rec.auto_submit ? ' · 超时自动交卷' : ''),
      sheetItems: sheetItems,
      sheetEmpty: sheetItems.length
        ? ''
        : (rec.wrong_words ? '本条记录只有汇总：错词 ' + rec.wrong_words : '本条记录来自改造前的本机成绩，只保存了汇总数据。'),
    });
  },

  closeDetail: function () { this.setData({ sheet: false }); },

  goHome: function () {
    const pages = getCurrentPages();
    if (pages.length > 1) wx.navigateBack();
    else wx.reLaunch({ url: '/pages/index/index' });
  },
});

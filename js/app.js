/* ==========================================
   三宝AI记账 - 主应用逻辑
   ========================================== */

// ===== 全局状态 =====
let currentTab = 'home';
let recordType = 'expense';
let selectedCategory = null;

// 分类图标映射
const CATEGORY_ICONS = {
    'food': 'fa-utensils', 'transport': 'fa-bus', 'shopping': 'fa-shopping-bag',
    'entertainment': 'fa-film', 'housing': 'fa-home', 'medical': 'fa-hospital',
    'other': 'fa-ellipsis-h', 'salary': 'fa-briefcase', 'bonus': 'fa-gift',
    'investment': 'fa-chart-line', 'other-income': 'fa-ellipsis-h'
};

const CATEGORY_COLORS = {
    'food': { bg: '#FDEDEC', color: '#E74C3C' },
    'transport': { bg: '#FEF5E7', color: '#F39C12' },
    'shopping': { bg: '#EBF5FB', color: '#3498DB' },
    'entertainment': { bg: '#F5EEF8', color: '#9B59B6' },
    'housing': { bg: '#E8F8F5', color: '#1ABC9C' },
    'medical': { bg: '#FDEBD0', color: '#E67E22' },
    'other': { bg: '#F2F3F4', color: '#95A5A6' }
};

// ===== 启动 =====
async function initApp() {
    try {
        await initDatabase();
        const theme = await getSetting('theme') || 'blue';
        applyTheme(theme);
        document.getElementById('dateInput').value = new Date().toISOString().split('T')[0];
        setCurrentTime();
        await refreshAll();
        console.log('✅ 三宝AI记账启动成功！');
    } catch (e) {
        console.error('启动失败:', e);
        showToast('启动失败，请刷新重试');
    }
}

// ===== 页面切换 =====
function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.page').forEach(page => {
        page.classList.toggle('active', page.id === `page-${tab}`);
    });
    if (tab === 'add') resetAddForm();
    if (tab === 'stats') { updateStatsMonth(); renderStats(); }
    if (tab === 'settings') renderSettings();
}

// ===== 刷新 =====
async function refreshAll() {
    await updateHomeSummary();
    await updateRecentRecords();
    await renderCategoryGrid();
}

// ===== 首页 =====
async function updateHomeSummary() {
    const now = new Date();
    const records = await getRecordsByMonth(now.getFullYear(), now.getMonth() + 1) || [];
    let exp = 0, inc = 0;
    records.forEach(r => {
        if (r.type === 'expense') exp += r.amount;
        else inc += r.amount;
    });
    document.getElementById('monthExpense').textContent = `¥${exp.toFixed(2)}`;
    document.getElementById('monthIncome').textContent = `¥${inc.toFixed(2)}`;
    await renderBudgetProgress(records);
}

async function renderBudgetProgress(records) {
    const container = document.getElementById('budgetProgressContainer');
    const budgets = await getBudgets();
    if (!budgets || budgets.length === 0) { container.innerHTML = ''; return; }
    
    const byCat = {};
    records.forEach(r => { if (r.type === 'expense') byCat[r.categoryId] = (byCat[r.categoryId] || 0) + r.amount; });
    
    let html = '';
    budgets.forEach(b => {
        const spent = byCat[b.categoryId] || 0;
        const pct = b.budget > 0 ? Math.min(100, (spent / b.budget) * 100) : 0;
        let cls = 'normal';
        if (pct >= 100) cls = 'danger'; else if (pct >= 80) cls = 'warning';
        html += `<div class="budget-item">
            <div class="budget-item-header">
                <span class="budget-name">${b.categoryName}</span>
                <span class="budget-amount">¥${spent.toFixed(0)} / ¥${b.budget.toFixed(0)}</span>
            </div>
            <div class="budget-bar">
                <div class="budget-bar-fill ${cls}" style="width:${pct}%"></div>
            </div>
        </div>`;
    });
    container.innerHTML = html;
}

async function updateRecentRecords() {
    const container = document.getElementById('recentRecords');
    const records = await getRecentRecords(100);
    
    if (!records || records.length === 0) {
        container.innerHTML = `<div class="empty-state">
            <i class="fas fa-receipt"></i>
            <p>还没有记账记录，点击"记一笔"开始吧！</p>
        </div>`;
        return;
    }
    
    // 按日期分组
    const groups = {};
    records.forEach(r => {
        const key = r.date || '未知日期';
        if (!groups[key]) groups[key] = { records: [], expense: 0, income: 0 };
        groups[key].records.push(r);
        if (r.type === 'expense') groups[key].expense += r.amount;
        else groups[key].income += r.amount;
    });
    
    let html = '';
    // groups 的 key 是按日期倒序排列的（records 已按 datetime 倒序）
    const dateKeys = Object.keys(groups).sort((a, b) => (a > b ? -1 : 1));
    
    for (const dateStr of dateKeys) {
        const group = groups[dateStr];
        const ds = formatDateGroup(dateStr);
        const dayExp = group.expense.toFixed(2);
        const dayInc = group.income.toFixed(2);
        
        html += `<div class="day-group">
            <div class="day-header">
                <span class="day-label">${ds}</span>
                <span class="day-totals">
                    ${group.expense > 0 ? `<span class="day-expense">-¥${dayExp}</span>` : ''}
                    ${group.income > 0 ? `<span class="day-income">+¥${dayInc}</span>` : ''}
                </span>
            </div>`;
        
        group.records.forEach(r => {
            const colors = getCategoryColor(r.categoryId);
            const ts = r.time ? formatTime(r.time) : '';
            html += `<div class="record-item" onclick="openEditDialog(${r.id})">
                <div class="record-icon ${r.type}" style="background:${colors.bg}">
                    <i class="fas ${r.categoryIcon || CATEGORY_ICONS[r.categoryId] || 'fa-tag'}" style="color:${colors.color}"></i>
                </div>
                <div class="record-info">
                    <div class="record-category">${r.categoryName || '未知'}</div>
                    ${r.remark ? `<div class="record-remark">${r.remark}</div>` : ''}
                </div>
                <div class="record-amount ${r.type}" style="cursor:pointer">${r.type === 'expense' ? '-' : '+'}¥${r.amount.toFixed(2)}</div>
                <span class="record-time-tag">${ts}</span>
            </div>`;
        });
        
        html += `</div>`;
    }
    container.innerHTML = html;
}

function formatDateGroup(d) {
    if (!d) return '未知日期';
    const date = new Date(d);
    const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
    const wd = weekDays[date.getDay()];
    return `${date.getMonth()+1}月${date.getDate()}日 周${wd}`;
}

function getCategoryColor(id) { return CATEGORY_COLORS[id] || { bg: '#F2F3F4', color: '#95A5A6' }; }

function formatDate(d) {
    if (!d) return '';
    const date = new Date(d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    if (target.getTime() === today.getTime()) return '今天';
    const yesterday = new Date(today.getTime() - 86400000);
    if (target.getTime() === yesterday.getTime()) return '昨天';
    return `${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function formatTime(t) {
    if (!t) return '';
    // 如果是 hh:mm:ss 格式，只显示 hh:mm
    const parts = t.split(':');
    if (parts.length >= 2) return parts[0] + ':' + parts[1];
    return t;
}

// ===== 记账页 =====
async function renderCategoryGrid() {
    const grid = document.getElementById('categoryGrid');
    const categories = await getCategories(recordType);
    window._categories = categories;
    
    let html = '';
    categories.forEach(cat => {
        const colors = getCategoryColor(cat.id);
        const sel = selectedCategory === cat.id;
        html += `<button class="category-btn${sel ? ' selected' : ''}" onclick="selectCategory('${cat.id}')">
            <i class="fas ${cat.icon || CATEGORY_ICONS[cat.id] || 'fa-tag'}" style="${sel ? '' : `color:${colors.color}`}"></i>
            <span>${cat.name}</span>
        </button>`;
    });
    grid.innerHTML = html;
}

function selectCategory(catId) {
    selectedCategory = catId;
    renderCategoryGrid();
}

function setRecordType(type) {
    recordType = type;
    selectedCategory = null;
    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.classList.toggle('active', btn.classList.contains(type));
    });
    renderCategoryGrid();
}

function resetAddForm() {
    document.getElementById('amountInput').value = '';
    document.getElementById('remarkInput').value = '';
    document.getElementById('dateInput').value = new Date().toISOString().split('T')[0];
    setCurrentTime();
    document.getElementById('customCategoryInput').value = '';
    selectedCategory = null;
    recordType = 'expense';
    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.classList.toggle('active', btn.classList.contains('expense'));
    });
    renderCategoryGrid();
}

/** 设置时间为当前时刻（时:分:秒） */
function setCurrentTime() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    document.getElementById('timeInput').value = h + ':' + m + ':' + s;
}

async function addCustomCategory() {
    const input = document.getElementById('customCategoryInput');
    const name = input.value.trim();
    if (!name) { showToast('请输入分类名称'); return; }
    try {
        await addCategory({ id: `c_${Date.now()}`, name, icon: 'fa-tag', type: recordType });
        input.value = '';
        showToast(`已添加分类: ${name}`);
        await renderCategoryGrid();
    } catch (e) { showToast('添加失败'); }
}

// ===== 保存 =====
async function handleSaveRecord() {
    const amountStr = document.getElementById('amountInput').value.trim();
    const remark = document.getElementById('remarkInput').value.trim();
    const date = document.getElementById('dateInput').value;
    
    if (!amountStr) { showToast('请输入金额'); return; }
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) { showToast('请输入有效金额'); return; }
    if (!selectedCategory) { showToast('请选择分类'); return; }
    
    const btn = document.querySelector('.save-btn');
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> 保存中...';
    btn.disabled = true;
    
    try {
        // 从缓存中查找分类信息，不再查数据库
        const cat = window._categories ? window._categories.find(c => c.id === selectedCategory) : null;
        if (!cat) { showToast('分类信息丢失，请重新选择'); btn.disabled = false; btn.innerHTML = '<i class="fas fa-check"></i> 保存'; return; }
        
        const record = {
            amount: Math.round(amount * 100) / 100,
            type: recordType,
            categoryId: cat.id,
            categoryName: cat.name,
            categoryIcon: cat.icon,
            remark: remark,
            date: date,
            time: document.getElementById('timeInput').value || '00:00:00',
            datetime: date + 'T' + (document.getElementById('timeInput').value || '00:00:00'),
            month: date.substring(0, 7),
            createdAt: new Date().toISOString()
        };
        
        // 调用 database.js 的 saveRecord（函数提升保证database先加载）
        await saveRecord(record);
        showToast('✅ 记账成功！');
        resetAddForm();
        await refreshAll();
    } catch (e) {
        showToast('❌ 保存失败: ' + e.message);
        console.error(e);
    } finally {
        btn.innerHTML = '<i class="fas fa-check"></i> 保存';
        btn.disabled = false;
    }
}

// ===== 删除 =====
async function deleteRecordHandler(id) {
    if (!confirm('确定删除这条记录吗？')) return;
    try {
        await deleteRecord(id);
        showToast('已删除');
        await refreshAll();
        if (currentTab === 'stats') renderStats();
    } catch (e) { showToast('删除失败'); }
}

// ===== AI记账 =====
function showAIDialog() {
    document.getElementById('aiDialog').style.display = 'flex';
    document.getElementById('aiInput').value = '';
    setTimeout(() => document.getElementById('aiInput').focus(), 300);
}

function closeAIDialog(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById('aiDialog').style.display = 'none';
}

// ===== 编辑对话框 =====
let _editRecordId = null;
let _editRecordType = 'expense';
let _editSelectedCategory = null;

async function openEditDialog(recordId) {
    const all = await getAllRecords();
    const record = all.find(r => r.id === recordId);
    if (!record) { showToast('记录不存在'); return; }
    
    _editRecordId = recordId;
    _editRecordType = record.type;
    _editSelectedCategory = record.categoryId;
    
    document.getElementById('editAmountInput').value = record.amount;
    document.getElementById('editRemarkInput').value = record.remark || '';
    document.getElementById('editDateInput').value = record.date || '';
    document.getElementById('editTimeInput').value = record.time || '';
    
    // 设置类型按钮状态
    document.querySelectorAll('#editDialog .type-btn').forEach(btn => {
        btn.classList.toggle('active', btn.classList.contains(record.type));
    });
    
    await renderEditCategoryGrid();
    document.getElementById('editDialog').style.display = 'flex';
}

function closeEditDialog(e) {
    if (e && e.target !== e.currentTarget) return;
    document.getElementById('editDialog').style.display = 'none';
    _editRecordId = null;
}

function setEditType(type) {
    _editRecordType = type;
    _editSelectedCategory = null;
    document.querySelectorAll('#editDialog .type-btn').forEach(btn => {
        btn.classList.toggle('active', btn.classList.contains(type));
    });
    renderEditCategoryGrid();
}

async function renderEditCategoryGrid() {
    const grid = document.getElementById('editCategoryGrid');
    const categories = await getCategories(_editRecordType);
    
    let html = '';
    categories.forEach(cat => {
        const colors = getCategoryColor(cat.id);
        const sel = _editSelectedCategory === cat.id;
        html += `<button class="category-btn${sel ? ' selected' : ''}" onclick="selectEditCategory('${cat.id}')">
            <i class="fas ${cat.icon || CATEGORY_ICONS[cat.id] || 'fa-tag'}" style="${sel ? '' : `color:${colors.color}`}"></i>
            <span>${cat.name}</span>
        </button>`;
    });
    grid.innerHTML = html;
}

function selectEditCategory(catId) {
    _editSelectedCategory = catId;
    renderEditCategoryGrid();
}

function setEditCurrentTime() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    document.getElementById('editTimeInput').value = h + ':' + m + ':' + s;
}

async function handleEditSave() {
    const amountStr = document.getElementById('editAmountInput').value.trim();
    const remark = document.getElementById('editRemarkInput').value.trim();
    const date = document.getElementById('editDateInput').value;
    const time = document.getElementById('editTimeInput').value || '00:00:00';
    
    if (!amountStr) { showToast('请输入金额'); return; }
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) { showToast('请输入有效金额'); return; }
    if (!_editSelectedCategory) { showToast('请选择分类'); return; }
    if (!date) { showToast('请选择日期'); return; }
    
    // 查找分类名
    const cats = await getCategories(_editRecordType);
    const cat = cats.find(c => c.id === _editSelectedCategory);
    if (!cat) { showToast('分类不存在'); return; }
    
    try {
        // 因为 IndexedDB 是 keyPath 存储，需要先删除再新增
        await deleteRecord(_editRecordId);
        
        const newRecord = {
            id: _editRecordId,
            amount: Math.round(amount * 100) / 100,
            type: _editRecordType,
            categoryId: cat.id,
            categoryName: cat.name,
            categoryIcon: cat.icon,
            remark: remark,
            date: date,
            time: time,
            datetime: date + 'T' + time,
            month: date.substring(0, 7),
            createdAt: new Date().toISOString()
        };
        
        await saveRecord(newRecord);
        showToast('✅ 已更新');
        closeEditDialog();
        await refreshAll();
    } catch (e) {
        showToast('❌ 更新失败');
        console.error(e);
    }
}

async function deleteFromEdit() {
    if (!_editRecordId) return;
    if (!confirm('确定删除这条记录吗？')) return;
    try {
        await deleteRecord(_editRecordId);
        showToast('已删除');
        closeEditDialog();
        await refreshAll();
        if (currentTab === 'stats') renderStats();
    } catch (e) {
        showToast('删除失败');
    }
}

function fillAIExample(el) {
    document.getElementById('aiInput').value = el.textContent;
}

async function handleParseAI() {
    const text = document.getElementById('aiInput').value.trim();
    if (!text) { showToast('请输入记账描述'); return; }
    
    try {
        showToast('🤖 AI解析中...');
        
        // 使用 ai-parser.js 中的专业解析器
        const result = await parseAIText(text);
        
        // 构建记录并直接保存
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const timeStr = String(now.getHours()).padStart(2,'0') + ':' +
                        String(now.getMinutes()).padStart(2,'0') + ':' +
                        String(now.getSeconds()).padStart(2,'0');
        
        const record = {
            amount: result.amount,
            type: result.type,
            categoryId: result.categoryId,
            categoryName: result.categoryName,
            categoryIcon: result.categoryIcon || 'fa-tag',
            remark: result.remark || text,
            date: dateStr,
            time: timeStr,
            datetime: dateStr + 'T' + timeStr,
            month: dateStr.substring(0, 7),
            createdAt: now.toISOString()
        };
        
        await saveRecord(record);
        closeAIDialog();
        showToast(`✅ AI记账成功！${record.categoryName} ¥${record.amount.toFixed(2)}`);
        resetAddForm();
        await refreshAll();
    } catch (e) {
        showToast('❌ ' + e.message);
        console.error(e);
    }
}

// ===== 统计 =====
function updateStatsMonth() {
    const sel = document.getElementById('statsMonth');
    const now = new Date();
    let html = '';
    for (let i = 0; i < 12; i++) {
        const m = now.getMonth() + 1 - i;
        const y = m <= 0 ? now.getFullYear() - 1 : now.getFullYear();
        const month = m <= 0 ? m + 12 : m;
        html += `<option value="${y}-${String(month).padStart(2,'0')}" ${i===0?'selected':''}>${y}年${String(month).padStart(2,'0')}月</option>`;
    }
    sel.innerHTML = html;
}

async function renderStats() {
    const sel = document.getElementById('statsMonth');
    const [year, month] = sel.value.split('-').map(Number);
    const records = await getRecordsByMonth(year, month) || [];
    
    let exp = 0, inc = 0;
    records.forEach(r => {
        if (r.type === 'expense') exp += r.amount;
        else inc += r.amount;
    });
    
    document.getElementById('statsExpense').textContent = `¥${exp.toFixed(0)}`;
    document.getElementById('statsIncome').textContent = `¥${inc.toFixed(0)}`;
    document.getElementById('statsCount').textContent = records.length;
    
    // 渲染支出分布图
    renderChart('expense', records);
    // 渲染收入分布图
    renderChart('income', records);
}

function renderChart(type, records) {
    const containerId = type === 'expense' ? 'chartExpenseContainer' : 'chartIncomeContainer';
    const container = document.getElementById(containerId);
    
    const filtered = records.filter(r => r.type === type);
    if (filtered.length === 0) {
        container.innerHTML = `<div class="empty-state"><i class="fas fa-chart-pie"></i><p>本月暂无${type === 'expense' ? '支出' : '收入'}数据</p></div>`;
        return;
    }
    
    // 按分类汇总
    const summary = {};
    filtered.forEach(r => {
        if (!summary[r.categoryId]) {
            summary[r.categoryId] = { categoryId: r.categoryId, categoryName: r.categoryName, total: 0, count: 0 };
        }
        summary[r.categoryId].total += r.amount;
        summary[r.categoryId].count++;
    });
    
    const items = Object.values(summary).sort((a, b) => b.total - a.total);
    const maxTotal = items[0].total || 1;
    
    let html = '';
    items.forEach(item => {
        const colors = getCategoryColor(item.categoryId);
        const pct = (item.total / maxTotal) * 100;
        const color = type === 'expense' ? colors.color : '#27AE60';
        html += `<div class="chart-item">
            <div class="chart-category">${item.categoryName}</div>
            <div class="chart-bar-bg">
                <div class="chart-bar-fill" style="width:${pct}%;background:${color}"></div>
            </div>
            <div class="chart-amount">¥${item.total.toFixed(0)}</div>
        </div>`;
    });
    container.innerHTML = html;
}

function switchChartTab(type) {
    document.querySelectorAll('.chart-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.chart === type);
    });
    document.getElementById('chartExpenseContainer').style.display = type === 'expense' ? '' : 'none';
    document.getElementById('chartIncomeContainer').style.display = type === 'income' ? '' : 'none';
}

// ===== 设置 =====
function renderSettings() {
    renderThemeGrid();
    renderBudgetSettings();
    renderCategoryManagement();
}

// ===== 主题 =====
function renderThemeGrid() {
    const grid = document.getElementById('themeGrid');
    const themes = [
        { id: 'blue', name: '蓝色', color: '#4A90D9' },
        { id: 'green', name: '绿色', color: '#27AE60' },
        { id: 'purple', name: '紫色', color: '#8E44AD' },
        { id: 'orange', name: '橙色', color: '#E67E22' },
        { id: 'rose', name: '玫瑰', color: '#E84393' },
        { id: 'dark', name: '暗黑', color: '#2C2F36' }
    ];
    
    getSetting('theme').then(current => {
        getSetting('customBackground').then(bg => {
            let html = '';
            themes.forEach(t => {
                const active = t.id === current ? 'active' : '';
                html += `<div class="theme-option ${active}" style="background:${t.color}" onclick="changeTheme('${t.id}')" title="${t.name}"><span class="check">&#10003;</span></div>`;
            });
            
            // 自定义背景
            const bgActive = current === 'custom' ? 'active' : '';
            html += `<div class="theme-option ${bgActive}" onclick="uploadCustomBg()" title="自定义背景" style="display:flex;align-items:center;justify-content:center;background:#eee;border:2px dashed #ccc;font-size:24px;color:#999">`;
            if (bg && bg.dataUrl) {
                html += `<div style="width:100%;height:100%;border-radius:9px;background-image:url(${bg.dataUrl});background-size:cover;background-position:center;"></div>`;
            } else {
                html += '&#128247;';
            }
            html += '<span class="check">&#10003;</span></div>';
            grid.innerHTML = html;
        });
    });
}

async function changeTheme(id) {
    await saveSetting('theme', id);
    if (id !== 'custom') {
        document.querySelector('#app').style.background = '';
    }
    applyTheme(id);
    renderThemeGrid();
    showToast('主题已切换');
}

function applyTheme(id) {
    document.body.className = document.body.className.split(' ').filter(c => !c.startsWith('theme-')).join(' ');
    if (id === 'custom') { document.body.classList.add('theme-custom'); loadCustomBg(); }
    else { document.body.classList.add('theme-' + id); }
}

function loadCustomBg() {
    getSetting('customBackground').then(bg => {
        if (bg && bg.dataUrl) {
            const app = document.querySelector('#app');
            app.style.background = `linear-gradient(rgba(255,255,255,0.4),rgba(255,255,255,0.4)),url(${bg.dataUrl})`;
            app.style.backgroundSize = bg.bgSize || 'cover';
            app.style.backgroundAttachment = 'fixed';
            app.style.backgroundPosition = 'center';
        }
    }).catch(() => {});
}

function uploadCustomBg() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = function(e) {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) { showToast('图片需小于2MB'); return; }
        const reader = new FileReader();
        reader.onload = function(event) {
            const dataUrl = event.target.result;
            saveSetting('customBackground', { dataUrl, name: file.name, bgSize: 'cover' }).then(() => {
                saveSetting('theme', 'custom').then(() => {
                    const app = document.querySelector('#app');
                    app.style.background = `linear-gradient(rgba(255,255,255,0.4),rgba(255,255,255,0.4)),url(${dataUrl})`;
                    app.style.backgroundSize = 'cover';
                    app.style.backgroundAttachment = 'fixed';
                    app.style.backgroundPosition = 'center';
                    document.body.className = document.body.className.split(' ').filter(c => !c.startsWith('theme-')).join(' ');
                    document.body.classList.add('theme-custom');
                    renderThemeGrid();
                    showToast('自定义背景已应用！');
                });
            });
        };
        reader.readAsDataURL(file);
    };
    input.click();
}

function adjustBgSize(size) {
    getSetting('customBackground').then(bg => {
        if (!bg || !bg.dataUrl) { showToast('请先设置背景图片'); return; }
        bg.bgSize = size;
        saveSetting('customBackground', bg).then(() => {
            const app = document.querySelector('#app');
            app.style.background = `linear-gradient(rgba(255,255,255,0.4),rgba(255,255,255,0.4)),url(${bg.dataUrl})`;
            app.style.backgroundSize = size;
            app.style.backgroundAttachment = 'fixed';
            app.style.backgroundPosition = 'center';
            showToast(`背景调整为: ${size}`);
        });
    });
}

function clearCustomBg() {
    if (!confirm('清除自定义背景?')) return;
    saveSetting('customBackground', null).then(() => {
        document.querySelector('#app').style.background = '';
        changeTheme('blue');
        showToast('背景已清除');
    });
}

// ===== 预算 =====
async function renderBudgetSettings() {
    const container = document.getElementById('budgetList');
    const budgets = await getBudgets();
    if (!budgets || budgets.length === 0) {
        container.innerHTML = '<p style="color:var(--text-secondary);font-size:13px;padding:8px;">还没有设置预算，点击下方按钮添加</p>';
        return;
    }
    let html = '';
    budgets.forEach(b => {
        html += `<div class="budget-edit-item">
            <span class="budget-name">${b.categoryName}</span>
            <span style="font-size:12px;color:var(--text-secondary)">预算:</span>
            <input type="number" class="budget-input" value="${b.budget}" onchange="updateBudget('${b.categoryId}',this.value)" min="0" step="100">
            <span style="font-size:12px;color:var(--text-secondary)">元</span>
            <button class="budget-delete" onclick="removeBudget('${b.categoryId}')"><i class="fas fa-times"></i></button>
        </div>`;
    });
    container.innerHTML = html;
}

async function updateBudget(id, val) {
    const amt = parseFloat(val);
    if (isNaN(amt) || amt < 0) return;
    const cats = await getCategories('expense');
    const cat = cats.find(c => c.id === id);
    await saveBudget({ categoryId: id, categoryName: cat ? cat.name : id, budget: amt });
    showToast('预算已更新');
}

async function removeBudget(id) {
    await deleteBudget(id);
    showToast('已删除');
    renderBudgetSettings();
}

async function addBudgetCat() {
    const cats = await getCategories('expense');
    const budgets = await getBudgets();
    const existing = {};
    (budgets || []).forEach(b => existing[b.categoryId] = true);
    const avail = cats.filter(c => !existing[c.id]);
    if (avail.length === 0) { showToast('所有分类已有预算'); return; }
    await saveBudget({ categoryId: avail[0].id, categoryName: avail[0].name, budget: 1000 });
    showToast(`已为"${avail[0].name}"设置预算`);
    renderBudgetSettings();
}

// ===== 分类管理 =====
async function renderCategoryManagement() {
    const container = document.getElementById('categoryManageList');
    const cats = await getCategories('expense');
    const defaultIds = ['food','transport','shopping','entertainment','housing','medical','other'];
    let html = '';
    cats.forEach(c => {
        const isDef = defaultIds.includes(c.id);
        const colors = getCategoryColor(c.id);
        html += `<div class="category-manage-item">
            <span class="cat-icon"><i class="fas ${c.icon || CATEGORY_ICONS[c.id] || 'fa-tag'}" style="color:${colors.color}"></i></span>
            <span class="cat-name">${c.name}</span>
            <span style="font-size:11px;color:var(--text-secondary)">${isDef ? '默认' : '自定义'}</span>
            ${!isDef ? `<button class="cat-delete" onclick="deleteCustomCat('${c.id}')"><i class="fas fa-trash"></i></button>` : ''}
        </div>`;
    });
    container.innerHTML = html;
}

async function addNewCat() {
    const name = prompt('请输入新分类名称：');
    if (!name || !name.trim()) return;
    await addCategory({ id: `c_${Date.now()}`, name: name.trim(), icon: 'fa-tag', type: 'expense' });
    showToast(`已添加: ${name}`);
    renderCategoryManagement();
    await renderCategoryGrid();
}

async function deleteCustomCat(id) {
    if (!confirm('确定删除?')) return;
    await deleteCategory(id);
    showToast('已删除');
    renderCategoryManagement();
    await renderCategoryGrid();
}

// ===== 数据管理 =====
async function exportData() {
    try {
        const data = await exportAllData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `三宝记账_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('✅ 数据已导出');
    } catch (e) { showToast('导出失败'); }
}

async function importData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async function(e) {
        const file = e.target.files[0];
        if (!file) return;
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            if (!data.records || !data.categories) { showToast('文件格式不对'); return; }
            if (!confirm('导入将覆盖现有所有数据，确定继续吗？')) return;
            await importData(data);
            showToast('导入成功');
            await refreshAll();
            if (currentTab === 'stats') renderStats();
        } catch (e) { showToast('文件格式错误'); }
    };
    input.click();
}

async function clearAllData() {
    if (!confirm('确定清除所有数据？')) return;
    if (!confirm('再次确认？')) return;
    try {
        await clearAllData();
        showToast('数据已清除');
        await refreshAll();
        renderSettings();
        if (currentTab === 'stats') renderStats();
    } catch (e) { showToast('清除失败'); }
}

function syncData() {
    showToast('🔄 同步功能开发中...');
}

// ===== Toast =====
function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    if (t._timer) clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 3000);
}

// ===== 图片OCR识别 =====
function triggerOCRUpload() {
    document.getElementById('ocrFileInput').click();
}

async function handleOCRImage(input) {
    const file = input.files[0];
    if (!file) return;
    
    // 显示预览
    const preview = document.getElementById('ocrPreview');
    const img = document.getElementById('ocrPreviewImg');
    const status = document.getElementById('ocrStatus');
    
    const reader = new FileReader();
    reader.onload = async function(e) {
        img.src = e.target.result;
        preview.style.display = 'block';
        status.textContent = '🤖 OCR识别中...';
        
        try {
            if (typeof Tesseract === 'undefined') {
                status.textContent = '❌ OCR引擎加载失败，请在联网环境下使用';
                return;
            }
            
            const result = await Tesseract.recognize(
                e.target.result,
                'chi_sim+eng',
                {
                    logger: m => {
                        if (m.status === 'recognizing text') {
                            const pct = Math.round(m.progress * 100);
                            status.textContent = `🤖 识别中... ${pct}%`;
                        }
                    }
                }
            );
            
            const text = result.data.text.trim();
            if (!text) {
                status.textContent = '❌ 没识别到文字，请重试';
                return;
            }
            
            // 把识别到的文字填入AI输入框
            const aiInput = document.getElementById('aiInput');
            aiInput.value = text;
            status.textContent = `✅ 识别完成！已填入 ${text.length} 个字符`;
            
            // 清除文件选择，下次可再选同一张
            input.value = '';
            
        } catch (err) {
            console.error('OCR错误:', err);
            status.textContent = '❌ 识别失败: ' + (err.message || '未知错误');
        }
    };
    reader.readAsDataURL(file);
}

// ===== 启动 =====
document.addEventListener('DOMContentLoaded', initApp);

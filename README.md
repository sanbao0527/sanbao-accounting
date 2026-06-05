# 三宝AI记账 App 📝

一个纯前端、零依赖的记账应用，数据存储在浏览器本地。

## 修改记录

### 2026-04-27 图片OCR识别记账

爸爸要求加入图片智能识别记账功能：
- ✅ AI记账对话框新增 **"拍照或上传图片识别"** 按钮
- ✅ 调用 Tesseract.js 在浏览器本地进行 OCR 识别（中文+英文）
- ✅ 识别出的文字自动填入 AI 输入框
- ✅ 再用 AI 解析器自动分类记账
- ✅ 显示识别进度和预览图
- ✅ 手机端支持拍照（`capture="environment"`）和从相册选取
- ✅ 纯前端，数据不上传任何服务器

爸爸要求：
- ✅ 记账记录按日期分组展示
- ✅ 日期标题放在左上角（"今天"、"昨天"、"X月X日 周X"）
- ✅ 右上角显示该日的总支出和总收入
- ✅ 点击任意记录可进入编辑弹窗，查看和修改金额、类型、分类、备注、时间
- ✅ 编辑弹窗中也支持删除该条记录
- ✅ 记录行整体可点击（不再需要小删除按钮）

### 2026-04-27 添加精确时间

爸爸要求：
- ✅ 记账时自动记录当前时分秒
- ✅ 可手动调整时间
- ✅ 首页每条记录显示时间
- ✅ 按时间排序（同一天内最新的在最上面）

爸爸反馈"显示已经保存，可是并没有记账记录"，排查并修复以下问题：

**问题1: AI记账按钮标签未闭合**
- HTML中 `ai-record-btn` 按钮缺少文本内容，只写了 `<button ...>` 没有闭合标签内的文字
- ✅ 已添加按钮文字：`<i class="fas fa-robot"></i> AI智能记账`

**问题2: handleParseAI 未调用 ai-parser.js 的专业解析器**
- `app.js` 中的 `handleParseAI` 函数自己写了简化版解析逻辑，没有调用 `ai-parser.js` 中更完善的 `parseAIText` 函数
- ✅ 已改为调用 `ai-parser.js` 中的专业解析器，支持更多关键词匹配

**问题3: HTML onclick 函数名与 JS 定义不匹配**
- HTML 调用 `addBudgetCategory()` 但 JS 定义的是 `addBudgetCat()`
- HTML 调用 `addNewCategory()` 但 JS 定义的是 `addNewCat()`
- ✅ 已统一函数名

**问题4: IndexedDB 在 file:// 协议下可能受限**
- 某些浏览器限制 `file://` 协议下的 IndexedDB，导致数据保存后"消失"
- ✅ **关键修复**: 重写 `database.js`，新增 `localStorage` 作为双保险存储
  - 自动检测浏览器环境，`file://` 协议下自动使用 localStorage
  - IndexedDB + localStorage 双写（IndexedDB 正常时）
  - IndexedDB 不可用时自动降级到 localStorage
  - 所有数据操作两种存储都支持

**问题5: 数据存储一致性**
- 原来 saveRecord 成功后没有同步到 localStorage
- ✅ 新增 `syncToLocalStorage` 自动同步机制，每次写入后自动同步到 localStorage

### 如何查看数据

打开浏览器 DevTools (F12):
- **Application > Storage > Local Storage** → 键名 `sanbao_accounting_*`
- **Application > Storage > IndexedDB** → `SanbaoAccountingDB`

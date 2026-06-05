/* ==========================================
   三宝AI记账 - AI智能解析器
   ==========================================
   这个文件包含"AI智能记账"的核心逻辑。
   你在对话框输入"中午吃饭花了28块"，
   这段代码会智能解析出：
   - 金额: 28
   - 分类: 餐饮
   - 类型: 支出
   - 备注: 中午吃饭
   ========================================== */

/**
 * 分类关键词映射表
 * 把日常用语映射到对应的分类
 */
const CATEGORY_KEYWORDS = {
    // === 餐饮 ===
    'food': [
        '吃饭', '早餐', '午餐', '晚餐', '宵夜', '外卖', '快餐',
        '餐厅', '饭店', '食堂', '火锅', '烧烤', '奶茶', '咖啡',
        '面包', '水果', '零食', '饮料', '买菜', '下馆子',
        '麦当劳', '肯德基', '星巴克', '海底捞', '沙县', '兰州拉面',
        '泡面', '夜宵', '点心', '甜品', '冰淇淋', '肯德基',
        '米线', '面条', '盖饭', '炒菜', '小龙虾', '炸鸡'
    ],
    // === 交通 ===
    'transport': [
        '打车', '出租车', '滴滴', '公交', '地铁', '火车', '高铁',
        '飞机', '机票', '加油', '停车', '过路费', '打车费',
        '车票', '交通', '单车', '共享单车', '骑车', '轮渡',
        '顺风车', '租车', '养路费', '年检', '充电', '新能源',
        '高铁票', '动车', '特价机票'
    ],
    // === 购物 ===
    'shopping': [
        '衣服', '鞋子', '包包', '网购', '淘宝', '京东', '拼多多',
        '商场', '超市', '便利店', '日用', '化妆品', '护肤品',
        '购物', '买', '花了', '消费', '下单', '快递', '包裹',
        '数码', '手机', '电脑', '耳机', '充电宝', '家电',
        '家具', '床上用品', '买菜'  // 买菜同时映射到餐饮和购物
    ],
    // === 娱乐 ===
    'entertainment': [
        '电影', '观影', 'KTV', '唱歌', '游戏', '充值', '手游',
        '演出', '演唱会', '门票', '游乐园', '景点', '旅游',
        '酒店', '民宿', '旅行', '机票', '度假', '露营',
        '健身', '游泳', '打球', '羽毛球', '篮球', '瑜伽',
        '视频会员', '会员', '音乐', '网易云', '腾讯视频', '爱奇艺',
        '直播', '打赏', '玩具', '桌游', '密室'
    ],
    // === 住房 ===
    'housing': [
        '房租', '租金', '物业', '水电', '水费', '电费', '燃气',
        '煤气', '网费', '宽带', '维修', '装修', '家具',
        '房贷', '按揭', '首付', '中介费', '取暖', '暖气',
        '卫生纸', '垃圾袋', '洗衣粉', '日用品'  // 部分日用品也归住房
    ],
    // === 医疗 ===
    'medical': [
        '看病', '医院', '诊所', '药店', '买药', '体检',
        '医保', '挂号', '检查', '化验', '手术', '住院',
        '牙科', '口腔', '眼科', '配眼镜', '中医', '中药',
        '疫苗', '核酸检测', '保险', '医疗保险'
    ],
    // === 工资（收入） ===
    'salary': [
        '工资', '薪水', '月薪', '发工资', '发薪', '薪水到账',
        '工资到账', '收入', '收到', '银行', '转账', '汇款'
    ],
    // === 奖金（收入） ===
    'bonus': [
        '奖金', '年终', '绩效', '补贴', '津贴', '提成',
        '分红', '红包', '压岁钱', '礼金', '份子钱'
    ],
    // === 投资（收入） ===
    'investment': [
        '利息', '理财', '基金', '股票', '收益', '盈利',
        '分红', '租金收入', '副业', '兼职', '稿费'
    ]
};

/**
 * 金额提取正则表达式
 * 能识别多种写法：
 *  - "28块"、"28元"、"28块钱"
 *  - "¥28"、"28元" 
 *  - "28"（纯数字）
 *  - "28.5"（小数）
 *  - "花了28"、"用了28"
 */
const AMOUNT_PATTERNS = [
    /花了?\s*([\d,.]+)\s*(块|元|块钱?)/,
    /用了?\s*([\d,.]+)\s*(块|元|块钱?)/,
    /付了?\s*([\d,.]+)\s*(块|元|块钱?)/,
    /([\d,.]+)\s*(块|元|块钱?)/,
    /¥\s*([\d,.]+)/,
    /([\d,.]+)\s*元/,
    /收入?\s*([\d,.]+)/,
    /收到\s*([\d,.]+)/
];

/**
 * 判断是否是"收入"类描述
 */
const INCOME_KEYWORDS = [
    '工资', '发工资', '薪水', '奖金', '收入', '收到',
    '理财收益', '利息', '基金', '股票', '盈利', '兼职',
    '稿费', '红包', '压岁钱', '礼金', '分红', '提成',
    '津贴', '补贴', '转账', '汇款', '到账', '加薪'
];

/**
 * 判断是否为收入类型
 */
function isIncome(text) {
    return INCOME_KEYWORDS.some(k => text.includes(k));
}

/**
 * 从文本中提取金额
 * 返回第一个匹配到的金额（元），如果没找到返回 null
 */
function extractAmount(text) {
    // 先尝试从各种模式中提取
    for (const pattern of AMOUNT_PATTERNS) {
        const match = text.match(pattern);
        if (match) {
            // 去掉逗号再转为数字
            const numStr = match[1].replace(/,/g, '');
            const amount = parseFloat(numStr);
            if (!isNaN(amount) && amount > 0) {
                return amount;
            }
        }
    }
    
    // 如果上面没匹配到，尝试找纯数字（必须和"钱"相关）
    const numMatch = text.match(/(\d+\.?\d*)/);
    if (numMatch) {
        const amount = parseFloat(numMatch[1]);
        // 必须有金额上下文（花了、用了、付了等）
        if (text.match(/(花|用|付|￥|¥)\s*\d/) && amount > 0) {
            return amount;
        }
    }
    
    return null;
}

/**
 * 根据文本内容智能匹配分类
 * 返回 { categoryId, categoryName, icon }
 */
function matchCategory(text, type) {
    const isExpense = type === 'expense';
    
    // 如果是收入，在收入分类里匹配
    if (!isExpense) {
        if (text.includes('工资') || text.includes('月薪') || text.includes('发工资')) {
            return { categoryId: 'salary', type: 'income' };
        }
        if (text.includes('奖金') || text.includes('年终') || text.includes('红包') || text.includes('提成')) {
            return { categoryId: 'bonus', type: 'income' };
        }
        if (text.includes('理财') || text.includes('基金') || text.includes('股票') || text.includes('利息')) {
            return { categoryId: 'investment', type: 'income' };
        }
        return { categoryId: 'other-income', type: 'income' };
    }
    
    // 支出分类匹配——计算每个分类的匹配分数
    let bestMatch = { categoryId: 'other', score: 0 };
    
    for (const [catId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        // 跳过收入分类
        if (['salary', 'bonus', 'investment'].includes(catId)) continue;
        
        let score = 0;
        for (const keyword of keywords) {
            if (text.includes(keyword)) {
                // 关键词越长，匹配越精确
                score += keyword.length;
            }
        }
        
        if (score > bestMatch.score) {
            bestMatch = { categoryId: catId, score };
        }
    }
    
    return { categoryId: bestMatch.categoryId, type: 'expense' };
}

/**
 * 从分类ID获取显示名称和图标
 * 先尝试从数据库中获取，如果获取失败用默认值
 */
async function getCategoryInfo(categoryId, type) {
    try {
        const categories = await getCategories(type);
        const cat = categories.find(c => c.id === categoryId);
        if (cat) return cat;
    } catch (e) {
        // 数据库查询失败用默认值
    }
    
    // 默认映射（数据库还没加载好时的备选）
    const defaultMap = {
        'food': { name: '餐饮', icon: 'fa-utensils' },
        'transport': { name: '交通', icon: 'fa-bus' },
        'shopping': { name: '购物', icon: 'fa-shopping-bag' },
        'entertainment': { name: '娱乐', icon: 'fa-film' },
        'housing': { name: '住房', icon: 'fa-home' },
        'medical': { name: '医疗', icon: 'fa-hospital' },
        'other': { name: '其他', icon: 'fa-ellipsis-h' },
        'salary': { name: '工资', icon: 'fa-briefcase' },
        'bonus': { name: '奖金', icon: 'fa-gift' },
        'investment': { name: '投资', icon: 'fa-chart-line' },
        'other-income': { name: '其他', icon: 'fa-ellipsis-h' }
    };
    
    return defaultMap[categoryId] || { name: categoryId, icon: 'fa-tag' };
}

/**
 * AI解析主函数
 * 输入："中午吃饭花了28块"
 * 输出：{
 *   amount: 28,
 *   type: 'expense',
 *   categoryId: 'food',
 *   categoryName: '餐饮',
 *   remark: '中午吃饭'
 * }
 */
async function parseAIText(text) {
    if (!text || text.trim().length === 0) {
        throw new Error('请输入记账描述');
    }
    
    text = text.trim();
    
    // 1. 提取金额
    const amount = extractAmount(text);
    if (!amount) {
        throw new Error('没找到金额信息，请输入类似"中午吃饭花了28块"');
    }
    
    // 2. 判断收支类型
    const type = isIncome(text) ? 'income' : 'expense';
    
    // 3. 匹配分类
    const match = matchCategory(text, type);
    const catInfo = await getCategoryInfo(match.categoryId, type);
    
    // 4. 提取备注（去掉金额和无关信息）
    let remark = text
        .replace(/\d+[.,]?\d*\s*(块|元|块钱?)/g, '')
        .replace(/花了?\s*|用了?\s*|付了?\s*/g, '')
        .replace(/¥\s*\d+[.,]?\d*/g, '')
        .replace(/^\s+|\s+$/g, '')
        .replace(/\s+/g, '');
    
    // 如果备注太短或为空，用原文本
    if (remark.length < 2) {
        remark = text;
    }
    
    return {
        amount: Math.round(amount * 100) / 100,
        type: type,
        categoryId: match.categoryId,
        categoryName: catInfo.name,
        categoryIcon: catInfo.icon,
        remark: remark.substring(0, 50)
    };
}

/**
 * 批量解析（一次输入多行）
 */
async function parseAITextBatch(text) {
    const lines = text.split('\n').filter(l => l.trim().length > 0);
    const results = [];
    const errors = [];
    
    for (const line of lines) {
        try {
            const result = await parseAIText(line.trim());
            results.push(result);
        } catch (e) {
            errors.push({ line, error: e.message });
        }
    }
    
    return { results, errors };
}

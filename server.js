const express = require('express');
const redis = require('redis');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const path = require('path');
const svgCaptcha = require('svg-captcha');

const app = express();
const PORT = 3000;

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Redis 客户端配置
const redisClient = redis.createClient({
    socket: {
        host: 'localhost',
        port: 6379,
        reconnectStrategy: (retries) => Math.min(retries * 50, 500)
    },
    // Redis密码配置
    password: '123456'
});

// Redis 连接处理
redisClient.on('error', (err) => {
    console.log('Redis Client Error:', err.message);
    if (err.message.includes('NOAUTH')) {
        console.log('提示：如果Redis设置了密码，请在server.js中配置password参数');
    }
});

redisClient.on('connect', () => {
    console.log('Redis 连接成功！');
});

redisClient.on('ready', () => {
    console.log('Redis 客户端准备就绪！');
});

redisClient.on('reconnecting', () => {
    console.log('Redis 正在重新连接...');
});

// 连接Redis并处理错误
async function connectRedis() {
    try {
        await redisClient.connect();
        console.log('Redis 连接建立成功');
    } catch (error) {
        console.error('Redis 连接失败:', error.message);
        if (error.message.includes('NOAUTH')) {
            console.log('\n=== Redis 认证错误解决方案 ===');
            console.log('1. 检查Redis是否设置了密码');
            console.log('2. 如果设置了密码，请在server.js中取消注释并配置password');
            console.log('3. 或者禁用Redis密码认证：');
            console.log('   - 编辑redis.conf文件');
            console.log('   - 注释掉 requirepass 行');
            console.log('   - 重启Redis服务');
            console.log('================================\n');
        } else if (error.message.includes('ECONNREFUSED')) {
            console.log('\n=== Redis 连接被拒绝 ===');
            console.log('请确保Redis服务正在运行：');
            console.log('Windows: redis-server');
            console.log('Linux/Mac: sudo systemctl start redis-server');
            console.log('========================\n');
        }
        process.exit(1);
    }
}

// 初始化Redis连接
connectRedis();

// 生成图片验证码
function generateImageCaptcha() {
    const captcha = svgCaptcha.create({
        size: 4,        // 验证码长度
        ignoreChars: '0o1il', // 排除容易混淆的字符
        noise: 2,       // 干扰线条数
        color: true,    // 彩色
        background: '#f0f0f0'
    });
    return captcha;
}

// 生成数学运算验证码
function generateMathCaptcha() {
    const num1 = Math.floor(Math.random() * 20) + 1;
    const num2 = Math.floor(Math.random() * 20) + 1;
    const operators = ['+', '-', '*'];
    const operator = operators[Math.floor(Math.random() * operators.length)];
    
    let question, answer;
    
    switch(operator) {
        case '+':
            question = `${num1} + ${num2} = ?`;
            answer = (num1 + num2).toString();
            break;
        case '-':
            // 确保结果为正数
            const larger = Math.max(num1, num2);
            const smaller = Math.min(num1, num2);
            question = `${larger} - ${smaller} = ?`;
            answer = (larger - smaller).toString();
            break;
        case '*':
            // 使用较小的数字避免结果过大
            const smallNum1 = Math.floor(Math.random() * 10) + 1;
            const smallNum2 = Math.floor(Math.random() * 10) + 1;
            question = `${smallNum1} × ${smallNum2} = ?`;
            answer = (smallNum1 * smallNum2).toString();
            break;
    }
    
    return { question, answer };
}

// API路由

// 1. 获取图片验证码
app.get('/api/captcha/image', async (req, res) => {
    try {
        // 生成图片验证码
        const captcha = generateImageCaptcha();
        const captchaId = uuidv4();
        
        // 存储到Redis，设置5分钟过期
        const key = `image_captcha:${captchaId}`;
        await redisClient.setEx(key, 300, captcha.text.toLowerCase()); // 300秒 = 5分钟
        
        console.log(`生成图片验证码 ID: ${captchaId}, 答案: ${captcha.text}`);
        
        res.json({
            success: true,
            captchaId: captchaId,
            captchaSvg: captcha.data,
            expiresIn: 300
        });
        
    } catch (error) {
        console.error('生成图片验证码错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 2. 获取数学运算验证码
app.get('/api/captcha/math', async (req, res) => {
    try {
        // 生成数学运算验证码
        const mathCaptcha = generateMathCaptcha();
        const captchaId = uuidv4();
        
        // 存储到Redis，设置5分钟过期
        const key = `math_captcha:${captchaId}`;
        await redisClient.setEx(key, 300, mathCaptcha.answer); // 300秒 = 5分钟
        
        console.log(`生成数学验证码 ID: ${captchaId}, 题目: ${mathCaptcha.question}, 答案: ${mathCaptcha.answer}`);
        
        res.json({
            success: true,
            captchaId: captchaId,
            question: mathCaptcha.question,
            expiresIn: 300
        });
        
    } catch (error) {
        console.error('生成数学验证码错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 3. 验证码登录
app.post('/api/login', async (req, res) => {
    try {
        const { captchaId, captchaAnswer, captchaType, username } = req.body;
        
        if (!captchaId || !captchaAnswer || !captchaType || !username) {
            return res.status(400).json({
                success: false,
                message: '请提供完整的登录信息'
            });
        }

        // 从Redis获取验证码答案
        const key = `${captchaType}_captcha:${captchaId}`;
        const storedAnswer = await redisClient.get(key);
        
        if (!storedAnswer) {
            return res.status(400).json({
                success: false,
                message: '验证码已过期或不存在'
            });
        }
        
        // 验证答案（不区分大小写）
        if (storedAnswer.toLowerCase() !== captchaAnswer.toLowerCase().trim()) {
            return res.status(400).json({
                success: false,
                message: '验证码错误'
            });
        }
        
        // 验证成功，删除验证码
        await redisClient.del(key);
        
        // 生成会话token
        const sessionToken = uuidv4();
        const sessionKey = `session:${sessionToken}`;
        
        // 存储会话信息，设置30分钟过期
        const sessionData = {
            username: username,
            loginTime: new Date().toISOString(),
            userId: `user_${Date.now()}`,
            captchaType: captchaType
        };
        
        await redisClient.setEx(sessionKey, 1800, JSON.stringify(sessionData)); // 1800秒 = 30分钟
        
        res.json({
            success: true,
            message: '登录成功',
            token: sessionToken,
            user: {
                username: username,
                userId: sessionData.userId,
                captchaType: captchaType
            }
        });
        
    } catch (error) {
        console.error('登录错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 4. 验证会话
app.get('/api/verify-session', async (req, res) => {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
            return res.status(401).json({
                success: false,
                message: '未提供token'
            });
        }
        
        const sessionKey = `session:${token}`;
        const sessionData = await redisClient.get(sessionKey);
        
        if (!sessionData) {
            return res.status(401).json({
                success: false,
                message: '会话已过期或无效'
            });
        }
        
        const userData = JSON.parse(sessionData);
        
        res.json({
            success: true,
            message: '会话有效',
            user: userData
        });
        
    } catch (error) {
        console.error('验证会话错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 5. 退出登录
app.post('/api/logout', async (req, res) => {
    try {
        const token = req.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
            return res.status(401).json({
                success: false,
                message: '未提供token'
            });
        }
        
        const sessionKey = `session:${token}`;
        await redisClient.del(sessionKey);
        
        res.json({
            success: true,
            message: '退出登录成功'
        });
        
    } catch (error) {
        console.error('退出登录错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 6. 获取Redis统计信息（用于学习观察）
app.get('/api/redis-stats', async (req, res) => {
    try {
        // 获取所有验证码相关的key
        const imageCaptchaKeys = await redisClient.keys('image_captcha:*');
        const mathCaptchaKeys = await redisClient.keys('math_captcha:*');
        const sessionKeys = await redisClient.keys('session:*');
        
        // 获取图片验证码统计
        const imageCaptchaStats = [];
        for (const key of imageCaptchaKeys) {
            const ttl = await redisClient.ttl(key);
            const value = await redisClient.get(key);
            imageCaptchaStats.push({
                key,
                value,
                ttl: ttl > 0 ? ttl : '永不过期'
            });
        }
        
        // 获取数学验证码统计
        const mathCaptchaStats = [];
        for (const key of mathCaptchaKeys) {
            const ttl = await redisClient.ttl(key);
            const value = await redisClient.get(key);
            mathCaptchaStats.push({
                key,
                value,
                ttl: ttl > 0 ? ttl : '永不过期'
            });
        }
        
        const sessionStats = [];
        for (const key of sessionKeys) {
            const ttl = await redisClient.ttl(key);
            const value = await redisClient.get(key);
            sessionStats.push({
                key,
                value: JSON.parse(value || '{}'),
                ttl: ttl > 0 ? ttl : '永不过期'
            });
        }
        
        res.json({
            success: true,
            data: {
                imageCaptchas: imageCaptchaStats,
                mathCaptchas: mathCaptchaStats,
                sessions: sessionStats,
                totalKeys: imageCaptchaKeys.length + mathCaptchaKeys.length + sessionKeys.length
            }
        });
        
    } catch (error) {
        console.error('获取Redis统计错误:', error);
        res.status(500).json({
            success: false,
            message: '服务器错误'
        });
    }
});

// 提供主页
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 启动服务器
app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
    console.log('请确保Redis服务已启动！');
});

// 优雅关闭
process.on('SIGINT', async () => {
    console.log('正在关闭服务器...');
    await redisClient.quit();
    process.exit(0);
});
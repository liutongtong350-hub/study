class RedisLoginDemo {
    constructor() {
        this.currentToken = '';
        this.currentCaptchaId = '';
        this.currentCaptchaType = 'image';
        this.init();
    }

    init() {
        this.bindEvents();
        this.checkExistingSession();
        this.addLog('系统初始化完成', 'info');
    }

    bindEvents() {
        // 验证码类型切换
        document.querySelectorAll('input[name="captchaType"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.currentCaptchaType = e.target.value;
                this.toggleCaptchaArea();
                this.resetCaptcha();
            });
        });

        // 获取验证码
        document.getElementById('getCaptchaBtn').addEventListener('click', () => {
            this.getCaptcha();
        });

        // 刷新图片验证码
        document.getElementById('refreshImageBtn').addEventListener('click', () => {
            if (this.currentCaptchaType === 'image') {
                this.getCaptcha();
            }
        });

        // 刷新数学验证码
        document.getElementById('refreshMathBtn').addEventListener('click', () => {
            if (this.currentCaptchaType === 'math') {
                this.getCaptcha();
            }
        });

        // 登录表单
        document.getElementById('loginFormMain').addEventListener('submit', (e) => {
            e.preventDefault();
            this.login();
        });

        // 验证码输入监听
        document.getElementById('imageCaptchaInput').addEventListener('input', () => {
            this.checkLoginButtonState();
        });

        document.getElementById('mathCaptchaInput').addEventListener('input', () => {
            this.checkLoginButtonState();
        });

        document.getElementById('username').addEventListener('input', () => {
            this.checkLoginButtonState();
        });

        // 退出登录
        document.getElementById('logoutBtn').addEventListener('click', () => {
            this.logout();
        });

        // 刷新会话
        document.getElementById('refreshBtn').addEventListener('click', () => {
            this.verifySession();
        });

        // 刷新Redis状态
        document.getElementById('refreshStatsBtn').addEventListener('click', () => {
            this.refreshRedisStats();
        });
    }

    toggleCaptchaArea() {
        const imageArea = document.getElementById('imageCaptchaArea');
        const mathArea = document.getElementById('mathCaptchaArea');
        
        if (this.currentCaptchaType === 'image') {
            imageArea.style.display = 'block';
            mathArea.style.display = 'none';
        } else {
            imageArea.style.display = 'none';
            mathArea.style.display = 'block';
        }
    }

    resetCaptcha() {
        this.currentCaptchaId = '';
        document.getElementById('imageCaptchaInput').value = '';
        document.getElementById('mathCaptchaInput').value = '';
        document.getElementById('captchaImage').innerHTML = '点击"获取验证码"生成图片验证码';
        document.getElementById('mathQuestion').innerHTML = '点击"获取验证码"生成数学题';
        this.updateCaptchaStatus('', '');
        this.checkLoginButtonState();
    }

    checkLoginButtonState() {
        const username = document.getElementById('username').value.trim();
        const loginBtn = document.getElementById('loginBtn');
        
        let captchaFilled = false;
        if (this.currentCaptchaType === 'image') {
            captchaFilled = document.getElementById('imageCaptchaInput').value.trim().length > 0;
        } else {
            captchaFilled = document.getElementById('mathCaptchaInput').value.trim().length > 0;
        }
        
        loginBtn.disabled = !(username && captchaFilled && this.currentCaptchaId);
    }

    async getCaptcha() {
        try {
            this.addLog(`正在获取${this.currentCaptchaType === 'image' ? '图片' : '数学'}验证码...`, 'info');
            
            const response = await fetch(`/api/captcha/${this.currentCaptchaType}`);
            const result = await response.json();

            if (result.success) {
                this.currentCaptchaId = result.captchaId;
                
                if (this.currentCaptchaType === 'image') {
                    document.getElementById('captchaImage').innerHTML = result.captchaSvg;
                    this.addLog('图片验证码生成成功', 'success');
                } else {
                    document.getElementById('mathQuestion').innerHTML = result.question;
                    this.addLog(`数学题生成成功: ${result.question}`, 'success');
                }
                
                this.updateCaptchaStatus('验证码已生成，请输入答案', 'info');
                this.checkLoginButtonState();
            } else {
                this.addLog(`获取验证码失败: ${result.message}`, 'error');
                this.updateCaptchaStatus('获取验证码失败', 'error');
            }
        } catch (error) {
            this.addLog(`网络错误: ${error.message}`, 'error');
            this.updateCaptchaStatus('网络错误', 'error');
        }
    }

    updateCaptchaStatus(message, type) {
        const statusElement = document.getElementById('captchaStatus');
        statusElement.textContent = message;
        statusElement.className = `captcha-status ${type}`;
        
        if (!message) {
            statusElement.className = 'captcha-status';
        }
    }

    async login() {
        const username = document.getElementById('username').value.trim();
        let captchaAnswer = '';
        
        if (this.currentCaptchaType === 'image') {
            captchaAnswer = document.getElementById('imageCaptchaInput').value.trim();
        } else {
            captchaAnswer = document.getElementById('mathCaptchaInput').value.trim();
        }
        
        if (!username) {
            this.addLog('请输入用户名', 'error');
            this.updateCaptchaStatus('请输入用户名', 'error');
            return;
        }

        if (!captchaAnswer) {
            this.addLog('请输入验证码答案', 'error');
            this.updateCaptchaStatus('请输入验证码答案', 'error');
            return;
        }

        if (!this.currentCaptchaId) {
            this.addLog('请先获取验证码', 'error');
            this.updateCaptchaStatus('请先获取验证码', 'error');
            return;
        }

        try {
            this.addLog('正在验证登录...', 'info');
            this.updateCaptchaStatus('正在验证...', 'info');
            
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    captchaId: this.currentCaptchaId,
                    captchaAnswer: captchaAnswer,
                    captchaType: this.currentCaptchaType,
                    username: username
                })
            });

            const result = await response.json();

            if (result.success) {
                this.currentToken = result.token;
                localStorage.setItem('authToken', result.token);
                this.addLog('登录成功！', 'success');
                this.updateCaptchaStatus('登录成功！', 'success');
                this.showUserPanel(result.user);
            } else {
                this.addLog(`登录失败: ${result.message}`, 'error');
                this.updateCaptchaStatus(`登录失败: ${result.message}`, 'error');
                // 验证失败后重新获取验证码
                this.resetCaptcha();
            }
        } catch (error) {
            this.addLog(`网络错误: ${error.message}`, 'error');
            this.updateCaptchaStatus('网络错误', 'error');
        }
    }

    async logout() {
        try {
            this.addLog('正在退出登录...', 'info');
            
            const response = await fetch('/api/logout', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.currentToken}`
                }
            });

            const result = await response.json();
            
            if (result.success) {
                this.addLog('退出登录成功', 'success');
            } else {
                this.addLog(`退出失败: ${result.message}`, 'error');
            }
        } catch (error) {
            this.addLog(`网络错误: ${error.message}`, 'error');
        } finally {
            this.clearSession();
            this.showLoginForm();
        }
    }

    async verifySession() {
        if (!this.currentToken) {
            this.addLog('没有有效的会话token', 'error');
            return;
        }

        try {
            this.addLog('正在验证会话...', 'info');
            
            const response = await fetch('/api/verify-session', {
                headers: {
                    'Authorization': `Bearer ${this.currentToken}`
                }
            });

            const result = await response.json();

            if (result.success) {
                this.addLog('会话验证成功', 'success');
                this.updateUserInfo(result.user);
            } else {
                this.addLog(`会话验证失败: ${result.message}`, 'error');
                this.clearSession();
                this.showLoginForm();
            }
        } catch (error) {
            this.addLog(`网络错误: ${error.message}`, 'error');
        }
    }

    async refreshRedisStats() {
        try {
            this.addLog('正在获取Redis状态...', 'info');
            
            const response = await fetch('/api/redis-stats');
            const result = await response.json();

            if (result.success) {
                this.displayRedisStats(result.data);
                this.addLog('Redis状态更新成功', 'success');
            } else {
                this.addLog(`获取Redis状态失败: ${result.message}`, 'error');
            }
        } catch (error) {
            this.addLog(`网络错误: ${error.message}`, 'error');
        }
    }

    displayRedisStats(data) {
        const container = document.getElementById('redisStats');
        let html = `<h4>总计 ${data.totalKeys} 个键</h4>`;

        if (data.imageCaptchas.length > 0) {
            html += '<h5>🖼️ 图片验证码数据:</h5>';
            data.imageCaptchas.forEach(item => {
                html += `
                    <div class="stat-item">
                        <h4>${item.key}</h4>
                        <p><strong>答案:</strong> ${item.value}</p>
                        <p><strong>剩余时间:</strong> ${item.ttl}秒</p>
                    </div>
                `;
            });
        }

        if (data.mathCaptchas.length > 0) {
            html += '<h5>🔢 数学验证码数据:</h5>';
            data.mathCaptchas.forEach(item => {
                html += `
                    <div class="stat-item">
                        <h4>${item.key}</h4>
                        <p><strong>答案:</strong> ${item.value}</p>
                        <p><strong>剩余时间:</strong> ${item.ttl}秒</p>
                    </div>
                `;
            });
        }

        if (data.sessions.length > 0) {
            html += '<h5>👤 会话数据:</h5>';
            data.sessions.forEach(item => {
                html += `
                    <div class="stat-item">
                        <h4>${item.key}</h4>
                        <p><strong>用户:</strong> ${item.value.username}</p>
                        <p><strong>验证码类型:</strong> ${item.value.captchaType === 'image' ? '图片验证码' : '数学运算'}</p>
                        <p><strong>登录时间:</strong> ${new Date(item.value.loginTime).toLocaleString()}</p>
                        <p><strong>剩余时间:</strong> ${item.ttl}秒</p>
                    </div>
                `;
            });
        }

        if (data.totalKeys === 0) {
            html += '<p>Redis中暂无相关数据</p>';
        }

        container.innerHTML = html;
    }

    showLoginForm() {
        document.getElementById('loginForm').style.display = 'block';
        document.getElementById('userPanel').style.display = 'none';
        
        // 清空表单
        document.getElementById('username').value = '';
        document.getElementById('imageCaptchaInput').value = '';
        document.getElementById('mathCaptchaInput').value = '';
        this.resetCaptcha();
    }

    showUserPanel(user) {
        document.getElementById('loginForm').style.display = 'none';
        document.getElementById('userPanel').style.display = 'block';
        this.updateUserInfo(user);
    }

    updateUserInfo(user) {
        const userInfo = document.getElementById('userInfo');
        const captchaTypeText = user.captchaType === 'image' ? '图片验证码' : '数学运算验证码';
        userInfo.innerHTML = `
            <p><strong>用户名:</strong> ${user.username}</p>
            <p><strong>用户ID:</strong> ${user.userId}</p>
            <p><strong>验证方式:</strong> ${captchaTypeText}</p>
            <p><strong>登录时间:</strong> ${user.loginTime ? new Date(user.loginTime).toLocaleString() : '刚刚'}</p>
            <p><strong>会话状态:</strong> <span style="color: #51cf66;">✓ 已登录</span></p>
        `;
    }

    clearSession() {
        this.currentToken = '';
        localStorage.removeItem('authToken');
    }

    checkExistingSession() {
        const token = localStorage.getItem('authToken');
        if (token) {
            this.currentToken = token;
            this.verifySession();
        }
    }

    addLog(message, type = 'info') {
        const logContainer = document.getElementById('logContainer');
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        logEntry.textContent = `[${timestamp}] ${message}`;
        
        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;
        
        // 保持最多50条日志
        const entries = logContainer.querySelectorAll('.log-entry');
        if (entries.length > 50) {
            entries[0].remove();
        }
    }
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    new RedisLoginDemo();
});
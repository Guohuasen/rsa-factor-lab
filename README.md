# CrypTelescope · RSA 大整数分解与密码学机理观测台 (v2)

> 密码学课程设计终版重构项目。针对中期检查“传统折线图/表格报表缺乏真正算法可视化”的问题，提出 **“密码显微镜 · CRT 双轨透视（Attacker Blind View ⇄ CRT X-Ray Lens）”** 范式，结合 **Three.js WebGL 3D、60fps 数学几何剧场、SSE 并发竞速流与零依赖 Python 大整数密码学后端**，彻底重塑 RSA 大整数分解的视觉呈现与交互体验。

## 快速启动（100% 离线，无需联网与额外 Python 包）

直接双击根目录下的 `start.bat`，或在终端执行：

```powershell
python backend/server.py --port 8765
```

浏览器将自动打开 `http://127.0.0.1:8765`。

## 核心创新与四大观测舱

### 1. 7 大分解机理专属剧场 + CRT 双轨透视镜
所有计算在执行阶段严格隔离素因子 $p, q$；分解成功后由后置 CRT 投影器将真实轨迹映射至 $\mathbb{Z}/p\mathbb{Z} \times \mathbb{Z}/q\mathbb{Z}$，实现**一键切换“攻击者盲区 ⇄ CRT 上帝视角”**：
- **Pollard $\rho$**：WebGL 3D CRT 环面 $S^1_p \times S^1_q$ 轨迹 + 真实 $\rho$ 型有向环拓扑图（显示精确尾长 $\mu$ 与环长 $\lambda$，碰撞瞬间发射红色经线激光）。
- **Lenstra ECM**：双椭圆曲线 $E(\mathbb{F}_p) \times E(\mathbb{F}_q)$ 离散点云与无穷远点 $\mathcal{O}$ 裂解引擎，直接展示失败曲线与命中曲线的精确群阶 $\#E(\mathbb{F}_p)$ 光滑性差异。
- **二次筛法 QS**：抛物线 $Q(x) = x^2 - N$ 素数谐波筛分声谱 + $\mathbb{F}_2$ 高斯消元实时异或光束矩阵，直击零向量合成 $X^2 \equiv Y^2 \pmod N$。
- **Fermat 平方差**：双曲线整点残差波 + 交互式 $a^2 - b^2 \to p \times q$ 几何面积旋转拼接动画。
- **Pollard $p-1$ & Williams $p+1$**：极坐标群阶坍缩雷达 + 素因子实时消除进度条（含 Lucas 判别式 Legendre 符号分支识别）。
- **试除法 Trial**：模余数锯齿谐波谱与素因子零点锁定。

### 2. RSA 实战攻防沙盒（明文加密 → 现场破解 → 还原明文）
- **Batch GCD（Mining Your Ps and Qs）**：模拟 IoT 密钥池熵枯竭共享素数，支持在**全网碰撞拓扑图**与 **Bernstein 乘积树/余数树** 间切换，现场还原私钥并解密截获密文。
- **Wiener 小私钥攻击**：实时绘制连分数渐近误差 $\log_{10}|e/N - k/d|$ 与 Legendre 阈值 $1/(2d^2)$，现场解出 $p, q, d$ 并还原明文。
- **弱素数密钥现场攻破**：展示相近素数 / 光滑素数在 80-bit 下毫秒级击穿并解密。

### 3. 多算法实时竞速场 & WebGL 3D 复杂度地形
- 基于 **Server-Sent Events (SSE)** 对同一半素数并发运行 7 大算法，实时刷新进度赛道与冠军榜单。
- **3D WebGL 复杂度与脆弱性相空间地形**：横轴位宽（32→2048 bit）、纵轴结构缺陷度、高度为攻破代价 $\log_2(\text{ops})$，支持叠加**本机实测金针**与 **Shor 量子多项式时间平面**。

### 4. 量子终章 · Shor 算法 QFT 相位干涉
- 真实计算模幂周期序列 $f(x)=a^x \bmod N$、量子傅里叶变换概率谱 $P(k)=|\alpha_k|^2$，以及**可拖拽探测频率 $k$ 的单位圆复数相量矢量和轮盘**，直观解释相长干涉如何锁死周期 $r$。

### 5. 一键「答辩导演模式 (6 幕剧本)」
- 点击顶栏右上角 `答辩导演模式 (6幕)`，即可通过底部导览栏一键按剧本串联演示全部核心亮点并附带答辩要点提示，同时随时支持评委老师现场输入任意合数实时分解验证。

## 开发者说明（如需二次开发前端）

```powershell
cd web
npm install
npm run build
```

运行后端密码学单元测试：

```powershell
python -m unittest discover -s tests -v
```

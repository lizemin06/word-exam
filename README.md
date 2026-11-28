# 单词小考场

人教版 PEP（2024 新版）三年级上册 + 下册 **225 个单词**的考查与记忆工具。同一个词库，两种形态：

| 形态 | 位置 | 说明 |
| --- | --- | --- |
| 网页版（H5） | [`docs/`](docs/) | 已发布：**<https://lizemin06.github.io/word-exam/>** ，手机/平板/电脑浏览器直接打开即用 |
| 微信小程序 | [`word-exam-github/`](word-exam-github/) | 需用微信开发者工具导入并配置自己的 AppID 后上传发布 |

## 功能

- **模拟考试**：边答边学，每题作答后立刻给出真人发音、国际音标、音节重音与拼读要点，错误自动进错词本。
- **正式考试**：试卷抬头 + 密封线 + 倒计时 + 答题卡，答题中不显示答案，交卷后统一出分。
- **单词学习**：按册次 / 单元逐张过卡，先作答（四选一或键盘拼写）再揭晓。
- **错词本**：答错或标记「没记住」的词自动收录，可专项再考。
- **成绩记录**：最近 100 场成绩，含逐题对照。
- 四种题型：看中文写英文、看英文选中文、听发音选词、看中文拼单词。
- 发音支持美式 / 英式切换（浏览器 SpeechSynthesis）。

## 词库

`docs/data.js` 与 `word-exam-github/utils/words.js` 同源，共 225 词、12 个单元：

| 册次 | 单元 | 词数 |
| --- | --- | --- |
| 上册 | Unit 1 Making friends / Unit 2 Different families / Unit 3 Amazing animals | 18 / 19 / 22 |
| 上册 | Unit 4 Plants around us / Unit 5 The colourful world / Unit 6 Useful numbers | 18 / 17 / 16 |
| 下册 | Unit 1 Meeting new people / Unit 2 My words and actions / Unit 3 Tools and senses for learning | 24 / 24 / 20 |
| 下册 | Unit 4 Healthy food / Unit 5 Old things / Unit 6 Numbers in life | 17 / 17 / 13 |

每个词含：单词、音标、中文释义、音节切分（含重音位置）、朗读文本、发音教学要点、是否短语。

## 本地运行

网页版是纯静态页面，没有任何构建步骤和外部依赖：

```bash
# 直接双击 docs/index.html 即可；或用任意静态服务器
npx serve docs
```

## 发布

网页版通过 GitHub Pages 发布：仓库 Settings → Pages → Source 选择 `main` 分支 `/docs` 目录。
数据全部存于浏览器 `localStorage`，不上传任何服务端。

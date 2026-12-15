# 喵喵读谱

[开始练习](https://zhy-liu.github.io/score-reading-game.github.io/) · [直接挑战第 3 级](https://zhy-liu.github.io/score-reading-game.github.io/?grade=3&piece=1)

看钢琴大谱表，依次选出紫色音符的音名。支持触屏、鼠标和电脑键盘。首次进入默认选择第 2 级，限时 60 秒。

## 分级谱例

从《英皇钢琴视奏进阶教程 1–3 级》选取 36 道练习，每题取开头 4 小节。题库共 144 小节，含 624 个需要作答的音。点击谱面下方的「谱例」可按 PDF 页码和题号选段。页码从 PDF 封面算起。程序使用转录的音高和时值绘制双行谱，省略指法、力度和乐句等表情记号。

| 级别 | 练习重点 | 选段 |
| --- | --- | --- |
| 第 1 级 | 左右手交替、加线、八分音符 | [第 38 页第 1 题](https://zhy-liu.github.io/score-reading-game.github.io/?grade=1&piece=1) |
| 第 2 级 | 双手合奏、调号、附点与延音线 | [第 82 页第 2 题](https://zhy-liu.github.io/score-reading-game.github.io/?grade=2&piece=1) |
| 第 3 级 | 和弦、多重升降号、3/8 拍、十六分音符 | [第 98 页第 3 题](https://zhy-liu.github.io/score-reading-game.github.io/?grade=3&piece=1) · [第 119 页第 1 题](https://zhy-liu.github.io/score-reading-game.github.io/?grade=3&piece=8) |

分享指定题目时，在网址后加 `?grade=3&piece=8`。其中 `grade` 范围为 1–3，`piece` 为该级别的谱例序号 1–12。

## 玩法

- 选择 30、60 或 120 秒，点「开始练习」或直接答第一题。开始前可以试听整段，播放时两手按节奏合奏。
- 从左到右读谱，同时起音时从低到高逐个选。相同音名分别作答。休止符和延音线的接续音会自动跳过。
- 根据调号和临时记号判断音名。例如降 B 要先点 ♭，再点 B。键盘 ↑ 选升号，↓ 选降号，← 恢复本位，再按 A–G。每次答完自动恢复本位。
- 每答对一个音得 1 分。只考音名及升降，不要求输入八度或按节拍作答。读完整段后随机切换到同级另一段。
- 按 Esc 或点「暂停练习」即可休息。切换标签页、打开说明或记录时也会暂停。
- 结算时可查看正确率、最高连对数和完成段数。错题可回到所在小节复习并试听正确音高。最高分按难度和时长分别计算，最近 50 轮成绩保存在当前浏览器。

难度菜单还保留四档单音热身，依次为高音 C4–G4、高音 C4–F5、低音 G2–C4 以及高低音混合加线练习。

## 本地运行与测试

项目是静态 HTML、CSS 和 JavaScript，无需构建。可在项目目录运行以下命令，然后访问 [本地页面](http://127.0.0.1:8000/)。

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

使用 Node.js 18 或更高版本运行题库测试。

```sh
node --test
```

## 谱例数据

`pieces/grade1.js` 至 `pieces/grade3.js` 分别存储三级谱例。`top` 和 `bottom` 分别对应高音、低音谱表。`key` 使用调号对应的大调名。音符按实际音高录入，保留音名拼写，中央 C 为 C4。以八分音符为一个时值单位，`D3+A3:4` 代表二分音符双音，`F#4:1.5` 代表附点八分音符，`R:2` 代表四分休止符，`~` 表示延长到下一个同音。

## 字体和音效

乐谱使用 [Bravura](assets/Bravura-LICENSE.txt) 的矢量轮廓，英文和数字使用 [Nunito](assets/Nunito-LICENSE.txt)，两者均按 SIL Open Font License 1.1 许可使用。琴声由浏览器 Web Audio API 实时合成。

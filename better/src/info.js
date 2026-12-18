import { h } from "./dom.js";
import { isBetterEdition, t } from "./i18n.js";
import { SCORE_ROWS } from "./model.js";
import { SEARCH_NAMES } from "./programs.js";

const headings = [
  ["Score", "分数"],
  ["1000 m time", "1000 米跑用时"],
  ["1000 m speed (km/h)", "1000 米跑速度（公里/小时）"],
  ["Pull-ups (reps)", "引体向上（次）"],
  ["Standing long jump (cm)", "立定跳远（厘米）"],
  ["50 m sprint (s)", "50 米跑（秒）"]
];

function minutesAndSeconds(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function scoreStandardRows() {
  return SCORE_ROWS.map(([score, runSeconds, pullUps, jumpCm, sprintSeconds]) => [
    String(score),
    minutesAndSeconds(runSeconds),
    (3600 / runSeconds).toFixed(1),
    pullUps == null ? "—" : String(pullUps),
    String(jumpCm),
    sprintSeconds.toFixed(1)
  ]);
}

const jump=(text,onClick)=>h("button",{type:"button",onClick},text);
const question=(title,body,...links)=>h("details",{},h("summary",{},title),h("p",{},body),...links);
const source=(name,href)=>h("a",{href,target:"_blank",rel:"noopener noreferrer"},name);
export function storageGuide() {
  return h("div",{"data-storage-guide":""},
    h("p",{},t("Better and main Tracker use separate local databases and offline caches. They can share a site storage limit. Clearing site data can remove both.",
      "Better 和 Tracker 主版分别使用独立的本地数据库和离线缓存，但可能共用网站存储额度。清除网站数据可能同时移除两个版本的数据。")),
    h("p",{},t("Ready offline means the app can open without a connection. Saved means the browser committed your change here. Neither guarantees recovery.",
      "“可离线使用”表示断网后可以打开应用。“已保存”表示此浏览器已写入更改。两者都无法保证可以恢复。")),
    h("p",{},t("Keep a separate JSON backup outside this browser. To test it, open Better in an empty browser profile, restore the file there and check a known set and draft.",
      "请将 JSON 备份另存到浏览器之外。测试时，在空白浏览器配置中打开 Better，恢复该文件，核对已知的一组记录和草稿。")));
}
function help({history,backup,gyms,preferences,benchmarks}) {
  return [
    h("section",{className:"card","data-help":"logging"},h("h2",{},t("During a workout","训练中")),
      question(t("How do I correct a set or a wrong unit?","如何更正组记录或错误的单位？"),
        t("Open the set in Workout overview. For a finished workout, open History, choose the workout and tap Edit workout. Check the number and kg or lb together. Changing the default unit leaves saved results intact.",
          "在训练概览中打开该组。对于已完成的训练，在历史中选择训练，点“编辑训练记录”。同时核对数值和公斤或磅。更改默认单位会保留已保存的结果。"),
        jump(t("Open History","打开历史"),history),jump(t("Unit and language","单位和语言"),preferences)),
      question(t("Skip or leave blank?","跳过还是留空？"),
        t("Skip records that you chose to miss a set. A blank set stays missing. Enter 0 only for a measured zero. Resolve unfinished entries before Finish.",
          "跳过表示你明确决定略过这一组。留空会显示缺失。只有实际结果为零时才填写 0。结束训练前请处理待确认的输入。")),
      question(t("Which date counts?","使用哪个日期？"),
        t("The training date places the workout in History. Check it at review, especially after midnight. Correct it in Edit workout. Moving a calendar date changes the plan only.",
          "历史记录按训练日期排列。核对时请确认日期，尤其是在午夜后。可在编辑训练记录中更正。移动日历日期仅更改计划安排。")),
      question(t("Which equipment marking should I use?","器械标记怎么填？"),
        t("Use the printed value and its unit. On a paired stack kg and lb can mark the same pin. Record each tower separately. Assistance reduces the load. Use manual entry when the setup differs.",
          "照抄刻度数值和单位。双单位配重片的公斤和磅可能指同一插销位置。双塔分别填写。助力会减轻负荷。设置不符时手动输入。")),
      question(t("How do I return to my gym?","如何回到我的健身房？"),
        t("Choose a saved gym or All stations. Open Home and resume a saved workout, or tap Gym to explore. Your plans stay available when equipment changes.",
          "选择已保存的健身房或所有训练站。回到首页继续已保存的训练，或点“健身房”浏览。更换器械不会移除计划。"),
        jump(t("Manage gyms","管理健身房"),gyms))),
    h("section",{className:"card","data-help":"recovery"},h("h2",{},t("On this device","本机数据")),
      question(t("Where are my missing workouts?","找不到训练记录怎么办？"),
        t("Check the original device, browser profile and edition. Look in History, then Home for active and paused workouts. Keep site data. Back up what remains first. Add finished workouts from a backup, or inspect Restore everything before replacing local data.",
          "请检查原设备、浏览器配置和版本。在历史中查找，再到首页查看进行中和暂停的训练。保留网站数据，先备份现有记录。可以从备份添加已完成训练，或在替换本机数据前核对完整恢复预览。"),
        jump(t("Open backup tools","打开备份工具"),backup)),
      question(t("Can I recover after going offline?","离线后能恢复吗？"),
        t("If saving fails, keep the page open. Retry, or keep a copy of pending edits and back up the last saved data before leaving.",
          "如果保存失败，保持页面打开。请重试，或在离开前复制待保存的编辑并备份上次保存的数据。"),storageGuide()),
      question(t("How do I install Better?","怎样安装 Better？"),
        t("Open Better online. On iPhone in Safari, use Share → Add to Home Screen and choose Open as Web App if offered. On Android in Chrome, open More and look for Install or Add to Home screen. Wait for Ready offline and test reopening before you go.",
          "联网打开 Better。在 iPhone 的 Safari 中选择“分享”→“添加到主屏幕”，如有选项请选择“作为网页 App 打开”。在 Android 的 Chrome 中打开“更多”，查找安装或添加到主屏幕。等到显示“可离线使用”后测试重新打开。"),
        source("Apple","https://support.apple.com/en-gb/guide/iphone/iphea86e5236/27/ios/27")," · ",
        source("Chrome","https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid")),
      question(t("What does coaching share?","教练请求会分享什么？"),
        t("Set reasons and notes include completed sets, skips, sides and runs. Other notes are separate. Lifting rest stays private. Read the full request before copying. Paste a reply to preview it. You decide which plan to save. You can also build a plan yourself.",
          "每组原因和备注包含完成组、跳过、单侧和跑步原因。其他备注单独选择。力量训练休息时间不会分享。复制前阅读完整请求。粘贴回复进行预览，自行决定保存哪个计划。也可手动创建计划。")),
      question(t("Who can read my data?","谁可以读取我的数据？"),
        t("Anyone with access to this browser profile or exported files may see notes and pain reports. Review Share before sending. Keep copies private. A local reset cannot recall shared or downloaded copies.",
          "可访问此浏览器配置或导出文件的人可能看到备注和疼痛报告。发送前请核对分享内容。请妥善保管副本。本机重置无法撤回已分享或下载的副本。")),
      jump(t("View scoring tables","查看评分表"),benchmarks))];
}
export function renderInformation(actions={}) {
  return h("div", {},
    h("h1", {}, isBetterEdition()?t("Help","帮助"):t("Information", "参考资料")),
    isBetterEdition() && help(actions),
    h("section", { className: "card","data-benchmarks":"" },
      h("h2", {}, t("Fitness test benchmarks", "体能测试评分标准")),
      h("p", {}, t("The table shows university fitness benchmarks for men in years 1–2. Choose a reference standard in Settings if you want to score your test results.",
        "下表为大学一、二年级男生的体质测试评分标准。如需计算测试得分，可在「设置」中选择参考标准。")),
      h("p", {}, t("Scores use the highest listed threshold reached for each event. Faster times, more pull-ups and longer jumps earn higher scores.",
        "每项按达到的最高分数线计分。跑得更快、引体向上次数更多或跳得更远，分数就更高。")),
      h("p", { className: "muted" }, t("90–100 Excellent · 80–85 Good · 60–78 Pass · Below 60 Fail",
        "90–100 分优秀 · 80–85 分良好 · 60–78 分及格 · 低于 60 分不及格")),
      h("div", { className: "progress-table", tabIndex: 0, role: "region", "aria-label": t("Fitness benchmark table", "体能测试评分表") },
        h("table", {},
          h("caption", {}, t("Men’s university fitness benchmarks, years 1–2", "大学一、二年级男生体能测试评分表")),
          h("thead", {}, h("tr", {}, headings.map(([english, chinese]) => h("th", { scope: "col" }, t(english, chinese))))),
          h("tbody", {}, scoreStandardRows().map(([score, ...measurements]) =>
            h("tr", {}, h("th", { scope: "row" }, score), measurements.map(value => h("td", {}, value))))))),
      h("p", { className: "hint" }, t("The 1000 m speed is the equivalent average over 1 km. A dash marks a score without a listed pull-up threshold.",
        "1000 米跑速度为跑完 1 公里的平均速度。破折号表示该分数没有对应的引体向上次数。"))),
    isBetterEdition() && h("details", {className:"card"}, h("summary",{},t("Exercise search name credits","动作搜索别名来源")),
      h("p",{},t("These English search names come from wger. Each group uses its source licence. The Chinese search terms were written for Tracker.",
        "下列英文搜索别名来自 wger，各组沿用其来源许可。中文搜索词由 Tracker 编写。")),
      h("ul",{},Object.values(SEARCH_NAMES).map(source => h("li",{},
        source.names.join(", ") + " · " + source.authors + " · ",
        h("a",{href:"https://wger.de/api/v2/exerciseinfo/"+source.record+"/",target:"_blank",rel:"noopener noreferrer"},
          "wger #" + source.translation)," · ",
        h("a",{href:"https://creativecommons.org/licenses/by-sa/"+source.license+"/",target:"_blank",rel:"noopener noreferrer"},
          "CC BY-SA " + source.license))))));
}

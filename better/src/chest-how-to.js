import { h } from "./dom.js";
import { t } from "./i18n.js";
import { equipmentProfile } from "./equipment-profiles.js";

const asset = file => new URL("../assets/chest/" + file, import.meta.url).href;

// These notes describe published variants. Only the user's chosen load and
// selector operation enter their session.
export function chestSetupReference(id, language) {
  const profile = equipmentProfile("chest-press","chest-press",id);
  if (!profile?.decalCode) return null;
  const say = (en,zh) => t(en,zh,language);
  if (id === "reference") return {
    notes: [
      say("The supplied photo matches the 006620-D scale. Check the frame tag and instruction placard for the model, seat and handle settings.",
        "参考照片中的刻度与 006620-D 贴纸一致。请查看机架铭牌和动作说明牌，确认器械型号、座椅和手柄的调节方式。"),
      say("The photo shows part of a top dial. Its full range is unknown. If you use an extra weight, enter the total shown on your machine in Exact weight.",
        "照片只显示了顶部旋钮的一部分，完整档位尚待确认。如果使用附加配重，请在“准确重量”中输入器械显示的总重量。")
    ],
    sources: [
      [say("006620-D replacement decal · part photograph","006620-D 替换刻度贴纸 · 零件照片"),profile.source],
      [say("Hydra Fitness Parts · 006620-D listing","Hydra Fitness Parts · 006620-D 零件目录"),
        "https://hydrafitnessparts.com/products/matrix-fitness-strength-system-weight-plate-with-decal-006620-d"]
    ]
  };
  const models = profile.frameCodes.join(" / ");
  return {
    notes: [
      say(`Look for ${models} on the frame and match the ${profile.decalCode} markings on the fitted stack.`,
        `请在机架铭牌上查找 ${models}，并核对配重塔上的 ${profile.decalCode} 刻度。`),
      say("Adjust the seat until the handles are at mid-chest. Use the arm start adjustment to bring the grips level with the front of your chest.",
        "调节座椅，让手柄与胸部中段等高。再调节推臂起始位置，让握把与胸部前缘齐平。"),
      say("The left and right arms move independently and converge as you press. Record the single stack reading once.",
        "左右推臂可以独立活动，向前推时相互靠拢。记录一次配重塔的读数。"),
      say("Use the 5 lb / 2.3 kg add-on only when your machine has it and you engage it.",
        "仅在器械配有 5 磅 / 2.3 公斤微调块并且你已将其启用时，勾选附加配重。"),
      say("Check the stops on your machine. Matrix’s Rev 1.0 sheet lists five seat settings and three arm starts. Sheet 40528 lists four start options.",
        "请以现场的实际档位为准。Matrix 第 1.0 版规格表列出 5 个座椅档位和 3 个推臂起始档位；40528 号规格表列出 4 个起始档位。")
    ],
    sources: [
      [say("Versa stack guide · decals and configurations, pp. 2–3","Versa 配重塔指南 · 刻度与配置，第 2–3 页"), profile.source],
      [say("Matrix 2024 strength brochure · model variants, p. 40","Matrix 2024 力量器械目录 · 型号配置，第 40 页"), "https://matrixfitness.gr/wp-content/uploads/2024/05/MX24_BROCHURE_INT-strength-digital-sngl_v1-compressed.pdf#page=40"],
      [say("VS-S13 / VS-S13H · Rev 1.0 adjustments","VS-S13 / VS-S13H · 第 1.0 版调节说明"), "https://content.johnsonfit.com/inc/uploaded_media/5307b35e4071568301fd2c5fef5229c7/sell_sheet/9844664d4fcc9d35e1e3956bb39cb9da.pdf"],
      [say("Versa Converging Chest Press · sheet 40528","Versa 聚合式推胸机 · 40528 号规格表"), "https://images.jhtassets.com/41c665036480703c0fc74f835bfbf92e0091541f/original/named/VersaConvergingChestPress%2B40528%2Ben%2Bus%2BProductSellSheet.pdf"],
      [say("Matrix Versa chest press · setup and movement","Matrix Versa 推胸机 · 调节与动作示范"), "https://www.youtube.com/watch?v=KUtl9k5wV-Q"]
    ]
  };
}

export function chestSetupGuide(id) {
  const reference = chestSetupReference(id);
  if (!reference) return null;
  return h("details", {"data-chest-reference":id},
    h("summary", {}, t("Identify and set up this machine","识别并调节这台器械")),
    reference.notes.map(note => h("p",{},note)),
    h("details", {}, h("summary", {}, t("Reference documents","参考资料")),
      h("ul",{},reference.sources.map(([label,href]) => h("li",{},
        h("a",{href,target:"_blank",rel:"noopener noreferrer"},label))))));
}

// Guidance owns only the disclosure and media element. It has no workout or timer state.
export function chestHowTo() {
  const steps = [
    ["setup", t("Match the stack", "核对配重塔"),
      t("Compare the printed kg and lb pairs with your machine. Use Manual entry if the markings differ.", "核对器械上成对标注的公斤和磅数。刻度不符时，请选择手动输入。")],
    ["select", t("Withdraw the pin", "拔出插销"),
      t("With the stack resting, pull the pin clear and line it up with the hole beside your chosen weight.", "待配重片完全落稳后拔出插销，对准所选重量旁的销孔。")],
    ["seat", t("Seat the pin", "将插销插到底"),
      t("Push the pin fully into that hole. Read the marking on that row and record the unit you used.", "将插销完全插入该孔，读取同一行的刻度，并记录使用的单位。")]
  ];
  const video = h("video", {hidden:true, muted:true, playsInline:true, controls:true,
    preload:"none", "aria-label":t("Moving the selector pin", "移动配重插销")});
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const play = h("button", {type:"button"}, t("Play pin movement", "播放插销示范"));
  // The gym can replace an open station while the athlete browses. Release
  // the playback and motion listener as soon as its controls leave the page.
  if (!customElements.get("tracker-pin-demo")) customElements.define("tracker-pin-demo", class extends HTMLElement {
    connectedCallback() { this.connectMedia?.(); }
    disconnectedCallback() { this.disconnectMedia?.(); }
  });
  const media = h("tracker-pin-demo", {}, play, video);
  const panel = h("details", {className:"chest-how-to"},
    h("summary", {}, t("How to set up", "如何设置器械")),
    h("ol", {className:"chest-setup-steps"}, steps.map(([file, title, caption]) =>
      h("li", {}, h("img", {src:asset(file + ".webp"), width:500, height:300, loading:"lazy", alt:""}),
        h("div", {}, h("strong", {}, title), h("p", {}, caption))))), media);
  const stop = () => {
    video.pause();
    video.hidden = true;
    play.hidden = motion.matches || !video.canPlayType("video/webm");
  };
  function motionChanged() {
    if (motion.matches) stop();
    else play.hidden = !video.hidden || !video.canPlayType("video/webm");
  }
  media.connectMedia = () => {
    motionChanged();
    motion.addEventListener("change", motionChanged);
  };
  media.disconnectMedia = () => {
    motion.removeEventListener("change", motionChanged);
    stop();
  };
  panel.addEventListener("toggle", () => { if (!panel.open) stop(); });
  play.addEventListener("click", async () => {
    if (motion.matches) return;
    if (!video.src) video.src = asset("pin-demo.webm");
    video.currentTime = 0;
    play.hidden = true;
    video.hidden = false;
    try { await video.play(); } catch { stop(); }
  });
  video.addEventListener("ended", stop);
  return panel;
}

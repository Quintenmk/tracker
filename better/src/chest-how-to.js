import { h } from "./dom.js";
import { t } from "./i18n.js";

const asset = file => new URL("../assets/chest/" + file, import.meta.url).href;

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

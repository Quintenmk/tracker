import {optionReview} from "./coach-review-ui.js";
import {h} from "./dom.js";
import {t} from "./i18n.js";
import {sourceSession,requestStatus,requestById} from "./coach-binding.js";
import {feedbackById,feedbackFor,reviewFor,decisionsFor,decideAdvice,prose,removeFeedback} from "./coach-feedback.js";

const btn=(label,onClick,props={})=>h("button",{type:"button",onClick,...props},label);
const status=key=>({
  pending:t("Awaiting review","待核对"),advice:t("Advice only","仅保留建议"),declined:t("Declined","已拒绝"),
  reopened:t("Review reopened","已重新核对"),applied:t("Applied","已应用"),new:t("Saved as new","已另存为新计划"),
  "no-change":t("No change","无更改")
})[key];
const summary=row=>row.receivedAt.slice(0,16).replace("T"," ")+" UTC · r"+row.source.revision;
const language=value=>({unknown:t("Language unspecified","语言未注明"),other:t("Other language","其他语言"),"zh-CN":"简体中文",en:"English"})[value];
export function receivedLanguage() {
  const selector=h("select",{"data-reply-language":""},["unknown","en","zh-CN","other"].map(value=>
    h("option",{value},language(value))));
  return h("label",{className:"field"},t("Reply language (optional)","回复语言（可选）"),selector);
}
export function adviceLinks(state,session,open) {
  const rows=feedbackFor(state,session);
  if (!rows.length) return null;
  return h("section",{className:"card","data-advice-links":""},h("h2",{},t("Private advice","私人建议")+" · "+rows.length),
    rows.map(row=>{
      const review=reviewFor(state,row.id);
      const accepted=decisionsFor(state,row.id).filter(d=>["new","applied"].includes(d.outcome)).length;
      return h("article",{"data-advice-link":row.id},h("p",{},summary(row)),
        h("p",{className:"muted"},status(review.status)+" · "+t(accepted+" accepted",accepted+" 次采纳")+
          (session.revision!==row.source.revision?t(" · Earlier revision"," · 早期修订版"):"")),
        btn(t("Read advice","阅读建议"),()=>open(row.id),{className:"full"}));
    }));
}
export function originalReply(row) {
  const text=prose(row);
  return h("section",{className:"card","data-original-advice":""},
    h("h2",{},row.parse==="verified"?t("General advice","整体建议"):t("Unverified text","未经验证的文字")),
    row.parse==="unverified" && h("p",{className:"muted"},t("No plan changes are available from this text.","此文字无法用于更改计划。")),
    text?h("div",{className:"reply-prose",dir:"auto"},text):
      h("p",{className:"muted"},t("Reason not supplied","未提供理由")),
    row.parse==="verified" && h("details",{},h("summary",{},t("Full original reply","完整原始回复")),
      h("div",{className:"reply-prose",dir:"auto","data-reply-verbatim":""},row.original)));
}
export function renderAdvice(state,id,{back,save,latest}) {
  const row=feedbackById(state,id),review=reviewFor(state,id);
  if (!row || !review) return h("section",{},btn(t("Back","返回"),back),h("h1",{},t("Explanation removed","说明已删除")));
  const source=sourceSession(state,row.source);
  const request=requestById(state,row.requestId);
  const earlier=source?.revision!==row.source.revision || request && requestStatus(state,request)!=="current";
  const note=h("textarea",{rows:2,maxLength:1000,"data-decision-note":""});
  const actions=h("div",{className:"stack"});
  const decide=outcome=>save(next=>decideAdvice(next,id,outcome,note.value),{reconfirm:true});
  if(review.status==="pending") actions.append(
    h("label",{className:"field"},t("My decision note (optional)","我的决定备注（可选）"),note),
    h("div",{className:"buttons"},
      btn(t("Keep advice only","仅保留建议"),()=>decide("advice")),
      btn(t("Decline all changes","拒绝全部更改"),()=>decide("declined"))));
  else if (row.parse==="verified" && ["declined","advice","applied","no-change","new"].includes(review.status))
    actions.append(btn(t("Review again","再次核对"),()=>decide("reopened"),{className:"primary full"}));
  const history=decisionsFor(state,id);
  return h("section",{"data-saved-advice":id},
    btn(t("Back to workout","返回训练记录"),back),
    h("h1",{},t("Saved advice","已保存的建议")),
    h("p",{},summary(row)+" · "+language(row.language)),
    h("p",{},source?"#"+source.number+" · "+(source.snapshot.workout?.name ?? source.day):t("Source unavailable","来源不可用")),
    h("strong",{"data-review-status":""},status(review.status)),
    earlier && h("p",{className:"warning"},t("This reply refers to earlier evidence. Check the corrected record before making changes.",
      "此回复引用了早期记录。更改前请查看更正后的记录。")),
    originalReply(row),
    h("section",{className:"card"},h("h2",{},t("My decision","我的决定")),actions,
      history.map(d=>h("article",{"data-decision":d.id},h("p",{},d.at.slice(0,16).replace("T"," ")+" UTC · "+status(d.outcome)),
        d.destination && h("p",{"data-destination":d.destination.id},(d.destination.name??state.workouts.find(p=>p.id===d.destination.id)?.name)+" · "+
          (d.destination.previous?"v"+d.destination.previous+" → ":"")+"v"+d.destination.version),
        d.outcome==="applied" && h("p",{},t("Unstarted dates at approval","确认时未开始的日期")+" · "+
          (d.slots.filter(s=>!s.link).map(s=>s.date).join(", ")||t("None","无"))),
        d.note && h("p",{className:"reply-prose",dir:"auto"},d.note)))),
    row.parse==="verified" && review.status==="pending" && optionReview(state,id,{latest,save,note}),
    h("details",{className:"card"},h("summary",{},t("Remove advice","移除建议")),
      h("p",{},t("Delete this reply and your private decision notes here. Applied targets, workout records and earlier exports remain. This cannot be undone.",
        "删除本机的这条回复和私人决定备注。已采纳的目标、训练记录和先前导出文件会保留。无法撤销。")),
      btn(t("Delete reply and notes","删除回复和备注"),()=>save(next=>removeFeedback(next,id),{reconfirm:true,after:back}),{className:"danger"})));
}

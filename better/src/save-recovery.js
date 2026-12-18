import {h} from "./dom.js";
import {t} from "./i18n.js";

// Capture only the control that actually initiated a save. Do not copy the
// rest of the form, a backup file, or text typed into unrelated controls.
let input;
function capture(event) {
  const field=event.target;
  const control=field.closest?.("input,textarea,select");
  if (!control || ["file","password","hidden"].includes(control.type)) return;
  const label=control.getAttribute("aria-label") || control.dataset.liveField ||
    control.labels?.[0]?.firstElementChild?.textContent || control.name || t("Entry","输入");
  const raw=control.type==="checkbox" ? String(control.checked) : control.value;
  const key=control.dataset.liveField || control.name || label;
  const entry=input={label,key,raw};
  queueMicrotask(()=>{if(input===entry)input=null;});
}

export function observeInputs(target) {
  for (const type of ["input","change"]) target.addEventListener(type,capture,true);
}

export function pendingInput(draft) {
  if(!input) return null;
  const cursor=draft?.cursor;
  return {...input,context:[draft?.id,cursor?.exerciseId,cursor?.setIndex].join("/")};
}

export function pendingText(changes) {
  const last=new Map();
  for(const {field} of changes) if(field) last.set(field.context+"/"+field.key,field);
  const values=[...last.values()].map(({label,raw})=>label+" = "+raw);
  const actions=changes.filter(a=>!a.field).length;
  if(actions) values.push(t("Other pending actions ("+actions+"). Review again after recovery.",
    "还有 "+actions+" 项操作待保存。恢复后请重新核对。"));
  return values.join("\n");
}

export function showPending(opener,changes) {
  const value=pendingText(changes);
  const field=h("textarea",{readOnly:true,rows:6,value,"aria-label":t("Unsaved values","未保存的值")});
  const result=h("p",{role:"status"});
  const title=t("Unsaved entries","未保存的输入");
  const dialog=h("dialog",{className:"station-dialog","aria-label":title,onClose(){
    dialog.remove();
    if(opener.isConnected)opener.focus();
  }},h("h2",{},title),h("p",{},t("The last saved backup omits these changes. Keep this page open.",
    "上次保存的备份不包含这些更改。请保持此页面打开。")),field,result,
    h("div",{className:"buttons"},
      h("button",{type:"button",async onClick(){
        try {
          await navigator.clipboard.writeText(value);
          result.textContent=t("Copied","已复制");
        } catch {
          field.focus();field.select();
          result.textContent=t("Select and copy the text.","请选择并复制文字。");
        }
      }},t("Copy unsaved values","复制未保存的值")),
      h("button",{type:"button",onClick:()=>dialog.close()},t("Close","关闭"))));
  document.body.append(dialog);
  dialog.showModal();
}

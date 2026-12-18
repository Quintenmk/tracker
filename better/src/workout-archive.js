import {originsFor,originLabel} from "./coach-origin.js";
import {decisionsFor,feedbackFor} from "./coach-feedback.js";
import { formatHistory } from "./format.js";
import { activeLanguage, t } from "./i18n.js";
import { term } from "./terms.js";
import { calendarOccurrences } from "./training-calendar.js";

const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

// Use the History formatter for all measurements. Only render its small set
// of headings and bullets. Athlete-entered text is always escaped.
function historyMarkup(text) {
  return text.trimEnd().split(/\n\s*\n/).map(block=>{
    const lines=block.split("\n");
    if (lines.every(line=>line.startsWith("- ")))
      return "<ul>"+lines.map(line=>"<li>"+escape(line.slice(2))+"</li>").join("")+"</ul>";
    return lines.map(line=>{
      if (/^#{1,5} /.test(line)) return "<h4>"+escape(line.replace(/^#+ /,""))+"</h4>";
      if (/^\*\*[^\n]+\*\*$/.test(line)) return "<h5>"+escape(line.slice(2,-2))+"</h5>";
      return "<p>"+escape(line)+"</p>";
    }).join("");
  }).join("\n");
}

export function readableArchive(state,language=activeLanguage(),{includeAdvice=false}={}) {
  const tr=(en,zh)=>t(en,zh,language);
  const entries=[
    ...state.sessions.map(record=>({record,status:tr("Finished","已完成")})),
    ...(state.draft ? [{record:state.draft,status:tr("In progress","进行中")}] : []),
    ...(state.pausedDrafts ?? []).map(record=>({record,status:tr("Paused","已暂停")}))
  ].sort((a,b)=>b.record.trainingDate.localeCompare(a.record.trainingDate) || b.record.number-a.record.number);
  const title=tr("Workout archive","训练记录归档");
  function label({record,status}) {
    return escape([record.trainingDate,"#"+record.number,record.snapshot.workout?.name ?? term(record.day,language),status].join(" · "));
  }
  const entryIndex=new Map(entries.map(({record},index)=>[record,index]));
  const planned=calendarOccurrences(state).sort((a,b)=>a.slot.date.localeCompare(b.slot.date));
  const calendar=planned.length ? '<section id="calendar-index"><h2>'+tr("Training calendar","训练日历")+"</h2><ol>"+
    planned.map(({slot,plan,session})=>{
      const target=[slot.date,session?.snapshot.workout?.name ?? plan.name,slot.seriesId &&
        tr(`Occurrence ${slot.occurrence} of ${slot.weeks}`,`第 ${slot.occurrence} 次，共 ${slot.weeks} 次`)].filter(Boolean).join(" · ");
      const index=entryIndex.get(session);
      const actual=index===undefined ? tr("No linked workout","无关联训练记录") : '<a href="#workout-'+index+'">'+label(entries[index])+"</a>";
      return "<li>"+escape(target)+" → "+actual+"</li>";
    }).join("")+"</ol></section>" : "";
  const sections=entries.map((entry,i)=>{
    const record=entry.record;
    const audit=(record.editHistory ?? []).map(edit=>{
      const value=(input,present)=>present === false ? tr("Missing","缺失") : JSON.stringify(input) ?? tr("Missing","缺失");
      const changes=(edit.changes ?? []).map(change=>"<li>"+escape(change.path)+" · "+
        escape(value(change.before,change.hadValue))+" → "+escape(value(change.after,change.hasValue))+"</li>").join("");
      return "<details><summary>"+escape(tr("Revision","修订版")+" "+edit.revision+" · "+(edit.editedAt ?? edit.at))+
        "</summary>"+(edit.reason ? "<p>"+escape(edit.reason)+"</p>" : "")+"<ul>"+changes+"</ul></details>";
    }).join("");
    const advice=includeAdvice && record.status==="finished" ? feedbackFor(state,record).map(row=>
      "<section><h3>"+tr("Private advice","私人建议")+" · "+escape(row.receivedAt.slice(0,10))+" · r"+row.source.revision+
        "</h3><p>"+escape(row.original)+"</p>"+decisionsFor(state,row.id).map(d=>"<p>"+escape(d.at+" · "+d.outcome+(d.note?" · "+d.note:""))+"</p>").join("")+"</section>").join("") : "";
    const origins=includeAdvice ? record.snapshot.exercises.flatMap((ex,index)=>originsFor(state,record,ex).map(info=>{
      const {decision,after,origin,source,removed,revised,row,reason}=info;
      const title=tr("Exercise ","动作 ")+(index+1)+" · "+originLabel(after,origin.field,language)+" · v"+origin.from;
      const context=source?"#"+source.number+" · "+source.trainingDate+" · r"+row.source.revision:tr("Origin unavailable","来源不可用");
      const meaning=removed?tr("Explanation removed","说明已删除"):reason||tr("Reason not supplied","未提供理由");
      return "<p>"+escape([title,context,decision.at.slice(0,10),revised?tr("Earlier revision","早期修订版"):null,meaning].filter(Boolean).join(" · "))+"</p>";
    })).join("") : "";
    return '<article id="workout-'+i+'"><h2>'+label(entry)+"</h2>"+historyMarkup(formatHistory(record,language,{actions:false}))+
      (audit ? "<h3>"+tr("Correction history","修改历史")+"</h3>"+audit : "")+
      origins+advice+'<a href="#contents">'+tr("Workout index","训练目录")+"</a></article>";
  });
  return '<!doctype html><html lang="'+(language==="zh-CN"?"zh-CN":"en")+'"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'+
    "<title>"+title+"</title><style>body{font:1rem/1.5 system-ui,sans-serif;max-width:52rem;margin:auto;padding:1.2rem;color:#182522;background:#fff}h2,h3,h4{margin-bottom:.4rem}p,ul{margin:.4rem 0}article{border-top:1px solid #71807a;margin-top:2rem;padding-top:1rem}li,p,summary,h2{overflow-wrap:anywhere;white-space:pre-wrap}a{color:#145c49}summary{cursor:pointer}@media print{article{break-before:page}a[href='#contents']{display:none}}</style>"+
    '<main><h1>'+title+'</h1><p>'+tr("Private workout history. Keep this file safe. Restore from a separate JSON backup.","私人训练历史。请妥善保管此文件。恢复数据需要单独的 JSON 备份。")+'</p><nav id="contents" aria-label="'+title+'"><h2>'+tr("Workout index","训练目录")+"</h2>"+
    (entries.length ? "<ol>"+entries.map((entry,i)=>'<li><a href="#workout-'+i+'">'+label(entry)+"</a></li>").join("")+"</ol>"
      : "<p>"+tr("No workouts recorded.","暂无训练记录。")+"</p>")+"</nav>"+calendar+sections.join("\n")+"</main></html>";
}

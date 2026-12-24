import {compareResultsV2,describeConditionsV2} from '../lib/exerciseResultsV2.js';
import {compareResults,resultKind,resultText} from '../lib/setResult.js';

// This section lists only what «Тоннаж» and «Силовые показатели» do not count, told by its kind for both
// storage formats (#206): own weight alone, assistance, time, distance. A weight × reps set of the older
// format without a weight is not a kind of its own.
const isListed=set=>set.setType==='working' && !set.volume && Boolean(set.result) && (Boolean(set.resultV2) || resultKind(set.result)!=='lifted:reps');
// A results v2 set names its machine and settings, so it is compared only with one done the same way.
const compareSets=(a,b)=>a.resultV2 && b.resultV2 ? compareResultsV2(a.resultV2,b.resultV2)
  : a.resultV2 || b.resultV2 || a.exerciseKey!==b.exerciseKey ? null : compareResults(a.result,b.result);
// Cardio already has its settings in the text.
const textOf=set=>[resultText(set.result),...(set.resultV2 && resultKind(set.result) ? describeConditionsV2(set.resultV2) : [])].filter(Boolean).join(' · ');

export default function ResultStatisticsV2({sets}) {
  const rows=sets.filter(isListed).sort((a,b)=>(b.completedAt||b.date).localeCompare(a.completedAt||a.date));
  if(!rows.length)return null;
  return <section className="statistics-section"><h2>Результаты по типам нагрузки</h2>
    <p className="statistics-muted">Сравнение только при одинаковых условиях. Эти результаты не входят в тоннаж и силовые показатели.</p>
    {rows.map((set,index)=>{
      const previous=rows.slice(index+1).find(other=>(other.date<set.date || (other.completedAt && set.completedAt && other.completedAt<set.completedAt)) && compareSets(set,other)!==null);
      const delta=previous?compareSets(set,previous):null;
      return <div className="statistics-exercise-row statistics-exercise-row-static" key={set.id}><div className="statistics-exercise-copy"><strong>{set.exerciseName}</strong><span>{set.date} · {textOf(set)}</span><small>{delta===null?'Нет сопоставимого результата':delta>0?'Улучшение относительно предыдущего сопоставимого подхода':delta<0?'Ниже предыдущего сопоставимого подхода':'Без изменения'}</small></div></div>;
    })}
  </section>;
}

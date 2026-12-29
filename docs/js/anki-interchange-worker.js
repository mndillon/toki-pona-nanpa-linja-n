/* Trusted worker code. Only the trusted same-origin decoder asset may be fetched; no archive-directed network, DOM, SQL runtime or storage operations.
 * Worker isolation is for responsiveness/termination, NOT a separate origin. */
import {inspectImport,prepareImport} from './anki-interchange.js?v=119';
import {planApkgExport} from './anki-apkg-export.js?v=119';
import {autoMap} from './anki-interchange-fields.js?v=92';
let ctx=null,registry=null;
self.onmessage=async({data})=>{const {id,action}=data;try{
 if(action==='inspect'){registry=data.manifest;ctx=await inspectImport(new Uint8Array(data.buffer),data.filename,registry);self.postMessage({id,ok:true,result:{name:ctx.deckName||ctx.name,packageName:ctx.name,report:ctx.report,tables:ctx.tables.map(t=>({name:t.name,headers:t.headers,preview:t.rows[0].map(x=>x.slice(0,200)),rows:t.rows.length,mapping:t.mapping,needsMapping:t.needsMapping,headerless:!t.explicitHeader&&!t.metadata,headerSelected:!!t.inferredHeader,firstRow:t.inferredHeader?t.firstRow:t.rows[0].map(x=>x.slice(0,200))}))}});}
 else if(action==='prepare'&&ctx){const tables=ctx.tables.map((t,i)=>{const desired=!!data.headerRows?.[i];if(t.metadata||t.explicitHeader||desired===!!t.inferredHeader)return t;if(t.inferredHeader&&!desired)return {...t,headers:t.headers.map((_,j)=>`Column ${j+1}`),rows:[t.firstRow,...t.rows]};if(t.rows.length<2)throw Error('Cannot use this row as a header');return {...t,headers:t.rows[0],rows:t.rows.slice(1)};});const result=await prepareImport({...ctx,tables},registry,data.mappings,data.name);
  // What a later export to Anki could not keep, so it is known before importing.
  if(result.prepared.cards.some(c=>c.ankiIdentity)){const groups=new Map();for(const i of (await planApkgExport(result.prepared)).issues){const c=result.prepared.cards[i.index],name=c.packageTemplateName||c.label,key=JSON.stringify([i.kind,name,i.reason]);const g=groups.get(key)||{kind:i.kind,name,reason:i.reason,count:0};g.count++;groups.set(key,g);}result.report.exportLimits=[...groups.values()].slice(0,100);result.report.convertedCards=[...groups.values()].filter(g=>g.kind==='convertible').reduce((n,g)=>n+g.count,0);result.report.blockedCards=[...groups.values()].filter(g=>g.kind==='blocked').reduce((n,g)=>n+g.count,0);}self.postMessage({id,ok:true,result});}
 else throw Error('Invalid import worker request');
 }catch(e){self.postMessage({id,ok:false,error:String(e?.message||e).slice(0,2000)});}};

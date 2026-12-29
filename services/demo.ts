import type {DriveFile} from './fileList.ts';

export let demoActive=false;
const files:DriveFile[]=[];
const texts=new Map<string,string>();
const urls=new Map<string,string>();

export function localId(url:string){return urls.get(url)}
export function addLocal(name:string, mimeType:string, url:string, folderName:string, date=new Date(), sizeBytes?:number){
  const id='temp_'+crypto.randomUUID();
  const file={id,name,mimeType,folderName,date:date.toISOString(),sizeBytes,downloadUrl:url,thumbnailLink:url};
  urls.set(url,id);
  files.unshift(file);
  return file;
}
export function seed(){
  demoActive=true;
  const text=(name:string,content:string,day:number)=>{
    const date=new Date();
    date.setDate(date.getDate()-day);
    const blob=new Blob([content],{type:'text/plain'});
    const file=addLocal(name,'text/plain',URL.createObjectURL(blob),day?'Encontro de jovens':'Encontro de domingo',date,blob.size);
    texts.set(file.id,content);
  };
  text('Programação.txt','Encontro de jovens\n\nBoas-vindas às 15h.\nOficina às 16h.\nIntervalo no pátio.',1);
  text('Avisos.txt','Avisos da semana\n\nO encontro começa às oito.\nA recepção fica no térreo.\nAs oficinas acontecem no jardim.\n\nNo intervalo, visite a exposição.',0);
  text('Ordem do encontro.txt','Ordem do encontro\n\nRecepção\nAbertura\nLeitura\nAvisos\nEncerramento',0);
  addLocal('Univer Mídia.png','image/png',new URL('/brand/app-icon-512.png',location.href).href,'Encontro de domingo');
}

export async function localUpload(file:File,group:string,signal?:AbortSignal,onProgress?:(n:number)=>void){
  if(!/^(text\/plain|image\/(png|jpeg|webp|gif)|audio\/|video\/)/.test(file.type))
    throw Error('Para testar, use TXT, PNG, JPG, WebP, GIF, áudio ou vídeo.');
  for(let i=1;i<=10;i++){
    await new Promise(resolve=>setTimeout(resolve,120));
    signal?.throwIfAborted();
    onProgress?.(i*10);
  }
  const entry=addLocal(file.name,file.type,URL.createObjectURL(file),group,new Date(),file.size);
  if(file.type==='text/plain')texts.set(entry.id,await file.slice(0,100000).text());
  return entry;
}
export function localRequest(path:string,body?:object){
  if(path!=='/api/media')throw Error('A conta está desativada na demonstração.');
  if(!body)return {files:files.map(file=>({...file}))};
  const {action,id,name,preserve}=body as {action:string,id:string,name:string,preserve:boolean};
  if(action==='retentionPreview')return {files:[]};
  const file=files.find(f=>f.id===id);
  if(!file)throw Error('Operação indisponível na demonstração.');
  if(action==='getText')return {content:texts.get(id)??''};
  if(action==='preserve'){file.preserved=preserve;return {id,preserved:preserve}}
  if(action==='rename'){file.name=name;return {id,name}}
  if(action==='trash'){files.splice(files.indexOf(file),1);return {id,trashed:true}}
  throw Error('Operação indisponível na demonstração.');
}

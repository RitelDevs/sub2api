import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {isSub2APIPrivateCommand} from './openclaw-sub-command-reservation.mjs';
const base={post_type:'message',message_type:'private',user_id:123,self_id:456,message_id:789,time:1,sender:{}};
const ev=(text,extra={})=>({...base,message:[{type:'text',data:{text}}],...extra});
for (const text of ['/sub','/sub bind SECRET','  /sub balance','\n/sub usage','/sub\tusage']) assert.equal(isSub2APIPrivateCommand(ev(text)),true,text);
for (const text of ['/subscribe','/submarine','/SUB','hello /sub','please /sub balance','/sub:bind']) assert.equal(isSub2APIPrivateCommand(ev(text)),false,text);
assert.equal(isSub2APIPrivateCommand(ev('/sub bind SECRET',{message_type:'group',group_id:999})),false);
assert.equal(isSub2APIPrivateCommand({...base,raw_message:'/sub balance'}),true);
assert.equal(isSub2APIPrivateCommand({...base,message:[{type:'text',data:{text:'/s'}},{type:'image',data:{file:'x'}},{type:'text',data:{text:'ub bind SECRET'}}]}),true);
const tmpDir=fs.mkdtempSync(path.join(os.tmpdir(),'openclaw-cand-'));
const tmpCand=path.join(tmpDir,'openclaw-gateway.candidate.js');
const builderPath=fileURLToPath(new URL('./openclaw-build-candidate.py',import.meta.url));
let source;
try {
    execFileSync(process.env.PYTHON || 'python3', [builderPath, '--output', tmpCand], { stdio: 'pipe' });
    source=fs.readFileSync(tmpCand,'utf8');
} finally {
    fs.rmSync(tmpDir,{recursive:true,force:true});
}
const normalizer=source.slice(source.indexOf('export function normalizeMessageEvent'),source.indexOf('// Private /sub commands')).replace('export function','function');
const buffer=source.slice(source.indexOf('            const bufferMessage ='),source.indexOf('            ws.on("open"'));
let observations=0;
const context=vm.createContext({isSub2APIPrivateCommand,isAborted:false,abortSignal:{aborted:false},stateForEvent:()=>{observations++;throw new Error('normal pipeline entered');}});
vm.runInContext(normalizer+'\n'+buffer+'\nthis.invoke=bufferMessage;',context);
for(const e of [ev('/sub'),ev('/sub bind SECRET'),ev('  /sub usage'),{...base,message:[{type:'text',data:{text:'/sub'}},{type:'image',data:{file:'x'}}]}]) context.invoke(e);
assert.equal(observations,0,'reserved commands never reach history or authorization processing');
for(const e of [ev('hello'),ev('/subscribe'),ev('/sub balance',{message_type:'group',group_id:999})]) assert.throws(()=>context.invoke(e),/normal pipeline entered/);
assert.equal(observations,3,'normal private and group messages retain pipeline');
console.log('PASS: 14 prefix/segment cases; actual buffer excludes 4 reserved commands and retains 3 other chats');